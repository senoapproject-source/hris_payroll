import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession, hasAnyRole } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";

const patchInvoiceSchema = z.object({
  status: z.enum(["draft", "sent", "void"]).optional(),
  poNumber: z.string().trim().max(80).optional().nullable(),
  bastRef: z.string().trim().max(120).optional().nullable(),
});

const recordPaymentSchema = z.object({
  paymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal bayar harus YYYY-MM-DD"),
  amount: z
    .union([z.string(), z.number()])
    .transform((v) => String(v).replace(/[^\d]/g, "").trim())
    .refine((v) => v.length > 0 && BigInt(v) > 0n, "Nominal bayar harus > 0"),
  method: z.enum(["transfer", "giro", "tunai"]).default("transfer"),
  cashAccountId: z.string().optional().nullable(),
  referenceNo: z.string().trim().max(100).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAnyRole(session, ["admin", "finance"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id: rawId } = await context.params;
  let invoiceId: bigint;
  try {
    invoiceId = BigInt(rawId);
  } catch {
    return NextResponse.json({ error: "ID invoice tidak valid." }, { status: 400 });
  }

  try {
    await assertWritableLicense();
    const body = await req.json();
    const parsed = patchInvoiceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data tidak valid." },
        { status: 400 }
      );
    }

    const before = await prisma.clientInvoice.findUnique({ where: { id: invoiceId } });
    if (!before) {
      return NextResponse.json({ error: "Invoice tidak ditemukan." }, { status: 404 });
    }

    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;

    const updated = await prisma.$transaction(async (tx) => {
      const inv = await tx.clientInvoice.update({
        where: { id: invoiceId },
        data: {
          ...(parsed.data.status ? { status: parsed.data.status } : {}),
          ...(parsed.data.poNumber !== undefined
            ? { poNumber: parsed.data.poNumber || null }
            : {}),
          ...(parsed.data.bastRef !== undefined
            ? { bastRef: parsed.data.bastRef || null }
            : {}),
        },
      });

      await recordAuditLog(
        {
          userId: session.id,
          action: "UPDATE",
          entity: "client_invoices",
          entityId: inv.id,
          before,
          after: inv,
          ipAddress,
        },
        tx
      );

      return inv;
    });

    return NextResponse.json({ data: { id: updated.id.toString(), status: updated.status } });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal memperbarui invoice.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAnyRole(session, ["admin", "finance"])) {
    return NextResponse.json(
      { error: "Hanya Admin atau Finance yang dapat mencatat pembayaran." },
      { status: 403 }
    );
  }

  const { id: rawId } = await context.params;
  let invoiceId: bigint;
  try {
    invoiceId = BigInt(rawId);
  } catch {
    return NextResponse.json({ error: "ID invoice tidak valid." }, { status: 400 });
  }

  try {
    await assertWritableLicense();
    const body = await req.json();
    const parsed = recordPaymentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data pembayaran tidak valid." },
        { status: 400 }
      );
    }

    const invoice = await prisma.clientInvoice.findUnique({
      where: { id: invoiceId },
      include: { client: { select: { name: true } } },
    });
    if (!invoice) {
      return NextResponse.json({ error: "Invoice tidak ditemukan." }, { status: 404 });
    }
    if (invoice.status === "void") {
      return NextResponse.json(
        { error: "Invoice yang sudah dibatalkan tidak bisa menerima pembayaran." },
        { status: 409 }
      );
    }

    const payAmount = BigInt(parsed.data.amount);
    const remaining = invoice.totalAmount - invoice.paidAmount;
    if (payAmount > remaining) {
      return NextResponse.json(
        { error: "Nominal pembayaran melebihi sisa piutang invoice." },
        { status: 400 }
      );
    }

    const cashAccountId = parsed.data.cashAccountId
      ? BigInt(parsed.data.cashAccountId)
      : null;
    const payDate = new Date(`${parsed.data.paymentDate}T00:00:00.000Z`);

    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;

    await prisma.$transaction(async (tx) => {
      const payment = await tx.clientPayment.create({
        data: {
          invoiceId,
          cashAccountId,
          paymentDate: payDate,
          amount: payAmount,
          method: parsed.data.method,
          referenceNo: parsed.data.referenceNo || null,
          notes: parsed.data.notes || null,
          recordedBy: session.id,
        },
      });

      const newPaid = invoice.paidAmount + payAmount;
      const newStatus = newPaid >= invoice.totalAmount ? "paid" : "partial";

      await tx.clientInvoice.update({
        where: { id: invoiceId },
        data: {
          paidAmount: newPaid,
          status: newStatus,
        },
      });

      // Catat otomatis ke mutasi Kas & Bank jika rekening tujuan dipilih
      if (cashAccountId) {
        await tx.cashTransaction.create({
          data: {
            cashAccountId,
            txDate: payDate,
            txType: "in",
            category: "invoice_payment",
            amount: payAmount,
            description: `Pelunasan ${invoice.invoiceNo} — ${invoice.client.name}`,
            referenceNo: parsed.data.referenceNo || invoice.invoiceNo,
            invoiceId,
            recordedBy: session.id,
          },
        });
      }

      await recordAuditLog(
        {
          userId: session.id,
          action: "CREATE",
          entity: "client_payments",
          entityId: payment.id,
          after: payment,
          ipAddress,
        },
        tx
      );
    });

    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal mencatat pembayaran.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

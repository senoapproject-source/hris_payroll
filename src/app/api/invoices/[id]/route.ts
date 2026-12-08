import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession, hasAnyRole } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";
import { postJournalEntry, reverseJournalsBySource } from "@/lib/accounting";

const patchInvoiceSchema = z.object({
  status: z.enum(["draft", "sent", "void"]).optional(),
  poNumber: z.string().trim().max(80).optional().nullable(),
  bastRef: z.string().trim().max(120).optional().nullable(),
  fakturPajakNo: z.string().trim().max(40).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

const recordPaymentSchema = z.object({
  paymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal bayar harus YYYY-MM-DD"),
  amount: z
    .union([z.string(), z.number()])
    .transform((v) => String(v).replace(/[^\d]/g, "").trim())
    .refine((v) => v.length > 0 && BigInt(v) > 0n, "Nominal bayar harus > 0"),
  pph23Withheld: z
    .union([z.string(), z.number()])
    .optional()
    .transform((v) =>
      v === undefined || v === null
        ? 0n
        : BigInt(String(v).replace(/[^\d]/g, "").trim() || "0")
    ),
  method: z.enum(["transfer", "giro", "tunai"]).default("transfer"),
  // Fase 6.1: Rekening Kas/Bank WAJIB dipilih agar piutang lunas selalu tercatat di kas
  cashAccountId: z.string().min(1, "Rekening Kas / Bank penerima wajib dipilih"),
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

    const ipAddress =
      req.headers.get("x-real-ip") ||
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      null;

    const updated = await prisma.$transaction(async (tx) => {
      // Row-level lock pada invoice
      await tx.$executeRaw`SELECT id FROM client_invoices WHERE id = ${invoiceId} FOR UPDATE`;
      const before = await tx.clientInvoice.findUnique({
        where: { id: invoiceId },
        include: { client: { select: { name: true } } },
      });
      if (!before) {
        throw new Error("Invoice tidak ditemukan.");
      }
      if (before.status === "void") {
        throw new Error("Invoice yang sudah void tidak dapat diubah lagi.");
      }

      // Hanya izinkan edit detail jika masih draft atau saat update nomor faktur/PO/BAST sebelum lunas
      const nextStatus = parsed.data.status;

      if (nextStatus === "void") {
        // Fase 6.1: Void invoice otomatis membalik seluruh mutasi kas pembayaran & jurnal akuntansi
        const activeCashTxs = await tx.cashTransaction.findMany({
          where: { invoiceId, isReversed: false, reversalOfId: null },
        });
        const now = new Date();
        for (const ctx of activeCashTxs) {
          await tx.cashTransaction.create({
            data: {
              cashAccountId: ctx.cashAccountId,
              txDate: now,
              txType: ctx.txType === "in" ? "out" : "in",
              category: "reversal",
              amount: ctx.amount,
              description: `[PEMBALIK VOID ${before.invoiceNo}] ${ctx.description}`.slice(0, 255),
              referenceNo: before.invoiceNo,
              invoiceId,
              reversalOfId: ctx.id,
              recordedBy: session.id,
            },
          });
          await tx.cashTransaction.update({
            where: { id: ctx.id },
            data: { isReversed: true },
          });
        }

        await reverseJournalsBySource(tx, {
          sourceType: "invoice_payment",
          sourceId: invoiceId.toString(),
          reversalDate: now,
          reason: `Void Invoice ${before.invoiceNo}`,
          createdBy: session.id,
        });
        await reverseJournalsBySource(tx, {
          sourceType: "invoice_sent",
          sourceId: invoiceId.toString(),
          reversalDate: now,
          reason: `Void Invoice ${before.invoiceNo}`,
          createdBy: session.id,
        });
      }

      const inv = await tx.clientInvoice.update({
        where: { id: invoiceId },
        data: {
          ...(nextStatus ? { status: nextStatus } : {}),
          ...(nextStatus === "void" ? { paidAmount: 0n } : {}),
          ...(parsed.data.poNumber !== undefined
            ? { poNumber: parsed.data.poNumber || null }
            : {}),
          ...(parsed.data.bastRef !== undefined
            ? { bastRef: parsed.data.bastRef || null }
            : {}),
          ...(parsed.data.fakturPajakNo !== undefined
            ? { fakturPajakNo: parsed.data.fakturPajakNo || null }
            : {}),
          ...(parsed.data.notes !== undefined && before.status === "draft"
            ? { notes: parsed.data.notes || null }
            : {}),
        },
      });

      // Fase 10: Jurnal Piutang & Pendapatan otomatis saat Invoice diterbitkan (draft -> sent)
      if (before.status === "draft" && nextStatus === "sent") {
        const serviceRevenue =
          before.subtotal > before.managementFee
            ? before.subtotal - before.managementFee
            : 0n;
        await postJournalEntry(tx, {
          entryDate: before.issueDate,
          description: `Penerbitan Invoice ${before.invoiceNo} — ${before.client.name}`,
          sourceType: "invoice_sent",
          sourceId: before.id.toString(),
          createdBy: session.id,
          lines: [
            {
              accountCode: "1103",
              debit: before.totalAmount,
              credit: 0n,
              memo: `Piutang ${before.invoiceNo}`,
            },
            {
              accountCode: "4101",
              debit: 0n,
              credit: serviceRevenue,
              memo: "Pendapatan jasa penyediaan tenaga kerja",
            },
            {
              accountCode: "4102",
              debit: 0n,
              credit: before.managementFee,
              memo: "Pendapatan management fee outsourcing",
            },
            {
              accountCode: "2105",
              debit: 0n,
              credit: before.ppnAmount,
              memo: "PPN Keluaran",
            },
          ],
        });
      }

      await recordAuditLog(
        {
          userId: session.id,
          action: nextStatus === "void" ? "VOID" : "UPDATE",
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

    return NextResponse.json({
      data: { id: updated.id.toString(), status: updated.status },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal memperbarui invoice.";
    return NextResponse.json({ error: message }, { status: 400 });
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

    const cashAccountId = BigInt(parsed.data.cashAccountId);
    const cashAcc = await prisma.cashAccount.findUnique({
      where: { id: cashAccountId },
    });
    if (!cashAcc || !cashAcc.isActive) {
      return NextResponse.json(
        { error: "Rekening Kas / Bank penerima tidak ditemukan atau tidak aktif." },
        { status: 400 }
      );
    }

    const cashReceived = BigInt(parsed.data.amount);
    const pph23Withheld = parsed.data.pph23Withheld;
    const totalSettled = cashReceived + pph23Withheld;
    const payDate = new Date(`${parsed.data.paymentDate}T00:00:00.000Z`);

    const ipAddress =
      req.headers.get("x-real-ip") ||
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      null;

    // Fase 6.1: Row-level lock di dalam transaksi agar 2 pembayaran bersamaan tidak pernah saling menimpa paidAmount
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT id FROM client_invoices WHERE id = ${invoiceId} FOR UPDATE`;
      const invoice = await tx.clientInvoice.findUnique({
        where: { id: invoiceId },
        include: { client: { select: { name: true } } },
      });
      if (!invoice) {
        throw new Error("Invoice tidak ditemukan.");
      }
      if (invoice.status === "void") {
        throw new Error(
          "Invoice yang sudah dibatalkan (void) tidak bisa menerima pembayaran."
        );
      }

      const remaining = invoice.totalAmount - invoice.paidAmount;
      if (totalSettled > remaining) {
        throw new Error(
          `Total pelunasan (Kas + PPh 23) melebihi sisa piutang invoice (tersisa Rp ${remaining.toLocaleString("id-ID")}).`
        );
      }

      // Jika invoice sebelumnya masih draft, terbitkan jurnal piutangnya terlebih dahulu
      if (invoice.status === "draft") {
        const serviceRevenue =
          invoice.subtotal > invoice.managementFee
            ? invoice.subtotal - invoice.managementFee
            : 0n;
        await postJournalEntry(tx, {
          entryDate: invoice.issueDate,
          description: `Penerbitan Invoice ${invoice.invoiceNo} — ${invoice.client.name}`,
          sourceType: "invoice_sent",
          sourceId: invoice.id.toString(),
          createdBy: session.id,
          lines: [
            { accountCode: "1103", debit: invoice.totalAmount, credit: 0n },
            { accountCode: "4101", debit: 0n, credit: serviceRevenue },
            { accountCode: "4102", debit: 0n, credit: invoice.managementFee },
            { accountCode: "2105", debit: 0n, credit: invoice.ppnAmount },
          ],
        });
      }

      const payment = await tx.clientPayment.create({
        data: {
          invoiceId,
          cashAccountId,
          paymentDate: payDate,
          amount: totalSettled,
          method: parsed.data.method,
          referenceNo: parsed.data.referenceNo || null,
          notes: parsed.data.notes || null,
          recordedBy: session.id,
        },
      });

      const newPaid = invoice.paidAmount + totalSettled;
      const newStatus = newPaid >= invoice.totalAmount ? "paid" : "partial";

      await tx.clientInvoice.update({
        where: { id: invoiceId },
        data: {
          paidAmount: newPaid,
          status: newStatus,
        },
      });

      await tx.cashTransaction.create({
        data: {
          cashAccountId,
          txDate: payDate,
          txType: "in",
          category: "invoice_payment",
          amount: cashReceived,
          description: `Pelunasan ${invoice.invoiceNo} — ${invoice.client.name}`,
          referenceNo: parsed.data.referenceNo || invoice.invoiceNo,
          invoiceId,
          recordedBy: session.id,
        },
      });

      await postJournalEntry(tx, {
        entryDate: payDate,
        description: `Penerimaan Pembayaran ${invoice.invoiceNo} — ${invoice.client.name}`,
        sourceType: "invoice_payment",
        sourceId: invoice.id.toString(),
        createdBy: session.id,
        lines: [
          {
            accountCode: "1101",
            debit: cashReceived,
            credit: 0n,
            memo: `Masuk ke ${cashAcc.name}`,
          },
          {
            accountCode: "1105",
            debit: pph23Withheld,
            credit: 0n,
            memo: "Bukti potong PPh 23 dari client",
          },
          {
            accountCode: "1103",
            debit: 0n,
            credit: totalSettled,
            memo: `Pelunasan piutang ${invoice.invoiceNo}`,
          },
        ],
      });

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
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

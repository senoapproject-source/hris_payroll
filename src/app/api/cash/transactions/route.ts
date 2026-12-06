import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession, hasAnyRole } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";

const createTxSchema = z.object({
  cashAccountId: z.string().min(1, "Rekening/kas wajib dipilih"),
  txDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal transaksi harus YYYY-MM-DD"),
  txType: z.enum(["in", "out"]),
  category: z.enum([
    "invoice_payment",
    "payroll_disbursement",
    "bpjs_pajak",
    "operasional_vendor",
    "sewa_aset",
    "pelatihan",
    "asuransi",
    "lainnya",
  ]),
  amount: z
    .union([z.string(), z.number()])
    .transform((v) => String(v).replace(/[^\d]/g, "").trim())
    .refine((v) => v.length > 0 && BigInt(v) > 0n, "Nominal harus > 0"),
  description: z.string().trim().min(3, "Keterangan wajib diisi").max(255),
  referenceNo: z.string().trim().max(100).optional().nullable(),
});

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAnyRole(session, ["admin", "finance"])) {
    return NextResponse.json(
      { error: "Hanya Admin atau Finance yang dapat mencatat transaksi kas/bank." },
      { status: 403 }
    );
  }

  try {
    await assertWritableLicense();
    const body = await req.json();
    const parsed = createTxSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data transaksi tidak valid." },
        { status: 400 }
      );
    }

    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;

    const created = await prisma.$transaction(async (tx) => {
      const rec = await tx.cashTransaction.create({
        data: {
          cashAccountId: BigInt(parsed.data.cashAccountId),
          txDate: new Date(`${parsed.data.txDate}T00:00:00.000Z`),
          txType: parsed.data.txType,
          category: parsed.data.category,
          amount: BigInt(parsed.data.amount),
          description: parsed.data.description,
          referenceNo: parsed.data.referenceNo || null,
          recordedBy: session.id,
        },
      });

      await recordAuditLog(
        {
          userId: session.id,
          action: "CREATE",
          entity: "cash_transactions",
          entityId: rec.id,
          after: rec,
          ipAddress,
        },
        tx
      );

      return rec;
    });

    return NextResponse.json(
      { data: { id: created.id.toString() } },
      { status: 201 }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal mencatat transaksi kas/bank.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAnyRole(session, ["admin", "finance"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const rawId = new URL(req.url).searchParams.get("id");
  if (!rawId) {
    return NextResponse.json({ error: "id wajib diisi." }, { status: 400 });
  }

  let id: bigint;
  try {
    id = BigInt(rawId);
  } catch {
    return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });
  }

  try {
    await assertWritableLicense();
    const existing = await prisma.cashTransaction.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Transaksi tidak ditemukan." }, { status: 404 });
    }
    if (existing.invoiceId) {
      return NextResponse.json(
        { error: "Transaksi otomatis dari pelunasan invoice tidak bisa dihapus langsung." },
        { status: 409 }
      );
    }

    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;

    await prisma.$transaction(async (tx) => {
      await tx.cashTransaction.delete({ where: { id } });
      await recordAuditLog(
        {
          userId: session.id,
          action: "DELETE",
          entity: "cash_transactions",
          entityId: id,
          before: existing,
          ipAddress,
        },
        tx
      );
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal menghapus transaksi.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

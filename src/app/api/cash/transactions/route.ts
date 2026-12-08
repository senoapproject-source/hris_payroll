import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession, hasAnyRole } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";
import { postJournalEntry, reverseJournalsBySource } from "@/lib/accounting";

const createTxSchema = z.object({
  cashAccountId: z.string().min(1, "Rekening/kas wajib dipilih"),
  txDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal transaksi harus YYYY-MM-DD"),
  txType: z.enum(["in", "out"]),
  category: z.enum([
    "invoice_payment",
    "payroll_disbursement",
    "bpjs_pajak",
    "kasbon",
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
      req.headers.get("x-real-ip") ||
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      null;

    const txDate = new Date(`${parsed.data.txDate}T00:00:00.000Z`);
    const amt = BigInt(parsed.data.amount);

    const created = await prisma.$transaction(async (tx) => {
      const rec = await tx.cashTransaction.create({
        data: {
          cashAccountId: BigInt(parsed.data.cashAccountId),
          txDate,
          txType: parsed.data.txType,
          category: parsed.data.category,
          amount: amt,
          description: parsed.data.description,
          referenceNo: parsed.data.referenceNo || null,
          recordedBy: session.id,
        },
      });

      const counterAccount =
        parsed.data.txType === "in"
          ? "3101" // Modal / Penerimaan Lain-lain
          : parsed.data.category === "bpjs_pajak"
          ? "2104"
          : parsed.data.category === "payroll_disbursement"
          ? "2102"
          : "5201"; // Beban Operasional & Vendor

      await postJournalEntry(tx, {
        entryDate: txDate,
        description: parsed.data.description,
        sourceType: "cash_tx",
        sourceId: rec.id.toString(),
        createdBy: session.id,
        lines:
          parsed.data.txType === "in"
            ? [
                { accountCode: "1101", debit: amt, credit: 0n },
                { accountCode: counterAccount, debit: 0n, credit: amt },
              ]
            : [
                { accountCode: counterAccount, debit: amt, credit: 0n },
                { accountCode: "1101", debit: 0n, credit: amt },
              ],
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

/**
 * Fase 6.2: Larangan Hard Delete pada Transaksi Kas & Bank!
 * Standar ERP: membatalkan transaksi kas WAJIB membuat Entri / Jurnal Pembalik (Reversal)
 * agar jejak mutasi asli dan mutasi pembalik tetap utuh untuk audit & rekonsiliasi bank.
 */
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
        { error: "Transaksi dari pelunasan invoice hanya dapat dibalik melalui Void Invoice." },
        { status: 409 }
      );
    }
    if (existing.isReversed || existing.reversalOfId !== null) {
      return NextResponse.json(
        { error: "Transaksi ini sudah pernah dibalik (reversed) atau merupakan entri pembalik." },
        { status: 409 }
      );
    }

    const ipAddress =
      req.headers.get("x-real-ip") ||
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      null;

    const now = new Date();
    await prisma.$transaction(async (tx) => {
      const reversalTx = await tx.cashTransaction.create({
        data: {
          cashAccountId: existing.cashAccountId,
          txDate: now,
          txType: existing.txType === "in" ? "out" : "in",
          category: "reversal",
          amount: existing.amount,
          description: `[JURNAL PEMBALIK #${existing.id.toString()}] ${existing.description}`.slice(
            0,
            255
          ),
          referenceNo: existing.referenceNo,
          reversalOfId: existing.id,
          recordedBy: session.id,
        },
      });

      await tx.cashTransaction.update({
        where: { id: existing.id },
        data: { isReversed: true },
      });

      await reverseJournalsBySource(tx, {
        sourceType: "cash_tx",
        sourceId: existing.id.toString(),
        reversalDate: now,
        reason: `Pembalik Transaksi Kas #${existing.id.toString()}`,
        createdBy: session.id,
      });

      await recordAuditLog(
        {
          userId: session.id,
          action: "REVERSE_CASH_TX",
          entity: "cash_transactions",
          entityId: existing.id,
          before: existing,
          after: reversalTx,
          ipAddress,
        },
        tx
      );
    });

    return NextResponse.json({
      ok: true,
      message: "Transaksi kas telah dibalik dengan Entri & Jurnal Pembalik (tanpa hapus permanen).",
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal membalik transaksi.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

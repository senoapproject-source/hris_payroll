import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession, getTrustedClientIp, hasAnyRole } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";
import { postJournalEntry } from "@/lib/accounting";

const payRemittanceSchema = z.object({
  id: z.string().regex(/^\d+$/, "ID kewajiban tidak valid"),
  cashAccountId: z.string().regex(/^\d+$/, "Rekening kas/bank wajib dipilih"),
  paidDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal bayar harus YYYY-MM-DD"),
  billingCode: z.string().trim().max(60).optional().default(""),
  ntpnOrRef: z.string().trim().min(3, "NTPN / Nomor Referensi Bayar wajib diisi").max(80),
});

export async function GET() {
  const session = await getSession();
  if (!session || !hasAnyRole(session, ["admin", "owner", "finance", "manajer"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const rows = await prisma.statutoryRemittance.findMany({
    orderBy: [{ status: "desc" }, { dueDate: "asc" }, { id: "desc" }],
    take: 200,
    include: {
      payrollPeriod: {
        include: { client: { select: { name: true, code: true } } },
      },
      cashAccount: { select: { id: true, name: true, code: true } },
      recorder: { select: { name: true } },
    },
  });

  return NextResponse.json({
    data: rows.map((r) => ({
      id: r.id.toString(),
      payrollPeriodId: r.payrollPeriodId.toString(),
      periodYear: r.payrollPeriod.year,
      periodMonth: r.payrollPeriod.month,
      periodType: r.payrollPeriod.periodType,
      clientName: r.payrollPeriod.client.name,
      remittanceType: r.remittanceType,
      dueDate: r.dueDate.toISOString().slice(0, 10),
      amount: r.amount.toString(),
      status: r.status,
      billingCode: r.billingCode,
      ntpnOrRef: r.ntpnOrRef,
      paidDate: r.paidDate ? r.paidDate.toISOString().slice(0, 10) : null,
      cashAccountName: r.cashAccount?.name ?? null,
      recorderName: r.recorder?.name ?? null,
    })),
  });
}

export async function PATCH(req: NextRequest) {
  const session = await getSession();
  if (!session || !hasAnyRole(session, ["admin", "finance"])) {
    return NextResponse.json(
      { error: "Hanya Finance atau Admin yang dapat mencatat penyetoran Pajak & BPJS." },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const parsed = payRemittanceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data tidak valid" },
        { status: 400 }
      );
    }

    const remittanceId = BigInt(parsed.data.id);
    const cashAccountId = BigInt(parsed.data.cashAccountId);
    const paidDate = new Date(`${parsed.data.paidDate}T00:00:00.000Z`);
    const ipAddress = getTrustedClientIp(req.headers);

    await prisma.$transaction(async (tx) => {
      const lockedRows = await tx.$queryRaw<
        Array<{ id: bigint; status: string; amount: bigint; remittance_type: string; payroll_period_id: bigint }>
      >`SELECT id, status, amount, remittance_type, payroll_period_id FROM "statutory_remittances" WHERE id = ${remittanceId} FOR UPDATE`;

      const row = lockedRows[0];
      if (!row) {
        throw new Error("Jadwal kewajiban setor tidak ditemukan.");
      }
      if (row.status === "paid") {
        throw new Error("Kewajiban ini sudah tercatat lunas.");
      }

      const cashAcc = await tx.cashAccount.findUnique({
        where: { id: cashAccountId },
      });
      if (!cashAcc || !cashAcc.isActive) {
        throw new Error("Rekening kas/bank tidak aktif atau tidak ditemukan.");
      }

      const period = await tx.payrollPeriod.findUnique({
        where: { id: row.payroll_period_id },
        include: { client: { select: { name: true } } },
      });

      const updated = await tx.statutoryRemittance.update({
        where: { id: remittanceId },
        data: {
          status: "paid",
          paidDate,
          cashAccountId,
          billingCode: parsed.data.billingCode || null,
          ntpnOrRef: parsed.data.ntpnOrRef,
          recordedBy: session.id,
        },
      });

      const labelType =
        row.remittance_type === "PPH21"
          ? "Setoran PPh 21 DJP"
          : "Setoran Iuran BPJS Kesehatan & TK";
      const periodLabel = period
        ? `${period.month}/${period.year} (${period.client.name})`
        : `#${row.payroll_period_id.toString()}`;

      await tx.cashTransaction.create({
        data: {
          cashAccountId,
          txDate: paidDate,
          txType: "out",
          category: "bpjs_pajak",
          amount: row.amount,
          description: `${labelType} Periode ${periodLabel}`,
          referenceNo: parsed.data.ntpnOrRef,
          payrollPeriodId: row.payroll_period_id,
          recordedBy: session.id,
        },
      });

      const liabilityAccountCode =
        row.remittance_type === "PPH21" ? "2103" : "2104";

      await postJournalEntry(tx, {
        entryDate: paidDate,
        description: `${labelType} Periode ${periodLabel} (NTPN/Ref: ${parsed.data.ntpnOrRef})`,
        sourceType: "tax_remittance",
        sourceId: updated.id.toString(),
        createdBy: session.id,
        lines: [
          {
            accountCode: liabilityAccountCode,
            debit: row.amount,
            credit: 0n,
            memo: `Pelunasan ${labelType}`,
          },
          {
            accountCode: "1101",
            debit: 0n,
            credit: row.amount,
            memo: `Pembayaran via ${cashAcc.name}`,
          },
        ],
      });

      await recordAuditLog(
        {
          userId: session.id,
          action: "UPDATE",
          entity: "statutory_remittances",
          entityId: updated.id,
          before: { status: "unpaid" },
          after: {
            status: "paid",
            paidDate: parsed.data.paidDate,
            billingCode: parsed.data.billingCode || null,
            ntpnOrRef: parsed.data.ntpnOrRef,
            cashAccountId: cashAccountId.toString(),
          },
          ipAddress,
        },
        tx
      );
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal mencatat pembayaran Pajak/BPJS.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

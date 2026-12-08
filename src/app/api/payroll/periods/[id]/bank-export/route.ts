import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession, hasAnyRole } from "@/lib/auth";
import { decryptSensitive } from "@/lib/crypto";
import { recordAuditLog } from "@/lib/audit";
import { assertWritableLicense } from "@/lib/license";
import { postJournalEntry } from "@/lib/accounting";

function csvEscape(value: string): string {
  if (value.includes(",") || value.includes('"') || value.includes("\n")) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAnyRole(session, ["admin", "finance"])) {
    return NextResponse.json(
      { error: "Hanya Admin atau Finance yang dapat mengekspor file transfer bank." },
      { status: 403 }
    );
  }

  const { id: rawId } = await context.params;
  let periodId: bigint;
  try {
    periodId = BigInt(rawId);
  } catch {
    return NextResponse.json({ error: "ID periode tidak valid." }, { status: 400 });
  }

  const bankFormat =
    new URL(req.url).searchParams.get("format")?.toLowerCase() || "generic";

  const period = await prisma.payrollPeriod.findUnique({
    where: { id: periodId },
    include: {
      client: { select: { code: true, name: true } },
      runs: {
        orderBy: { revisionNo: "desc" },
        take: 1,
        include: {
          slips: {
            orderBy: { employee: { fullName: "asc" } },
            include: {
              employee: {
                select: {
                  nik: true,
                  fullName: true,
                  email: true,
                  bankName: true,
                  bankAccountNo: true,
                },
              },
            },
          },
        },
      },
    },
  });

  if (!period) {
    return NextResponse.json(
      { error: "Periode payroll tidak ditemukan." },
      { status: 404 }
    );
  }

  if (period.status !== "finance_approved" && period.status !== "locked") {
    return NextResponse.json(
      {
        error:
          "Ekspor file transfer bank hanya tersedia setelah Persetujuan Finance atau Periode Terkunci.",
      },
      { status: 409 }
    );
  }

  const latestRun = period.runs[0];
  if (!latestRun || latestRun.slips.length === 0) {
    return NextResponse.json(
      { error: "Tidak ada data slip gaji untuk diekspor." },
      { status: 400 }
    );
  }

  const monthStr = String(period.month).padStart(2, "0");
  const filename = `transfer-payroll-${bankFormat}-${period.client.code}-${period.year}-${monthStr}.csv`;

  let totalAmount = 0n;
  const rows: string[] = [];

  if (bankFormat === "bca") {
    // Format KlikBCA Bisnis / MCM BCA
    rows.push(
      ["NoRekeningTujuan", "NamaPenerima", "MataUang", "Nominal", "Berita1", "Berita2", "KodeBank"].join(",")
    );
    for (const slip of latestRun.slips) {
      totalAmount += slip.takeHomePay;
      const accNo = slip.employee.bankAccountNo
        ? decryptSensitive(slip.employee.bankAccountNo)
        : "";
      rows.push(
        [
          csvEscape(accNo),
          csvEscape(slip.employee.fullName.slice(0, 35)),
          "IDR",
          slip.takeHomePay.toString(),
          csvEscape(`GAJI ${monthStr}/${period.year}`),
          csvEscape(slip.employee.nik),
          csvEscape(slip.employee.bankName || "BCA"),
        ].join(",")
      );
    }
  } else if (bankFormat === "mandiri") {
    // Format Kopra / MCM Mandiri Payroll
    rows.push(
      ["AccountNo", "BeneficiaryName", "BankName", "Currency", "Amount", "Remark", "Email"].join(",")
    );
    for (const slip of latestRun.slips) {
      totalAmount += slip.takeHomePay;
      const accNo = slip.employee.bankAccountNo
        ? decryptSensitive(slip.employee.bankAccountNo)
        : "";
      rows.push(
        [
          csvEscape(accNo),
          csvEscape(slip.employee.fullName),
          csvEscape(slip.employee.bankName || "MANDIRI"),
          "IDR",
          slip.takeHomePay.toString(),
          csvEscape(`PAYROLL ${monthStr}${period.year} ${slip.employee.nik}`),
          csvEscape(slip.employee.email || ""),
        ].join(",")
      );
    }
  } else {
    // Format Universal (BRI / BNI / Generic)
    rows.push(
      ["No", "NIK", "Nama Penerima", "Bank", "No Rekening", "Nominal Transfer (IDR)", "Berita Transfer"].join(",")
    );
    latestRun.slips.forEach((slip, idx) => {
      totalAmount += slip.takeHomePay;
      const accNo = slip.employee.bankAccountNo
        ? decryptSensitive(slip.employee.bankAccountNo)
        : "";
      const remark = `GAJI ${monthStr}/${period.year} ${slip.employee.nik}`;
      rows.push(
        [
          String(idx + 1),
          csvEscape(slip.employee.nik),
          csvEscape(slip.employee.fullName),
          csvEscape(slip.employee.bankName || ""),
          csvEscape(accNo),
          slip.takeHomePay.toString(),
          csvEscape(remark),
        ].join(",")
      );
    });
  }

  const ipAddress =
    req.headers.get("x-real-ip") ||
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    null;

  await prisma.$transaction(async (tx) => {
    const batch = await tx.bankTransferBatch.create({
      data: {
        periodId: period.id,
        bankFormat,
        totalAmount,
        filePath: filename,
        createdBy: session.id,
      },
    });

    await recordAuditLog(
      {
        userId: session.id,
        action: "EXPORT_BANK",
        entity: "bank_transfer_batches",
        entityId: batch.id,
        after: {
          periodId: period.id.toString(),
          bankFormat,
          employeeCount: latestRun.slips.length,
          totalAmount: totalAmount.toString(),
        },
        ipAddress,
      },
      tx
    );
  });

  const csvBody = "\uFEFF" + rows.join("\r\n");
  return new NextResponse(csvBody, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}

const disburseSchema = z.object({
  cashAccountId: z.string().min(1, "Rekening Kas/Bank sumber pencairan wajib dipilih"),
  disburseDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal YYYY-MM-DD")
    .optional(),
  referenceNo: z.string().trim().max(100).optional().nullable(),
});

/**
 * Fase 5.5: Konfirmasi Pencairan Transfer Gaji
 * - Mencegah pencairan ganda pada periode yang sama (`disbursedAt`)
 * - Otomatis mencatat transaksi keluar di Kas & Bank (`payroll_disbursement`)
 * - Menandai semua Reimbursement periode ini sebagai `paid` (uang benar-benar sudah ditransfer)
 * - Membentuk Jurnal Umum pelunasan Utang Gaji (Dr 2102 Utang Gaji / Cr 1101 Kas & Bank)
 */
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
      { error: "Hanya Finance atau Admin yang dapat mengonfirmasi pencairan gaji." },
      { status: 403 }
    );
  }

  const { id: rawId } = await context.params;
  let periodId: bigint;
  try {
    periodId = BigInt(rawId);
  } catch {
    return NextResponse.json({ error: "ID periode tidak valid." }, { status: 400 });
  }

  try {
    await assertWritableLicense();
    const body = await req.json();
    const parsed = disburseSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Input tidak valid." },
        { status: 400 }
      );
    }

    const cashAccountId = BigInt(parsed.data.cashAccountId);
    const [period, cashAccount] = await Promise.all([
      prisma.payrollPeriod.findUnique({
        where: { id: periodId },
        include: {
          client: { select: { name: true, code: true } },
          runs: {
            orderBy: { revisionNo: "desc" },
            take: 1,
            include: { slips: { select: { takeHomePay: true } } },
          },
        },
      }),
      prisma.cashAccount.findUnique({ where: { id: cashAccountId } }),
    ]);

    if (!period) {
      return NextResponse.json({ error: "Periode tidak ditemukan." }, { status: 404 });
    }
    if (period.status !== "locked") {
      return NextResponse.json(
        { error: "Periode payroll harus dikunci (Locked) terlebih dahulu sebelum konfirmasi pencairan." },
        { status: 409 }
      );
    }
    if (period.disbursedAt) {
      return NextResponse.json(
        { error: "Gaji untuk periode ini sudah pernah dikonfirmasi cair sebelumnya (anti-duplikat aktif)." },
        { status: 409 }
      );
    }
    if (!cashAccount || !cashAccount.isActive) {
      return NextResponse.json(
        { error: "Rekening Kas/Bank tidak ditemukan atau tidak aktif." },
        { status: 400 }
      );
    }

    const latestRun = period.runs[0];
    if (!latestRun || latestRun.slips.length === 0) {
      return NextResponse.json({ error: "Tidak ada slip gaji." }, { status: 400 });
    }

    const totalThp = latestRun.slips.reduce((acc, s) => acc + s.takeHomePay, 0n);
    const txDate = parsed.data.disburseDate
      ? new Date(`${parsed.data.disburseDate}T00:00:00.000Z`)
      : new Date();
    const monthStr = String(period.month).padStart(2, "0");

    const ipAddress =
      req.headers.get("x-real-ip") ||
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      null;

    await prisma.$transaction(async (tx) => {
      await tx.payrollPeriod.update({
        where: { id: period.id },
        data: { disbursedAt: new Date() },
      });

      const cashTx = await tx.cashTransaction.create({
        data: {
          cashAccountId,
          txDate,
          txType: "out",
          category: "payroll_disbursement",
          amount: totalThp,
          description: `Pencairan Gaji ${period.periodType.toUpperCase()} ${monthStr}/${period.year} — ${period.client.name} (${latestRun.slips.length} orang)`,
          referenceNo:
            parsed.data.referenceNo ||
            `PAY-${period.client.code}-${period.year}${monthStr}`,
          payrollPeriodId: period.id,
          recordedBy: session.id,
        },
      });

      // Tandai reimbursement yang terikat di periode ini benar-benar sudah dibayar (paid)
      await tx.reimbursementRequest.updateMany({
        where: { paidInPeriodId: period.id },
        data: { status: "paid" },
      });

      await postJournalEntry(tx, {
        entryDate: txDate,
        description: `Pelunasan Transfer Gaji ${monthStr}/${period.year} — ${period.client.name}`,
        sourceType: "payroll_disbursement",
        sourceId: period.id.toString(),
        createdBy: session.id,
        lines: [
          {
            accountCode: "2102",
            debit: totalThp,
            credit: 0n,
            memo: "Pelunasan utang gaji karyawan (THP)",
          },
          {
            accountCode: "1101",
            debit: 0n,
            credit: totalThp,
            memo: `Transfer dari ${cashAccount.name}`,
          },
        ],
      });

      await recordAuditLog(
        {
          userId: session.id,
          action: "DISBURSE_PAYROLL",
          entity: "payroll_periods",
          entityId: period.id,
          after: {
            cashTransactionId: cashTx.id.toString(),
            cashAccount: cashAccount.name,
            totalThp: totalThp.toString(),
          },
          ipAddress,
        },
        tx
      );
    });

    return NextResponse.json({
      message: "Pencairan gaji berhasil dikonfirmasi, tercatat di Kas & Bank, dan dijurnal ke Buku Besar.",
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal mengonfirmasi pencairan gaji.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

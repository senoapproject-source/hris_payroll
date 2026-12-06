import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession, hasAnyRole } from "@/lib/auth";
import { decryptSensitive } from "@/lib/crypto";
import { recordAuditLog } from "@/lib/audit";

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
  const filename = `transfer-payroll-${period.client.code}-${period.year}-${monthStr}.csv`;

  const header = [
    "No",
    "NIK",
    "Nama Penerima",
    "Bank",
    "No Rekening",
    "Nominal Transfer (IDR)",
    "Berita Transfer",
  ];

  let totalAmount = 0n;
  const rows: string[] = [header.join(",")];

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

  const ipAddress =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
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

  // Tambahkan BOM UTF-8 agar Excel Windows membaca kolom dengan bersih
  const csvContent = `\uFEFF${rows.join("\r\n")}`;

  return new NextResponse(csvContent, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}

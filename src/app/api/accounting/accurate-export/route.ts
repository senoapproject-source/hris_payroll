import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { prisma } from "@/lib/db";
import { getSession, getTrustedClientIp, hasAnyRole } from "@/lib/auth";
import { ensureDefaultChartOfAccounts } from "@/lib/accounting";
import { recordAuditLog } from "@/lib/audit";

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session || !hasAnyRole(session, ["admin", "owner", "finance"])) {
    return NextResponse.json(
      { error: "Hanya Finance, Owner, atau Admin yang dapat mengekspor Jurnal Accurate." },
      { status: 403 }
    );
  }

  await ensureDefaultChartOfAccounts();

  const sp = req.nextUrl.searchParams;
  const now = new Date();
  const defaultFrom = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}-01`;
  const defaultTo = now.toISOString().slice(0, 10);

  const fromStr = /^\d{4}-\d{2}-\d{2}$/.test(sp.get("from") || "")
    ? sp.get("from")!
    : defaultFrom;
  const toStr = /^\d{4}-\d{2}-\d{2}$/.test(sp.get("to") || "")
    ? sp.get("to")!
    : defaultTo;

  const entries = await prisma.journalEntry.findMany({
    where: {
      entryDate: {
        gte: new Date(`${fromStr}T00:00:00.000Z`),
        lte: new Date(`${toStr}T23:59:59.999Z`),
      },
    },
    orderBy: [{ entryDate: "asc" }, { id: "asc" }],
    include: {
      lines: {
        include: {
          account: true,
        },
      },
    },
  });

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "HRIS & Payroll ERP";
  const sheet = workbook.addWorksheet("Jurnal Umum Accurate");

  sheet.columns = [
    { header: "Nomor Jurnal", key: "entryNo", width: 20 },
    { header: "Tanggal (DD/MM/YYYY)", key: "entryDate", width: 18 },
    { header: "Kode Akun Accurate", key: "accurateCode", width: 20 },
    { header: "Kode COA Internal", key: "coaCode", width: 16 },
    { header: "Nama Akun", key: "accountName", width: 36 },
    { header: "Debit", key: "debit", width: 18 },
    { header: "Kredit", key: "credit", width: 18 },
    { header: "Keterangan Jurnal", key: "description", width: 44 },
    { header: "Memo Baris", key: "memo", width: 32 },
    { header: "Sumber Modul", key: "sourceType", width: 20 },
  ];

  sheet.getRow(1).font = { bold: true };

  let lineCount = 0;
  for (const e of entries) {
    const d = e.entryDate.toISOString().slice(0, 10);
    const [yyyy, mm, dd] = d.split("-");
    const accurateDate = `${dd}/${mm}/${yyyy}`;

    for (const l of e.lines) {
      lineCount += 1;
      sheet.addRow({
        entryNo: e.entryNo,
        entryDate: accurateDate,
        accurateCode: l.account.accurateCode || l.account.code,
        coaCode: l.account.code,
        accountName: l.account.name,
        debit: Number(l.debit),
        credit: Number(l.credit),
        description: e.description,
        memo: l.memo || "",
        sourceType: e.sourceType,
      });
    }
  }

  await recordAuditLog({
    userId: session.id,
    action: "EXPORT",
    entity: "accurate_journal_export",
    entityId: `${fromStr}_${toStr}`,
    after: { from: fromStr, to: toStr, journalCount: entries.length, lineCount },
    ipAddress: getTrustedClientIp(req.headers),
  });

  const arrayBuf = await workbook.xlsx.writeBuffer();
  const filename = `Jurnal_Accurate_Online_${fromStr}_sd_${toStr}.xlsx`;

  return new NextResponse(arrayBuf, {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}

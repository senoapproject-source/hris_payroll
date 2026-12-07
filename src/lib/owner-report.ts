import { prisma } from "./db";
import { getCompanyProfile } from "./company";
import { formatRupiah, daysUntil } from "./format";
import {
  getPublicAppUrl,
  isBrevoConfigured,
  sendBrevoEmail,
  wrapEmailLayout,
} from "./email";

const MONTH_NAMES = [
  "",
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

export interface OwnerReportResult {
  sentCount: number;
  recipients: string[];
  periodLabel: string;
  skippedReason?: string;
}

export async function sendMonthlyOwnerReport(
  fallbackOrigin: string,
  targetYear?: number,
  targetMonth?: number
): Promise<OwnerReportResult> {
  const now = new Date();
  const year = targetYear ?? now.getFullYear();
  const month = targetMonth ?? now.getMonth() + 1;
  const periodLabel = `${MONTH_NAMES[month]} ${year}`;

  if (!isBrevoConfigured()) {
    return {
      sentCount: 0,
      recipients: [],
      periodLabel,
      skippedReason: "Brevo API Key / Sender Email belum dikonfigurasi.",
    };
  }

  const owners = await prisma.user.findMany({
    where: {
      isActive: true,
      userRoles: { some: { role: { code: "owner" } } },
    },
    select: { name: true, email: true },
  });

  if (owners.length === 0) {
    return {
      sentCount: 0,
      recipients: [],
      periodLabel,
      skippedReason:
        "Belum ada akun aktif dengan role Owner di Pengaturan -> Pengguna & Hak Akses.",
    };
  }

  const [
    company,
    activeEmployees,
    activeClients,
    clientContracts,
    empContracts,
    periods,
    invoices,
    cashAccounts,
  ] = await Promise.all([
    getCompanyProfile(),
    prisma.employee.count({ where: { deletedAt: null, status: "aktif" } }),
    prisma.client.count({ where: { deletedAt: null, status: "aktif" } }),
    prisma.clientContract.findMany({
      where: { client: { deletedAt: null } },
      select: { endDate: true },
    }),
    prisma.employmentContract.findMany({
      where: { employee: { deletedAt: null }, endDate: { not: null } },
      select: { endDate: true },
    }),
    prisma.payrollPeriod.findMany({
      where: { year, month },
      include: {
        runs: {
          orderBy: { revisionNo: "desc" },
          take: 1,
          include: {
            slips: {
              select: {
                grossTotal: true,
                bpjsCompanyTotal: true,
                takeHomePay: true,
              },
            },
          },
        },
      },
    }),
    prisma.clientInvoice.findMany({
      where: { status: { not: "void" } },
      select: {
        issueDate: true,
        subtotal: true,
        totalAmount: true,
        paidAmount: true,
        dueDate: true,
      },
    }),
    prisma.cashAccount.findMany({
      where: { isActive: true },
      include: {
        transactions: { select: { txType: true, amount: true } },
      },
    }),
  ]);

  let expiringContracts = 0;
  for (const c of [...clientContracts, ...empContracts]) {
    const d = daysUntil(c.endDate);
    if (d !== null && d >= 0 && d <= 30) expiringContracts += 1;
  }

  let payrollCostThisMonth = 0n;
  let thpThisMonth = 0n;
  for (const p of periods) {
    const run = p.runs[0];
    if (!run) continue;
    for (const s of run.slips) {
      payrollCostThisMonth += s.grossTotal + s.bpjsCompanyTotal;
      thpThisMonth += s.takeHomePay;
    }
  }

  let billedDppThisMonth = 0n;
  let totalReceivable = 0n;
  let overdueReceivable = 0n;

  for (const inv of invoices) {
    const d = new Date(inv.issueDate);
    if (d.getUTCFullYear() === year && d.getUTCMonth() + 1 === month) {
      billedDppThisMonth += inv.subtotal;
    }
    const rem = inv.totalAmount - inv.paidAmount;
    if (rem > 0n) {
      totalReceivable += rem;
      const due = daysUntil(inv.dueDate);
      if (due !== null && due < 0) overdueReceivable += rem;
    }
  }

  let totalCashBalance = 0n;
  for (const acc of cashAccounts) {
    let bal = acc.openingBalance;
    for (const tx of acc.transactions) {
      if (tx.txType === "in") bal += tx.amount;
      else bal -= tx.amount;
    }
    totalCashBalance += bal;
  }

  const grossMargin = billedDppThisMonth - payrollCostThisMonth;
  const marginPct =
    billedDppThisMonth > 0n
      ? ((Number(grossMargin) / Number(billedDppThisMonth)) * 100).toFixed(1)
      : "0.0";

  const reportUrl = `${getPublicAppUrl(fallbackOrigin)}/laporan`;
  const companyName = company.name || "HRIS & Payroll";

  const results = await Promise.all(
    owners.map((owner) =>
      sendBrevoEmail({
        toEmail: owner.email,
        toName: owner.name,
        subject: `Laporan Eksekutif Bulanan (${periodLabel}) — ${companyName}`,
        htmlContent: wrapEmailLayout(
          `Laporan Eksekutif Bulanan — ${periodLabel}`,
          `
            <p>Halo <strong>${owner.name}</strong>,</p>
            <p>Berikut ringkasan performa operasional dan keuangan <strong>${companyName}</strong> untuk periode <strong>${periodLabel}</strong>:</p>
            <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:13px;">
              <tr>
                <td style="padding:8px 10px;border:1px solid #e4e4e7;background:#fafafa;">Karyawan Aktif / Client Aktif</td>
                <td style="padding:8px 10px;border:1px solid #e4e4e7;text-align:right;font-weight:600;">${activeEmployees} orang / ${activeClients} client</td>
              </tr>
              <tr>
                <td style="padding:8px 10px;border:1px solid #e4e4e7;background:#fafafa;">Kontrak Berakhir &le; 30 Hari</td>
                <td style="padding:8px 10px;border:1px solid #e4e4e7;text-align:right;font-weight:600;">${expiringContracts} kontrak</td>
              </tr>
              <tr>
                <td style="padding:8px 10px;border:1px solid #e4e4e7;background:#fafafa;">Biaya Payroll + BPJS (${periodLabel})</td>
                <td style="padding:8px 10px;border:1px solid #e4e4e7;text-align:right;font-weight:600;">${formatRupiah(payrollCostThisMonth)} (THP: ${formatRupiah(thpThisMonth)})</td>
              </tr>
              <tr>
                <td style="padding:8px 10px;border:1px solid #e4e4e7;background:#fafafa;">Tagihan Invoice DPP (${periodLabel})</td>
                <td style="padding:8px 10px;border:1px solid #e4e4e7;text-align:right;font-weight:600;">${formatRupiah(billedDppThisMonth)}</td>
              </tr>
              <tr>
                <td style="padding:8px 10px;border:1px solid #e4e4e7;background:#18181b;color:#ffffff;">Margin Kotor (${periodLabel})</td>
                <td style="padding:8px 10px;border:1px solid #e4e4e7;background:#18181b;color:#ffffff;text-align:right;font-weight:700;">${formatRupiah(grossMargin)} (${marginPct}%)</td>
              </tr>
              <tr>
                <td style="padding:8px 10px;border:1px solid #e4e4e7;background:#fafafa;">Total Piutang Client (Lewat Tempo)</td>
                <td style="padding:8px 10px;border:1px solid #e4e4e7;text-align:right;font-weight:600;">${formatRupiah(totalReceivable)} (${formatRupiah(overdueReceivable)})</td>
              </tr>
              <tr>
                <td style="padding:8px 10px;border:1px solid #e4e4e7;background:#fafafa;">Total Saldo Kas &amp; Bank</td>
                <td style="padding:8px 10px;border:1px solid #e4e4e7;text-align:right;font-weight:600;">${formatRupiah(totalCashBalance)}</td>
              </tr>
            </table>
            <p style="margin: 22px 0;">
              <a href="${reportUrl}" style="display:inline-block;background:#18181b;color:#ffffff;text-decoration:none;padding:11px 20px;border-radius:8px;font-weight:600;font-size:13px;">Buka Dashboard Laporan Lengkap</a>
            </p>
          `
        ),
      })
    )
  );

  const sentRecipients = owners
    .filter((_, idx) => results[idx]?.sent)
    .map((o) => o.email);

  return {
    sentCount: sentRecipients.length,
    recipients: sentRecipients,
    periodLabel,
  };
}

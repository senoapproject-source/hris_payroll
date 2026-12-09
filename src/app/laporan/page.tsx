import { redirect } from "next/navigation";
import { TrendingUp, Wallet, Clock, BarChart3 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { requireSession, hasAnyRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { daysUntil, formatRupiah } from "@/lib/format";
import { SendOwnerReportButton } from "@/components/reports/SendOwnerReportButton";
import {
  ReportPieChart,
  type PieChartSlice,
} from "@/components/reports/ReportPieChart";
import { PageHeader } from "@/components/PageHeader";
import {
  SpreadsheetTable,
  SS_THEAD,
  SS_TH_NUM,
  SS_TH,
  SS_TH_LAST,
  SS_TR,
  SS_TD_NUM,
  SS_TD,
  SS_TD_LAST,
} from "@/components/SpreadsheetTable";

export const dynamic = "force-dynamic";

const CATEGORY_LABELS: Record<string, string> = {
  invoice_payment: "Pelunasan Invoice Client",
  payroll_disbursement: "Pencairan Gaji (Payroll)",
  bpjs_pajak: "Setor BPJS & Pajak",
  operasional_vendor: "Operasional & Vendor",
  sewa_aset: "Sewa Kantor / Aset",
  pelatihan: "Pelatihan & Sertifikasi",
  asuransi: "Premi Asuransi",
  lainnya: "Lainnya",
};

export default async function LaporanPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  const activeTab =
    tab === "aging" || tab === "cashflow" ? tab : "margin";

  const session = await requireSession();
  if (!hasAnyRole(session, ["admin", "owner", "finance"])) {
    redirect("/portal");
  }

  const [clients, invoices, periods, cashTxs] = await Promise.all([
    prisma.client.findMany({
      where: { deletedAt: null },
      orderBy: { name: "asc" },
      select: { id: true, code: true, name: true },
    }),
    prisma.clientInvoice.findMany({
      where: { status: { not: "void" } },
      select: {
        clientId: true,
        subtotal: true,
        totalAmount: true,
        paidAmount: true,
        dueDate: true,
        status: true,
      },
    }),
    prisma.payrollPeriod.findMany({
      include: {
        runs: {
          orderBy: { revisionNo: "desc" },
          take: 1,
          include: {
            slips: {
              select: { grossTotal: true, bpjsCompanyTotal: true },
            },
          },
        },
      },
    }),
    prisma.cashTransaction.findMany({
      select: { txType: true, category: true, amount: true },
    }),
  ]);

  // 1. Margin per Client (DPP Invoice vs Biaya Payroll + BPJS Perusahaan)
  const billedByClient = new Map<string, bigint>();
  const receivableByClient = new Map<string, bigint>();
  let totalBilledDpp = 0n;
  let totalReceivable = 0n;

  // Aging Piutang
  let agingCurrent = 0n;
  let aging1to30 = 0n;
  let aging31to60 = 0n;
  let agingOver60 = 0n;

  for (const inv of invoices) {
    const key = inv.clientId.toString();
    billedByClient.set(key, (billedByClient.get(key) ?? 0n) + inv.subtotal);
    totalBilledDpp += inv.subtotal;

    const rem = inv.totalAmount - inv.paidAmount;
    if (rem > 0n) {
      receivableByClient.set(key, (receivableByClient.get(key) ?? 0n) + rem);
      totalReceivable += rem;
      const d = daysUntil(inv.dueDate);
      if (d === null || d >= 0) {
        agingCurrent += rem;
      } else {
        const overdueDays = Math.abs(d);
        if (overdueDays <= 30) aging1to30 += rem;
        else if (overdueDays <= 60) aging31to60 += rem;
        else agingOver60 += rem;
      }
    }
  }

  const payrollCostByClient = new Map<string, bigint>();
  let totalPayrollCost = 0n;
  for (const p of periods) {
    const latestRun = p.runs[0];
    if (!latestRun) continue;
    let cost = 0n;
    for (const s of latestRun.slips) {
      cost += s.grossTotal + s.bpjsCompanyTotal;
    }
    const key = p.clientId.toString();
    payrollCostByClient.set(key, (payrollCostByClient.get(key) ?? 0n) + cost);
    totalPayrollCost += cost;
  }

  const clientMarginRows = clients
    .map((c) => {
      const key = c.id.toString();
      const billed = billedByClient.get(key) ?? 0n;
      const cost = payrollCostByClient.get(key) ?? 0n;
      const margin = billed - cost;
      const marginPct =
        billed > 0n ? (Number(margin) / Number(billed)) * 100 : null;
      const receivable = receivableByClient.get(key) ?? 0n;
      return {
        id: key,
        code: c.code,
        name: c.name,
        billed,
        cost,
        margin,
        marginPct,
        receivable,
      };
    })
    .filter((r) => r.billed > 0n || r.cost > 0n);

  const totalMargin = totalBilledDpp - totalPayrollCost;
  const totalMarginPct =
    totalBilledDpp > 0n
      ? (Number(totalMargin) / Number(totalBilledDpp)) * 100
      : 0;

  // 2. Arus Kas & Laba Rugi (Cash Basis)
  const cashInByCat = new Map<string, bigint>();
  const cashOutByCat = new Map<string, bigint>();
  let totalCashIn = 0n;
  let totalCashOut = 0n;

  for (const tx of cashTxs) {
    if (tx.txType === "in") {
      cashInByCat.set(tx.category, (cashInByCat.get(tx.category) ?? 0n) + tx.amount);
      totalCashIn += tx.amount;
    } else {
      cashOutByCat.set(tx.category, (cashOutByCat.get(tx.category) ?? 0n) + tx.amount);
      totalCashOut += tx.amount;
    }
  }

  const netCashflow = totalCashIn - totalCashOut;
  const totalOverdue = aging1to30 + aging31to60 + agingOver60;

  // --- Data Pie Chart: Tab Margin ---
  const billingPieSlices: PieChartSlice[] = [...clientMarginRows]
    .filter((r) => r.billed > 0n)
    .sort((a, b) => (b.billed > a.billed ? 1 : b.billed < a.billed ? -1 : 0))
    .map((r) => ({
      id: `bill-${r.id}`,
      label: r.name,
      sublabel: r.code,
      value: Number(r.billed),
      meta: r.marginPct !== null ? `Margin ${r.marginPct.toFixed(1)}%` : undefined,
    }));

  const topBillingClient = billingPieSlices[0];
  const billingInsight =
    topBillingClient && totalBilledDpp > 0n
      ? (() => {
          const share = (topBillingClient.value / Number(totalBilledDpp)) * 100;
          const warning =
            share >= 50
              ? " Konsentrasi tinggi pada 1 client — perhatikan risiko ketergantungan."
              : "";
          return `Kontributor tagihan terbesar: ${topBillingClient.label} (${share.toFixed(1)}% dari total DPP).${warning}`;
        })()
      : undefined;

  const positiveMarginRows = [...clientMarginRows]
    .filter((r) => r.margin > 0n)
    .sort((a, b) => (b.margin > a.margin ? 1 : b.margin < a.margin ? -1 : 0));
  const negativeMarginRows = clientMarginRows.filter((r) => r.margin < 0n);
  const totalPositiveMargin = positiveMarginRows.reduce(
    (acc, r) => acc + r.margin,
    0n
  );

  const marginPieSlices: PieChartSlice[] = positiveMarginRows.map((r) => ({
    id: `margin-${r.id}`,
    label: r.name,
    sublabel: r.code,
    value: Number(r.margin),
    meta: r.marginPct !== null ? `${r.marginPct.toFixed(1)}%` : undefined,
  }));

  const topMarginClient = marginPieSlices[0];
  const marginInsight =
    topMarginClient && totalPositiveMargin > 0n
      ? `Penyumbang margin tertinggi: ${topMarginClient.label} (${(
          (topMarginClient.value / Number(totalPositiveMargin)) *
          100
        ).toFixed(1)}% dari total margin positif). Rata-rata margin keseluruhan ${totalMarginPct.toFixed(1)}%.`
      : undefined;

  const marginNote =
    negativeMarginRows.length > 0
      ? `Catatan: ${negativeMarginRows.length} client bermargin negatif (total defisit ${formatRupiah(
          negativeMarginRows.reduce((acc, r) => acc + r.margin, 0n)
        )}) tidak masuk proporsi pie positif — lihat tabel detail di bawah.`
      : undefined;

  // --- Data Pie Chart: Tab Aging ---
  const agingPieSlices: PieChartSlice[] = [
    {
      id: "aging-current",
      label: "Belum Jatuh Tempo",
      value: Number(agingCurrent),
      color: "#10b981",
      meta: "Lancar",
    },
    {
      id: "aging-1-30",
      label: "Lewat Tempo 1 – 30 Hari",
      value: Number(aging1to30),
      color: "#f59e0b",
      meta: "Follow-up",
    },
    {
      id: "aging-31-60",
      label: "Lewat Tempo 31 – 60 Hari",
      value: Number(aging31to60),
      color: "#f97316",
      meta: "Waspada",
    },
    {
      id: "aging-over-60",
      label: "Lewat Tempo > 60 Hari",
      value: Number(agingOver60),
      color: "#ef4444",
      meta: "Prioritas",
    },
  ];

  const agingInsight =
    totalReceivable > 0n
      ? (() => {
          const overduePct =
            (Number(totalOverdue) / Number(totalReceivable)) * 100;
          const currentPct = 100 - overduePct;
          if (agingOver60 > 0n) {
            return `${currentPct.toFixed(1)}% piutang lancar, ${overduePct.toFixed(1)}% lewat jatuh tempo. Prioritaskan penagihan > 60 hari sebesar ${formatRupiah(agingOver60)}.`;
          }
          if (totalOverdue > 0n) {
            return `${currentPct.toFixed(1)}% piutang lancar dan ${overduePct.toFixed(1)}% lewat jatuh tempo (${formatRupiah(totalOverdue)}).`;
          }
          return "Seluruh piutang (100%) masih dalam status lancar / belum jatuh tempo.";
        })()
      : undefined;

  const receivableByClientSlices: PieChartSlice[] = clients
    .map((c) => {
      const rem = receivableByClient.get(c.id.toString()) ?? 0n;
      return {
        id: `rec-${c.id.toString()}`,
        label: c.name,
        sublabel: c.code,
        value: Number(rem),
      };
    })
    .filter((s) => s.value > 0)
    .sort((a, b) => b.value - a.value);

  const topReceivableClient = receivableByClientSlices[0];
  const receivableClientInsight =
    topReceivableClient && totalReceivable > 0n
      ? `Piutang terbesar berasal dari ${topReceivableClient.label} sebesar ${formatRupiah(
          topReceivableClient.value
        )} (${(
          (topReceivableClient.value / Number(totalReceivable)) *
          100
        ).toFixed(1)}% dari total piutang).`
      : undefined;

  // --- Data Pie Chart: Tab Cashflow ---
  const cashflowRatioSlices: PieChartSlice[] = [
    {
      id: "cash-in",
      label: "Total Pemasukan",
      value: Number(totalCashIn),
      color: "#10b981",
      meta: "Kas Masuk",
    },
    {
      id: "cash-out",
      label: "Total Pengeluaran",
      value: Number(totalCashOut),
      color: "#ef4444",
      meta: "Kas Keluar",
    },
  ];

  const cashflowRatioInsight =
    totalCashIn > 0n || totalCashOut > 0n
      ? (() => {
          const status = netCashflow >= 0n ? "Surplus" : "Defisit";
          const ratioText =
            totalCashIn > 0n
              ? ` Rasio pengeluaran terhadap pemasukan: ${(
                  (Number(totalCashOut) / Number(totalCashIn)) *
                  100
                ).toFixed(1)}%.`
              : "";
          return `Arus kas bersih berstatus ${status} sebesar ${formatRupiah(netCashflow)}.${ratioText}`;
        })()
      : undefined;

  const cashOutPieSlices: PieChartSlice[] = Array.from(cashOutByCat.entries())
    .filter(([, amt]) => amt > 0n)
    .sort((a, b) => (b[1] > a[1] ? 1 : b[1] < a[1] ? -1 : 0))
    .map(([cat, amt]) => ({
      id: `out-${cat}`,
      label: CATEGORY_LABELS[cat] || cat,
      value: Number(amt),
    }));

  const topCashOut = cashOutPieSlices[0];
  const cashOutInsight =
    topCashOut && totalCashOut > 0n
      ? `Pos pengeluaran terbesar adalah ${topCashOut.label} (${(
          (topCashOut.value / Number(totalCashOut)) *
          100
        ).toFixed(1)}% dari total kas keluar).`
      : undefined;

  const pctOf = (part: bigint, whole: bigint): string => {
    if (whole <= 0n) return "0.0%";
    return `${((Number(part) / Number(whole)) * 100).toFixed(1)}%`;
  };

  const tabBreadcrumb =
    activeTab === "aging"
      ? "Beranda / Laporan / Aging Piutang"
      : activeTab === "cashflow"
        ? "Beranda / Laporan / Arus Kas"
        : "Beranda / Laporan / Margin per Client";

  return (
    <AppShell session={session} breadcrumb={tabBreadcrumb}>
      <div className="space-y-6">
        <PageHeader className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-zinc-900">
              {activeTab === "aging"
                ? "Laporan Aging Piutang Client"
                : activeTab === "cashflow"
                  ? "Laporan Ringkasan Arus Kas"
                  : "Laporan Profitabilitas / Margin per Client"}
            </h1>
            <p className="mt-0.5 text-sm text-zinc-500">
              {activeTab === "aging"
                ? "Distribusi sisa tagihan berdasarkan keterlambatan jatuh tempo."
                : activeTab === "cashflow"
                  ? "Rekapitulasi pemasukan dan pengeluaran aktual di modul Kas & Bank."
                  : "Analisis profitabilitas tiap client (Tagihan Invoice vs Biaya Payroll & BPJS Perusahaan). Laporan otomatis dikirim ke email Owner tiap tanggal 1."}
            </p>
          </div>
          {session.roles.includes("admin") && <SendOwnerReportButton />}
        </PageHeader>

        {/* KPI Ringkasan */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-zinc-200 bg-white p-4">
            <div className="flex items-center justify-between text-xs text-zinc-500">
              <span>Pendapatan Tagihan (DPP)</span>
              <BarChart3 className="h-4 w-4 text-zinc-400" />
            </div>
            <div className="mt-2 font-mono text-lg font-semibold text-zinc-900">
              {formatRupiah(totalBilledDpp)}
            </div>
            <div className="mt-1 text-xs text-zinc-500">
              Total invoice aktif sebelum PPN
            </div>
          </div>

          <div className="rounded-xl border border-zinc-200 bg-white p-4">
            <div className="flex items-center justify-between text-xs text-zinc-500">
              <span>Biaya Payroll + BPJS</span>
              <Wallet className="h-4 w-4 text-zinc-400" />
            </div>
            <div className="mt-2 font-mono text-lg font-semibold text-zinc-900">
              {formatRupiah(totalPayrollCost)}
            </div>
            <div className="mt-1 text-xs text-zinc-500">
              Gaji bruto + beban BPJS perusahaan
            </div>
          </div>

          <div className="rounded-xl border border-zinc-900 bg-zinc-900 p-4 text-white">
            <div className="flex items-center justify-between text-xs text-zinc-300">
              <span>Margin Kotor (Billing vs Payroll)</span>
              <TrendingUp className="h-4 w-4 text-emerald-400" />
            </div>
            <div className="mt-2 font-mono text-lg font-semibold">
              {formatRupiah(totalMargin)}
            </div>
            <div className="mt-1 text-xs text-zinc-400">
              Margin rata-rata: {totalMarginPct.toFixed(1)}%
            </div>
          </div>

          <div className="rounded-xl border border-zinc-200 bg-white p-4">
            <div className="flex items-center justify-between text-xs text-zinc-500">
              <span>Total Piutang Client</span>
              <Clock className="h-4 w-4 text-amber-500" />
            </div>
            <div className="mt-2 font-mono text-lg font-semibold text-zinc-900">
              {formatRupiah(totalReceivable)}
            </div>
            <div className="mt-1 text-xs text-zinc-500">
              Lewat tempo: {formatRupiah(aging1to30 + aging31to60 + agingOver60)}
            </div>
          </div>
        </div>

        {/* Margin per Client */}
        {activeTab === "margin" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              <ReportPieChart
                title="Distribusi Tagihan (DPP) per Client"
                subtitle="Proporsi pendapatan tagihan sebelum PPN berdasarkan client."
                totalLabel="Total DPP"
                slices={billingPieSlices}
                insight={billingInsight}
                emptyText="Belum ada tagihan invoice aktif."
              />
              <ReportPieChart
                title="Kontribusi Margin Kotor per Client"
                subtitle="Sebaran profit kotor (Tagihan DPP dikurangi Biaya Payroll & BPJS)."
                totalLabel="Margin Positif"
                slices={marginPieSlices}
                insight={marginInsight}
                note={marginNote}
                emptyText="Belum ada client dengan margin positif."
              />
            </div>

            <div className="overflow-hidden rounded-xl border border-zinc-300 bg-white shadow-2xs">
              <div className="border-b border-zinc-200 px-5 py-4">
                <h2 className="text-sm font-semibold text-zinc-900">
                  Profitabilitas / Margin per Client
                </h2>
                <p className="text-xs text-zinc-500">
                  Perbandingan total tagihan invoice (DPP) terhadap total biaya gaji
                  &amp; BPJS porsi perusahaan per client.
                </p>
              </div>
              {clientMarginRows.length === 0 ? (
                <div className="px-6 py-10 text-center text-xs text-zinc-500">
                  Belum ada data payroll atau invoice untuk dianalisis.
                </div>
              ) : (
                <SpreadsheetTable rowCount={clientMarginRows.length}>
                  <thead className={SS_THEAD}>
                    <tr>
                      <th className={SS_TH_NUM}>#</th>
                      <th className={SS_TH}>Kode</th>
                      <th className={SS_TH}>Client</th>
                      <th className={`${SS_TH} text-right`}>Tagihan (DPP)</th>
                      <th className={`${SS_TH} text-right`}>Biaya Payroll + BPJS</th>
                      <th className={`${SS_TH} text-right`}>Margin Kotor</th>
                      <th className={`${SS_TH} text-right`}>Margin %</th>
                      <th className={`${SS_TH_LAST} text-right`}>Sisa Piutang</th>
                    </tr>
                  </thead>
                  <tbody>
                    {clientMarginRows.map((r, idx) => (
                      <tr key={r.id} className={SS_TR}>
                        <td className={SS_TD_NUM}>{idx + 1}</td>
                        <td className={`${SS_TD} font-mono font-semibold text-zinc-700`}>
                          {r.code}
                        </td>
                        <td className={`${SS_TD} font-medium text-zinc-900`}>
                          {r.name}
                        </td>
                        <td className={`${SS_TD} text-right font-mono text-zinc-800`}>
                          {formatRupiah(r.billed)}
                        </td>
                        <td className={`${SS_TD} text-right font-mono text-zinc-700`}>
                          {formatRupiah(r.cost)}
                        </td>
                        <td
                          className={`${SS_TD} text-right font-mono font-semibold ${
                            r.margin >= 0n ? "text-emerald-700" : "text-red-600"
                          }`}
                        >
                          {formatRupiah(r.margin)}
                        </td>
                        <td className={`${SS_TD} text-right font-mono`}>
                          {r.marginPct !== null ? (
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                                r.marginPct >= 8
                                  ? "bg-emerald-50 text-emerald-700"
                                  : r.marginPct >= 0
                                  ? "bg-amber-50 text-amber-700"
                                  : "bg-red-50 text-red-700"
                              }`}
                            >
                              {r.marginPct.toFixed(1)}%
                            </span>
                          ) : (
                            "-"
                          )}
                        </td>
                        <td className={`${SS_TD_LAST} text-right font-mono text-zinc-700`}>
                          {formatRupiah(r.receivable)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </SpreadsheetTable>
              )}
            </div>
          </div>
        )}

        {/* Aging Piutang */}
        {activeTab === "aging" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              <ReportPieChart
                title="Distribusi Umur Piutang"
                subtitle="Proporsi piutang lancar vs lewat jatuh tempo."
                totalLabel="Total Piutang"
                slices={agingPieSlices}
                insight={agingInsight}
                emptyText="Tidak ada sisa piutang client saat ini."
              />
              <ReportPieChart
                title="Sebaran Piutang per Client"
                subtitle="Client dengan sisa tagihan belum lunas terbesar."
                totalLabel="Total Piutang"
                slices={receivableByClientSlices}
                insight={receivableClientInsight}
                emptyText="Seluruh tagihan client sudah lunas."
              />
            </div>

            <div className="rounded-xl border border-zinc-200 bg-white p-5">
              <h2 className="text-sm font-semibold text-zinc-900">
                Rincian Aging Piutang Client
              </h2>
              <p className="mt-0.5 text-xs text-zinc-500">
                Distribusi sisa tagihan berdasarkan keterlambatan jatuh tempo.
              </p>
              <div className="mt-4 space-y-2.5 text-xs">
                <div className="flex items-center justify-between rounded-lg bg-emerald-50/70 px-3.5 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                    <span className="text-emerald-950">Belum Jatuh Tempo</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="rounded-full bg-white px-2 py-0.5 font-mono text-[11px] text-emerald-700">
                      {pctOf(agingCurrent, totalReceivable)}
                    </span>
                    <span className="font-mono font-semibold text-emerald-950">
                      {formatRupiah(agingCurrent)}
                    </span>
                  </div>
                </div>
                <div className="flex items-center justify-between rounded-lg bg-amber-50 px-3.5 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                    <span className="text-amber-900">Lewat Tempo 1 – 30 Hari</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="rounded-full bg-white px-2 py-0.5 font-mono text-[11px] text-amber-800">
                      {pctOf(aging1to30, totalReceivable)}
                    </span>
                    <span className="font-mono font-semibold text-amber-900">
                      {formatRupiah(aging1to30)}
                    </span>
                  </div>
                </div>
                <div className="flex items-center justify-between rounded-lg bg-orange-50 px-3.5 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-orange-500" />
                    <span className="text-orange-900">Lewat Tempo 31 – 60 Hari</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="rounded-full bg-white px-2 py-0.5 font-mono text-[11px] text-orange-800">
                      {pctOf(aging31to60, totalReceivable)}
                    </span>
                    <span className="font-mono font-semibold text-orange-900">
                      {formatRupiah(aging31to60)}
                    </span>
                  </div>
                </div>
                <div className="flex items-center justify-between rounded-lg bg-red-50 px-3.5 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-red-500" />
                    <span className="text-red-900">Lewat Tempo &gt; 60 Hari</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="rounded-full bg-white px-2 py-0.5 font-mono text-[11px] text-red-700">
                      {pctOf(agingOver60, totalReceivable)}
                    </span>
                    <span className="font-mono font-semibold text-red-900">
                      {formatRupiah(agingOver60)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Ringkasan Arus Kas */}
        {activeTab === "cashflow" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              <ReportPieChart
                title="Perbandingan Pemasukan vs Pengeluaran"
                subtitle="Proporsi total arus kas masuk dan keluar aktual."
                totalLabel="Volume Kas"
                slices={cashflowRatioSlices}
                insight={cashflowRatioInsight}
                emptyText="Belum ada transaksi kas tercatat."
              />
              <ReportPieChart
                title="Komposisi Pengeluaran per Kategori"
                subtitle="Alokasi kas keluar terbesar pada modul Kas & Bank."
                totalLabel="Kas Keluar"
                slices={cashOutPieSlices}
                insight={cashOutInsight}
                emptyText="Belum ada pengeluaran kas tercatat."
              />
            </div>

            <div className="rounded-xl border border-zinc-200 bg-white p-5">
              <h2 className="text-sm font-semibold text-zinc-900">
                Rincian Arus Kas (Kas &amp; Bank)
              </h2>
              <p className="mt-0.5 text-xs text-zinc-500">
                Rekapitulasi pemasukan dan pengeluaran aktual di modul Kas &amp;
                Bank.
              </p>
              <div className="mt-4 space-y-2 text-xs">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
                  Pemasukan ({formatRupiah(totalCashIn)})
                </div>
                {cashInByCat.size === 0 ? (
                  <div className="text-zinc-400">Belum ada pemasukan tercatat.</div>
                ) : (
                  Array.from(cashInByCat.entries()).map(([cat, amt]) => (
                    <div key={cat} className="flex items-center justify-between text-zinc-700">
                      <span>{CATEGORY_LABELS[cat] || cat}</span>
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-[11px] text-zinc-400">
                          {pctOf(amt, totalCashIn)}
                        </span>
                        <span className="font-mono font-medium text-emerald-700">
                          +{formatRupiah(amt)}
                        </span>
                      </div>
                    </div>
                  ))
                )}

                <div className="pt-2 text-[11px] font-semibold uppercase tracking-wider text-red-700">
                  Pengeluaran ({formatRupiah(totalCashOut)})
                </div>
                {cashOutByCat.size === 0 ? (
                  <div className="text-zinc-400">Belum ada pengeluaran tercatat.</div>
                ) : (
                  Array.from(cashOutByCat.entries()).map(([cat, amt]) => (
                    <div key={cat} className="flex items-center justify-between text-zinc-700">
                      <span>{CATEGORY_LABELS[cat] || cat}</span>
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-[11px] text-zinc-400">
                          {pctOf(amt, totalCashOut)}
                        </span>
                        <span className="font-mono font-medium text-red-600">
                          -{formatRupiah(amt)}
                        </span>
                      </div>
                    </div>
                  ))
                )}

                <div className="mt-3 flex justify-between border-t border-zinc-200 pt-2.5 text-sm font-bold text-zinc-900">
                  <span>Arus Kas Bersih</span>
                  <span
                    className={`font-mono ${
                      netCashflow >= 0n ? "text-emerald-700" : "text-red-600"
                    }`}
                  >
                    {formatRupiah(netCashflow)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}

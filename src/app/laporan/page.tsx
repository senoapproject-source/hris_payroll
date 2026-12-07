import { redirect } from "next/navigation";
import { TrendingUp, Wallet, Clock, BarChart3 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { requireSession, hasAnyRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { daysUntil, formatRupiah } from "@/lib/format";
import { SendOwnerReportButton } from "@/components/reports/SendOwnerReportButton";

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

export default async function LaporanPage() {
  const session = await requireSession();
  if (!hasAnyRole(session, ["admin", "owner", "hr", "finance", "manajer"])) {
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

  return (
    <AppShell session={session} breadcrumb="Beranda / Laporan">
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-zinc-900">
              Laporan Keuangan &amp; Margin per Client
            </h1>
            <p className="mt-0.5 text-sm text-zinc-500">
              Analisis profitabilitas tiap client (Tagihan Invoice vs Biaya
              Payroll &amp; BPJS Perusahaan), aging piutang, dan arus kas.
              Laporan otomatis dikirim ke email Owner tiap tanggal 1.
            </p>
          </div>
          {session.roles.includes("admin") && <SendOwnerReportButton />}
        </div>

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
        <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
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
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-200 bg-zinc-50 font-semibold text-zinc-600">
                  <tr>
                    <th className="px-5 py-3">Client</th>
                    <th className="px-4 py-3 text-right">Tagihan (DPP)</th>
                    <th className="px-4 py-3 text-right">Biaya Payroll + BPJS</th>
                    <th className="px-4 py-3 text-right">Margin Kotor</th>
                    <th className="px-4 py-3 text-right">Margin %</th>
                    <th className="px-5 py-3 text-right">Sisa Piutang</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {clientMarginRows.map((r) => (
                    <tr key={r.id} className="hover:bg-zinc-50/70">
                      <td className="px-5 py-3">
                        <div className="font-medium text-zinc-900">{r.name}</div>
                        <div className="font-mono text-[11px] text-zinc-500">
                          {r.code}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-zinc-800">
                        {formatRupiah(r.billed)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-zinc-700">
                        {formatRupiah(r.cost)}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-mono font-semibold ${
                          r.margin >= 0n ? "text-emerald-700" : "text-red-600"
                        }`}
                      >
                        {formatRupiah(r.margin)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono">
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
                      <td className="px-5 py-3 text-right font-mono text-zinc-700">
                        {formatRupiah(r.receivable)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Aging Piutang + Ringkasan Arus Kas */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-xl border border-zinc-200 bg-white p-5">
            <h2 className="text-sm font-semibold text-zinc-900">
              Aging Piutang Client
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500">
              Distribusi sisa tagihan berdasarkan keterlambatan jatuh tempo.
            </p>
            <div className="mt-4 space-y-2.5 text-xs">
              <div className="flex justify-between rounded-lg bg-zinc-50 px-3.5 py-2.5">
                <span className="text-zinc-700">Belum Jatuh Tempo</span>
                <span className="font-mono font-semibold text-zinc-900">
                  {formatRupiah(agingCurrent)}
                </span>
              </div>
              <div className="flex justify-between rounded-lg bg-amber-50 px-3.5 py-2.5">
                <span className="text-amber-900">Lewat Tempo 1 – 30 Hari</span>
                <span className="font-mono font-semibold text-amber-900">
                  {formatRupiah(aging1to30)}
                </span>
              </div>
              <div className="flex justify-between rounded-lg bg-orange-50 px-3.5 py-2.5">
                <span className="text-orange-900">Lewat Tempo 31 – 60 Hari</span>
                <span className="font-mono font-semibold text-orange-900">
                  {formatRupiah(aging31to60)}
                </span>
              </div>
              <div className="flex justify-between rounded-lg bg-red-50 px-3.5 py-2.5">
                <span className="text-red-900">Lewat Tempo &gt; 60 Hari</span>
                <span className="font-mono font-semibold text-red-900">
                  {formatRupiah(agingOver60)}
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-zinc-200 bg-white p-5">
            <h2 className="text-sm font-semibold text-zinc-900">
              Ringkasan Arus Kas (Kas &amp; Bank)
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
                  <div key={cat} className="flex justify-between text-zinc-700">
                    <span>{CATEGORY_LABELS[cat] || cat}</span>
                    <span className="font-mono font-medium text-emerald-700">
                      +{formatRupiah(amt)}
                    </span>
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
                  <div key={cat} className="flex justify-between text-zinc-700">
                    <span>{CATEGORY_LABELS[cat] || cat}</span>
                    <span className="font-mono font-medium text-red-600">
                      -{formatRupiah(amt)}
                    </span>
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
      </div>
    </AppShell>
  );
}

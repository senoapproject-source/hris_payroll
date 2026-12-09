"use client";

import { useState, useMemo, useEffect, FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  BookOpen,
  FileSpreadsheet,
  Plus,
  Scale,
  Trash2,
  X,
} from "lucide-react";
import { formatDateID, formatRupiah } from "@/lib/format";
import { onlyDigits } from "@/lib/input-format";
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

export interface CoaAccountRow {
  id: string;
  code: string;
  name: string;
  accountType: string;
  normalBalance: string;
  accurateCode: string | null;
  totalDebit: string;
  totalCredit: string;
  netBalance: string;
}

export interface JournalEntryRow {
  id: string;
  entryNo: string;
  entryDate: string;
  description: string;
  sourceType: string;
  status: string;
  creatorName: string;
  lines: {
    id: string;
    accountCode: string;
    accountName: string;
    debit: string;
    credit: string;
    memo: string | null;
  }[];
}

const SOURCE_LABELS: Record<string, string> = {
  payroll_lock: "Kunci Payroll",
  payroll_disbursement: "Pencairan Gaji",
  invoice_sent: "Terbit Invoice",
  invoice_payment: "Pelunasan Invoice",
  invoice_sent_reversal: "Void Invoice",
  invoice_payment_reversal: "Void Bayar Invoice",
  loan_disbursement: "Pencairan Kasbon",
  tax_remittance: "Setor Pajak / BPJS",
  cash_tx: "Kas & Bank",
  cash_tx_reversal: "Reversal Kas/Bank",
  manual: "Jurnal Manual",
};

const TYPE_LABELS: Record<string, string> = {
  asset: "Aset / Harta",
  liability: "Kewajiban / Utang",
  equity: "Modal / Ekuitas",
  revenue: "Pendapatan",
  expense: "Beban Pokok & Operasional",
};

export function AccountingManager({
  accounts,
  journals,
  defaultFrom,
  defaultTo,
  canCreateManual,
}: {
  accounts: CoaAccountRow[];
  journals: JournalEntryRow[];
  defaultFrom: string;
  defaultTo: string;
  canCreateManual: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlTab = searchParams.get("tab");
  const [tab, setTab] = useState<"journal" | "tb" | "pnl" | "coa">(
    urlTab === "tb" || urlTab === "pnl" || urlTab === "coa" ? urlTab : "journal"
  );

  useEffect(() => {
    setTab(
      urlTab === "tb" || urlTab === "pnl" || urlTab === "coa" ? urlTab : "journal"
    );
  }, [urlTab]);
  const [fromDate, setFromDate] = useState(defaultFrom);
  const [toDate, setToDate] = useState(defaultTo);

  // Modal Jurnal Manual
  const [modalOpen, setModalOpen] = useState(false);
  const [entryDate, setEntryDate] = useState(defaultTo);
  const [description, setDescription] = useState("");
  const [draftLines, setDraftLines] = useState([
    { accountCode: accounts[0]?.code || "1101", debit: "", credit: "", memo: "" },
    { accountCode: accounts[1]?.code || "3101", debit: "", credit: "", memo: "" },
  ]);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const summary = useMemo(() => {
    let totalDebit = 0n;
    let totalCredit = 0n;
    let totalAssets = 0n;
    let totalLiabilities = 0n;
    let totalEquity = 0n;
    let totalRevenue = 0n;
    let totalExpense = 0n;

    for (const acc of accounts) {
      const d = BigInt(acc.totalDebit);
      const c = BigInt(acc.totalCredit);
      const net = BigInt(acc.netBalance);
      totalDebit += d;
      totalCredit += c;
      if (acc.accountType === "asset") totalAssets += net;
      else if (acc.accountType === "liability") totalLiabilities += net;
      else if (acc.accountType === "equity") totalEquity += net;
      else if (acc.accountType === "revenue") totalRevenue += net;
      else if (acc.accountType === "expense") totalExpense += net;
    }

    const netIncome = totalRevenue - totalExpense;
    return {
      totalDebit,
      totalCredit,
      totalAssets,
      totalLiabilities,
      totalEquity,
      totalRevenue,
      totalExpense,
      netIncome,
    };
  }, [accounts]);

  const draftTotals = useMemo(() => {
    let d = 0n;
    let c = 0n;
    for (const l of draftLines) {
      d += BigInt(l.debit || "0");
      c += BigInt(l.credit || "0");
    }
    return { debit: d, credit: c, balanced: d > 0n && d === c };
  }, [draftLines]);

  async function submitManualJournal(e: FormEvent) {
    e.preventDefault();
    setErr(null);
    if (!draftTotals.balanced) {
      setErr("Total Debit dan Kredit harus sama besar dan lebih dari Rp 0.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/accounting/journals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entryDate,
          description,
          lines: draftLines.map((l) => ({
            accountCode: l.accountCode,
            debit: l.debit || "0",
            credit: l.credit || "0",
            memo: l.memo,
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErr(json.error || "Gagal menyimpan jurnal.");
      } else {
        setModalOpen(false);
        setDescription("");
        setDraftLines([
          { accountCode: accounts[0]?.code || "1101", debit: "", credit: "", memo: "" },
          { accountCode: accounts[1]?.code || "3101", debit: "", credit: "", memo: "" },
        ]);
        router.refresh();
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-bold text-zinc-900">
            {tab === "tb"
              ? "Neraca Saldo (Trial Balance)"
              : tab === "pnl"
                ? "Laporan Laba Rugi (P&L)"
                : tab === "coa"
                  ? "Daftar Akun (Chart of Accounts)"
                  : "Jurnal Umum (Double-Entry GL)"}
          </h1>
          <p className="mt-0.5 text-sm text-zinc-500">
            Jurnal otomatis dari Payroll, Invoice, Kasbon, Pajak/BPJS &amp; Kas/Bank, lengkap dengan Neraca Saldo, Laba Rugi, dan Ekspor Accurate Online.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canCreateManual && (
            <button
              type="button"
              onClick={() => {
                setErr(null);
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
            >
              <Plus className="h-3.5 w-3.5" />
              Jurnal Manual
            </button>
          )}
        </div>
      </PageHeader>

      {/* Ringkasan Keuangan */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-zinc-200 bg-white p-4">
          <div className="text-xs font-medium text-zinc-500">Total Pendapatan</div>
          <div className="mt-1 font-mono text-lg font-bold text-emerald-700">
            {formatRupiah(summary.totalRevenue)}
          </div>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-4">
          <div className="text-xs font-medium text-zinc-500">Total Beban (HPP &amp; Ops)</div>
          <div className="mt-1 font-mono text-lg font-bold text-red-700">
            {formatRupiah(summary.totalExpense)}
          </div>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-4">
          <div className="text-xs font-medium text-zinc-500">Laba / (Rugi) Bersih</div>
          <div
            className={`mt-1 font-mono text-lg font-bold ${
              summary.netIncome >= 0n ? "text-zinc-900" : "text-red-700"
            }`}
          >
            {formatRupiah(summary.netIncome)}
          </div>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
            <span>Keseimbangan Neraca Saldo</span>
            <Scale className="h-3.5 w-3.5 text-emerald-600" />
          </div>
          <div className="mt-1 font-mono text-lg font-bold text-zinc-900">
            {summary.totalDebit === summary.totalCredit ? "SEIMBANG" : "SELISIH"}
          </div>
          <div className="text-[11px] text-zinc-400">
            D/K: {formatRupiah(summary.totalDebit)}
          </div>
        </div>
      </div>

      {/* Panel Ekspor Accurate Online */}
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border border-zinc-200 bg-white p-4">
        <div className="flex flex-wrap items-end gap-3 text-xs">
          <div>
            <label className="mb-1 block font-medium text-zinc-600">
              Dari Tanggal
            </label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="rounded-lg border border-zinc-200 px-3 py-1.5"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium text-zinc-600">
              Sampai Tanggal
            </label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="rounded-lg border border-zinc-200 px-3 py-1.5"
            />
          </div>
        </div>
        <a
          href={`/api/accounting/accurate-export?from=${fromDate}&to=${toDate}`}
          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
        >
          <FileSpreadsheet className="h-4 w-4" />
          Ekspor Jurnal ke Accurate Online (.xlsx)
        </a>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-zinc-200 pb-2">
        {[
          { key: "journal", label: `Jurnal Umum (${journals.length})` },
          { key: "tb", label: "Neraca Saldo (Trial Balance)" },
          { key: "pnl", label: "Laba Rugi & Neraca" },
          { key: "coa", label: `Daftar Akun COA (${accounts.length})` },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key as typeof tab)}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
              tab === t.key
                ? "bg-zinc-900 text-white"
                : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Jurnal Umum */}
      {tab === "journal" && (
        <div className="space-y-3">
          {journals.length === 0 ? (
            <div className="rounded-xl border border-zinc-200 bg-white py-12 text-center text-xs text-zinc-400">
              <BookOpen className="mx-auto mb-2 h-6 w-6 text-zinc-300" />
              Belum ada jurnal tercatat. Jurnal akan terbentuk otomatis saat Anda mengunci Payroll, menerbitkan/melunasi Invoice, mencairkan Kasbon, atau mencatat Kas/Bank.
            </div>
          ) : (
            journals.map((j) => (
              <div
                key={j.id}
                className="overflow-hidden rounded-xl border border-zinc-200 bg-white"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 bg-zinc-50 px-4 py-2.5 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-zinc-900">
                      {j.entryNo}
                    </span>
                    <span className="text-zinc-500">• {formatDateID(j.entryDate)}</span>
                    <span className="rounded bg-zinc-200/70 px-2 py-0.5 text-[10px] font-semibold text-zinc-700">
                      {SOURCE_LABELS[j.sourceType] || j.sourceType}
                    </span>
                    {j.status === "reversed" && (
                      <span className="rounded bg-red-100 px-2 py-0.5 text-[10px] font-semibold text-red-700">
                        Dibalik (Reversed)
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    Oleh: {j.creatorName}
                  </div>
                </div>
                <div className="px-4 py-2 text-xs font-medium text-zinc-800">
                  {j.description}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-t border-zinc-100 text-[11px] text-zinc-400">
                      <tr>
                        <th className="px-4 py-1.5">Akun</th>
                        <th className="px-4 py-1.5">Memo</th>
                        <th className="px-4 py-1.5 text-right">Debit</th>
                        <th className="px-4 py-1.5 text-right">Kredit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-50">
                      {j.lines.map((l) => (
                        <tr key={l.id}>
                          <td className="px-4 py-2 font-medium text-zinc-900">
                            <span className="mr-1.5 font-mono text-zinc-500">
                              {l.accountCode}
                            </span>
                            {l.accountName}
                          </td>
                          <td className="px-4 py-2 text-zinc-500">{l.memo || "-"}</td>
                          <td className="px-4 py-2 text-right font-mono text-zinc-800">
                            {BigInt(l.debit) > 0n ? formatRupiah(l.debit) : "-"}
                          </td>
                          <td className="px-4 py-2 text-right font-mono text-zinc-800">
                            {BigInt(l.credit) > 0n ? formatRupiah(l.credit) : "-"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Tab 2: Trial Balance */}
      {tab === "tb" && (
        <SpreadsheetTable rowCount={accounts.length}>
          <thead className={SS_THEAD}>
            <tr>
              <th className={SS_TH_NUM}>#</th>
              <th className={SS_TH}>Kode</th>
              <th className={SS_TH}>Nama Akun</th>
              <th className={SS_TH}>Kelompok</th>
              <th className={`${SS_TH} text-right`}>Mutasi Debit</th>
              <th className={`${SS_TH} text-right`}>Mutasi Kredit</th>
              <th className={`${SS_TH_LAST} text-right`}>Saldo Akhir</th>
            </tr>
          </thead>
          <tbody>
            {accounts.map((a, idx) => (
              <tr key={a.id} className={SS_TR}>
                <td className={SS_TD_NUM}>{idx + 1}</td>
                <td className={`${SS_TD} font-mono font-semibold text-zinc-900`}>
                  {a.code}
                </td>
                <td className={`${SS_TD} text-zinc-900`}>{a.name}</td>
                <td className={`${SS_TD} text-zinc-500`}>
                  {TYPE_LABELS[a.accountType] || a.accountType}
                </td>
                <td className={`${SS_TD} text-right font-mono text-zinc-800`}>
                  {formatRupiah(a.totalDebit)}
                </td>
                <td className={`${SS_TD} text-right font-mono text-zinc-800`}>
                  {formatRupiah(a.totalCredit)}
                </td>
                <td className={`${SS_TD_LAST} text-right font-mono font-bold text-zinc-900`}>
                  {formatRupiah(a.netBalance)}
                </td>
              </tr>
            ))}
            <tr className="bg-zinc-900 font-bold text-white">
              <td colSpan={4} className="px-4 py-2.5">
                TOTAL NERACA SALDO
              </td>
              <td className="px-3 py-2.5 text-right font-mono">
                {formatRupiah(summary.totalDebit)}
              </td>
              <td className="px-3 py-2.5 text-right font-mono">
                {formatRupiah(summary.totalCredit)}
              </td>
              <td className="px-3 py-2.5 text-right font-mono">
                {summary.totalDebit === summary.totalCredit
                  ? "BALANCE"
                  : "UNBALANCED"}
              </td>
            </tr>
          </tbody>
        </SpreadsheetTable>
      )}

      {/* Tab 3: Laba Rugi & Neraca */}
      {tab === "pnl" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Laba Rugi */}
          <div className="rounded-xl border border-zinc-200 bg-white p-5">
            <h2 className="text-sm font-bold text-zinc-900">
              Laporan Laba Rugi (Income Statement)
            </h2>
            <div className="mt-3 space-y-2 text-xs">
              <div className="font-semibold uppercase text-zinc-400">Pendapatan</div>
              {accounts
                .filter((a) => a.accountType === "revenue")
                .map((a) => (
                  <div key={a.id} className="flex justify-between py-1">
                    <span>
                      {a.code} — {a.name}
                    </span>
                    <span className="font-mono font-medium">
                      {formatRupiah(a.netBalance)}
                    </span>
                  </div>
                ))}
              <div className="flex justify-between border-t border-zinc-200 pt-1.5 font-bold text-emerald-700">
                <span>Total Pendapatan</span>
                <span className="font-mono">{formatRupiah(summary.totalRevenue)}</span>
              </div>

              <div className="pt-3 font-semibold uppercase text-zinc-400">
                Beban Pokok &amp; Operasional
              </div>
              {accounts
                .filter((a) => a.accountType === "expense")
                .map((a) => (
                  <div key={a.id} className="flex justify-between py-1">
                    <span>
                      {a.code} — {a.name}
                    </span>
                    <span className="font-mono font-medium">
                      {formatRupiah(a.netBalance)}
                    </span>
                  </div>
                ))}
              <div className="flex justify-between border-t border-zinc-200 pt-1.5 font-bold text-red-700">
                <span>Total Beban</span>
                <span className="font-mono">{formatRupiah(summary.totalExpense)}</span>
              </div>

              <div className="mt-3 flex justify-between rounded-lg bg-zinc-900 px-3 py-2.5 text-sm font-bold text-white">
                <span>Laba / (Rugi) Bersih Berjalan</span>
                <span className="font-mono">{formatRupiah(summary.netIncome)}</span>
              </div>
            </div>
          </div>

          {/* Neraca */}
          <div className="rounded-xl border border-zinc-200 bg-white p-5">
            <h2 className="text-sm font-bold text-zinc-900">
              Laporan Posisi Keuangan (Neraca)
            </h2>
            <div className="mt-3 space-y-2 text-xs">
              <div className="font-semibold uppercase text-zinc-400">Aset</div>
              {accounts
                .filter((a) => a.accountType === "asset")
                .map((a) => (
                  <div key={a.id} className="flex justify-between py-1">
                    <span>
                      {a.code} — {a.name}
                    </span>
                    <span className="font-mono font-medium">
                      {formatRupiah(a.netBalance)}
                    </span>
                  </div>
                ))}
              <div className="flex justify-between border-t border-zinc-200 pt-1.5 font-bold text-zinc-900">
                <span>Total Aset</span>
                <span className="font-mono">{formatRupiah(summary.totalAssets)}</span>
              </div>

              <div className="pt-3 font-semibold uppercase text-zinc-400">
                Kewajiban (Utang Gaji, Pajak, BPJS &amp; Vendor)
              </div>
              {accounts
                .filter((a) => a.accountType === "liability")
                .map((a) => (
                  <div key={a.id} className="flex justify-between py-1">
                    <span>
                      {a.code} — {a.name}
                    </span>
                    <span className="font-mono font-medium">
                      {formatRupiah(a.netBalance)}
                    </span>
                  </div>
                ))}

              <div className="pt-3 font-semibold uppercase text-zinc-400">
                Ekuitas &amp; Laba Berjalan
              </div>
              {accounts
                .filter((a) => a.accountType === "equity")
                .map((a) => (
                  <div key={a.id} className="flex justify-between py-1">
                    <span>
                      {a.code} — {a.name}
                    </span>
                    <span className="font-mono font-medium">
                      {formatRupiah(a.netBalance)}
                    </span>
                  </div>
                ))}
              <div className="flex justify-between py-1">
                <span>Laba / (Rugi) Tahun Berjalan</span>
                <span className="font-mono font-medium">
                  {formatRupiah(summary.netIncome)}
                </span>
              </div>

              <div className="mt-3 flex justify-between rounded-lg bg-zinc-900 px-3 py-2.5 text-sm font-bold text-white">
                <span>Total Kewajiban + Ekuitas</span>
                <span className="font-mono">
                  {formatRupiah(
                    summary.totalLiabilities + summary.totalEquity + summary.netIncome
                  )}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Daftar Akun COA */}
      {tab === "coa" && (
        <SpreadsheetTable rowCount={accounts.length}>
          <thead className={SS_THEAD}>
            <tr>
              <th className={SS_TH_NUM}>#</th>
              <th className={SS_TH}>Kode Internal</th>
              <th className={SS_TH}>Kode Accurate Online</th>
              <th className={SS_TH}>Nama Akun</th>
              <th className={SS_TH}>Tipe</th>
              <th className={SS_TH_LAST}>Saldo Normal</th>
            </tr>
          </thead>
          <tbody>
            {accounts.map((a, idx) => (
              <tr key={a.id} className={SS_TR}>
                <td className={SS_TD_NUM}>{idx + 1}</td>
                <td className={`${SS_TD} font-mono font-bold text-zinc-900`}>
                  {a.code}
                </td>
                <td className={`${SS_TD} font-mono text-emerald-700`}>
                  {a.accurateCode || a.code}
                </td>
                <td className={`${SS_TD} font-medium text-zinc-900`}>
                  {a.name}
                </td>
                <td className={`${SS_TD} text-zinc-600`}>
                  {TYPE_LABELS[a.accountType] || a.accountType}
                </td>
                <td className={`${SS_TD_LAST} uppercase text-zinc-500`}>
                  {a.normalBalance}
                </td>
              </tr>
            ))}
          </tbody>
        </SpreadsheetTable>
      )}

      {/* Modal Jurnal Manual */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
              <h3 className="text-sm font-bold text-zinc-900">
                Buat Jurnal Umum Manual (Penyesuaian / Modal Awal)
              </h3>
              <button type="button" onClick={() => setModalOpen(false)}>
                <X className="h-4 w-4 text-zinc-400" />
              </button>
            </div>

            <form onSubmit={submitManualJournal} className="mt-4 space-y-3 text-xs">
              {err && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-700">
                  {err}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block font-medium text-zinc-700">
                    Tanggal Jurnal *
                  </label>
                  <input
                    type="date"
                    required
                    value={entryDate}
                    onChange={(e) => setEntryDate(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block font-medium text-zinc-700">
                    Keterangan Jurnal *
                  </label>
                  <input
                    type="text"
                    required
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Mis. Setoran modal awal perusahaan / Penyesuaian akhir bulan"
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2"
                  />
                </div>
              </div>

              <div className="space-y-2 rounded-xl border border-zinc-200 bg-zinc-50 p-3">
                {draftLines.map((line, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-1 gap-2 sm:grid-cols-12 sm:items-center"
                  >
                    <select
                      value={line.accountCode}
                      onChange={(e) => {
                        const copy = [...draftLines];
                        copy[idx] = { ...line, accountCode: e.target.value };
                        setDraftLines(copy);
                      }}
                      className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 sm:col-span-5"
                    >
                      {accounts.map((a) => (
                        <option key={a.code} value={a.code}>
                          {a.code} — {a.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      placeholder="Debit (Rp)"
                      value={line.debit}
                      onChange={(e) => {
                        const copy = [...draftLines];
                        copy[idx] = {
                          ...line,
                          debit: onlyDigits(e.target.value),
                          credit: "",
                        };
                        setDraftLines(copy);
                      }}
                      className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 font-mono sm:col-span-3"
                    />
                    <input
                      type="text"
                      placeholder="Kredit (Rp)"
                      value={line.credit}
                      onChange={(e) => {
                        const copy = [...draftLines];
                        copy[idx] = {
                          ...line,
                          credit: onlyDigits(e.target.value),
                          debit: "",
                        };
                        setDraftLines(copy);
                      }}
                      className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 font-mono sm:col-span-3"
                    />
                    <div className="text-right sm:col-span-1">
                      {draftLines.length > 2 && (
                        <button
                          type="button"
                          onClick={() =>
                            setDraftLines(draftLines.filter((_, i) => i !== idx))
                          }
                          className="rounded p-1 text-zinc-400 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() =>
                      setDraftLines([
                        ...draftLines,
                        {
                          accountCode: accounts[0]?.code || "1101",
                          debit: "",
                          credit: "",
                          memo: "",
                        },
                      ])
                    }
                    className="text-xs font-semibold text-zinc-700 hover:underline"
                  >
                    + Tambah Baris Akun
                  </button>
                  <div className="font-mono text-xs">
                    Debit: <strong>{formatRupiah(draftTotals.debit)}</strong> • Kredit:{" "}
                    <strong>{formatRupiah(draftTotals.credit)}</strong>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-zinc-200 px-3.5 py-2 font-medium text-zinc-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving || !draftTotals.balanced}
                  className="rounded-lg bg-zinc-900 px-4 py-2 font-semibold text-white disabled:opacity-50"
                >
                  {saving ? "Menyimpan..." : "Posting Jurnal Umum"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

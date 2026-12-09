"use client";

import { useState, useMemo, FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  Landmark,
  Plus,
  ArrowDownLeft,
  ArrowUpRight,
  RotateCcw,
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

export interface CashAccountRow {
  id: string;
  code: string;
  name: string;
  accountType: string;
  bankName: string | null;
  accountNo: string | null;
  openingBalance: string;
  currentBalance: string;
}

export interface CashTxRow {
  id: string;
  cashAccountId: string;
  accountName: string;
  txDate: string;
  txType: string;
  category: string;
  amount: string;
  description: string;
  referenceNo: string | null;
  invoiceId: string | null;
  isReversed?: boolean;
  reversalOfId?: string | null;
  recorderName: string;
}

interface Props {
  accounts: CashAccountRow[];
  transactions: CashTxRow[];
  canManage: boolean;
}

const CATEGORY_LABELS: Record<string, string> = {
  invoice_payment: "Pelunasan Invoice Client",
  payroll_disbursement: "Pencairan Gaji (Payroll)",
  bpjs_pajak: "Setor BPJS & Pajak",
  kasbon: "Pencairan Kasbon Karyawan",
  operasional_vendor: "Operasional & Vendor",
  sewa_aset: "Sewa Kantor / Aset",
  pelatihan: "Pelatihan & Sertifikasi",
  asuransi: "Premi Asuransi",
  lainnya: "Lainnya",
  reversal: "Pembalik (Reversal ERP)",
};

export function CashBankManager({ accounts, transactions, canManage }: Props) {
  const router = useRouter();
  const [filterAccount, setFilterAccount] = useState("");
  const [filterType, setFilterType] = useState("");

  // Add account modal
  const [accModal, setAccModal] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [accountType, setAccountType] = useState<"bank" | "kas">("bank");
  const [bankName, setBankName] = useState("");
  const [accountNo, setAccountNo] = useState("");
  const [openingBalance, setOpeningBalance] = useState("");
  const [accErr, setAccErr] = useState("");
  const [accSaving, setAccSaving] = useState(false);

  // Add transaction modal
  const today = new Date().toISOString().slice(0, 10);
  const [txModal, setTxModal] = useState(false);
  const [txAccId, setTxAccId] = useState(accounts[0]?.id || "");
  const [txDate, setTxDate] = useState(today);
  const [txType, setTxType] = useState<"in" | "out">("out");
  const [txCategory, setTxCategory] = useState("payroll_disbursement");
  const [txAmount, setTxAmount] = useState("");
  const [txDesc, setTxDesc] = useState("");
  const [txRef, setTxRef] = useState("");
  const [txErr, setTxErr] = useState("");
  const [txSaving, setTxSaving] = useState(false);

  const filteredTx = useMemo(() => {
    return transactions.filter((t) => {
      if (filterAccount && t.cashAccountId !== filterAccount) return false;
      if (filterType && t.txType !== filterType) return false;
      return true;
    });
  }, [transactions, filterAccount, filterType]);

  const totals = useMemo(() => {
    let totalBal = 0n;
    let totalIn = 0n;
    let totalOut = 0n;
    for (const a of accounts) totalBal += BigInt(a.currentBalance);
    for (const t of transactions) {
      if (t.txType === "in") totalIn += BigInt(t.amount);
      else totalOut += BigInt(t.amount);
    }
    return { totalBal, totalIn, totalOut };
  }, [accounts, transactions]);

  async function submitAccount(e: FormEvent) {
    e.preventDefault();
    setAccErr("");
    setAccSaving(true);
    try {
      const res = await fetch("/api/cash/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code,
          name,
          accountType,
          bankName: bankName || null,
          accountNo: accountNo || null,
          openingBalance: openingBalance || "0",
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setAccErr(json.error || "Gagal menambah akun.");
      } else {
        setAccModal(false);
        setCode("");
        setName("");
        setBankName("");
        setAccountNo("");
        setOpeningBalance("");
        router.refresh();
      }
    } finally {
      setAccSaving(false);
    }
  }

  async function submitTx(e: FormEvent) {
    e.preventDefault();
    setTxErr("");
    setTxSaving(true);
    try {
      const res = await fetch("/api/cash/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cashAccountId: txAccId,
          txDate,
          txType,
          category: txCategory,
          amount: txAmount,
          description: txDesc,
          referenceNo: txRef || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setTxErr(json.error || "Gagal mencatat transaksi.");
      } else {
        setTxModal(false);
        setTxAmount("");
        setTxDesc("");
        setTxRef("");
        router.refresh();
      }
    } finally {
      setTxSaving(false);
    }
  }

  async function deleteTx(id: string) {
    if (
      !window.confirm(
        "Balikkan (Reversal) transaksi ini? Sesuai standar ERP & akuntansi, sistem tidak menghapus riwayat melainkan membuat transaksi pembalik & jurnal pembalik."
      )
    ) {
      return;
    }
    const res = await fetch(`/api/cash/transactions?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      window.alert(json.error || "Gagal membalik transaksi.");
    } else {
      router.refresh();
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-zinc-900">
            Kas &amp; Bank Perusahaan
          </h1>
          <p className="mt-0.5 text-sm text-zinc-500">
            Pantau saldo rekening bank &amp; kas operasional, pemasukan pelunasan
            invoice, serta pengeluaran payroll dan operasional.
          </p>
        </div>
        {canManage && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setAccErr("");
                setAccModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Tambah Rekening / Kas
            </button>
            <button
              type="button"
              disabled={accounts.length === 0}
              onClick={() => {
                setTxErr("");
                setTxAccId(accounts[0]?.id || "");
                setTxModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Catat Transaksi
            </button>
          </div>
        )}
      </PageHeader>

      {/* KPI */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-zinc-900 bg-zinc-900 p-4 text-white">
          <div className="flex items-center justify-between text-xs text-zinc-300">
            <span>Total Saldo Kas &amp; Bank</span>
            <Landmark className="h-4 w-4 text-zinc-400" />
          </div>
          <div className="mt-2 font-mono text-xl font-semibold">
            {formatRupiah(totals.totalBal)}
          </div>
          <div className="mt-1 text-xs text-zinc-400">
            {accounts.length} rekening aktif
          </div>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-zinc-500">
            <span>Total Pemasukan</span>
            <ArrowDownLeft className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 font-mono text-xl font-semibold text-emerald-700">
            {formatRupiah(totals.totalIn)}
          </div>
          <div className="mt-1 text-xs text-zinc-500">
            Pelunasan client &amp; pemasukan lain
          </div>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-zinc-500">
            <span>Total Pengeluaran</span>
            <ArrowUpRight className="h-4 w-4 text-red-600" />
          </div>
          <div className="mt-2 font-mono text-xl font-semibold text-red-700">
            {formatRupiah(totals.totalOut)}
          </div>
          <div className="mt-1 text-xs text-zinc-500">
            Payroll, BPJS/Pajak &amp; operasional
          </div>
        </div>
      </div>

      {/* Account Cards */}
      {accounts.length > 0 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {accounts.map((acc) => (
            <div
              key={acc.id}
              className="rounded-xl border border-zinc-200 bg-white p-4"
            >
              <div className="flex items-center justify-between">
                <span className="rounded bg-zinc-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-zinc-700">
                  {acc.code}
                </span>
                <span className="text-[11px] uppercase text-zinc-400">
                  {acc.accountType}
                </span>
              </div>
              <div className="mt-2 text-sm font-semibold text-zinc-900">
                {acc.name}
              </div>
              {(acc.bankName || acc.accountNo) && (
                <div className="font-mono text-[11px] text-zinc-500">
                  {acc.bankName} {acc.accountNo}
                </div>
              )}
              <div className="mt-3 font-mono text-lg font-semibold text-zinc-900">
                {formatRupiah(acc.currentBalance)}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Mutasi */}
      <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 px-5 py-4">
          <h2 className="text-sm font-semibold text-zinc-900">
            Riwayat Mutasi Kas &amp; Bank
          </h2>
          <div className="flex items-center gap-2">
            <select
              value={filterAccount}
              onChange={(e) => setFilterAccount(e.target.value)}
              className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="">Semua Rekening</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="">Semua Arus</option>
              <option value="in">Pemasukan</option>
              <option value="out">Pengeluaran</option>
            </select>
          </div>
        </div>

        {filteredTx.length === 0 ? (
          <div className="px-6 py-12 text-center text-xs text-zinc-500">
            Belum ada mutasi kas atau bank.
          </div>
        ) : (
          <SpreadsheetTable
            rowCount={filteredTx.length}
            totalCount={transactions.length}
          >
            <thead className={SS_THEAD}>
              <tr>
                <th className={SS_TH_NUM}>#</th>
                <th className={SS_TH}>Tanggal</th>
                <th className={SS_TH}>Rekening</th>
                <th className={SS_TH}>Kategori</th>
                <th className={SS_TH}>Keterangan</th>
                <th className={SS_TH}>Referensi</th>
                <th className={`${canManage ? SS_TH : SS_TH_LAST} text-right`}>
                  Nominal
                </th>
                {canManage && (
                  <th className={`${SS_TH_LAST} text-center`}>Aksi</th>
                )}
              </tr>
            </thead>
            <tbody>
              {filteredTx.map((t, idx) => (
                <tr key={t.id} className={SS_TR}>
                  <td className={SS_TD_NUM}>{idx + 1}</td>
                  <td className={`${SS_TD} text-zinc-700`}>
                    {formatDateID(t.txDate)}
                  </td>
                  <td className={`${SS_TD} font-medium text-zinc-900`}>
                    {t.accountName}
                  </td>
                  <td className={SS_TD}>
                    <span className="rounded bg-zinc-100 px-2 py-0.5 text-[10px] font-medium text-zinc-700">
                      {CATEGORY_LABELS[t.category] || t.category}
                    </span>
                  </td>
                  <td
                    className={`${SS_TD} max-w-xs truncate text-zinc-700`}
                    title={t.description}
                  >
                    {t.description}
                  </td>
                  <td className={`${SS_TD} font-mono text-zinc-500`}>
                    {t.referenceNo || "-"}
                  </td>
                  <td
                    className={`${canManage ? SS_TD : SS_TD_LAST} text-right font-mono font-semibold ${
                      t.txType === "in" ? "text-emerald-700" : "text-red-600"
                    }`}
                  >
                    {t.txType === "in" ? "+" : "-"}
                    {formatRupiah(t.amount)}
                  </td>
                  {canManage && (
                    <td className={`${SS_TD_LAST} text-center`}>
                      {t.isReversed ? (
                        <span className="rounded bg-zinc-100 px-2 py-0.5 text-[10px] font-medium text-zinc-500">
                          Sudah Dibalik
                        </span>
                      ) : (
                        !t.invoiceId &&
                        !t.reversalOfId &&
                        t.category !== "reversal" && (
                          <button
                            type="button"
                            onClick={() => deleteTx(t.id)}
                            title="Buat Reversal (Pembalik)"
                            className="inline-flex items-center gap-1 rounded border border-zinc-200 px-2 py-1 text-[10px] font-medium text-zinc-600 hover:bg-red-50 hover:text-red-700"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Reversal
                          </button>
                        )
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </SpreadsheetTable>
        )}
      </div>

      {/* Modal Tambah Rekening */}
      {accModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-zinc-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4">
              <h3 className="text-sm font-semibold text-zinc-900">
                Tambah Rekening Bank / Kas
              </h3>
              <button
                type="button"
                onClick={() => setAccModal(false)}
                className="rounded p-1 text-zinc-400 hover:bg-zinc-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={submitAccount} className="space-y-3 p-5">
              {accErr && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {accErr}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">
                    Kode Akun *
                  </label>
                  <input
                    type="text"
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="BCA-OPS"
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs uppercase"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">
                    Jenis *
                  </label>
                  <select
                    value={accountType}
                    onChange={(e) =>
                      setAccountType(e.target.value as "bank" | "kas")
                    }
                    className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs"
                  >
                    <option value="bank">Rekening Bank</option>
                    <option value="kas">Kas Tunai</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700">
                  Nama Akun *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Rekening Operasional BCA"
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs"
                />
              </div>
              {accountType === "bank" && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-zinc-700">
                      Nama Bank
                    </label>
                    <input
                      type="text"
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      placeholder="BCA / Mandiri"
                      className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-zinc-700">
                      Nomor Rekening
                    </label>
                    <input
                      type="text"
                      value={accountNo}
                      onChange={(e) => setAccountNo(e.target.value)}
                      placeholder="1234567890"
                      className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs"
                    />
                  </div>
                </div>
              )}
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700">
                  Saldo Awal (Rp)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={openingBalance}
                  onChange={(e) =>
                    setOpeningBalance(onlyDigits(e.target.value, 15))
                  }
                  placeholder="0"
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 border-t border-zinc-100 pt-3">
                <button
                  type="button"
                  onClick={() => setAccModal(false)}
                  className="rounded-lg border border-zinc-200 px-3.5 py-2 text-xs font-medium text-zinc-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={accSaving}
                  className="rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
                >
                  {accSaving ? "Menyimpan..." : "Simpan Akun"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Catat Transaksi */}
      {txModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-zinc-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4">
              <h3 className="text-sm font-semibold text-zinc-900">
                Catat Transaksi Kas / Bank
              </h3>
              <button
                type="button"
                onClick={() => setTxModal(false)}
                className="rounded p-1 text-zinc-400 hover:bg-zinc-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={submitTx} className="space-y-3 p-5">
              {txErr && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {txErr}
                </div>
              )}
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700">
                  Rekening / Kas *
                </label>
                <select
                  value={txAccId}
                  onChange={(e) => setTxAccId(e.target.value)}
                  required
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.code} — {a.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">
                    Tanggal *
                  </label>
                  <input
                    type="date"
                    required
                    value={txDate}
                    onChange={(e) => setTxDate(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">
                    Jenis Arus *
                  </label>
                  <select
                    value={txType}
                    onChange={(e) => setTxType(e.target.value as "in" | "out")}
                    className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs"
                  >
                    <option value="out">Pengeluaran (Keluar)</option>
                    <option value="in">Pemasukan (Masuk)</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700">
                  Kategori *
                </label>
                <select
                  value={txCategory}
                  onChange={(e) => setTxCategory(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs"
                >
                  {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700">
                  Nominal (Rp) *
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={txAmount}
                  onChange={(e) => setTxAmount(onlyDigits(e.target.value, 15))}
                  placeholder="Contoh: 15000000"
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700">
                  Keterangan *
                </label>
                <input
                  type="text"
                  required
                  value={txDesc}
                  onChange={(e) => setTxDesc(e.target.value)}
                  placeholder="Contoh: Bayar seragam security batch 2"
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700">
                  No. Referensi (Opsional)
                </label>
                <input
                  type="text"
                  value={txRef}
                  onChange={(e) => setTxRef(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 border-t border-zinc-100 pt-3">
                <button
                  type="button"
                  onClick={() => setTxModal(false)}
                  className="rounded-lg border border-zinc-200 px-3.5 py-2 text-xs font-medium text-zinc-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={txSaving}
                  className="rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
                >
                  {txSaving ? "Menyimpan..." : "Simpan Transaksi"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

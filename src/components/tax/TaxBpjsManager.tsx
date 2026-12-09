"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  Landmark,
  ShieldCheck,
} from "lucide-react";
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

export interface RemittanceRow {
  id: string;
  periodYear: number;
  periodMonth: number;
  periodType: string;
  clientName: string;
  remittanceType: string;
  dueDate: string;
  amount: string;
  status: string;
  billingCode: string | null;
  ntpnOrRef: string | null;
  paidDate: string | null;
  cashAccountName: string | null;
}

export interface Annual1721EmployeeRow {
  employeeId: string;
  nik: string;
  fullName: string;
  ptkpStatus: string;
  status: string;
  lockedSlipsCount: number;
  ytdGross: string;
  ytdPph21: string;
}

export interface CashAccountOption {
  id: string;
  code: string;
  name: string;
}

function fmtRp(val: string | number | bigint): string {
  const n = BigInt(val || "0");
  return `Rp ${n.toLocaleString("id-ID")}`;
}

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

export function TaxBpjsManager({
  selectedYear,
  remittances,
  annualRows,
  cashAccounts,
  canPay,
}: {
  selectedYear: number;
  remittances: RemittanceRow[];
  annualRows: Annual1721EmployeeRow[];
  cashAccounts: CashAccountOption[];
  canPay: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlTab = searchParams.get("tab");
  const [tab, setTab] = useState<"remittance" | "export" | "a1">(
    urlTab === "export" || urlTab === "a1" ? urlTab : "remittance"
  );

  useEffect(() => {
    setTab(urlTab === "export" || urlTab === "a1" ? urlTab : "remittance");
  }, [urlTab]);
  const [exportYear, setExportYear] = useState(selectedYear);
  const [exportMonth, setExportMonth] = useState(new Date().getMonth() + 1);

  const [payingItem, setPayingItem] = useState<RemittanceRow | null>(null);
  const [cashAccountId, setCashAccountId] = useState(cashAccounts[0]?.id || "");
  const [paidDate, setPaidDate] = useState(new Date().toISOString().slice(0, 10));
  const [billingCode, setBillingCode] = useState("");
  const [ntpnOrRef, setNtpnOrRef] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const unpaidTotal = remittances
    .filter((r) => r.status !== "paid")
    .reduce((acc, r) => acc + BigInt(r.amount), 0n);

  const paidTotal = remittances
    .filter((r) => r.status === "paid")
    .reduce((acc, r) => acc + BigInt(r.amount), 0n);

  async function handlePaySubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!payingItem) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/tax/remittances", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: payingItem.id,
          cashAccountId,
          paidDate,
          billingCode,
          ntpnOrRef,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Gagal menyimpan setoran.");
      } else {
        setPayingItem(null);
        setBillingCode("");
        setNtpnOrRef("");
        router.refresh();
      }
    } catch {
      setErrorMsg("Terjadi kesalahan jaringan.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-bold text-zinc-900">
            {tab === "export"
              ? "Ekspor CSV e-Bupot 21 & BPJS"
              : tab === "a1"
                ? "Bukti Potong 1721-A1"
                : "Jadwal & Pembayaran Setoran Pajak / BPJS"}
          </h1>
          <p className="mt-0.5 text-sm text-zinc-500">
            Jadwal kewajiban setor DJP &amp; BPJS, ekspor CSV e-Bupot 21 / SIPP Edabu, serta cetak Formulir 1721-A1 tahunan.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label className="text-xs font-medium text-zinc-600">Tahun Pajak:</label>
          <select
            value={selectedYear}
            onChange={(e) => router.push(`/pajak-bpjs?year=${e.target.value}`)}
            className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-sm font-medium text-zinc-900"
          >
            {[selectedYear - 1, selectedYear, selectedYear + 1].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
      </PageHeader>

      {/* Ringkasan KPI */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-zinc-200 bg-white p-4">
          <div className="text-xs font-medium text-zinc-500">
            Kewajiban Pajak &amp; BPJS Belum Disetor
          </div>
          <div className="mt-1 text-xl font-bold text-amber-700">
            {fmtRp(unpaidTotal)}
          </div>
          <div className="mt-1 text-[11px] text-zinc-400">
            PPh 21 jatuh tempo Tgl 10, BPJS Tgl 15 bulan berikutnya
          </div>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-4">
          <div className="text-xs font-medium text-zinc-500">
            Total Setoran Lunas (NTPN / Ref Tercatat)
          </div>
          <div className="mt-1 text-xl font-bold text-emerald-700">
            {fmtRp(paidTotal)}
          </div>
          <div className="mt-1 text-[11px] text-zinc-400">
            Otomatis memotong Kas/Bank &amp; menjurnal Buku Besar
          </div>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-4">
          <div className="text-xs font-medium text-zinc-500">
            Pegawai Terdaftar 1721-A1 ({selectedYear})
          </div>
          <div className="mt-1 text-xl font-bold text-zinc-900">
            {annualRows.length} Karyawan
          </div>
          <div className="mt-1 text-[11px] text-zinc-400">
            Siap cetak PDF rekonsiliasi Pasal 17 UU HPP
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-zinc-200 pb-2">
        <button
          type="button"
          onClick={() => setTab("remittance")}
          className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
            tab === "remittance"
              ? "bg-zinc-900 text-white"
              : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
          }`}
        >
          Jadwal &amp; Pembayaran Setoran
        </button>
        <button
          type="button"
          onClick={() => setTab("export")}
          className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
            tab === "export"
              ? "bg-zinc-900 text-white"
              : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
          }`}
        >
          Ekspor CSV e-Bupot 21 &amp; BPJS
        </button>
        <button
          type="button"
          onClick={() => setTab("a1")}
          className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
            tab === "a1"
              ? "bg-zinc-900 text-white"
              : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
          }`}
        >
          Bukti Potong Tahunan 1721-A1 ({selectedYear})
        </button>
      </div>

      {tab === "remittance" && (
        remittances.length === 0 ? (
          <div className="overflow-hidden rounded-xl border border-zinc-300 bg-white">
            <div className="px-4 py-8 text-center text-xs text-zinc-400">
              Jadwal setoran terbentuk otomatis saat periode Payroll dikunci (Lock).
            </div>
          </div>
        ) : (
          <SpreadsheetTable rowCount={remittances.length}>
            <thead className={SS_THEAD}>
              <tr>
                <th className={SS_TH_NUM}>#</th>
                <th className={SS_TH}>Jenis Kewajiban</th>
                <th className={SS_TH}>Periode</th>
                <th className={SS_TH}>Client</th>
                <th className={SS_TH}>Jatuh Tempo</th>
                <th className={`${SS_TH} text-right`}>Nominal</th>
                <th className={SS_TH}>Status &amp; NTPN</th>
                <th className={`${SS_TH_LAST} text-center`}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {remittances.map((r, idx) => (
                <tr key={r.id} className={SS_TR}>
                  <td className={SS_TD_NUM}>{idx + 1}</td>
                  <td className={`${SS_TD} font-semibold text-zinc-900`}>
                    {r.remittanceType === "PPH21"
                      ? "PPh Pasal 21 (DJP)"
                      : "BPJS Kesehatan & TK"}
                  </td>
                  <td className={`${SS_TD} text-zinc-700`}>
                    {MONTH_NAMES[r.periodMonth]} {r.periodYear}{" "}
                    {r.periodType === "thr" ? "(THR)" : ""}
                  </td>
                  <td className={`${SS_TD} text-zinc-700`}>{r.clientName}</td>
                  <td className={`${SS_TD} text-zinc-600`}>{r.dueDate}</td>
                  <td className={`${SS_TD} text-right font-mono font-semibold text-zinc-900`}>
                    {fmtRp(r.amount)}
                  </td>
                  <td className={SS_TD}>
                    {r.status === "paid" ? (
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                          <CheckCircle2 className="h-3 w-3" /> Lunas ({r.paidDate})
                        </span>
                        <span className="text-[11px] text-zinc-500">
                          {r.ntpnOrRef} • {r.cashAccountName}
                        </span>
                      </div>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
                        <Clock className="h-3 w-3" /> Belum Disetor
                      </span>
                    )}
                  </td>
                  <td className={`${SS_TD_LAST} text-center`}>
                    {r.status !== "paid" && canPay && (
                      <button
                        type="button"
                        onClick={() => {
                          setPayingItem(r);
                          setErrorMsg(null);
                        }}
                        className="inline-flex items-center gap-1 rounded bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-zinc-800"
                      >
                        <Landmark className="h-3 w-3" />
                        Catat Setoran
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </SpreadsheetTable>
        )
      )}

      {tab === "export" && (
        <div className="rounded-xl border border-zinc-200 bg-white p-5">
          <h2 className="text-sm font-bold text-zinc-900">
            Unduh Kertas Kerja CSV Pelaporan Pajak &amp; BPJS Bulanan
          </h2>
          <p className="mt-1 text-xs text-zinc-500">
            Hanya mengambil data dari periode payroll yang sudah berstatus{" "}
            <strong>Locked (Terkunci)</strong>.
          </p>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:max-w-md sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700">
                Masa Pajak (Bulan)
              </label>
              <select
                value={exportMonth}
                onChange={(e) => setExportMonth(Number(e.target.value))}
                className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm"
              >
                {MONTH_NAMES.slice(1).map((m, idx) => (
                  <option key={idx + 1} value={idx + 1}>
                    {String(idx + 1).padStart(2, "0")} — {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700">
                Tahun Pajak
              </label>
              <input
                type="number"
                value={exportYear}
                onChange={(e) => setExportYear(Number(e.target.value))}
                className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="mt-5 flex flex-wrap gap-3">
            <a
              href={`/api/tax/export?type=ebupot&year=${exportYear}&month=${exportMonth}`}
              className="inline-flex items-center gap-2 rounded-lg bg-zinc-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-zinc-800"
            >
              <Download className="h-4 w-4" />
              Unduh CSV e-Bupot 21 (DJP)
            </a>
            <a
              href={`/api/tax/export?type=bpjs&year=${exportYear}&month=${exportMonth}`}
              className="inline-flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-4 py-2.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-50"
            >
              <FileSpreadsheet className="h-4 w-4" />
              Unduh CSV Rekap BPJS (SIPP / Edabu)
            </a>
          </div>
        </div>
      )}

      {tab === "a1" && (
        <div className="space-y-3">
          <div className="rounded-xl border border-zinc-200 bg-white px-4 py-3 text-xs text-zinc-600">
            <ShieldCheck className="mr-1.5 inline h-4 w-4 text-emerald-600" />
            Formulir 1721-A1 menghitung akumulasi penghasilan bruto setahun, biaya jabatan, iuran JHT/JP karyawan, PTKP, dan Tarif Pasal 17 UU HPP.
          </div>
          <SpreadsheetTable rowCount={annualRows.length}>
            <thead className={SS_THEAD}>
              <tr>
                <th className={SS_TH_NUM}>#</th>
                <th className={SS_TH}>NIK</th>
                <th className={SS_TH}>Karyawan</th>
                <th className={SS_TH}>PTKP</th>
                <th className={SS_TH}>Status</th>
                <th className={`${SS_TH} text-center`}>Periode Terkunci</th>
                <th className={`${SS_TH} text-right`}>Akumulasi Bruto ({selectedYear})</th>
                <th className={`${SS_TH} text-right`}>PPh 21 Dipotong</th>
                <th className={`${SS_TH_LAST} text-center`}>Formulir</th>
              </tr>
            </thead>
            <tbody>
              {annualRows.map((emp, idx) => (
                <tr key={emp.employeeId} className={SS_TR}>
                  <td className={SS_TD_NUM}>{idx + 1}</td>
                  <td className={`${SS_TD} font-mono font-semibold text-zinc-700`}>
                    {emp.nik}
                  </td>
                  <td className={`${SS_TD} font-medium text-zinc-900`}>
                    {emp.fullName}
                  </td>
                  <td className={`${SS_TD} font-mono text-zinc-700`}>
                    {emp.ptkpStatus}
                  </td>
                  <td className={SS_TD}>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                        emp.status === "aktif"
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-zinc-100 text-zinc-600"
                      }`}
                    >
                      {emp.status}
                    </span>
                  </td>
                  <td className={`${SS_TD} text-center font-mono text-zinc-700`}>
                    {emp.lockedSlipsCount} slip
                  </td>
                  <td className={`${SS_TD} text-right font-mono text-zinc-800`}>
                    {fmtRp(emp.ytdGross)}
                  </td>
                  <td className={`${SS_TD} text-right font-mono font-semibold text-zinc-900`}>
                    {fmtRp(emp.ytdPph21)}
                  </td>
                  <td className={`${SS_TD_LAST} text-center`}>
                    <Link
                      href={`/pajak-bpjs/1721-a1/${emp.employeeId}?year=${selectedYear}`}
                      className="inline-flex items-center gap-1 rounded border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-800 hover:bg-zinc-50"
                    >
                      <FileText className="h-3 w-3" />
                      Buka 1721-A1
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </SpreadsheetTable>
        </div>
      )}

      {/* Modal Catat Setoran */}
      {payingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
            <h3 className="text-base font-bold text-zinc-900">
              Catat Setoran{" "}
              {payingItem.remittanceType === "PPH21"
                ? "PPh Pasal 21 (DJP)"
                : "Iuran BPJS Kesehatan & TK"}
            </h3>
            <p className="mt-1 text-xs text-zinc-500">
              Periode {MONTH_NAMES[payingItem.periodMonth]} {payingItem.periodYear} •{" "}
              {payingItem.clientName} • Nominal{" "}
              <strong>{fmtRp(payingItem.amount)}</strong>
            </p>

            {errorMsg && (
              <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handlePaySubmit} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-semibold text-zinc-700">
                  Sumber Rekening Kas / Bank *
                </label>
                <select
                  required
                  value={cashAccountId}
                  onChange={(e) => setCashAccountId(e.target.value)}
                  className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm"
                >
                  <option value="">-- Pilih Rekening --</option>
                  {cashAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.code} — {acc.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold text-zinc-700">
                  Tanggal Setor / Bayar *
                </label>
                <input
                  type="date"
                  required
                  value={paidDate}
                  onChange={(e) => setPaidDate(e.target.value)}
                  className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-zinc-700">
                  Kode Billing / No. Virtual Account (Opsional)
                </label>
                <input
                  type="text"
                  value={billingCode}
                  onChange={(e) => setBillingCode(e.target.value)}
                  placeholder="Mis. ID Billing DJP 15 digit atau VA BPJS"
                  className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-zinc-700">
                  NTPN (Nomor Transaksi Penerimaan Negara) / Ref Bank *
                </label>
                <input
                  type="text"
                  required
                  value={ntpnOrRef}
                  onChange={(e) => setNtpnOrRef(e.target.value)}
                  placeholder="Wajib diisi sebagai bukti pelunasan resmi"
                  className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPayingItem(null)}
                  className="rounded-lg border border-zinc-200 px-3.5 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-zinc-900 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50"
                >
                  {submitting ? "Menyimpan..." : "Simpan & Jurnal Pelunasan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Plus,
  Wallet,
  Lock,
  Clock,
  CheckCircle2,
  ArrowRight,
  X,
  Building2,
  Calendar,
} from "lucide-react";
import { formatRupiah, formatDateID } from "@/lib/format";

export interface PayrollPeriodRow {
  id: string;
  clientId: string;
  clientCode: string;
  clientName: string;
  year: number;
  month: number;
  periodType?: string;
  disbursedAt?: string | null;
  payDate: string;
  status: string;
  revisionNo: number;
  employeeCount: number;
  grossTotal: string;
  bpjsEmployeeTotal: string;
  pph21Total: string;
  takeHomePayTotal: string;
}

export interface ClientOption {
  id: string;
  code: string;
  name: string;
  activePlacements: number;
  payStructureCount: number;
}

interface Props {
  periods: PayrollPeriodRow[];
  clients: ClientOption[];
  canCreate: boolean;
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

const STATUS_META: Record<
  string,
  { label: string; className: string }
> = {
  draft: {
    label: "Draft",
    className: "bg-zinc-100 text-zinc-700",
  },
  calculated: {
    label: "Terhitung — Menunggu HR",
    className: "bg-blue-50 text-blue-700",
  },
  hr_reviewed: {
    label: "Review HR — Menunggu Finance",
    className: "bg-amber-50 text-amber-700",
  },
  finance_approved: {
    label: "Disetujui Finance — Siap Kunci",
    className: "bg-indigo-50 text-indigo-700",
  },
  locked: {
    label: "Terkunci (Final)",
    className: "bg-emerald-50 text-emerald-700",
  },
};

export function PayrollListManager({ periods, clients, canCreate }: Props) {
  const router = useRouter();
  const [filterClientId, setFilterClientId] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [showModal, setShowModal] = useState(false);

  const now = new Date();
  const defaultYear = now.getFullYear();
  const defaultMonth = now.getMonth() + 1;
  const defaultPayDate = `${defaultYear}-${String(defaultMonth).padStart(
    2,
    "0"
  )}-25`;

  const [clientId, setClientId] = useState(clients[0]?.id || "");
  const [year, setYear] = useState(String(defaultYear));
  const [month, setMonth] = useState(String(defaultMonth));
  const [periodType, setPeriodType] = useState<"regular" | "thr">("regular");
  const [payDate, setPayDate] = useState(defaultPayDate);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const filtered = useMemo(() => {
    return periods.filter((p) => {
      if (filterClientId && p.clientId !== filterClientId) return false;
      if (filterStatus && p.status !== filterStatus) return false;
      return true;
    });
  }, [periods, filterClientId, filterStatus]);

  const kpi = useMemo(() => {
    let totalGross = 0n;
    let totalThp = 0n;
    let waitingApproval = 0;
    let lockedCount = 0;

    for (const p of periods) {
      totalGross += BigInt(p.grossTotal || "0");
      totalThp += BigInt(p.takeHomePayTotal || "0");
      if (
        p.status === "calculated" ||
        p.status === "hr_reviewed" ||
        p.status === "finance_approved"
      ) {
        waitingApproval += 1;
      }
      if (p.status === "locked") {
        lockedCount += 1;
      }
    }
    return {
      totalPeriods: periods.length,
      waitingApproval,
      lockedCount,
      totalGross,
      totalThp,
    };
  }, [periods]);

  const selectedClientMeta = clients.find((c) => c.id === clientId);

  function handleMonthYearChange(newYear: string, newMonth: string) {
    setYear(newYear);
    setMonth(newMonth);
    const y = Number(newYear);
    const m = Number(newMonth);
    if (y >= 2020 && y <= 2100 && m >= 1 && m <= 12) {
      setPayDate(`${y}-${String(m).padStart(2, "0")}-25`);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!clientId) {
      setError("Pilih client terlebih dahulu.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/payroll/periods", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId,
          year: Number(year),
          month: Number(month),
          periodType,
          payDate,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Gagal membuat periode payroll.");
        setSubmitting(false);
        return;
      }
      setShowModal(false);
      router.push(`/payroll/${json.data.id}`);
      router.refresh();
    } catch {
      setError("Terjadi kesalahan jaringan.");
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-zinc-900">
            Payroll Bulanan
          </h1>
          <p className="mt-0.5 text-sm text-zinc-500">
            Kelola perhitungan gaji per client, persetujuan bertingkat HR &amp;
            Finance, dan penguncian periode.
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => {
              setError("");
              setShowModal(true);
            }}
            disabled={clients.length === 0}
            className="inline-flex items-center gap-2 rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            Buat Periode Payroll
          </button>
        )}
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-zinc-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
            <span>Total Periode</span>
            <Calendar className="h-4 w-4 text-zinc-400" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-zinc-900">
            {kpi.totalPeriods}
          </div>
          <div className="mt-1 text-xs text-zinc-500">
            Semua periode lintas client
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
            <span>Menunggu Persetujuan</span>
            <Clock className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-zinc-900">
            {kpi.waitingApproval}
          </div>
          <div className="mt-1 text-xs text-zinc-500">
            Tahap Review HR / Finance / Siap Kunci
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
            <span>Periode Terkunci</span>
            <Lock className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-zinc-900">
            {kpi.lockedCount}
          </div>
          <div className="mt-1 text-xs text-zinc-500">
            Final &amp; siap cetak slip / transfer
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
            <span>Akumulasi Take Home Pay</span>
            <Wallet className="h-4 w-4 text-zinc-400" />
          </div>
          <div className="mt-2 text-xl font-semibold text-zinc-900">
            {formatRupiah(kpi.totalThp)}
          </div>
          <div className="mt-1 text-xs text-zinc-500">
            Bruto: {formatRupiah(kpi.totalGross)}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-zinc-200 bg-white p-4">
        <div className="flex items-center gap-2">
          <label className="text-xs font-medium text-zinc-600">Client:</label>
          <select
            value={filterClientId}
            onChange={(e) => setFilterClientId(e.target.value)}
            className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-sm text-zinc-800 focus:border-zinc-900 focus:outline-none"
          >
            <option value="">Semua Client</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <label className="text-xs font-medium text-zinc-600">Status:</label>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-sm text-zinc-800 focus:border-zinc-900 focus:outline-none"
          >
            <option value="">Semua Status</option>
            <option value="draft">Draft</option>
            <option value="calculated">Terhitung (Menunggu HR)</option>
            <option value="hr_reviewed">Review HR (Menunggu Finance)</option>
            <option value="finance_approved">Disetujui Finance</option>
            <option value="locked">Terkunci (Final)</option>
          </select>
        </div>

        {(filterClientId || filterStatus) && (
          <button
            type="button"
            onClick={() => {
              setFilterClientId("");
              setFilterStatus("");
            }}
            className="text-xs font-medium text-zinc-500 hover:text-zinc-900"
          >
            Reset filter
          </button>
        )}
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-zinc-100 text-zinc-500">
              <Wallet className="h-6 w-6" />
            </div>
            <h3 className="mt-3 text-sm font-semibold text-zinc-900">
              Belum ada periode payroll
            </h3>
            <p className="mt-1 max-w-md text-xs text-zinc-500">
              {clients.length === 0
                ? "Tambahkan client aktif dan struktur gaji client terlebih dahulu sebelum membuat periode payroll."
                : "Klik tombol Buat Periode Payroll untuk mulai menghitung gaji bulanan karyawan per client."}
            </p>
            {canCreate && clients.length > 0 && (
              <button
                type="button"
                onClick={() => setShowModal(true)}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-zinc-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Buat Periode Pertama
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-zinc-200 bg-zinc-50 text-xs font-semibold text-zinc-600">
                <tr>
                  <th className="px-4 py-3">Periode</th>
                  <th className="px-4 py-3">Client</th>
                  <th className="px-4 py-3">Tanggal Gaji</th>
                  <th className="px-4 py-3 text-right">Karyawan</th>
                  <th className="px-4 py-3 text-right">Total Bruto</th>
                  <th className="px-4 py-3 text-right">Take Home Pay</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {filtered.map((p) => {
                  const meta = STATUS_META[p.status] || {
                    label: p.status,
                    className: "bg-zinc-100 text-zinc-700",
                  };
                  return (
                    <tr key={p.id} className="hover:bg-zinc-50/70">
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5 font-medium text-zinc-900">
                          <span>
                            {MONTH_NAMES[p.month]} {p.year}
                          </span>
                          {p.periodType === "thr" && (
                            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                              THR
                            </span>
                          )}
                          {p.disbursedAt && (
                            <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                              Cair
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-zinc-500">
                          {p.revisionNo > 0
                            ? `Revisi #${p.revisionNo}`
                            : "Belum dihitung"}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-zinc-900">
                          {p.clientName}
                        </div>
                        <div className="font-mono text-xs text-zinc-500">
                          {p.clientCode}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-zinc-700">
                        {formatDateID(p.payDate)}
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-zinc-900">
                        {p.employeeCount}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-zinc-800">
                        {formatRupiah(p.grossTotal)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-zinc-900">
                        {formatRupiah(p.takeHomePayTotal)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${meta.className}`}
                        >
                          {p.status === "locked" && (
                            <Lock className="h-3 w-3" />
                          )}
                          {p.status === "finance_approved" && (
                            <CheckCircle2 className="h-3 w-3" />
                          )}
                          {meta.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          href={`/payroll/${p.id}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 hover:text-zinc-900"
                        >
                          Buka
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Period Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-zinc-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-zinc-900">
                  Buat Periode Payroll Baru
                </h2>
                <p className="text-xs text-zinc-500">
                  Satu periode berlaku untuk satu client pada bulan &amp; tahun
                  tertentu.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-4 p-5">
              {error && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {error}
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700">
                  Client *
                </label>
                <select
                  value={clientId}
                  onChange={(e) => setClientId(e.target.value)}
                  required
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                >
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} — {c.name}
                    </option>
                  ))}
                </select>
                {selectedClientMeta && (
                  <div className="mt-1.5 flex items-center gap-3 text-xs text-zinc-500">
                    <span className="inline-flex items-center gap-1">
                      <Building2 className="h-3.5 w-3.5" />
                      {selectedClientMeta.activePlacements} karyawan aktif
                    </span>
                    <span>•</span>
                    <span>
                      {selectedClientMeta.payStructureCount} komponen struktur
                      gaji
                    </span>
                  </div>
                )}
                {selectedClientMeta &&
                  selectedClientMeta.payStructureCount === 0 && (
                    <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                      Client ini belum memiliki Struktur Gaji. Anda tetap bisa
                      membuat draft periode, lalu atur struktur gaji di halaman{" "}
                      <Link
                        href={`/clients/${selectedClientMeta.id}`}
                        className="font-semibold underline"
                      >
                        Detail Client
                      </Link>
                      .
                    </div>
                  )}
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700">
                  Jenis Periode *
                </label>
                <select
                  value={periodType}
                  onChange={(e) =>
                    setPeriodType(e.target.value as "regular" | "thr")
                  }
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                >
                  <option value="regular">Gaji Bulanan Reguler</option>
                  <option value="thr">THR Keagamaan (PP 36/2021 Proporsional Masa Kerja)</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">
                    Bulan *
                  </label>
                  <select
                    value={month}
                    onChange={(e) =>
                      handleMonthYearChange(year, e.target.value)
                    }
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                  >
                    {MONTH_NAMES.slice(1).map((mName, idx) => (
                      <option key={idx + 1} value={idx + 1}>
                        {mName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">
                    Tahun *
                  </label>
                  <input
                    type="number"
                    min={2020}
                    max={2100}
                    value={year}
                    onChange={(e) =>
                      handleMonthYearChange(e.target.value, month)
                    }
                    required
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700">
                  Tanggal Pembayaran Gaji (Pay Date) *
                </label>
                <input
                  type="date"
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  required
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-zinc-500">
                  Tanggal ini digunakan untuk memilih versi tarif BPJS &amp; PPh
                  21 TER yang berlaku.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-zinc-100 pt-4">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-lg border border-zinc-200 px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
                >
                  {submitting ? "Membuat..." : "Buat & Buka Periode"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

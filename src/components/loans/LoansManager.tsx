"use client";

import { useState, FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Clock,
  Landmark,
  Plus,
  WalletCards,
  X,
  XCircle,
} from "lucide-react";
import { formatDateID, formatRupiah } from "@/lib/format";
import { onlyDigits } from "@/lib/input-format";

export interface LoanInstallmentItem {
  id: string;
  amount: string;
  periodLabel: string;
  paidAt: string;
}

export interface LoanRow {
  id: string;
  employeeId: string;
  employeeNik: string;
  employeeName: string;
  principal: string;
  monthlyInstallment: string;
  remaining: string;
  startPeriod: string;
  status: string;
  approvalStatus: string;
  approverName: string | null;
  note: string | null;
  installments: LoanInstallmentItem[];
}

export interface EmployeeOption {
  id: string;
  nik: string;
  fullName: string;
}

export interface CashAccOption {
  id: string;
  code: string;
  name: string;
}

export function LoansManager({
  loans,
  employees,
  cashAccounts,
  canCreate,
  canApprove,
}: {
  loans: LoanRow[];
  employees: EmployeeOption[];
  cashAccounts: CashAccOption[];
  canCreate: boolean;
  canApprove: boolean;
}) {
  const router = useRouter();
  const today = new Date().toISOString().slice(0, 10);

  const [createOpen, setCreateOpen] = useState(false);
  const [empId, setEmpId] = useState(employees[0]?.id || "");
  const [principal, setPrincipal] = useState("");
  const [installment, setInstallment] = useState("");
  const [startPeriod, setStartPeriod] = useState(today);
  const [note, setNote] = useState("");
  const [createErr, setCreateErr] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const [approveLoan, setApproveLoan] = useState<LoanRow | null>(null);
  const [cashAccountId, setCashAccountId] = useState(cashAccounts[0]?.id || "");
  const [approveErr, setApproveErr] = useState<string | null>(null);
  const [approving, setApproving] = useState(false);

  const totalRemaining = loans
    .filter((l) => l.status === "aktif")
    .reduce((acc, l) => acc + BigInt(l.remaining), 0n);

  const pendingCount = loans.filter((l) => l.approvalStatus === "pending").length;

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setCreateErr(null);
    setCreating(true);
    try {
      const res = await fetch("/api/loans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeId: empId,
          principal,
          monthlyInstallment: installment,
          startPeriod,
          note,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setCreateErr(json.error || "Gagal mencatat pengajuan kasbon.");
      } else {
        setCreateOpen(false);
        setPrincipal("");
        setInstallment("");
        setNote("");
        router.refresh();
      }
    } finally {
      setCreating(false);
    }
  }

  async function handleDisburse(e: FormEvent) {
    e.preventDefault();
    if (!approveLoan) return;
    setApproveErr(null);
    setApproving(true);
    try {
      const res = await fetch(`/api/loans/${approveLoan.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "approve",
          cashAccountId,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setApproveErr(json.error || "Gagal menyetujui & mencairkan kasbon.");
      } else {
        setApproveLoan(null);
        router.refresh();
      }
    } finally {
      setApproving(false);
    }
  }

  async function handleReject(id: string) {
    if (!window.confirm("Tolak pengajuan kasbon karyawan ini?")) return;
    const res = await fetch(`/api/loans/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reject" }),
    });
    const json = await res.json();
    if (!res.ok) {
      window.alert(json.error || "Gagal menolak kasbon.");
    } else {
      router.refresh();
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-zinc-900">
            Kasbon &amp; Pinjaman Karyawan
          </h1>
          <p className="mt-0.5 text-sm text-zinc-500">
            Persetujuan Finance otomatis mencairkan Kas/Bank, menjurnal Piutang Kasbon (1104), dan memotong cicilan saat Payroll dikunci.
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => {
              setCreateErr(null);
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
          >
            <Plus className="h-4 w-4" />
            Input Pengajuan Kasbon
          </button>
        )}
      </div>

      {/* KPI */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-zinc-200 bg-white p-4">
          <div className="text-xs font-medium text-zinc-500">
            Saldo Piutang Kasbon Aktif
          </div>
          <div className="mt-1 text-xl font-bold text-zinc-900">
            {formatRupiah(totalRemaining)}
          </div>
          <div className="mt-1 text-[11px] text-zinc-400">
            Otomatis berkurang saat periode Payroll dikunci
          </div>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-4">
          <div className="text-xs font-medium text-zinc-500">
            Menunggu Persetujuan &amp; Pencairan Finance
          </div>
          <div className="mt-1 text-xl font-bold text-amber-700">
            {pendingCount} Pengajuan
          </div>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-4">
          <div className="text-xs font-medium text-zinc-500">
            Total Riwayat Kasbon
          </div>
          <div className="mt-1 text-xl font-bold text-zinc-900">
            {loans.length} Pinjaman
          </div>
        </div>
      </div>

      {/* Tabel */}
      <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-zinc-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Karyawan</th>
                <th className="px-4 py-3 text-right font-semibold">Pokok Pinjaman</th>
                <th className="px-4 py-3 text-right font-semibold">Cicilan / Bulan</th>
                <th className="px-4 py-3 text-right font-semibold">Sisa Saldo</th>
                <th className="px-4 py-3 font-semibold">Mulai Potong &amp; Keperluan</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 text-right font-semibold">Aksi Finance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {loans.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-zinc-400">
                    <WalletCards className="mx-auto mb-2 h-6 w-6 text-zinc-300" />
                    Belum ada pengajuan atau pinjaman kasbon karyawan.
                  </td>
                </tr>
              ) : (
                loans.map((l) => (
                  <tr key={l.id} className="hover:bg-zinc-50/70">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-zinc-900">
                        {l.employeeName}
                      </div>
                      <div className="text-[11px] text-zinc-400">{l.employeeNik}</div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-zinc-800">
                      {formatRupiah(l.principal)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-zinc-700">
                      {formatRupiah(l.monthlyInstallment)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-zinc-900">
                      {formatRupiah(l.remaining)}
                      {l.installments.length > 0 && (
                        <div className="text-[10px] font-normal text-emerald-700">
                          {l.installments.length}x terpotong payroll
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-zinc-800">{formatDateID(l.startPeriod)}</div>
                      <div className="text-[11px] text-zinc-500">{l.note || "-"}</div>
                    </td>
                    <td className="px-4 py-3">
                      {l.approvalStatus === "pending" ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
                          <Clock className="h-3 w-3" /> Menunggu Finance
                        </span>
                      ) : l.status === "lunas" ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                          <CheckCircle2 className="h-3 w-3" /> Lunas
                        </span>
                      ) : l.status === "aktif" ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                          Aktif Dicicil
                        </span>
                      ) : (
                        <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-600">
                          {l.status}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {l.approvalStatus === "pending" && canApprove && (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setApproveErr(null);
                              setApproveLoan(l);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-zinc-800"
                          >
                            <Landmark className="h-3 w-3" /> Setujui &amp; Cairkan
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReject(l.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1.5 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                          >
                            <XCircle className="h-3 w-3" /> Tolak
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Input Kasbon */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
              <h3 className="text-sm font-bold text-zinc-900">
                Input Pengajuan Kasbon Karyawan
              </h3>
              <button type="button" onClick={() => setCreateOpen(false)}>
                <X className="h-4 w-4 text-zinc-400" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="mt-4 space-y-3 text-xs">
              {createErr && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-700">
                  {createErr}
                </div>
              )}
              <div>
                <label className="mb-1 block font-medium text-zinc-700">
                  Karyawan *
                </label>
                <select
                  required
                  value={empId}
                  onChange={(e) => setEmpId(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2"
                >
                  {employees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.fullName} ({e.nik})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium text-zinc-700">
                    Pokok Pinjaman (Rp) *
                  </label>
                  <input
                    type="text"
                    required
                    value={principal}
                    onChange={(e) => setPrincipal(onlyDigits(e.target.value))}
                    placeholder="3000000"
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-zinc-700">
                    Cicilan / Bulan (Rp) *
                  </label>
                  <input
                    type="text"
                    required
                    value={installment}
                    onChange={(e) => setInstallment(onlyDigits(e.target.value))}
                    placeholder="1000000"
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-medium text-zinc-700">
                  Mulai Dipotong Sejak Tanggal *
                </label>
                <input
                  type="date"
                  required
                  value={startPeriod}
                  onChange={(e) => setStartPeriod(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-zinc-700">
                  Keperluan Kasbon *
                </label>
                <textarea
                  rows={2}
                  required
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Jelaskan keperluan pengajuan kasbon..."
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-lg border border-zinc-200 px-3.5 py-2 font-medium text-zinc-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="rounded-lg bg-zinc-900 px-4 py-2 font-semibold text-white disabled:opacity-50"
                >
                  {creating ? "Menyimpan..." : "Simpan Pengajuan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Setujui & Cairkan */}
      {approveLoan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
            <h3 className="text-sm font-bold text-zinc-900">
              Setujui &amp; Cairkan Kasbon — {approveLoan.employeeName}
            </h3>
            <p className="mt-1 text-xs text-zinc-500">
              Nominal Pencairan: <strong>{formatRupiah(approveLoan.principal)}</strong> •
              Cicilan: <strong>{formatRupiah(approveLoan.monthlyInstallment)}/bln</strong>
            </p>
            <form onSubmit={handleDisburse} className="mt-4 space-y-3 text-xs">
              {approveErr && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-700">
                  {approveErr}
                </div>
              )}
              <div>
                <label className="mb-1 block font-medium text-zinc-700">
                  Pilih Rekening Kas / Bank Sumber Pencairan *
                </label>
                <select
                  required
                  value={cashAccountId}
                  onChange={(e) => setCashAccountId(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2"
                >
                  <option value="">-- Pilih Rekening --</option>
                  {cashAccounts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} — {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setApproveLoan(null)}
                  className="rounded-lg border border-zinc-200 px-3.5 py-2 font-medium text-zinc-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={approving}
                  className="rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {approving ? "Mencairkan..." : "Setujui, Cairkan & Jurnal"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

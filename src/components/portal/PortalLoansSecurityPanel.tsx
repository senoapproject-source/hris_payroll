"use client";

import { useState, FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  FileText,
  KeyRound,
  LogOut,
  Plus,
  ShieldCheck,
  Trash2,
  WalletCards,
  X,
} from "lucide-react";
import { formatDateID, formatRupiah } from "@/lib/format";
import { onlyDigits } from "@/lib/input-format";

export interface PortalLoanItem {
  id: string;
  principal: string;
  monthlyInstallment: string;
  remaining: string;
  startPeriod: string;
  status: string;
  approvalStatus: string;
  note: string | null;
}

export function PortalLoansSecurityPanel({
  employeeId,
  currentYear,
  loans,
  hasTotp,
}: {
  employeeId: string;
  currentYear: number;
  loans: PortalLoanItem[];
  hasTotp: boolean;
}) {
  const router = useRouter();
  const today = new Date().toISOString().slice(0, 10);

  // Kasbon
  const [loanModal, setLoanModal] = useState(false);
  const [principal, setPrincipal] = useState("");
  const [installment, setInstallment] = useState("");
  const [startPeriod, setStartPeriod] = useState(today);
  const [note, setNote] = useState("");
  const [loanErr, setLoanErr] = useState<string | null>(null);
  const [loanSaving, setLoanSaving] = useState(false);

  // 2FA TOTP
  const [totpModal, setTotpModal] = useState(false);
  const [totpSecret, setTotpSecret] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [totpErr, setTotpErr] = useState<string | null>(null);
  const [totpBusy, setTotpBusy] = useState(false);

  async function submitLoan(e: FormEvent) {
    e.preventDefault();
    setLoanErr(null);
    setLoanSaving(true);
    try {
      const res = await fetch("/api/loans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          principal,
          monthlyInstallment: installment,
          startPeriod,
          note,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setLoanErr(json.error || "Gagal mengajukan kasbon.");
      } else {
        setLoanModal(false);
        setPrincipal("");
        setInstallment("");
        setNote("");
        router.refresh();
      }
    } finally {
      setLoanSaving(false);
    }
  }

  async function cancelLoan(id: string) {
    if (!window.confirm("Batalkan pengajuan kasbon ini?")) return;
    const res = await fetch(`/api/loans/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "cancel" }),
    });
    if (res.ok) router.refresh();
  }

  async function startTotpSetup() {
    setTotpErr(null);
    setTotpBusy(true);
    try {
      const res = await fetch("/api/auth/totp");
      const json = await res.json();
      if (res.ok && json.data?.secret) {
        setTotpSecret(json.data.secret);
        setTotpCode("");
        setTotpModal(true);
      }
    } finally {
      setTotpBusy(false);
    }
  }

  async function confirmTotp(e: FormEvent) {
    e.preventDefault();
    setTotpErr(null);
    setTotpBusy(true);
    try {
      const res = await fetch("/api/auth/totp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ secret: totpSecret, code: totpCode }),
      });
      const json = await res.json();
      if (!res.ok) {
        setTotpErr(json.error || "Kode 6 digit tidak valid.");
      } else {
        setTotpModal(false);
        router.refresh();
      }
    } finally {
      setTotpBusy(false);
    }
  }

  async function disableTotp() {
    if (!window.confirm("Nonaktifkan Autentikasi Dua Faktor (2FA) pada akun Anda?"))
      return;
    const res = await fetch("/api/auth/totp", { method: "DELETE" });
    if (res.ok) router.refresh();
  }

  async function logoutAllDevices() {
    if (!window.confirm("Keluar dari semua perangkat yang sedang login?")) return;
    await fetch("/api/auth/logout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ allDevices: true }),
    });
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      {/* Kasbon Saya */}
      <div className="rounded-xl border border-zinc-200 bg-white">
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <WalletCards className="h-4 w-4 text-zinc-500" />
            <h2 className="text-sm font-semibold text-zinc-900">Kasbon Saya</h2>
          </div>
          <button
            type="button"
            onClick={() => {
              setLoanErr(null);
              setLoanModal(true);
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-zinc-800"
          >
            <Plus className="h-3.5 w-3.5" />
            Ajukan Kasbon
          </button>
        </div>

        {loans.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-zinc-500">
            Belum ada pengajuan atau cicilan kasbon aktif.
          </div>
        ) : (
          <div className="divide-y divide-zinc-100">
            {loans.map((l) => (
              <div
                key={l.id}
                className="flex items-start justify-between gap-3 px-5 py-3.5 text-xs"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-semibold text-zinc-900">
                      Pokok {formatRupiah(l.principal)}
                    </span>
                    <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-600">
                      Cicilan {formatRupiah(l.monthlyInstallment)}/bln
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        l.approvalStatus === "pending"
                          ? "bg-amber-50 text-amber-700"
                          : l.status === "lunas"
                            ? "bg-emerald-50 text-emerald-700"
                            : l.status === "aktif"
                              ? "bg-blue-50 text-blue-700"
                              : "bg-zinc-100 text-zinc-600"
                      }`}
                    >
                      {l.approvalStatus === "pending"
                        ? "Menunggu Finance"
                        : l.status}
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] text-zinc-600">
                    Sisa Saldo: <strong>{formatRupiah(l.remaining)}</strong> • Mulai{" "}
                    {formatDateID(l.startPeriod)}
                  </div>
                  {l.note && (
                    <div className="mt-0.5 text-[11px] text-zinc-400">
                      {l.note}
                    </div>
                  )}
                </div>
                {l.approvalStatus === "pending" && (
                  <button
                    type="button"
                    onClick={() => cancelLoan(l.id)}
                    className="rounded p-1 text-zinc-400 hover:bg-red-50 hover:text-red-600"
                    title="Batalkan pengajuan"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Dokumen Pajak 1721-A1 & Keamanan Akun (2FA TOTP) */}
      <div className="space-y-4">
        <div className="rounded-xl border border-zinc-200 bg-white p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-zinc-500" />
                <h2 className="text-sm font-semibold text-zinc-900">
                  Bukti Potong Pajak Tahunan (1721-A1)
                </h2>
              </div>
              <p className="mt-1 text-xs text-zinc-500">
                Unduh / cetak Formulir 1721-A1 untuk pelaporan SPT Tahunan PPh Orang Pribadi Anda.
              </p>
            </div>
            <Link
              href={`/pajak-bpjs/1721-a1/${employeeId}?year=${currentYear}`}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-800 hover:bg-zinc-50"
            >
              <FileText className="h-3.5 w-3.5" />
              1721-A1 ({currentYear})
            </Link>
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            <h2 className="text-sm font-semibold text-zinc-900">
              Keamanan Akun &amp; Sesi Perangkat
            </h2>
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            Lindungi akun dengan kode 6 digit Google / Microsoft Authenticator (2FA TOTP).
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {hasTotp ? (
              <button
                type="button"
                onClick={disableTotp}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
              >
                <KeyRound className="h-3.5 w-3.5" />
                2FA Aktif (Klik untuk Nonaktifkan)
              </button>
            ) : (
              <button
                type="button"
                disabled={totpBusy}
                onClick={startTotpSetup}
                className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50"
              >
                <KeyRound className="h-3.5 w-3.5" />
                Aktifkan 2FA Authenticator
              </button>
            )}
            <button
              type="button"
              onClick={logoutAllDevices}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              Keluar Semua Perangkat
            </button>
          </div>
        </div>
      </div>

      {/* Modal Kasbon */}
      {loanModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
              <h3 className="text-sm font-bold text-zinc-900">
                Ajukan Kasbon Karyawan
              </h3>
              <button type="button" onClick={() => setLoanModal(false)}>
                <X className="h-4 w-4 text-zinc-400" />
              </button>
            </div>
            <form onSubmit={submitLoan} className="mt-4 space-y-3 text-xs">
              {loanErr && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-700">
                  {loanErr}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium text-zinc-700">
                    Nominal Pinjaman (Rp) *
                  </label>
                  <input
                    type="text"
                    required
                    value={principal}
                    onChange={(e) => setPrincipal(onlyDigits(e.target.value))}
                    placeholder="2000000"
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
                    placeholder="500000"
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-medium text-zinc-700">
                  Mulai Potong Gaji Sejak *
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
                  onClick={() => setLoanModal(false)}
                  className="rounded-lg border border-zinc-200 px-3.5 py-2 font-medium text-zinc-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={loanSaving}
                  className="rounded-lg bg-zinc-900 px-4 py-2 font-semibold text-white disabled:opacity-50"
                >
                  {loanSaving ? "Mengirim..." : "Kirim ke Finance"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Setup 2FA */}
      {totpModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
              <h3 className="text-sm font-bold text-zinc-900">
                Aktifkan 2FA Authenticator (TOTP)
              </h3>
              <button type="button" onClick={() => setTotpModal(false)}>
                <X className="h-4 w-4 text-zinc-400" />
              </button>
            </div>
            <div className="mt-3 space-y-2 text-xs text-zinc-600">
              <p>
                1. Buka aplikasi <strong>Google Authenticator</strong> atau{" "}
                <strong>Authy</strong>, pilih <em>Enter setup key</em>.
              </p>
              <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 font-mono text-xs font-bold tracking-wider text-zinc-900 select-all">
                {totpSecret}
              </div>
              <p>2. Masukkan kode 6 digit yang muncul di aplikasi:</p>
            </div>
            <form onSubmit={confirmTotp} className="mt-3 space-y-3 text-xs">
              {totpErr && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-700">
                  {totpErr}
                </div>
              )}
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={totpCode}
                onChange={(e) => setTotpCode(onlyDigits(e.target.value).slice(0, 6))}
                placeholder="6 digit kode OTP"
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-center font-mono text-base tracking-widest"
              />
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setTotpModal(false)}
                  className="rounded-lg border border-zinc-200 px-3.5 py-2 font-medium text-zinc-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={totpBusy}
                  className="rounded-lg bg-zinc-900 px-4 py-2 font-semibold text-white disabled:opacity-50"
                >
                  {totpBusy ? "Memverifikasi..." : "Verifikasi & Aktifkan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

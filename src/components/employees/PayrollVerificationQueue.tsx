"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  ExternalLink,
  RotateCcw,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import type { PayrollDiffMap } from "@/lib/payroll-verification";

interface VerificationItem {
  id: string;
  nik: string;
  fullName: string;
  status: string;
  hireDate: string;
  bankName: string | null;
  bankAccountNo: string | null;
  ptkpStatus: string;
  npwp: string | null;
  bpjsKesNo: string | null;
  bpjsTkNo: string | null;
  baseSalary: string | null;
  allowancePosition: string | null;
  allowanceTransport: string | null;
  allowanceMeal: string | null;
  belowUmk: boolean;
  payrollCheckStatus: string;
  payrollCheckNote: string | null;
  payrollCheckedAt: string | null;
  payrollCheckerName: string | null;
  payrollChangedAt: string | null;
  payrollChangerName: string | null;
  payrollChangedByMe: boolean;
  payrollDiff: PayrollDiffMap | null;
  pendingCompensation: {
    id: string;
    baseSalary: string;
    allowancePosition: string;
    allowanceTransport: string;
    allowanceMeal: string;
    reason: string;
    effectiveFrom: string;
  } | null;
  activePlacement: {
    clientName: string;
    clientCode: string;
    position: string | null;
    location: string | null;
    contractNo: string | null;
    rateCard: {
      roleName: string;
      billingRate: string;
      billingUnit: string;
    } | null;
  } | null;
}

interface Counts {
  pending: number;
  revision: number;
  verified: number;
}

interface UmkRef {
  code: string;
  amount: number | null;
}

function formatRp(val: string | number | null | undefined): string {
  if (val === null || val === undefined || val === "") return "—";
  const n = Number(val);
  if (!Number.isFinite(n)) return "—";
  return `Rp ${n.toLocaleString("id-ID")}`;
}

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function PayrollVerificationQueue({ canVerify }: { canVerify: boolean }) {
  const router = useRouter();
  const [tab, setTab] = useState<"pending" | "revision" | "verified">("pending");
  const [items, setItems] = useState<VerificationItem[]>([]);
  const [counts, setCounts] = useState<Counts>({
    pending: 0,
    revision: 0,
    verified: 0,
  });
  const [umkRef, setUmkRef] = useState<UmkRef | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [revisionOpenId, setRevisionOpenId] = useState<string | null>(null);
  const [revisionNote, setRevisionNote] = useState("");

  const fetchQueue = useCallback(async (statusTab: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/employees/payroll-check?status=${encodeURIComponent(statusTab)}`
      );
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Gagal memuat antrean verifikasi payroll.");
        return;
      }
      setItems(json.data || []);
      setCounts(json.counts || { pending: 0, revision: 0, verified: 0 });
      setUmkRef(json.umkRef || null);
    } catch {
      setError("Gagal terhubung ke server.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchQueue(tab);
  }, [tab, fetchQueue]);

  async function submitDecision(
    empId: string,
    decision: "verified" | "revision",
    note?: string
  ) {
    setBusyId(empId);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch(`/api/employees/${empId}/payroll-check`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, note }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Gagal memproses verifikasi.");
        return;
      }
      setFeedback(json.message || "Status verifikasi berhasil diperbarui.");
      setRevisionOpenId(null);
      setRevisionNote("");
      await fetchQueue(tab);
      router.refresh();
    } catch {
      setError("Terjadi kesalahan jaringan.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* Tab ringkasan */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => setTab("pending")}
          className={`flex items-center justify-between rounded-xl border p-4 text-left transition ${
            tab === "pending"
              ? "border-amber-400 bg-amber-50/70 ring-1 ring-amber-400"
              : "border-zinc-200 bg-white hover:bg-zinc-50"
          }`}
        >
          <div>
            <div className="text-xs font-medium text-amber-800">
              Menunggu Cek Finance
            </div>
            <div className="mt-1 text-2xl font-bold text-zinc-900">
              {counts.pending}
            </div>
          </div>
          <Clock className="h-6 w-6 text-amber-500" />
        </button>

        <button
          type="button"
          onClick={() => setTab("revision")}
          className={`flex items-center justify-between rounded-xl border p-4 text-left transition ${
            tab === "revision"
              ? "border-red-400 bg-red-50/70 ring-1 ring-red-400"
              : "border-zinc-200 bg-white hover:bg-zinc-50"
          }`}
        >
          <div>
            <div className="text-xs font-medium text-red-700">
              Perlu Perbaikan HR
            </div>
            <div className="mt-1 text-2xl font-bold text-zinc-900">
              {counts.revision}
            </div>
          </div>
          <RotateCcw className="h-6 w-6 text-red-500" />
        </button>

        <button
          type="button"
          onClick={() => setTab("verified")}
          className={`flex items-center justify-between rounded-xl border p-4 text-left transition ${
            tab === "verified"
              ? "border-emerald-400 bg-emerald-50/70 ring-1 ring-emerald-400"
              : "border-zinc-200 bg-white hover:bg-zinc-50"
          }`}
        >
          <div>
            <div className="text-xs font-medium text-emerald-700">
              Siap Payroll
            </div>
            <div className="mt-1 text-2xl font-bold text-zinc-900">
              {counts.verified}
            </div>
          </div>
          <CheckCircle2 className="h-6 w-6 text-emerald-600" />
        </button>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {feedback && (
        <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-zinc-200 bg-white p-10 text-center text-sm text-zinc-500">
          Memuat data verifikasi payroll...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-zinc-200 bg-white p-10 text-center text-sm text-zinc-500">
          {tab === "pending"
            ? "Tidak ada karyawan yang menunggu pengecekan Finance."
            : tab === "revision"
              ? "Tidak ada karyawan yang sedang menunggu perbaikan HR."
              : "Belum ada karyawan berstatus Siap Payroll."}
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((emp) => {
            const diffEntries = emp.payrollDiff
              ? Object.entries(emp.payrollDiff)
              : [];
            const isBusy = busyId === emp.id;
            const isRevisionOpen = revisionOpenId === emp.id;

            return (
              <div
                key={emp.id}
                className="rounded-xl border border-zinc-200 bg-white p-5 shadow-2xs"
              >
                {/* Header */}
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-zinc-100 pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/karyawan/${emp.id}`}
                        className="inline-flex items-center gap-1.5 text-base font-semibold text-zinc-900 hover:underline"
                      >
                        {emp.fullName}
                        <ExternalLink className="h-3.5 w-3.5 text-zinc-400" />
                      </Link>
                      <span className="rounded bg-zinc-100 px-2 py-0.5 font-mono text-xs text-zinc-700">
                        {emp.nik}
                      </span>
                      {emp.payrollCheckStatus === "pending" && (
                        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                          Menunggu Cek Finance
                        </span>
                      )}
                      {emp.payrollCheckStatus === "revision" && (
                        <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-medium text-red-700">
                          Perlu Perbaikan HR
                        </span>
                      )}
                      {emp.payrollCheckStatus === "verified" && (
                        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                          Siap Payroll
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-xs text-zinc-500">
                      Masuk: {formatDate(emp.hireDate)}
                      {emp.payrollChangerName && (
                        <>
                          {" "}
                          · Diinput/diubah oleh{" "}
                          <span className="font-medium text-zinc-700">
                            {emp.payrollChangerName}
                          </span>{" "}
                          ({formatDate(emp.payrollChangedAt)})
                        </>
                      )}
                      {emp.payrollCheckerName && (
                        <>
                          {" "}
                          · Terakhir dicek oleh{" "}
                          <span className="font-medium text-zinc-700">
                            {emp.payrollCheckerName}
                          </span>{" "}
                          ({formatDate(emp.payrollCheckedAt)})
                        </>
                      )}
                    </div>
                  </div>

                  {canVerify && emp.payrollCheckStatus !== "verified" && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => submitDecision(emp.id, "verified")}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        {isBusy ? "Memproses..." : "Data Benar"}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setRevisionOpenId(isRevisionOpen ? null : emp.id);
                          setRevisionNote(emp.payrollCheckNote || "");
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-100 disabled:opacity-50"
                      >
                        <RotateCcw className="h-4 w-4" />
                        Minta Perbaikan
                      </button>
                    </div>
                  )}
                </div>

                {/* Catatan revisi jika ada */}
                {emp.payrollCheckStatus === "revision" && emp.payrollCheckNote && (
                  <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
                    <span className="font-semibold">Catatan perbaikan Finance: </span>
                    {emp.payrollCheckNote}
                  </div>
                )}

                {/* Diff nilai lama -> nilai baru */}
                {diffEntries.length > 0 && (
                  <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50/70 p-3">
                    <div className="mb-1.5 text-xs font-semibold text-amber-900">
                      Perubahan Data Payroll (Nilai Lama → Nilai Baru)
                    </div>
                    <div className="space-y-1 text-xs">
                      {diffEntries.map(([key, d]) => (
                        <div
                          key={key}
                          className="flex flex-wrap items-center gap-1.5 text-zinc-700"
                        >
                          <span className="font-medium text-zinc-900">
                            {d.label}:
                          </span>
                          <span className="rounded bg-white px-1.5 py-0.5 font-mono text-zinc-500 line-through">
                            {d.old || "(kosong)"}
                          </span>
                          <ArrowRight className="h-3 w-3 text-amber-700" />
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 font-mono font-semibold text-amber-950">
                            {d.new || "(kosong)"}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Checklist Detail Payroll */}
                <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
                  {/* 1. Gaji & Tunjangan */}
                  <div className="rounded-lg border border-zinc-200 bg-zinc-50/60 p-3">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                      Gaji & Tunjangan
                    </div>
                    <div className="mt-1.5 space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span className="text-zinc-500">Gaji Pokok</span>
                        <span className="font-semibold text-zinc-900">
                          {formatRp(emp.baseSalary)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-zinc-500">Tunj. Jabatan</span>
                        <span className="text-zinc-800">
                          {formatRp(emp.allowancePosition)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-zinc-500">Tunj. Transport</span>
                        <span className="text-zinc-800">
                          {formatRp(emp.allowanceTransport)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-zinc-500">Tunj. Makan</span>
                        <span className="text-zinc-800">
                          {formatRp(emp.allowanceMeal)}
                        </span>
                      </div>
                    </div>
                    {emp.belowUmk && umkRef?.amount && (
                      <div className="mt-2 flex items-start gap-1 rounded bg-red-50 px-2 py-1 text-[11px] text-red-700">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>
                          Di bawah UMK ({umkRef.code}: {formatRp(umkRef.amount)})
                        </span>
                      </div>
                    )}
                    {emp.pendingCompensation && (
                      <div className="mt-2 rounded bg-blue-50 px-2 py-1 text-[11px] text-blue-700">
                        Gaji awal ikut disetujui saat klik <b>Data Benar</b>.
                      </div>
                    )}
                  </div>

                  {/* 2. Rekening Bank */}
                  <div className="rounded-lg border border-zinc-200 bg-zinc-50/60 p-3">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                      Rekening Transfer
                    </div>
                    <div className="mt-1.5 space-y-1 text-xs">
                      <div>
                        <div className="text-zinc-500">Bank</div>
                        <div className="font-semibold text-zinc-900">
                          {emp.bankName || (
                            <span className="text-amber-700">Belum diisi</span>
                          )}
                        </div>
                      </div>
                      <div>
                        <div className="text-zinc-500">No. Rekening</div>
                        <div className="font-mono font-semibold text-zinc-900">
                          {emp.bankAccountNo || (
                            <span className="font-sans text-amber-700">
                              Belum diisi
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 3. Pajak & BPJS */}
                  <div className="rounded-lg border border-zinc-200 bg-zinc-50/60 p-3">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                      Pajak & BPJS
                    </div>
                    <div className="mt-1.5 space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span className="text-zinc-500">PTKP</span>
                        <span className="font-semibold text-zinc-900">
                          {emp.ptkpStatus}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-zinc-500">NPWP</span>
                        <span className="truncate font-mono text-zinc-800">
                          {emp.npwp || "—"}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-zinc-500">BPJS Kes</span>
                        <span className="truncate font-mono text-zinc-800">
                          {emp.bpjsKesNo || "—"}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-zinc-500">BPJS TK</span>
                        <span className="truncate font-mono text-zinc-800">
                          {emp.bpjsTkNo || "—"}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* 4. Penempatan & Rate Card Klien */}
                  <div className="rounded-lg border border-zinc-200 bg-zinc-50/60 p-3">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                      Penempatan & Rate Card
                    </div>
                    {emp.activePlacement ? (
                      <div className="mt-1.5 space-y-1 text-xs">
                        <div className="font-semibold text-zinc-900">
                          {emp.activePlacement.clientName}
                        </div>
                        <div className="text-zinc-600">
                          {emp.activePlacement.position || "—"}
                          {emp.activePlacement.location
                            ? ` · ${emp.activePlacement.location}`
                            : ""}
                        </div>
                        {emp.activePlacement.rateCard ? (
                          <div className="mt-1 rounded bg-white px-2 py-1 text-[11px] text-zinc-700 ring-1 ring-zinc-200">
                            Rate Card ({emp.activePlacement.rateCard.roleName}):{" "}
                            <span className="font-semibold text-zinc-900">
                              {formatRp(emp.activePlacement.rateCard.billingRate)}
                            </span>
                            /{emp.activePlacement.rateCard.billingUnit}
                          </div>
                        ) : (
                          <div className="text-[11px] text-zinc-400">
                            Belum ada rate card pada kontrak klien.
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="mt-1.5 text-xs text-zinc-400">
                        Belum ada penempatan aktif.
                      </div>
                    )}
                  </div>
                </div>

                {/* Peringatan SoD jika penginput = user saat ini */}
                {canVerify &&
                  emp.payrollChangedByMe &&
                  emp.payrollCheckStatus !== "verified" && (
                    <div className="mt-3 flex items-center gap-1.5 text-xs text-zinc-500">
                      <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
                      <span>
                        Anda adalah penginput terakhir data ini. Jika ada ≥ 2
                        approver aktif, verifikasi harus dilakukan oleh staf
                        Finance/Owner lain (SoD).
                      </span>
                    </div>
                  )}

                {/* Form catatan perbaikan */}
                {isRevisionOpen && (
                  <div className="mt-4 rounded-lg border border-red-200 bg-red-50/50 p-3">
                    <label className="block text-xs font-semibold text-red-900">
                      Catatan Perbaikan untuk HR (wajib diisi)
                    </label>
                    <textarea
                      rows={2}
                      value={revisionNote}
                      onChange={(e) => setRevisionNote(e.target.value)}
                      placeholder="Contoh: Nomor rekening BCA hanya 8 digit, seharusnya 10 digit. Mohon cek buku tabungan."
                      className="mt-1.5 w-full rounded-lg border border-red-200 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-red-400 focus:outline-none"
                    />
                    <div className="mt-2 flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setRevisionOpenId(null);
                          setRevisionNote("");
                        }}
                        className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                      >
                        Batal
                      </button>
                      <button
                        type="button"
                        disabled={isBusy || revisionNote.trim().length < 3}
                        onClick={() =>
                          submitDecision(emp.id, "revision", revisionNote.trim())
                        }
                        className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                      >
                        Kirim ke HR
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

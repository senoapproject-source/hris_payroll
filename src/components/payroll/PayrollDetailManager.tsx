"use client";

import { useState, useMemo, Fragment } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Calculator,
  CheckCircle2,
  XCircle,
  Lock,
  Search,
  ChevronDown,
  ChevronRight,
  AlertTriangle,
  ShieldCheck,
  History,
  FileText,
  X,
  Plus,
  Trash2,
  SlidersHorizontal,
  Download,
  Printer,
} from "lucide-react";
import { formatRupiah, formatDateID } from "@/lib/format";
import { onlyDigits } from "@/lib/input-format";
import {
  PayrollDisbursementControls,
  type DisburseCashAccount,
} from "@/components/payroll/PayrollDisbursementControls";

export interface SlipLineItem {
  id: string;
  componentCode: string;
  componentName: string;
  componentType: string;
  amount: string;
}

export interface SlipRow {
  id: string;
  employeeId: string;
  employeeNo: string;
  fullName: string;
  ptkpStatus: string;
  position: string;
  workLocation: string;
  hasBpjsKes: boolean;
  hasBpjsTk: boolean;
  basicSalary: string;
  allowancesTotal: string;
  overtimeBonusTotal: string;
  grossTotal: string;
  bpjsEmployeeTotal: string;
  bpjsCompanyTotal: string;
  pph21Total: string;
  deductionTotal: string;
  takeHomePay: string;
  lines: SlipLineItem[];
}

export interface ApprovalItem {
  id: string;
  step: string;
  decision: string;
  note: string | null;
  decidedAt: string;
  deciderName: string;
}

export interface PeriodInputItem {
  id: string;
  employeeId: string;
  employeeNik: string;
  employeeName: string;
  componentId: number;
  componentCode: string;
  componentName: string;
  componentKind: string;
  amount: string;
  note: string | null;
  createdAt: string;
}

export interface PayrollPeriodDetail {
  id: string;
  clientId: string;
  clientCode: string;
  clientName: string;
  year: number;
  month: number;
  periodType?: string;
  disbursedAt?: string | null;
  cashAccounts?: DisburseCashAccount[];
  payDate: string;
  status: string;
  lockedAt: string | null;
  lockerName: string | null;
  activePlacementCount: number;
  payStructureCount: number;
  periodInputs: PeriodInputItem[];
  eligibleEmployees: { id: string; nik: string; fullName: string }[];
  adjustableComponents: { id: number; code: string; name: string; kind: string }[];
  latestRun: {
    id: string;
    revisionNo: number;
    calculatedAt: string;
    calculatorName: string;
    asOfDate: string | null;
    slips: SlipRow[];
    verificationSummary?: {
      unverifiedEmployees: Array<{
        id: string;
        nik: string;
        fullName: string;
        status: string;
        note: string | null;
      }>;
      staleEmployees: Array<{
        id: string;
        nik: string;
        fullName: string;
        changedAt: string;
      }>;
      needsRecalculation: boolean;
      canFinanceApprove: boolean;
    };
    approvals: ApprovalItem[];
  } | null;
}

interface Props {
  period: PayrollPeriodDetail;
  userRoles: string[];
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

const STEPS = [
  { key: "draft", label: "1. Draft & Input" },
  { key: "calculated", label: "2. Hitung" },
  { key: "hr_reviewed", label: "3. Review HR" },
  { key: "finance_approved", label: "4. Persetujuan Finance" },
  { key: "locked", label: "5. Kunci Periode" },
];

const STATUS_INDEX: Record<string, number> = {
  draft: 0,
  calculated: 1,
  hr_reviewed: 2,
  finance_approved: 3,
  locked: 4,
};

const STEP_LABELS: Record<string, string> = {
  hr_review: "Review HR",
  finance_approval: "Persetujuan Finance",
};

export function PayrollDetailManager({ period, userRoles }: Props) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [expandedSlipId, setExpandedSlipId] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Modal state for reject or lock confirmation
  const [confirmModal, setConfirmModal] = useState<
    null | { type: "reject" } | { type: "lock" }
  >(null);
  const [actionNote, setActionNote] = useState("");

  // Modal state for Penyesuaian Periode (potongan absen, potongan lain, lembur, bonus)
  const [adjustModalOpen, setAdjustModalOpen] = useState(false);
  const [adjEmpId, setAdjEmpId] = useState(
    period.eligibleEmployees[0]?.id || ""
  );
  const [adjCompId, setAdjCompId] = useState<string>(
    String(
      period.adjustableComponents.find((c) => c.code === "DED_OTHER")?.id ||
        period.adjustableComponents[0]?.id ||
        ""
    )
  );
  const [adjAmount, setAdjAmount] = useState("");
  const [adjNote, setAdjNote] = useState("");
  const [adjError, setAdjError] = useState("");

  const isAdmin = userRoles.includes("admin");
  const isHr = isAdmin || userRoles.includes("hr");
  const isFinance = isAdmin || userRoles.includes("finance");
  const canAdjust = period.status !== "locked" && (isHr || isFinance);

  function openAdjustModal(presetEmployeeId?: string) {
    setAdjError("");
    setAdjEmpId(presetEmployeeId || period.eligibleEmployees[0]?.id || "");
    const defaultDed =
      period.adjustableComponents.find((c) => c.code === "DED_ABSENCE") ||
      period.adjustableComponents.find((c) => c.code === "DED_OTHER") ||
      period.adjustableComponents[0];
    setAdjCompId(defaultDed ? String(defaultDed.id) : "");
    setAdjAmount("");
    setAdjNote("");
    setAdjustModalOpen(true);
  }

  async function handleSaveAdjustment(e: React.FormEvent) {
    e.preventDefault();
    setAdjError("");
    if (!adjEmpId || !adjCompId || !adjAmount) {
      setAdjError("Karyawan, komponen, dan nominal wajib diisi.");
      return;
    }
    setBusyAction("add_input");
    try {
      const res = await fetch(`/api/payroll/periods/${period.id}/inputs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeId: adjEmpId,
          componentId: Number(adjCompId),
          amount: adjAmount,
          note: adjNote.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setAdjError(json.error || "Gagal menyimpan penyesuaian.");
      } else {
        setAdjustModalOpen(false);
        setFeedback({
          type: "success",
          text: "Penyesuaian periode berhasil disimpan. Klik 'Hitung Ulang (Revisi)' untuk memperbarui angka payroll.",
        });
        router.refresh();
      }
    } catch {
      setAdjError("Terjadi kesalahan jaringan.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDeleteAdjustment(inputId: string) {
    setBusyAction(`del_${inputId}`);
    try {
      const res = await fetch(
        `/api/payroll/periods/${period.id}/inputs?inputId=${encodeURIComponent(
          inputId
        )}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        setFeedback({
          type: "success",
          text: "Penyesuaian dihapus. Klik 'Hitung Ulang (Revisi)' untuk memperbarui slip.",
        });
        router.refresh();
      }
    } finally {
      setBusyAction(null);
    }
  }

  const currentStepIdx = STATUS_INDEX[period.status] ?? 0;
  const slips = period.latestRun?.slips ?? [];

  const totals = useMemo(() => {
    let gross = 0n;
    let bpjsEmp = 0n;
    let bpjsComp = 0n;
    let pph21 = 0n;
    let deduction = 0n;
    let thp = 0n;

    for (const s of slips) {
      gross += BigInt(s.grossTotal);
      bpjsEmp += BigInt(s.bpjsEmployeeTotal);
      bpjsComp += BigInt(s.bpjsCompanyTotal);
      pph21 += BigInt(s.pph21Total);
      deduction += BigInt(s.deductionTotal);
      thp += BigInt(s.takeHomePay);
    }
    return { gross, bpjsEmp, bpjsComp, pph21, deduction, thp };
  }, [slips]);

  const filteredSlips = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return slips;
    return slips.filter(
      (s) =>
        s.fullName.toLowerCase().includes(q) ||
        s.employeeNo.toLowerCase().includes(q) ||
        s.position.toLowerCase().includes(q) ||
        s.workLocation.toLowerCase().includes(q)
    );
  }, [slips, search]);

  async function handleCalculate() {
    setFeedback(null);
    setBusyAction("calculate");
    try {
      const res = await fetch(`/api/payroll/periods/${period.id}/calculate`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: json.error || "Gagal menghitung payroll.",
        });
      } else {
        setFeedback({
          type: "success",
          text: `Perhitungan selesai (Revisi #${json.data.revisionNo}, ${json.data.employeeCount} karyawan).`,
        });
        router.refresh();
      }
    } catch {
      setFeedback({ type: "error", text: "Terjadi kesalahan jaringan." });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleWorkflow(
    action: "hr_approve" | "finance_approve" | "reject" | "lock",
    note?: string
  ) {
    setFeedback(null);
    setBusyAction(action);
    try {
      const res = await fetch(`/api/payroll/periods/${period.id}/workflow`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          note: note?.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: json.error || "Gagal memperbarui status payroll.",
        });
      } else {
        const msgMap: Record<typeof action, string> = {
          hr_approve:
            "Review HR disetujui. Menunggu persetujuan Finance.",
          finance_approve:
            "Persetujuan Finance tercatat. Periode siap dikunci.",
          reject:
            "Periode dikembalikan ke status Terhitung untuk revisi.",
          lock: "Periode payroll berhasil dikunci secara permanen.",
        };
        setFeedback({ type: "success", text: msgMap[action] });
        setConfirmModal(null);
        setActionNote("");
        router.refresh();
      }
    } catch {
      setFeedback({ type: "error", text: "Terjadi kesalahan jaringan." });
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <Link
            href="/payroll"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Kembali ke Daftar Payroll
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-semibold text-zinc-900">
              Payroll {MONTH_NAMES[period.month]} {period.year}
              {period.periodType === "thr" ? " — THR Keagamaan" : ""}
            </h1>
            {period.latestRun && (
              <span className="rounded-md bg-zinc-100 px-2 py-0.5 font-mono text-xs font-medium text-zinc-700">
                Revisi #{period.latestRun.revisionNo}
              </span>
            )}
            {period.status === "locked" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                <Lock className="h-3 w-3" />
                Terkunci Permanen
              </span>
            )}
          </div>
          <p className="text-sm text-zinc-500">
            <Link
              href={`/clients/${period.clientId}`}
              className="font-medium text-zinc-800 hover:underline"
            >
              {period.clientName}
            </Link>{" "}
            <span className="font-mono text-xs">({period.clientCode})</span> •
            Tanggal Gaji:{" "}
            <span className="font-medium text-zinc-700">
              {formatDateID(period.payDate)}
            </span>{" "}
            • Penempatan Aktif:{" "}
            <span className="font-medium text-zinc-700">
              {period.activePlacementCount} orang
            </span>
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {period.status !== "locked" && isHr && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleCalculate}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-xs font-medium text-zinc-800 transition hover:bg-zinc-50 disabled:opacity-50"
            >
              <Calculator className="h-3.5 w-3.5" />
              {busyAction === "calculate"
                ? "Menghitung..."
                : period.latestRun
                ? "Hitung Ulang (Revisi)"
                : "Hitung Payroll"}
            </button>
          )}

          {period.status === "calculated" && isHr && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => handleWorkflow("hr_approve")}
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-zinc-800 disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {busyAction === "hr_approve"
                ? "Memproses..."
                : "Setujui Review HR"}
            </button>
          )}

          {period.status === "hr_reviewed" && isFinance && (
            <button
              type="button"
              disabled={
                busyAction !== null ||
                (period.latestRun?.verificationSummary
                  ? !period.latestRun.verificationSummary.canFinanceApprove
                  : false)
              }
              title={
                period.latestRun?.verificationSummary &&
                !period.latestRun.verificationSummary.canFinanceApprove
                  ? "Terkunci: selesaikan verifikasi payroll karyawan atau hitung ulang terlebih dahulu."
                  : undefined
              }
              onClick={() => handleWorkflow("finance_approve")}
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {busyAction === "finance_approve"
                ? "Memproses..."
                : "Setujui Finance"}
            </button>
          )}

          {(period.status === "hr_reviewed" ||
            period.status === "finance_approved") &&
            (isHr || isFinance) && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => {
                  setActionNote("");
                  setConfirmModal({ type: "reject" });
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3.5 py-2 text-xs font-medium text-red-700 transition hover:bg-red-50 disabled:opacity-50"
              >
                <XCircle className="h-3.5 w-3.5" />
                Tolak / Revisi
              </button>
            )}

          <PayrollDisbursementControls
            periodId={period.id}
            status={period.status}
            disbursedAt={period.disbursedAt ?? null}
            totalThp={totals.thp.toString()}
            cashAccounts={period.cashAccounts ?? []}
            isFinance={isFinance}
          />

          {period.status === "finance_approved" && isFinance && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => setConfirmModal({ type: "lock" })}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-emerald-700 disabled:opacity-50"
            >
              <Lock className="h-3.5 w-3.5" />
              Kunci Periode (Final)
            </button>
          )}
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-medium ${
            feedback.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Fase 13.4: Peringatan karyawan belum Siap Payroll */}
      {period.status !== "locked" &&
        period.latestRun?.verificationSummary &&
        period.latestRun.verificationSummary.unverifiedEmployees.length > 0 && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="font-semibold">
                {period.latestRun.verificationSummary.unverifiedEmployees.length}{" "}
                karyawan belum Siap Payroll — tombol Setujui Finance terkunci
                sampai seluruhnya diverifikasi.
              </div>
              <Link
                href="/karyawan/verifikasi-payroll"
                className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
              >
                Buka Verifikasi Payroll
              </Link>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {period.latestRun.verificationSummary.unverifiedEmployees.map(
                (emp) => (
                  <Link
                    key={emp.id}
                    href={`/karyawan/${emp.id}`}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium hover:underline ${
                      emp.status === "revision"
                        ? "bg-red-100 text-red-800"
                        : "bg-amber-100 text-amber-900"
                    }`}
                  >
                    <span>
                      {emp.fullName} ({emp.nik})
                    </span>
                    <span>
                      ·{" "}
                      {emp.status === "revision"
                        ? "Perlu Perbaikan HR"
                        : "Menunggu Cek Finance"}
                    </span>
                  </Link>
                )
              )}
            </div>
          </div>
        )}

      {/* Fase 13.4: Peringatan data payroll berubah setelah dihitung */}
      {period.status !== "locked" &&
        period.latestRun?.verificationSummary?.needsRecalculation && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-900">
            <div className="font-semibold">
              Data payroll berubah setelah periode dihitung — harap klik Hitung
              Ulang (Revisi)
            </div>
            <p className="mt-1 text-red-800">
              Data rekening/PTKP/NPWP/BPJS untuk{" "}
              {period.latestRun.verificationSummary.staleEmployees
                .map((e) => `${e.fullName} (${e.nik})`)
                .join(", ")}{" "}
              berubah setelah payroll terakhir dihitung. Jalankan Hitung Ulang
              agar slip memakai data terbaru sebelum Finance menyetujui.
            </p>
          </div>
        )}

      {/* Prerequisite Warning */}
      {period.status === "draft" &&
        (period.payStructureCount === 0 ||
          period.activePlacementCount === 0) && (
          <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div className="space-y-1">
              <div className="font-semibold">
                Prasyarat sebelum menjalankan perhitungan payroll:
              </div>
              <ul className="list-inside list-disc space-y-0.5 text-amber-800">
                {period.activePlacementCount === 0 && (
                  <li>
                    Belum ada karyawan dengan penempatan aktif di client ini.
                    Tambahkan melalui menu{" "}
                    <Link href="/penempatan" className="font-semibold underline">
                      Penempatan
                    </Link>
                    .
                  </li>
                )}
                {period.payStructureCount === 0 && (
                  <li>
                    Belum ada Struktur Gaji (Gaji Pokok / Tunjangan) untuk
                    client ini. Atur di{" "}
                    <Link
                      href={`/clients/${period.clientId}`}
                      className="font-semibold underline"
                    >
                      Detail Client
                    </Link>
                    .
                  </li>
                )}
              </ul>
            </div>
          </div>
        )}

      {/* 5-Step Progress Indicator */}
      <div className="rounded-xl border border-zinc-200 bg-white p-4">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {STEPS.map((step, idx) => {
            const isCompleted = idx < currentStepIdx || period.status === "locked";
            const isCurrent = idx === currentStepIdx && period.status !== "locked";
            return (
              <div
                key={step.key}
                className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition ${
                  isCompleted
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : isCurrent
                    ? "border-zinc-900 bg-zinc-900 text-white"
                    : "border-zinc-200 bg-zinc-50 text-zinc-400"
                }`}
              >
                <span
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] ${
                    isCompleted
                      ? "bg-emerald-600 text-white"
                      : isCurrent
                      ? "bg-white text-zinc-900"
                      : "bg-zinc-200 text-zinc-500"
                  }`}
                >
                  {isCompleted ? "✓" : idx + 1}
                </span>
                <span className="truncate">{step.label.replace(/^\d+\.\s*/, "")}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-zinc-200 bg-white p-4">
          <div className="text-xs font-medium text-zinc-500">
            Total Gaji Bruto
          </div>
          <div className="mt-2 font-mono text-xl font-semibold text-zinc-900">
            {formatRupiah(totals.gross)}
          </div>
          <div className="mt-1 text-xs text-zinc-500">
            {slips.length} karyawan terhitung
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-4">
          <div className="text-xs font-medium text-zinc-500">
            Potongan BPJS Karyawan
          </div>
          <div className="mt-2 font-mono text-xl font-semibold text-zinc-900">
            {formatRupiah(totals.bpjsEmp)}
          </div>
          <div className="mt-1 text-xs text-zinc-500">
            Beban perusahaan: {formatRupiah(totals.bpjsComp)}
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-4">
          <div className="text-xs font-medium text-zinc-500">
            Total PPh 21 (TER)
          </div>
          <div className="mt-2 font-mono text-xl font-semibold text-zinc-900">
            {formatRupiah(totals.pph21)}
          </div>
          <div className="mt-1 text-xs text-zinc-500">
            Tarif efektif rata-rata PP 58/2023
          </div>
        </div>

        <div className="rounded-xl border border-zinc-900 bg-zinc-900 p-4 text-white">
          <div className="text-xs font-medium text-zinc-300">
            Total Take Home Pay
          </div>
          <div className="mt-2 font-mono text-xl font-semibold text-white">
            {formatRupiah(totals.thp)}
          </div>
          <div className="mt-1 text-xs text-zinc-400">
            Potongan lain: {formatRupiah(totals.deduction)}
          </div>
        </div>
      </div>

      {/* Rincian per Karyawan */}
      <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-zinc-900">
              Rincian Gaji per Karyawan
            </h2>
            <p className="text-xs text-zinc-500">
              Klik baris karyawan untuk melihat rincian komponen penghasilan dan
              potongan.
            </p>
          </div>
          {slips.length > 0 && (
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama, NIK, jabatan..."
                className="w-full rounded-lg border border-zinc-200 py-1.5 pl-8 pr-3 text-xs text-zinc-800 focus:border-zinc-900 focus:outline-none"
              />
            </div>
          )}
        </div>

        {slips.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <FileText className="mx-auto h-8 w-8 text-zinc-300" />
            <div className="mt-2 text-sm font-medium text-zinc-900">
              Belum ada hasil perhitungan
            </div>
            <p className="mt-1 text-xs text-zinc-500">
              Klik tombol <strong>Hitung Payroll</strong> di kanan atas untuk
              menghitung gaji seluruh karyawan aktif di client ini.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-200 bg-zinc-50 font-semibold text-zinc-600">
                <tr>
                  <th className="w-8 px-3 py-3" />
                  <th className="px-3 py-3">Karyawan</th>
                  <th className="px-3 py-3">Penempatan</th>
                  <th className="px-3 py-3 text-right">Gaji Pokok</th>
                  <th className="px-3 py-3 text-right">Tunjangan</th>
                  <th className="px-3 py-3 text-right">Bruto</th>
                  <th className="px-3 py-3 text-right">BPJS (Kar)</th>
                  <th className="px-3 py-3 text-right">PPh 21</th>
                  <th className="px-3 py-3 text-right">Pot. Lain</th>
                  <th className="px-3 py-3 text-right">Take Home Pay</th>
                  <th className="px-3 py-3">Catatan</th>
                  <th className="px-3 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {filteredSlips.map((slip) => {
                  const isOpen = expandedSlipId === slip.id;
                  const missingBpjs = !slip.hasBpjsKes || !slip.hasBpjsTk;
                  return (
                    <Fragment key={slip.id}>
                      <tr
                        onClick={() =>
                          setExpandedSlipId(isOpen ? null : slip.id)
                        }
                        className="cursor-pointer transition hover:bg-zinc-50"
                      >
                        <td className="px-3 py-3 text-zinc-400">
                          {isOpen ? (
                            <ChevronDown className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5" />
                          )}
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-medium text-zinc-900">
                            {slip.fullName}
                          </div>
                          <div className="font-mono text-[11px] text-zinc-500">
                            {slip.employeeNo} • PTKP {slip.ptkpStatus}
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <div className="text-zinc-800">{slip.position}</div>
                          <div className="text-[11px] text-zinc-500">
                            {slip.workLocation}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-right font-mono text-zinc-700">
                          {formatRupiah(slip.basicSalary)}
                        </td>
                        <td className="px-3 py-3 text-right font-mono text-zinc-700">
                          {formatRupiah(
                            BigInt(slip.allowancesTotal) +
                              BigInt(slip.overtimeBonusTotal)
                          )}
                        </td>
                        <td className="px-3 py-3 text-right font-mono font-medium text-zinc-900">
                          {formatRupiah(slip.grossTotal)}
                        </td>
                        <td className="px-3 py-3 text-right font-mono text-red-600">
                          -{formatRupiah(slip.bpjsEmployeeTotal)}
                        </td>
                        <td className="px-3 py-3 text-right font-mono text-red-600">
                          -{formatRupiah(slip.pph21Total)}
                        </td>
                        <td className="px-3 py-3 text-right font-mono text-red-600">
                          {BigInt(slip.deductionTotal) > 0n
                            ? `-${formatRupiah(slip.deductionTotal)}`
                            : "Rp 0"}
                        </td>
                        <td className="px-3 py-3 text-right font-mono font-semibold text-zinc-900">
                          {formatRupiah(slip.takeHomePay)}
                        </td>
                        <td className="px-3 py-3">
                          {missingBpjs ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">
                              <AlertTriangle className="h-3 w-3" />
                              BPJS belum lengkap
                            </span>
                          ) : (
                            <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                              Sesuai
                            </span>
                          )}
                        </td>
                        <td
                          className="px-3 py-3 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1.5">
                            <Link
                              href={`/payroll/slips/${slip.id}`}
                              className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100"
                            >
                              <Printer className="h-3 w-3" />
                              Slip
                            </Link>
                            {canAdjust && (
                              <button
                                type="button"
                                onClick={() => openAdjustModal(slip.employeeId)}
                                className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100"
                              >
                                <SlidersHorizontal className="h-3 w-3" />
                                Sesuaikan
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>

                      {isOpen && (
                        <tr className="bg-zinc-50/80">
                          <td colSpan={12} className="px-6 py-4">
                            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                              <div>
                                <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                                  Komponen Penghasilan &amp; Potongan
                                </div>
                                <div className="space-y-1.5 rounded-lg border border-zinc-200 bg-white p-3">
                                  {slip.lines.map((line) => (
                                    <div
                                      key={line.id}
                                      className="flex items-center justify-between text-xs"
                                    >
                                      <span className="text-zinc-700">
                                        {line.componentName}{" "}
                                        <span className="font-mono text-[10px] text-zinc-400">
                                          ({line.componentCode})
                                        </span>
                                      </span>
                                      <span
                                        className={`font-mono font-medium ${
                                          line.componentType === "deduction"
                                            ? "text-red-600"
                                            : "text-zinc-900"
                                        }`}
                                      >
                                        {line.componentType === "deduction"
                                          ? "-"
                                          : ""}
                                        {formatRupiah(line.amount)}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              </div>

                              <div>
                                <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                                  Ringkasan Pajak &amp; BPJS
                                </div>
                                <div className="space-y-1.5 rounded-lg border border-zinc-200 bg-white p-3 text-xs">
                                  <div className="flex justify-between">
                                    <span className="text-zinc-600">
                                      Total Bruto
                                    </span>
                                    <span className="font-mono font-medium text-zinc-900">
                                      {formatRupiah(slip.grossTotal)}
                                    </span>
                                  </div>
                                  <div className="flex justify-between">
                                    <span className="text-zinc-600">
                                      BPJS Potongan Karyawan
                                    </span>
                                    <span className="font-mono text-red-600">
                                      -{formatRupiah(slip.bpjsEmployeeTotal)}
                                    </span>
                                  </div>
                                  <div className="flex justify-between">
                                    <span className="text-zinc-600">
                                      BPJS Ditanggung Perusahaan
                                    </span>
                                    <span className="font-mono text-zinc-700">
                                      {formatRupiah(slip.bpjsCompanyTotal)}
                                    </span>
                                  </div>
                                  <div className="flex justify-between">
                                    <span className="text-zinc-600">
                                      PPh 21 (TER — {slip.ptkpStatus})
                                    </span>
                                    <span className="font-mono text-red-600">
                                      -{formatRupiah(slip.pph21Total)}
                                    </span>
                                  </div>
                                  <div className="flex justify-between border-t border-zinc-100 pt-1.5 font-semibold">
                                    <span className="text-zinc-900">
                                      Take Home Pay
                                    </span>
                                    <span className="font-mono text-zinc-900">
                                      {formatRupiah(slip.takeHomePay)}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Penyesuaian & Input Periode (Potongan Absen / Lain / Lembur / Bonus) */}
      <div className="rounded-xl border border-zinc-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-900">
              <SlidersHorizontal className="h-4 w-4 text-zinc-500" />
              Penyesuaian &amp; Potongan Khusus Periode Ini
            </h2>
            <p className="text-xs text-zinc-500">
              Tambahkan potongan (absen, keterlambatan, ganti rugi) atau tambahan (lembur, bonus, THR) khusus bulan ini sebelum klik Hitung Ulang.
            </p>
          </div>
          {canAdjust && period.eligibleEmployees.length > 0 && (
            <button
              type="button"
              onClick={() => openAdjustModal()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Tambah Penyesuaian
            </button>
          )}
        </div>

        {period.periodInputs.length === 0 ? (
          <p className="mt-3 text-xs text-zinc-500">
            Belum ada penyesuaian manual untuk periode ini.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-200 bg-zinc-50 font-semibold text-zinc-600">
                <tr>
                  <th className="px-3 py-2">Karyawan</th>
                  <th className="px-3 py-2">Komponen</th>
                  <th className="px-3 py-2 text-right">Nominal</th>
                  <th className="px-3 py-2">Catatan</th>
                  {canAdjust && <th className="px-3 py-2 text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {period.periodInputs.map((inp) => (
                  <tr key={inp.id}>
                    <td className="px-3 py-2">
                      <div className="font-medium text-zinc-900">
                        {inp.employeeName}
                      </div>
                      <div className="font-mono text-[11px] text-zinc-500">
                        {inp.employeeNik}
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          inp.componentKind === "deduction"
                            ? "bg-red-50 text-red-700"
                            : "bg-emerald-50 text-emerald-700"
                        }`}
                      >
                        {inp.componentName}
                      </span>
                    </td>
                    <td
                      className={`px-3 py-2 text-right font-mono font-medium ${
                        inp.componentKind === "deduction"
                          ? "text-red-600"
                          : "text-emerald-700"
                      }`}
                    >
                      {inp.componentKind === "deduction" ? "-" : "+"}
                      {formatRupiah(inp.amount)}
                    </td>
                    <td className="px-3 py-2 text-zinc-600">
                      {inp.note || "-"}
                    </td>
                    {canAdjust && (
                      <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => handleDeleteAdjustment(inp.id)}
                          title="Hapus penyesuaian"
                          className="rounded p-1 text-zinc-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Riwayat Persetujuan & Snapshot Aturan */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-zinc-200 bg-white p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900">
            <History className="h-4 w-4 text-zinc-500" />
            Riwayat Persetujuan
          </div>
          {!period.latestRun || period.latestRun.approvals.length === 0 ? (
            <p className="mt-3 text-xs text-zinc-500">
              Belum ada catatan persetujuan untuk revisi saat ini.
            </p>
          ) : (
            <div className="mt-3 space-y-2.5">
              {period.latestRun.approvals.map((app) => (
                <div
                  key={app.id}
                  className="rounded-lg border border-zinc-100 bg-zinc-50 px-3 py-2.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-zinc-900">
                      {STEP_LABELS[app.step] || app.step}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                        app.decision === "approve"
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-red-100 text-red-800"
                      }`}
                    >
                      {app.decision === "approve" ? "Disetujui" : "Ditolak"}
                    </span>
                  </div>
                  <div className="mt-1 text-zinc-600">
                    Oleh <span className="font-medium">{app.deciderName}</span>{" "}
                    • {formatDateID(app.decidedAt)}
                  </div>
                  {app.note && (
                    <div className="mt-1.5 rounded bg-white px-2.5 py-1.5 text-zinc-700">
                      &ldquo;{app.note}&rdquo;
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900">
            <ShieldCheck className="h-4 w-4 text-zinc-500" />
            Audit &amp; Snapshot Aturan
          </div>
          <div className="mt-3 space-y-2 text-xs text-zinc-600">
            <div className="flex justify-between">
              <span>Status Periode</span>
              <span className="font-medium text-zinc-900">{period.status}</span>
            </div>
            <div className="flex justify-between">
              <span>Revisi Terakhir</span>
              <span className="font-mono font-medium text-zinc-900">
                {period.latestRun ? `#${period.latestRun.revisionNo}` : "-"}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Dihitung Oleh</span>
              <span className="font-medium text-zinc-900">
                {period.latestRun ? period.latestRun.calculatorName : "-"}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Tanggal Acuan Tarif BPJS &amp; PPh 21</span>
              <span className="font-mono font-medium text-zinc-900">
                {period.latestRun?.asOfDate || formatDateID(period.payDate)}
              </span>
            </div>
            {period.lockedAt && (
              <div className="flex justify-between border-t border-zinc-100 pt-2">
                <span>Dikunci Permanen Oleh</span>
                <span className="font-medium text-emerald-700">
                  {period.lockerName || "-"} ({formatDateID(period.lockedAt)})
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Adjust / Input Periode Modal */}
      {adjustModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-zinc-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4">
              <div>
                <h3 className="text-sm font-semibold text-zinc-900">
                  Tambah Penyesuaian Periode
                </h3>
                <p className="text-xs text-zinc-500">
                  Hanya berlaku untuk periode {MONTH_NAMES[period.month]}{" "}
                  {period.year} ini.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdjustModalOpen(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveAdjustment} className="space-y-4 p-5">
              {adjError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {adjError}
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700">
                  Karyawan *
                </label>
                <select
                  value={adjEmpId}
                  onChange={(e) => setAdjEmpId(e.target.value)}
                  required
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none"
                >
                  {period.eligibleEmployees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.fullName} ({e.nik})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700">
                  Komponen Penyesuaian *
                </label>
                <select
                  value={adjCompId}
                  onChange={(e) => setAdjCompId(e.target.value)}
                  required
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none"
                >
                  {period.adjustableComponents.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.kind === "deduction" ? "[Potongan] " : "[Tambahan] "}
                      {c.name} ({c.code})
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
                  value={adjAmount}
                  onChange={(e) => setAdjAmount(onlyDigits(e.target.value, 12))}
                  placeholder="Contoh: 250000"
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700">
                  Alasan / Catatan Revisi
                </label>
                <input
                  type="text"
                  maxLength={500}
                  value={adjNote}
                  onChange={(e) => setAdjNote(e.target.value)}
                  placeholder="Contoh: Potongan 1 hari alpha / Lembur Sabtu 4 jam"
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-zinc-100 pt-3">
                <button
                  type="button"
                  onClick={() => setAdjustModalOpen(false)}
                  className="rounded-lg border border-zinc-200 px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={busyAction !== null}
                  className="rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
                >
                  {busyAction === "add_input"
                    ? "Menyimpan..."
                    : "Simpan Penyesuaian"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reject / Lock Modal */}
      {confirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-zinc-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4">
              <h3 className="text-sm font-semibold text-zinc-900">
                {confirmModal.type === "lock"
                  ? "Konfirmasi Kunci Periode Payroll"
                  : "Tolak & Minta Hitung Ulang"}
              </h3>
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-5 text-xs text-zinc-600">
              {confirmModal.type === "lock" ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
                  <strong>Perhatian:</strong> Setelah dikunci, periode payroll
                  ini bersifat <strong>permanen (immutable)</strong> dan tidak
                  bisa dihitung ulang atau diubah. Pastikan seluruh angka bruto,
                  BPJS, PPh 21, dan Take Home Pay sudah benar.
                </div>
              ) : (
                <div>
                  <label className="mb-1.5 block font-medium text-zinc-700">
                    Catatan revisi (opsional)
                  </label>
                  <textarea
                    rows={3}
                    value={actionNote}
                    onChange={(e) => setActionNote(e.target.value)}
                    placeholder="Contoh: Ada tambahan lembur karyawan A yang belum masuk..."
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 border-t border-zinc-100 pt-3">
                <button
                  type="button"
                  onClick={() => setConfirmModal(null)}
                  className="rounded-lg border border-zinc-200 px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() =>
                    handleWorkflow(
                      confirmModal.type === "lock" ? "lock" : "reject",
                      actionNote
                    )
                  }
                  className={`rounded-lg px-3.5 py-2 text-xs font-medium text-white disabled:opacity-50 ${
                    confirmModal.type === "lock"
                      ? "bg-emerald-600 hover:bg-emerald-700"
                      : "bg-red-600 hover:bg-red-700"
                  }`}
                >
                  {busyAction
                    ? "Memproses..."
                    : confirmModal.type === "lock"
                    ? "Ya, Kunci Permanen"
                    : "Kembalikan untuk Revisi"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

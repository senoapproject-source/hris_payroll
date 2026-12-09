export type PayrollCheckStatus = "pending" | "verified" | "revision";

export const INITIAL_COMPENSATION_REASON = "Gaji awal karyawan baru";

export const PAYROLL_CHECK_META: Record<
  PayrollCheckStatus,
  { label: string; shortLabel: string; actor: string; tone: "amber" | "red" | "emerald" }
> = {
  pending: {
    label: "Menunggu Cek Finance",
    shortLabel: "Menunggu Cek",
    actor: "Finance",
    tone: "amber",
  },
  revision: {
    label: "Perlu Perbaikan HR",
    shortLabel: "Perlu Perbaikan",
    actor: "HR",
    tone: "red",
  },
  verified: {
    label: "Siap Payroll",
    shortLabel: "Siap Payroll",
    actor: "—",
    tone: "emerald",
  },
};

export interface PayrollDiffItem {
  label: string;
  old: string | null;
  new: string | null;
}

export type PayrollDiffMap = Record<string, PayrollDiffItem>;

export interface PayrollSensitiveSnapshot {
  bankName: string | null;
  bankAccountNo: string | null;
  ptkpStatus: string | null;
  npwp: string | null;
  bpjsKesNo: string | null;
  bpjsTkNo: string | null;
}

const PAYROLL_FIELD_LABELS: Record<keyof PayrollSensitiveSnapshot, string> = {
  bankName: "Nama Bank",
  bankAccountNo: "Nomor Rekening",
  ptkpStatus: "Status PTKP",
  npwp: "NPWP",
  bpjsKesNo: "No. BPJS Kesehatan",
  bpjsTkNo: "No. BPJS Ketenagakerjaan",
};

const DIRECT_SALARY_FIELDS = [
  "baseSalary",
  "allowancePosition",
  "allowanceTransport",
  "allowanceMeal",
] as const;

/**
 * Mengecek apakah payload PATCH karyawan mencoba mengubah komponen gaji secara langsung.
 * Sesuai Fase 13.2, perubahan gaji wajib lewat /api/employees/[id]/compensations.
 */
export function hasDirectSalaryEdit(payload: Record<string, unknown>): boolean {
  return DIRECT_SALARY_FIELDS.some(
    (field) => Object.prototype.hasOwnProperty.call(payload, field) && payload[field] !== undefined
  );
}

function normalizeText(val: string | null | undefined): string | null {
  if (val === null || val === undefined) return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Menghitung perubahan field sensitif payroll (nilai lama -> nilai baru).
 * Hanya field yang benar-benar berubah yang dimasukkan.
 */
export function computePayrollFieldDiff(
  before: PayrollSensitiveSnapshot,
  after: PayrollSensitiveSnapshot
): PayrollDiffMap {
  const diff: PayrollDiffMap = {};
  (Object.keys(PAYROLL_FIELD_LABELS) as Array<keyof PayrollSensitiveSnapshot>).forEach(
    (key) => {
      const oldVal = normalizeText(before[key]);
      const newVal = normalizeText(after[key]);
      if (oldVal !== newVal) {
        diff[key] = {
          label: PAYROLL_FIELD_LABELS[key],
          old: oldVal,
          new: newVal,
        };
      }
    }
  );
  return diff;
}

/**
 * Menentukan status verifikasi payroll berikutnya setelah HR menyimpan perubahan karyawan.
 * - Jika ada perubahan field payroll -> selalu kembali ke `pending`
 * - Jika status sebelumnya `revision` -> simpan perbaikan otomatis kembali ke `pending`
 * - Jika hanya ubah field non-payroll saat status `verified` -> tetap `verified`
 */
export function resolveNextPayrollCheckState(
  currentStatus: string,
  diff: PayrollDiffMap
): {
  nextStatus: PayrollCheckStatus;
  triggered: boolean;
  clearNote: boolean;
} {
  const normalized: PayrollCheckStatus =
    currentStatus === "verified" || currentStatus === "revision"
      ? currentStatus
      : "pending";
  const hasPayrollChange = Object.keys(diff).length > 0;

  if (hasPayrollChange || normalized === "revision") {
    return {
      nextStatus: "pending",
      triggered: true,
      clearNote: true,
    };
  }

  return {
    nextStatus: normalized,
    triggered: false,
    clearNote: false,
  };
}

/**
 * Aturan SoD verifikasi payroll:
 * Orang yang terakhir menginput/mengubah data karyawan tidak boleh memverifikasinya sendiri
 * selama ada minimal 2 approver aktif (pola sama dengan kompensasi).
 */
export function canVerifyPayrollCheck(params: {
  actorId: bigint;
  changedById: bigint | null;
  activeApproverCount: number;
}): { allowed: boolean; reason?: string } {
  if (
    params.activeApproverCount >= 2 &&
    params.changedById !== null &&
    params.changedById === params.actorId
  ) {
    return {
      allowed: false,
      reason:
        "Pemisahan Tugas (SoD): Pengguna yang terakhir menginput/mengubah data payroll karyawan tidak dapat memverifikasinya sendiri.",
    };
  }
  return { allowed: true };
}

export interface PeriodEmployeeCheckInput {
  id: string;
  nik: string;
  fullName: string;
  payrollCheckStatus: string;
  payrollCheckNote: string | null;
  payrollChangedAt: Date | null;
}

/**
 * Mengevaluasi kesiapan verifikasi payroll seluruh karyawan dalam satu periode payroll.
 */
export function evaluatePeriodVerification(params: {
  employees: PeriodEmployeeCheckInput[];
  calculatedAt: Date | null;
}): {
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
} {
  const unverifiedEmployees: Array<{
    id: string;
    nik: string;
    fullName: string;
    status: string;
    note: string | null;
  }> = [];
  const staleEmployees: Array<{
    id: string;
    nik: string;
    fullName: string;
    changedAt: string;
  }> = [];

  for (const emp of params.employees) {
    if (emp.payrollCheckStatus !== "verified") {
      unverifiedEmployees.push({
        id: emp.id,
        nik: emp.nik,
        fullName: emp.fullName,
        status: emp.payrollCheckStatus,
        note: emp.payrollCheckNote,
      });
    }
    if (
      params.calculatedAt &&
      emp.payrollChangedAt &&
      emp.payrollChangedAt.getTime() > params.calculatedAt.getTime()
    ) {
      staleEmployees.push({
        id: emp.id,
        nik: emp.nik,
        fullName: emp.fullName,
        changedAt: emp.payrollChangedAt.toISOString(),
      });
    }
  }

  const needsRecalculation = staleEmployees.length > 0;
  const canFinanceApprove =
    unverifiedEmployees.length === 0 && !needsRecalculation;

  return {
    unverifiedEmployees,
    staleEmployees,
    needsRecalculation,
    canFinanceApprove,
  };
}

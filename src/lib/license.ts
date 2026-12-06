export type LicenseStatus = "aktif" | "grace_period" | "read_only" | "nonaktif";

export interface LicenseCheckResult {
  status: LicenseStatus;
  canWrite: boolean;
  maxEmployees: number | null;
  validUntil: Date | null;
  warningMessage?: string;
}

/**
 * Hook pengecekan lisensi (persiapan Fase 4).
 * Pada Fase 1-3 selalu mengembalikan status aktif agar alur kerja tidak terhambat,
 * sambil memastikan semua titik mutasi data sudah terhubung ke guard ini.
 */
export async function checkLicense(): Promise<LicenseCheckResult> {
  return {
    status: "aktif",
    canWrite: true,
    maxEmployees: null,
    validUntil: null,
  };
}

/**
 * Guard untuk endpoint/action yang mengubah data (POST/PUT/PATCH/DELETE).
 */
export async function assertWritableLicense(): Promise<void> {
  const license = await checkLicense();
  if (!license.canWrite) {
    throw new Error(
      "Lisensi aplikasi dalam mode read-only atau tidak aktif. Hubungi administrator untuk perpanjangan."
    );
  }
}

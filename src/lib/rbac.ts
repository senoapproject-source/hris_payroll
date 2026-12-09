export type RoleCode =
  | "admin"
  | "owner"
  | "hr"
  | "finance"
  | "marketing"
  | "manajer"
  | "karyawan";

export const MODULE_ROLES = {
  dashboard: ["admin", "owner", "hr", "finance", "marketing", "manajer"],
  karyawan: ["admin", "owner", "hr", "finance", "manajer"],
  clients: ["admin", "owner", "hr", "finance", "marketing"],
  penempatan: ["admin", "owner", "hr", "finance"],
  kontrak: ["admin", "owner", "hr", "finance", "marketing"],
  absensi: ["admin", "owner", "hr", "manajer"],
  cutiLembur: ["admin", "owner", "hr", "manajer"],
  verifikasiPayroll: ["admin", "owner", "finance", "hr"],
  payroll: ["admin", "owner", "hr", "finance"],
  kasbon: ["admin", "owner", "hr", "finance"],
  reimbursement: ["admin", "owner", "finance"],
  billing: ["admin", "owner", "finance"],
  kasBank: ["admin", "owner", "finance"],
  pajakBpjs: ["admin", "owner", "hr", "finance"],
  akuntansi: ["admin", "owner", "finance"],
  laporan: ["admin", "owner", "finance"],
  pengaturan: ["admin", "owner", "hr", "finance"],
} as const satisfies Record<string, readonly RoleCode[]>;

export type ModuleKey = keyof typeof MODULE_ROLES;

export type SettingsTabKey = "company" | "numbering" | "rules" | "users" | "audit";

export const SETTINGS_TAB_ROLES: Record<SettingsTabKey, readonly RoleCode[]> = {
  company: ["admin", "owner", "hr"],
  numbering: ["admin", "owner", "hr"],
  rules: ["admin", "owner", "finance"],
  users: ["admin", "owner"],
  audit: ["admin", "owner"],
};

export function canAccessModule(userRoles: readonly string[], module: ModuleKey): boolean {
  if (userRoles.includes("admin")) return true;
  const allowed: readonly string[] = MODULE_ROLES[module];
  return userRoles.some((r) => allowed.includes(r));
}

/**
 * True jika user hanya berperan sebagai Manajer (bukan admin/owner/hr/finance).
 * User dalam kategori ini dibatasi hanya melihat bawahan langsung (managerId)
 * dan tidak dapat melihat nominal gaji/tunjangan karyawan.
 */
export function isManagerOnlyScope(userRoles: readonly string[]): boolean {
  if (!userRoles.includes("manajer")) return false;
  return !userRoles.some((r) =>
    r === "admin" || r === "owner" || r === "hr" || r === "finance"
  );
}

export function canSeeSalaryAmounts(userRoles: readonly string[]): boolean {
  return userRoles.some(
    (r) => r === "admin" || r === "owner" || r === "hr" || r === "finance"
  );
}

export function canSeeDashboardFinance(userRoles: readonly string[]): boolean {
  return userRoles.some((r) => r === "admin" || r === "owner" || r === "finance");
}

export function canSeeDashboardPayroll(userRoles: readonly string[]): boolean {
  return userRoles.some(
    (r) => r === "admin" || r === "owner" || r === "hr" || r === "finance"
  );
}

export function canAccessSettingsTab(
  userRoles: readonly string[],
  tab: SettingsTabKey
): boolean {
  if (userRoles.includes("admin")) return true;
  const allowed: readonly string[] = SETTINGS_TAB_ROLES[tab];
  return userRoles.some((r) => allowed.includes(r));
}

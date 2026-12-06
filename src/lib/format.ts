/**
 * Helper formatting konsisten untuk rupiah (BIGINT), basis poin, dan tanggal Indonesia.
 */

export function formatRupiah(amount: bigint | number | string): string {
  const num = typeof amount === "bigint" ? Number(amount) : Number(amount);
  if (Number.isNaN(num)) return "Rp 0";
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(num);
}

/**
 * Format management fee dari client_contracts:
 * - percent: feeValue dalam basis poin (150 = 1,50%)
 * - fixed_per_employee: feeValue dalam rupiah utuh
 */
export function formatManagementFee(
  feeType: string,
  feeValue: bigint | number | string
): string {
  const val = typeof feeValue === "bigint" ? Number(feeValue) : Number(feeValue);
  if (feeType === "percent") {
    const pct = (val / 100).toLocaleString("id-ID", {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    });
    return `${pct}%`;
  }
  if (feeType === "fixed_monthly") {
    return `${formatRupiah(val)} / bulan`;
  }
  if (feeType === "rate_card") {
    return "Rate Card per Jabatan";
  }
  return `${formatRupiah(val)} / orang`;
}

export function formatDateID(date: Date | string | null | undefined): string {
  if (!date) return "-";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(d);
}

export function daysUntil(date: Date | string | null | undefined): number | null {
  if (!date) return null;
  const target = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(target.getTime())) return null;
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startTarget = new Date(
    target.getFullYear(),
    target.getMonth(),
    target.getDate()
  );
  return Math.round(
    (startTarget.getTime() - startToday.getTime()) / (1000 * 60 * 60 * 24)
  );
}

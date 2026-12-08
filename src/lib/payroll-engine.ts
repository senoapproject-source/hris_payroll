/**
 * Mesin Hitung Payroll Standar Indonesia (Pure, Deterministic, BIGINT Rupiah Utuh — Tanpa Float).
 *
 * Mencakup:
 * 1. BPJS Kesehatan & Ketenagakerjaan (JHT, JP, JKK, JKM) dengan batas atas (cap) resmi.
 * 2. PPh 21 Bulanan TER Kategori A/B/C (PP 58/2023 & PMK 168/2023).
 * 3. PPh 21 Masa Pajak Terakhir (Desember / Karyawan Keluar) — Rekonsiliasi Tahunan Pasal 17 UU HPP.
 * 4. Pro-rata karyawan masuk/keluar tengah bulan & potongan Alpha / Cuti Tanpa Gaji.
 * 5. THR Keagamaan proporsional masa kerja (PP 36/2021).
 * 6. Lembur Hari Kerja & Hari Libur Resmi (PP 35/2021: 1.5x/2x/3x/4x dari 1/173 upah tetap).
 */

export interface TerBracket {
  maxGross: number | null; // null = tak terbatas (lapisan tertinggi)
  rate: number; // mis. 0.015 = 1.5%
}

export interface PayrollRuleSet {
  bpjs: {
    kesEmp: number; // 0.01 (1%)
    kesComp: number; // 0.04 (4%)
    kesCap: bigint; // 12_000_000n
    jhtEmp: number; // 0.02 (2%)
    jhtComp: number; // 0.037 (3.7%)
    jpEmp: number; // 0.01 (1%)
    jpComp: number; // 0.02 (2%)
    jpCap: bigint; // 10_547_400n
    jkkComp: number; // 0.0024 (0.24%)
    jkmComp: number; // 0.003 (0.30%)
  };
  ter: {
    A: TerBracket[];
    B: TerBracket[];
    C: TerBracket[];
  };
}

export interface PayLineInput {
  componentId: number;
  code: string;
  name: string;
  kind: "earning" | "deduction";
  isTaxable: boolean;
  isBpjsBase: boolean;
  amount: bigint;
  calcDetail?: Record<string, unknown>;
}

/**
 * Konteks opsional untuk Masa Pajak Terakhir (Desember atau Karyawan Resign Tengah Tahun)
 * sesuai PMK 168/2023 (rekonsiliasi setahun penuh memakai Tarif Pasal 17 UU HPP).
 */
export interface FinalTaxPeriodContext {
  isFinalTaxPeriod: boolean; // true untuk Desember atau bulan terakhir karyawan resign
  monthsWorkedInYear: number; // 1..12 (untuk batas maksimal biaya jabatan Rp 500rb x bulan bekerja)
  ytdTaxableGrossBeforeCurrent: bigint; // Akumulasi penghasilan bruto kena pajak Jan..Nov
  ytdBpjsJhtJpEmpBeforeCurrent: bigint; // Akumulasi JHT+JP dibayar karyawan Jan..Nov (pengurang neto)
  ytdPph21PaidBeforeCurrent: bigint; // Akumulasi PPh 21 TER yang sudah dipotong Jan..Nov
}

export interface EmployeePayrollInput {
  employeeId: bigint;
  placementId: bigint;
  ptkpStatus: string;
  hasBpjsKes: boolean;
  hasBpjsTk: boolean;
  lines: PayLineInput[];
  finalTaxContext?: FinalTaxPeriodContext;
}

export interface EmployeePayrollResult {
  employeeId: bigint;
  placementId: bigint;
  grossTotal: bigint;
  bpjsBase: bigint;
  bpjsKesEmp: bigint;
  bpjsKesComp: bigint;
  bpjsJhtEmp: bigint;
  bpjsJhtComp: bigint;
  bpjsJpEmp: bigint;
  bpjsJpComp: bigint;
  bpjsJkkComp: bigint;
  bpjsJkmComp: bigint;
  bpjsEmployeeTotal: bigint;
  bpjsCompanyTotal: bigint;
  taxableGross: bigint;
  terCategory: "A" | "B" | "C";
  terRate: number;
  pph21Total: bigint;
  pph21Overpaid: bigint; // Lebih bayar pajak di masa Desember (jika PPh setahun < total TER Jan-Nov)
  taxMethod: "TER" | "PASAL_17_FINAL";
  deductionTotal: bigint;
  takeHomePay: bigint;
  notes: string[];
  lines: PayLineInput[];
}

export function multiplyRate(amount: bigint, rate: number): bigint {
  if (amount <= 0n || rate <= 0) return 0n;
  const scaledRate = BigInt(Math.round(rate * 1_000_000));
  return (amount * scaledRate + 500_000n) / 1_000_000n;
}

export function minBigInt(a: bigint, b: bigint): bigint {
  return a < b ? a : b;
}

export function mapPtkpToTerCategory(ptkpStatus: string): "A" | "B" | "C" {
  const norm = ptkpStatus.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (norm === "TK0" || norm === "TK1" || norm === "K0") return "A";
  if (norm === "TK2" || norm === "TK3" || norm === "K1" || norm === "K2") {
    return "B";
  }
  return "C";
}

/**
 * Nilai PTKP Tahunan Resmi (PMK 101/PMK.010/2016 & UU HPP):
 * - Wajib Pajak Sendiri (TK/0): Rp 54.000.000
 * - Tambahan Kawin (K): +Rp 4.500.000
 * - Tambahan per Tanggungan (maks 3): +Rp 4.500.000
 * - Penghasilan Istri Digabung (K/I/...): +Rp 54.000.000
 */
export function getAnnualPtkpAmount(ptkpStatus: string): bigint {
  const norm = ptkpStatus.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const map: Record<string, bigint> = {
    TK0: 54_000_000n,
    TK1: 58_500_000n,
    TK2: 63_000_000n,
    TK3: 67_500_000n,
    K0: 58_500_000n,
    K1: 63_000_000n,
    K2: 67_500_000n,
    K3: 72_000_000n,
    KI0: 112_500_000n,
    KI1: 117_000_000n,
    KI2: 121_500_000n,
    KI3: 126_000_000n,
  };
  return map[norm] ?? 54_000_000n;
}

/**
 * Tarif Progresif PPh 21 Pasal 17 ayat (1) huruf a UU HPP:
 * - s/d Rp 60 juta           : 5%
 * - > Rp 60 juta – 250 juta  : 15%
 * - > Rp 250 juta – 500 juta : 25%
 * - > Rp 500 juta – 5 miliar : 30%
 * - > Rp 5 miliar            : 35%
 */
export function calculatePasal17Tax(pkpRoundedThousands: bigint): bigint {
  if (pkpRoundedThousands <= 0n) return 0n;
  const tiers: [bigint | null, number][] = [
    [60_000_000n, 0.05],
    [250_000_000n, 0.15],
    [500_000_000n, 0.25],
    [5_000_000_000n, 0.3],
    [null, 0.35],
  ];

  let remaining = pkpRoundedThousands;
  let prevCap = 0n;
  let totalTax = 0n;

  for (const [cap, rate] of tiers) {
    if (remaining <= 0n) break;
    if (cap === null) {
      totalTax += multiplyRate(remaining, rate);
      break;
    }
    const width = cap - prevCap;
    const slice = remaining < width ? remaining : width;
    totalTax += multiplyRate(slice, rate);
    remaining -= slice;
    prevCap = cap;
  }

  return totalTax;
}

/**
 * Hitung PPh 21 Masa Pajak Terakhir (Desember / Resign) sesuai PMK 168/2023.
 */
export function calculateFinalPeriodPph21(params: {
  annualTaxableGross: bigint;
  annualBpjsJhtJpEmp: bigint;
  ptkpStatus: string;
  monthsWorked: number;
  ytdPph21AlreadyPaid: bigint;
}): {
  annualBiayaJabatan: bigint;
  annualNeto: bigint;
  ptkpAmount: bigint;
  pkp: bigint;
  annualTaxTotal: bigint;
  currentMonthTax: bigint;
  overpaidTax: bigint;
} {
  const clampedMonths = Math.max(1, Math.min(12, Math.trunc(params.monthsWorked)));
  const maxBiayaJabatan = BigInt(clampedMonths) * 500_000n;
  const rawBiayaJabatan = multiplyRate(params.annualTaxableGross, 0.05);
  const annualBiayaJabatan = minBigInt(rawBiayaJabatan, maxBiayaJabatan);

  const rawNeto =
    params.annualTaxableGross - annualBiayaJabatan - params.annualBpjsJhtJpEmp;
  const annualNeto = rawNeto > 0n ? rawNeto : 0n;
  const ptkpAmount = getAnnualPtkpAmount(params.ptkpStatus);

  const rawPkp = annualNeto > ptkpAmount ? annualNeto - ptkpAmount : 0n;
  // Pembulatan ke bawah ribuan penuh sesuai ketentuan PPh 21
  const pkp = (rawPkp / 1000n) * 1000n;
  const annualTaxTotal = calculatePasal17Tax(pkp);

  const diff = annualTaxTotal - params.ytdPph21AlreadyPaid;
  return {
    annualBiayaJabatan,
    annualNeto,
    ptkpAmount,
    pkp,
    annualTaxTotal,
    currentMonthTax: diff > 0n ? diff : 0n,
    overpaidTax: diff < 0n ? -diff : 0n,
  };
}

/**
 * Hitung Lembur PP 35/2021 (1/173 upah tetap sebulan):
 * - workday      : jam ke-1 = 1.5x, jam ke-2 dst = 2x
 * - holiday_6day : jam ke-1..7 = 2x, jam ke-8 = 3x, jam ke-9..10 = 4x
 * - holiday_5day : jam ke-1..8 = 2x, jam ke-9 = 3x, jam ke-10..11 = 4x
 */
export function calculateOvertimePayPP35(
  fixedMonthlyWage: bigint,
  hours: number,
  dayType: "workday" | "holiday_5day" | "holiday_6day" = "workday"
): bigint {
  if (fixedMonthlyWage <= 0n || hours <= 0) return 0n;
  const h100 = BigInt(Math.round(hours * 100));
  let weighted100 = 0n;

  if (dayType === "workday") {
    const first = h100 > 100n ? 100n : h100;
    const rest = h100 > 100n ? h100 - 100n : 0n;
    weighted100 = (first * 15n) / 10n + rest * 2n;
  } else {
    const firstTierLimit = dayType === "holiday_5day" ? 800n : 700n;
    const tier1 = h100 > firstTierLimit ? firstTierLimit : h100;
    const remAfter1 = h100 > firstTierLimit ? h100 - firstTierLimit : 0n;
    const tier2 = remAfter1 > 100n ? 100n : remAfter1;
    const tier3 = remAfter1 > 100n ? remAfter1 - 100n : 0n;
    weighted100 = tier1 * 2n + tier2 * 3n + tier3 * 4n;
  }

  return (fixedMonthlyWage * weighted100 + 8650n) / 17300n;
}

/**
 * Hitung THR Keagamaan sesuai PP 36/2021 & Permenaker 6/2016:
 * - Masa kerja >= 12 bulan : 1 x upah tetap sebulan
 * - Masa kerja 1..11 bulan : (masaKerjaBulan / 12) x upah tetap sebulan
 * - Masa kerja < 1 bulan   : Rp 0
 */
export function calculateThrAmount(
  fixedMonthlyWage: bigint,
  hireDate: Date,
  referencePayDate: Date
): { amount: bigint; monthsOfService: number } {
  if (fixedMonthlyWage <= 0n || referencePayDate < hireDate) {
    return { amount: 0n, monthsOfService: 0 };
  }
  let months =
    (referencePayDate.getUTCFullYear() - hireDate.getUTCFullYear()) * 12 +
    (referencePayDate.getUTCMonth() - hireDate.getUTCMonth());
  if (referencePayDate.getUTCDate() < hireDate.getUTCDate()) {
    months -= 1;
  }
  if (months < 1) return { amount: 0n, monthsOfService: 0 };
  if (months >= 12) return { amount: fixedMonthlyWage, monthsOfService: months };
  const amount = (fixedMonthlyWage * BigInt(months) + 6n) / 12n;
  return { amount, monthsOfService: months };
}

/**
 * Hitung faktor hari aktif pro-rata (karyawan masuk atau resign di tengah bulan).
 */
export function calculateActiveCalendarDaysInMonth(params: {
  year: number;
  month: number; // 1..12
  hireDate: Date;
  resignDate?: Date | null;
}): { activeDays: number; totalDaysInMonth: number; isProrated: boolean } {
  const periodStart = new Date(Date.UTC(params.year, params.month - 1, 1));
  const periodEnd = new Date(Date.UTC(params.year, params.month, 0));
  const totalDaysInMonth = periodEnd.getUTCDate();

  const effStart =
    params.hireDate > periodStart ? params.hireDate : periodStart;
  const effEnd =
    params.resignDate && params.resignDate < periodEnd
      ? params.resignDate
      : periodEnd;

  if (effEnd < effStart) {
    return { activeDays: 0, totalDaysInMonth, isProrated: true };
  }

  const startDay = effStart.getUTCDate();
  const endDay = effEnd.getUTCDate();
  const activeDays = endDay - startDay + 1;

  return {
    activeDays,
    totalDaysInMonth,
    isProrated: activeDays < totalDaysInMonth,
  };
}

export function prorateAmount(
  fullAmount: bigint,
  activeDays: number,
  totalDaysInMonth: number
): bigint {
  if (fullAmount <= 0n || activeDays <= 0 || totalDaysInMonth <= 0) return 0n;
  if (activeDays >= totalDaysInMonth) return fullAmount;
  const denom = BigInt(totalDaysInMonth);
  return (fullAmount * BigInt(activeDays) + denom / 2n) / denom;
}

export function findTerRate(
  taxableGross: bigint,
  brackets: TerBracket[]
): number {
  if (taxableGross <= 0n || brackets.length === 0) return 0;
  for (const b of brackets) {
    if (b.maxGross === null) return b.rate;
    if (taxableGross <= BigInt(b.maxGross)) return b.rate;
  }
  return brackets[brackets.length - 1]?.rate ?? 0;
}

/**
 * Hitung slip gaji 1 karyawan secara murni & deterministik.
 */
export function calculateEmployeePayroll(
  input: EmployeePayrollInput,
  rules: PayrollRuleSet
): EmployeePayrollResult {
  const notes: string[] = [];

  let grossTotal = 0n;
  let taxableEarnings = 0n;
  let bpjsBase = 0n;
  let deductionTotal = 0n;

  for (const line of input.lines) {
    if (line.kind === "earning") {
      grossTotal += line.amount;
      if (line.isTaxable) taxableEarnings += line.amount;
      if (line.isBpjsBase) bpjsBase += line.amount;
    } else {
      deductionTotal += line.amount;
    }
  }

  let bpjsKesEmp = 0n;
  let bpjsKesComp = 0n;
  if (input.hasBpjsKes && bpjsBase > 0n) {
    const kesWage = minBigInt(bpjsBase, rules.bpjs.kesCap);
    bpjsKesEmp = multiplyRate(kesWage, rules.bpjs.kesEmp);
    bpjsKesComp = multiplyRate(kesWage, rules.bpjs.kesComp);
  } else if (!input.hasBpjsKes) {
    notes.push("No. BPJS Kesehatan belum diisi");
  }

  let bpjsJhtEmp = 0n;
  let bpjsJhtComp = 0n;
  let bpjsJpEmp = 0n;
  let bpjsJpComp = 0n;
  let bpjsJkkComp = 0n;
  let bpjsJkmComp = 0n;

  if (input.hasBpjsTk && bpjsBase > 0n) {
    bpjsJhtEmp = multiplyRate(bpjsBase, rules.bpjs.jhtEmp);
    bpjsJhtComp = multiplyRate(bpjsBase, rules.bpjs.jhtComp);

    const jpWage = minBigInt(bpjsBase, rules.bpjs.jpCap);
    bpjsJpEmp = multiplyRate(jpWage, rules.bpjs.jpEmp);
    bpjsJpComp = multiplyRate(jpWage, rules.bpjs.jpComp);

    bpjsJkkComp = multiplyRate(bpjsBase, rules.bpjs.jkkComp);
    bpjsJkmComp = multiplyRate(bpjsBase, rules.bpjs.jkmComp);
  } else if (!input.hasBpjsTk) {
    notes.push("No. BPJS Ketenagakerjaan belum diisi");
  }

  const bpjsEmployeeTotal = bpjsKesEmp + bpjsJhtEmp + bpjsJpEmp;
  const bpjsCompanyTotal =
    bpjsKesComp + bpjsJhtComp + bpjsJpComp + bpjsJkkComp + bpjsJkmComp;

  const taxableGross =
    taxableEarnings + bpjsKesComp + bpjsJkkComp + bpjsJkmComp;
  const terCategory = mapPtkpToTerCategory(input.ptkpStatus);

  let terRate = 0;
  let pph21Total = 0n;
  let pph21Overpaid = 0n;
  let taxMethod: "TER" | "PASAL_17_FINAL" = "TER";

  if (input.finalTaxContext?.isFinalTaxPeriod) {
    taxMethod = "PASAL_17_FINAL";
    const annualResult = calculateFinalPeriodPph21({
      annualTaxableGross:
        input.finalTaxContext.ytdTaxableGrossBeforeCurrent + taxableGross,
      annualBpjsJhtJpEmp:
        input.finalTaxContext.ytdBpjsJhtJpEmpBeforeCurrent +
        bpjsJhtEmp +
        bpjsJpEmp,
      ptkpStatus: input.ptkpStatus,
      monthsWorked: input.finalTaxContext.monthsWorkedInYear,
      ytdPph21AlreadyPaid: input.finalTaxContext.ytdPph21PaidBeforeCurrent,
    });
    pph21Total = annualResult.currentMonthTax;
    pph21Overpaid = annualResult.overpaidTax;
    if (pph21Overpaid > 0n) {
      notes.push(
        `Rekonsiliasi PPh 21 Pasal 17: lebih potong Rp ${pph21Overpaid.toString()} (wajib dikembalikan/dikompensasi pada 1721-A1)`
      );
    }
  } else {
    terRate = findTerRate(taxableGross, rules.ter[terCategory]);
    pph21Total = multiplyRate(taxableGross, terRate);
  }

  const rawTakeHome =
    grossTotal - bpjsEmployeeTotal - pph21Total - deductionTotal;
  const takeHomePay = rawTakeHome < 0n ? 0n : rawTakeHome;
  if (rawTakeHome < 0n) {
    notes.push("Total potongan melebihi bruto (take home dibatasi Rp 0)");
  }

  return {
    employeeId: input.employeeId,
    placementId: input.placementId,
    grossTotal,
    bpjsBase,
    bpjsKesEmp,
    bpjsKesComp,
    bpjsJhtEmp,
    bpjsJhtComp,
    bpjsJpEmp,
    bpjsJpComp,
    bpjsJkkComp,
    bpjsJkmComp,
    bpjsEmployeeTotal,
    bpjsCompanyTotal,
    taxableGross,
    terCategory,
    terRate,
    pph21Total,
    pph21Overpaid,
    taxMethod,
    deductionTotal,
    takeHomePay,
    notes,
    lines: input.lines,
  };
}

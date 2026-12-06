/**
 * Mesin Hitung Payroll (Pure, Deterministic, BIGINT Rupiah Utuh — Tanpa Float).
 *
 * Prinsip wajib:
 * 1. Semua nominal uang dalam bigint rupiah utuh.
 * 2. Tarif BPJS & PPh 21 TER diambil dari data berversi (rule_versions), bukan hardcode.
 * 3. Pembulatan tarif memakai aritmetika integer terukur (basis 1_000_000) agar presisi.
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

export interface EmployeePayrollInput {
  employeeId: bigint;
  placementId: bigint;
  ptkpStatus: string;
  hasBpjsKes: boolean;
  hasBpjsTk: boolean;
  lines: PayLineInput[];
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
  deductionTotal: bigint;
  takeHomePay: bigint;
  notes: string[];
  lines: PayLineInput[];
}

/**
 * Mengalikan nominal bigint (rupiah) dengan rate desimal menggunakan skala integer 1_000_000
 * dan pembulatan half-up standar rupiah utuh.
 */
export function multiplyRate(amount: bigint, rate: number): bigint {
  if (amount <= 0n || rate <= 0) return 0n;
  const scaledRate = BigInt(Math.round(rate * 1_000_000));
  return (amount * scaledRate + 500_000n) / 1_000_000n;
}

export function minBigInt(a: bigint, b: bigint): bigint {
  return a < b ? a : b;
}

/**
 * Pemetaan status PTKP ke Kategori TER PPh 21 (PP 58/2023):
 * - A: TK/0, TK/1, K/0
 * - B: TK/2, TK/3, K/1, K/2
 * - C: K/3 (dan K/I/...)
 */
export function mapPtkpToTerCategory(ptkpStatus: string): "A" | "B" | "C" {
  const norm = ptkpStatus.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (norm === "TK0" || norm === "TK1" || norm === "K0") return "A";
  if (norm === "TK2" || norm === "TK3" || norm === "K1" || norm === "K2") {
    return "B";
  }
  return "C";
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

  // BPJS Kesehatan (hanya jika kepesertaan tercatat)
  let bpjsKesEmp = 0n;
  let bpjsKesComp = 0n;
  if (input.hasBpjsKes && bpjsBase > 0n) {
    const kesWage = minBigInt(bpjsBase, rules.bpjs.kesCap);
    bpjsKesEmp = multiplyRate(kesWage, rules.bpjs.kesEmp);
    bpjsKesComp = multiplyRate(kesWage, rules.bpjs.kesComp);
  } else if (!input.hasBpjsKes) {
    notes.push("No. BPJS Kesehatan belum diisi");
  }

  // BPJS Ketenagakerjaan (JHT, JP, JKK, JKM)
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

  // Penghasilan bruto kena pajak PPh 21 TER (PMK 168/2023):
  // Penghasilan kena pajak + premi asuransi ditanggung perusahaan (BPJS Kes Comp + JKK + JKM)
  const taxableGross =
    taxableEarnings + bpjsKesComp + bpjsJkkComp + bpjsJkmComp;
  const terCategory = mapPtkpToTerCategory(input.ptkpStatus);
  const terRate = findTerRate(taxableGross, rules.ter[terCategory]);
  const pph21Total = multiplyRate(taxableGross, terRate);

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
    deductionTotal,
    takeHomePay,
    notes,
    lines: input.lines,
  };
}

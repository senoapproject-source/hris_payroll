import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateActiveCalendarDaysInMonth,
  calculateEmployeePayroll,
  calculateFinalPeriodPph21,
  calculateOvertimePayPP35,
  calculatePasal17Tax,
  calculateThrAmount,
  mapPtkpToTerCategory,
  multiplyRate,
  prorateAmount,
  type PayrollRuleSet,
} from "./payroll-engine";
import {
  computeTotpCode,
  generateTotpSecretBase32,
  verifyTotpCode,
} from "./totp";

const SAMPLE_RULES: PayrollRuleSet = {
  bpjs: {
    kesEmp: 0.01,
    kesComp: 0.04,
    kesCap: 12_000_000n,
    jhtEmp: 0.02,
    jhtComp: 0.037,
    jpEmp: 0.01,
    jpComp: 0.02,
    jpCap: 10_547_400n,
    jkkComp: 0.0024,
    jkmComp: 0.003,
  },
  ter: {
    A: [
      { maxGross: 5_400_000, rate: 0 },
      { maxGross: 5_650_000, rate: 0.0025 },
      { maxGross: 6_300_000, rate: 0.0075 },
      { maxGross: 6_750_000, rate: 0.01 },
      { maxGross: 15_100_000, rate: 0.06 },
      { maxGross: null, rate: 0.34 },
    ],
    B: [
      { maxGross: 6_200_000, rate: 0 },
      { maxGross: 9_200_000, rate: 0.01 },
      { maxGross: null, rate: 0.34 },
    ],
    C: [
      { maxGross: 6_600_000, rate: 0 },
      { maxGross: null, rate: 0.34 },
    ],
  },
};

test("multiplyRate presisi tanpa float drift", () => {
  assert.equal(multiplyRate(5_000_000n, 0.01), 50_000n);
  assert.equal(multiplyRate(5_000_000n, 0.037), 185_000n);
  assert.equal(multiplyRate(5_000_000n, 0.0024), 12_000n);
  assert.equal(multiplyRate(5_000_000n, 0.003), 15_000n);
});

test("pemetaan PTKP ke Kategori TER A, B, C", () => {
  assert.equal(mapPtkpToTerCategory("TK0"), "A");
  assert.equal(mapPtkpToTerCategory("K0"), "A");
  assert.equal(mapPtkpToTerCategory("K1"), "B");
  assert.equal(mapPtkpToTerCategory("TK3"), "B");
  assert.equal(mapPtkpToTerCategory("K3"), "C");
});

test("karyawan gaji Rp 5.000.000 (TK0) dengan BPJS lengkap: PPh 21 = 0, BPJS = 4% karyawan", () => {
  const res = calculateEmployeePayroll(
    {
      employeeId: 1n,
      placementId: 10n,
      ptkpStatus: "TK0",
      hasBpjsKes: true,
      hasBpjsTk: true,
      lines: [
        {
          componentId: 1,
          code: "BASIC",
          name: "Gaji Pokok",
          kind: "earning",
          isTaxable: true,
          isBpjsBase: true,
          amount: 5_000_000n,
        },
      ],
    },
    SAMPLE_RULES
  );

  // BPJS Karyawan: Kes 1% (50.000) + JHT 2% (100.000) + JP 1% (50.000) = 200.000
  assert.equal(res.bpjsKesEmp, 50_000n);
  assert.equal(res.bpjsJhtEmp, 100_000n);
  assert.equal(res.bpjsJpEmp, 50_000n);
  assert.equal(res.bpjsEmployeeTotal, 200_000n);

  // BPJS Perusahaan: Kes 4% (200.000) + JHT 3.7% (185.000) + JP 2% (100.000) + JKK 0.24% (12.000) + JKM 0.3% (15.000) = 512.000
  assert.equal(res.bpjsCompanyTotal, 512_000n);

  // Taxable gross: 5.000.000 + 200.000 (Kes Comp) + 12.000 (JKK) + 15.000 (JKM) = 5.227.000 <= 5.400.000 => TER A 0%
  assert.equal(res.taxableGross, 5_227_000n);
  assert.equal(res.pph21Total, 0n);

  // Take Home Pay: 5.000.000 - 200.000 = 4.800.000
  assert.equal(res.takeHomePay, 4_800_000n);
  assert.equal(res.notes.length, 0);
});

test("batas atas upah (cap) BPJS Kesehatan & JP berlaku untuk gaji Rp 15.000.000", () => {
  const res = calculateEmployeePayroll(
    {
      employeeId: 2n,
      placementId: 11n,
      ptkpStatus: "TK0",
      hasBpjsKes: true,
      hasBpjsTk: true,
      lines: [
        {
          componentId: 1,
          code: "BASIC",
          name: "Gaji Pokok",
          kind: "earning",
          isTaxable: true,
          isBpjsBase: true,
          amount: 15_000_000n,
        },
      ],
    },
    SAMPLE_RULES
  );

  // Kes Emp capped at 12.000.000 * 1% = 120.000
  assert.equal(res.bpjsKesEmp, 120_000n);
  // JP Emp capped at 10.547.400 * 1% = 105.474
  assert.equal(res.bpjsJpEmp, 105_474n);
  // JHT Emp tidak di-cap: 15.000.000 * 2% = 300.000
  assert.equal(res.bpjsJhtEmp, 300_000n);
});

test("karyawan tanpa nomor BPJS mencatat catatan peringatan dan BPJS = 0", () => {
  const res = calculateEmployeePayroll(
    {
      employeeId: 3n,
      placementId: 12n,
      ptkpStatus: "K1",
      hasBpjsKes: false,
      hasBpjsTk: false,
      lines: [
        {
          componentId: 1,
          code: "BASIC",
          name: "Gaji Pokok",
          kind: "earning",
          isTaxable: true,
          isBpjsBase: true,
          amount: 6_000_000n,
        },
        {
          componentId: 8,
          code: "LOAN_INST",
          name: "Cicilan Kasbon",
          kind: "deduction",
          isTaxable: false,
          isBpjsBase: false,
          amount: 500_000n,
        },
      ],
    },
    SAMPLE_RULES
  );

  assert.equal(res.bpjsEmployeeTotal, 0n);
  assert.equal(res.bpjsCompanyTotal, 0n);
  assert.equal(res.pph21Total, 0n); // K1 => TER B, 6.000.000 <= 6.200.000 => 0%
  assert.equal(res.deductionTotal, 500_000n);
  assert.equal(res.takeHomePay, 5_500_000n);
  assert.equal(res.notes.length, 2);
});

test("reimbursement (non-taxable, non-BPJS) menambah Take Home Pay utuh tanpa menaikkan PPh 21 atau BPJS", () => {
  const baseInput = {
    employeeId: 4n,
    placementId: 13n,
    ptkpStatus: "TK0",
    hasBpjsKes: true,
    hasBpjsTk: true,
    lines: [
      {
        componentId: 1,
        code: "BASIC",
        name: "Gaji Pokok",
        kind: "earning" as const,
        isTaxable: true,
        isBpjsBase: true,
        amount: 6_000_000n,
      },
    ],
  };

  const withoutReimb = calculateEmployeePayroll(baseInput, SAMPLE_RULES);
  const withReimb = calculateEmployeePayroll(
    {
      ...baseInput,
      lines: [
        ...baseInput.lines,
        {
          componentId: 99,
          code: "REIMB",
          name: "Reimbursement (Non-PPh 21)",
          kind: "earning" as const,
          isTaxable: false,
          isBpjsBase: false,
          amount: 750_000n,
        },
      ],
    },
    SAMPLE_RULES
  );

  // PPh 21 dan BPJS harus 100% identik (Reimbursement tidak dikenai pajak maupun BPJS)
  assert.equal(withReimb.taxableGross, withoutReimb.taxableGross);
  assert.equal(withReimb.pph21Total, withoutReimb.pph21Total);
  assert.equal(withReimb.bpjsEmployeeTotal, withoutReimb.bpjsEmployeeTotal);
  assert.equal(withReimb.bpjsCompanyTotal, withoutReimb.bpjsCompanyTotal);
  // Take Home Pay bertambah utuh Rp 750.000
  assert.equal(withReimb.takeHomePay, withoutReimb.takeHomePay + 750_000n);
});

test("rekonsiliasi PPh 21 Masa Desember Pasal 17 (kurang potong & lebih potong)", () => {
  // PKP Rp 60.000.000 => 5% = Rp 3.000.000
  assert.equal(calculatePasal17Tax(60_000_000n), 3_000_000n);
  // PKP Rp 100.000.000 => 60jt*5% (3jt) + 40jt*15% (6jt) = Rp 9.000.000
  assert.equal(calculatePasal17Tax(100_000_000n), 9_000_000n);

  // Setahun Bruto 120.000.000, JHT+JP karyawan 3.600.000, TK0 (PTKP 54jt), 12 bulan kerja:
  // Biaya Jabatan = min(5% * 120jt = 6jt, 12 * 500rb = 6jt) = 6.000.000
  // Neto = 120jt - 6jt - 3.6jt = 110.400.000
  // PKP = 110.400.000 - 54.000.000 = 56.400.000 => Pasal 17 (5%) = 2.820.000
  const underpaid = calculateFinalPeriodPph21({
    annualTaxableGross: 120_000_000n,
    annualBpjsJhtJpEmp: 3_600_000n,
    ptkpStatus: "TK0",
    monthsWorked: 12,
    ytdPph21AlreadyPaid: 2_500_000n,
  });
  assert.equal(underpaid.annualTaxTotal, 2_820_000n);
  assert.equal(underpaid.currentMonthTax, 320_000n);
  assert.equal(underpaid.overpaidTax, 0n);

  const overpaid = calculateFinalPeriodPph21({
    annualTaxableGross: 120_000_000n,
    annualBpjsJhtJpEmp: 3_600_000n,
    ptkpStatus: "TK0",
    monthsWorked: 12,
    ytdPph21AlreadyPaid: 3_100_000n,
  });
  assert.equal(overpaid.currentMonthTax, 0n);
  assert.equal(overpaid.overpaidTax, 280_000n);
});

test("perhitungan THR Keagamaan sesuai PP 36/2021 (<1 bln, 6 bln proporsional, >=12 bln penuh)", () => {
  const wage = 6_000_000n;
  const refDate = new Date(Date.UTC(2026, 2, 20)); // 20 Maret 2026

  const lessThanOneMonth = calculateThrAmount(
    wage,
    new Date(Date.UTC(2026, 2, 1)),
    refDate
  );
  assert.equal(lessThanOneMonth.amount, 0n);

  const sixMonths = calculateThrAmount(
    wage,
    new Date(Date.UTC(2025, 8, 20)),
    refDate
  );
  assert.equal(sixMonths.monthsOfService, 6);
  assert.equal(sixMonths.amount, 3_000_000n);

  const overOneYear = calculateThrAmount(
    wage,
    new Date(Date.UTC(2024, 0, 10)),
    refDate
  );
  assert.equal(overOneYear.amount, 6_000_000n);
});

test("pro-rata karyawan masuk/keluar tengah bulan & lembur hari libur PP 35/2021", () => {
  // Masuk 16 April 2026 (April = 30 hari => aktif 15 hari = setengah gaji)
  const pr = calculateActiveCalendarDaysInMonth({
    year: 2026,
    month: 4,
    hireDate: new Date(Date.UTC(2026, 3, 16)),
    resignDate: null,
  });
  assert.equal(pr.totalDaysInMonth, 30);
  assert.equal(pr.activeDays, 15);
  assert.equal(pr.isProrated, true);
  assert.equal(prorateAmount(6_000_000n, pr.activeDays, pr.totalDaysInMonth), 3_000_000n);

  // Lembur 2 jam hari kerja vs 2 jam hari libur (upah tetap 17.300.000 => 1/173 = 100.000/jam)
  // Workday 2 jam = (1.5 + 2) * 100.000 = 350.000
  assert.equal(calculateOvertimePayPP35(17_300_000n, 2, "workday"), 350_000n);
  // Holiday 5-day 2 jam = (2 * 2) * 100.000 = 400.000
  assert.equal(calculateOvertimePayPP35(17_300_000n, 2, "holiday_5day"), 400_000n);
  // Holiday 5-day 9 jam = (8*2 + 1*3) * 100.000 = 1.900.000
  assert.equal(calculateOvertimePayPP35(17_300_000n, 9, "holiday_5day"), 1_900_000n);
});

test("RFC 6238 TOTP 2FA secret generation & 6-digit verification", () => {
  const secret = generateTotpSecretBase32();
  assert.ok(secret.length >= 24);
  const fixedNow = 1_765_000_000_000;
  const counter = BigInt(Math.floor(fixedNow / 1000 / 30));
  const code = computeTotpCode(secret, counter);
  assert.equal(code.length, 6);
  assert.equal(verifyTotpCode(secret, code, fixedNow), true);
  assert.equal(verifyTotpCode(secret, "000000", fixedNow) && code !== "000000", false);
});

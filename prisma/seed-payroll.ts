import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const DEFAULT_PAY_COMPONENTS = [
  {
    code: "BASIC",
    name: "Gaji Pokok",
    kind: "earning",
    isTaxable: true,
    isBpjsBase: true,
    calcMethod: "fixed",
  },
  {
    code: "ALLOW_POS",
    name: "Tunjangan Jabatan",
    kind: "earning",
    isTaxable: true,
    isBpjsBase: true,
    calcMethod: "fixed",
  },
  {
    code: "ALLOW_TRANS",
    name: "Tunjangan Transport",
    kind: "earning",
    isTaxable: true,
    isBpjsBase: false,
    calcMethod: "per_day",
  },
  {
    code: "ALLOW_MEAL",
    name: "Tunjangan Makan",
    kind: "earning",
    isTaxable: true,
    isBpjsBase: false,
    calcMethod: "per_day",
  },
  {
    code: "OT",
    name: "Upah Lembur",
    kind: "earning",
    isTaxable: true,
    isBpjsBase: false,
    calcMethod: "formula",
  },
  {
    code: "THR",
    name: "Tunjangan Hari Raya (THR)",
    kind: "earning",
    isTaxable: true,
    isBpjsBase: false,
    calcMethod: "fixed",
  },
  {
    code: "BONUS",
    name: "Bonus / Insentif",
    kind: "earning",
    isTaxable: true,
    isBpjsBase: false,
    calcMethod: "fixed",
  },
  {
    code: "LOAN_INST",
    name: "Potongan Kasbon / Cicilan",
    kind: "deduction",
    isTaxable: false,
    isBpjsBase: false,
    calcMethod: "fixed",
  },
  {
    code: "DED_ABSENCE",
    name: "Potongan Ketidakhadiran (Alpha)",
    kind: "deduction",
    isTaxable: false,
    isBpjsBase: false,
    calcMethod: "formula",
  },
  {
    code: "DED_OTHER",
    name: "Potongan Lain-lain",
    kind: "deduction",
    isTaxable: false,
    isBpjsBase: false,
    calcMethod: "fixed",
  },
] as const;

// Tarif dasar BPJS (sesuai regulasi umum Indonesia; wajib diverifikasi konsultan sebelum produksi)
const EFFECTIVE_2024 = new Date("2024-01-01T00:00:00.000Z");

const DEFAULT_BPJS_RULES = [
  {
    ruleType: "BPJS_RATE",
    ruleCode: "KES_EMP",
    valueNumeric: "0.010000", // 1%
    sourceRef: "Perpres 64/2020 (BPJS Kesehatan Porsi Karyawan 1%) - Belum diverifikasi konsultan",
  },
  {
    ruleType: "BPJS_RATE",
    ruleCode: "KES_COMP",
    valueNumeric: "0.040000", // 4%
    sourceRef: "Perpres 64/2020 (BPJS Kesehatan Porsi Perusahaan 4%) - Belum diverifikasi konsultan",
  },
  {
    ruleType: "BPJS_RATE",
    ruleCode: "KES_CAP",
    valueNumeric: "12000000.000000", // Rp 12.000.000
    sourceRef: "Perpres 64/2020 (Batas Atas Upah BPJS Kesehatan Rp 12 jt) - Belum diverifikasi konsultan",
  },
  {
    ruleType: "BPJS_RATE",
    ruleCode: "JHT_EMP",
    valueNumeric: "0.020000", // 2%
    sourceRef: "PP 46/2015 (JHT Porsi Karyawan 2%) - Belum diverifikasi konsultan",
  },
  {
    ruleType: "BPJS_RATE",
    ruleCode: "JHT_COMP",
    valueNumeric: "0.037000", // 3.7%
    sourceRef: "PP 46/2015 (JHT Porsi Perusahaan 3,7%) - Belum diverifikasi konsultan",
  },
  {
    ruleType: "BPJS_RATE",
    ruleCode: "JP_EMP",
    valueNumeric: "0.010000", // 1%
    sourceRef: "PP 45/2015 (JP Porsi Karyawan 1%) - Belum diverifikasi konsultan",
  },
  {
    ruleType: "BPJS_RATE",
    ruleCode: "JP_COMP",
    valueNumeric: "0.020000", // 2%
    sourceRef: "PP 45/2015 (JP Porsi Perusahaan 2%) - Belum diverifikasi konsultan",
  },
  {
    ruleType: "BPJS_RATE",
    ruleCode: "JP_CAP",
    valueNumeric: "10547400.000000", // Batas atas upah JP (update tahunan BPJS TK)
    sourceRef: "BPJS Ketenagakerjaan (Batas Atas Upah JP) - Wajib verifikasi nilai tahun berjalan",
  },
  {
    ruleType: "BPJS_RATE",
    ruleCode: "JKK_COMP",
    valueNumeric: "0.002400", // 0.24% (risiko sangat rendah; bisa disesuaikan per client/risiko)
    sourceRef: "PP 44/2015 (JKK Risiko Sangat Rendah 0,24%) - Sesuaikan kelas risiko usaha",
  },
  {
    ruleType: "BPJS_RATE",
    ruleCode: "JKM_COMP",
    valueNumeric: "0.003000", // 0.30%
    sourceRef: "PP 44/2015 (JKM Porsi Perusahaan 0,30%) - Belum diverifikasi konsultan",
  },
] as const;

// Tabel PPh 21 TER Bulanan (PP 58/2023) — Kategori A (TK/0, TK/1, K/0), B (TK/2, TK/3, K/1, K/2), C (K/3)
const PPH21_TER_RULES = [
  {
    ruleType: "PPH21_TER",
    ruleCode: "TER_A",
    sourceRef: "PP 58/2023 Lampiran A (TK/0, TK/1, K/0) - Wajib verifikasi konsultan pajak",
    valueJson: {
      ptkpCodes: ["TK0", "TK1", "K0"],
      brackets: [
        { maxGross: 5400000, rate: 0 },
        { maxGross: 5650000, rate: 0.0025 },
        { maxGross: 5950000, rate: 0.005 },
        { maxGross: 6300000, rate: 0.0075 },
        { maxGross: 6750000, rate: 0.01 },
        { maxGross: 7500000, rate: 0.0125 },
        { maxGross: 8550000, rate: 0.015 },
        { maxGross: 9650000, rate: 0.0175 },
        { maxGross: 10050000, rate: 0.02 },
        { maxGross: 10350000, rate: 0.0225 },
        { maxGross: 10700000, rate: 0.025 },
        { maxGross: 11050000, rate: 0.03 },
        { maxGross: 11600000, rate: 0.035 },
        { maxGross: 12500000, rate: 0.04 },
        { maxGross: 13750000, rate: 0.05 },
        { maxGross: 15100000, rate: 0.06 },
        { maxGross: 16950000, rate: 0.07 },
        { maxGross: 19750000, rate: 0.08 },
        { maxGross: 24150000, rate: 0.09 },
        { maxGross: 26450000, rate: 0.1 },
        { maxGross: 28000000, rate: 0.11 },
        { maxGross: 30050000, rate: 0.12 },
        { maxGross: 32400000, rate: 0.13 },
        { maxGross: 35400000, rate: 0.14 },
        { maxGross: 39100000, rate: 0.15 },
        { maxGross: 43850000, rate: 0.16 },
        { maxGross: 47800000, rate: 0.17 },
        { maxGross: 51400000, rate: 0.18 },
        { maxGross: 56300000, rate: 0.19 },
        { maxGross: 62200000, rate: 0.2 },
        { maxGross: 68600000, rate: 0.21 },
        { maxGross: 77500000, rate: 0.22 },
        { maxGross: 89000000, rate: 0.23 },
        { maxGross: 103000000, rate: 0.24 },
        { maxGross: 125000000, rate: 0.25 },
        { maxGross: 157000000, rate: 0.26 },
        { maxGross: 206000000, rate: 0.27 },
        { maxGross: 337000000, rate: 0.28 },
        { maxGross: 454000000, rate: 0.29 },
        { maxGross: 550000000, rate: 0.3 },
        { maxGross: 695000000, rate: 0.31 },
        { maxGross: 910000000, rate: 0.32 },
        { maxGross: 1400000000, rate: 0.33 },
        { maxGross: null, rate: 0.34 },
      ],
    },
  },
  {
    ruleType: "PPH21_TER",
    ruleCode: "TER_B",
    sourceRef: "PP 58/2023 Lampiran B (TK/2, TK/3, K/1, K/2) - Wajib verifikasi konsultan pajak",
    valueJson: {
      ptkpCodes: ["TK2", "TK3", "K1", "K2"],
      brackets: [
        { maxGross: 6200000, rate: 0 },
        { maxGross: 6500000, rate: 0.0025 },
        { maxGross: 6850000, rate: 0.005 },
        { maxGross: 7300000, rate: 0.0075 },
        { maxGross: 9200000, rate: 0.01 },
        { maxGross: 10750000, rate: 0.015 },
        { maxGross: 11250000, rate: 0.02 },
        { maxGross: 11600000, rate: 0.025 },
        { maxGross: 12600000, rate: 0.03 },
        { maxGross: 13600000, rate: 0.04 },
        { maxGross: 14950000, rate: 0.05 },
        { maxGross: 16400000, rate: 0.06 },
        { maxGross: 18450000, rate: 0.07 },
        { maxGross: 21850000, rate: 0.08 },
        { maxGross: 26000000, rate: 0.09 },
        { maxGross: 27700000, rate: 0.1 },
        { maxGross: 29350000, rate: 0.11 },
        { maxGross: 31450000, rate: 0.12 },
        { maxGross: 33950000, rate: 0.13 },
        { maxGross: 37100000, rate: 0.14 },
        { maxGross: 41100000, rate: 0.15 },
        { maxGross: 45800000, rate: 0.16 },
        { maxGross: 49500000, rate: 0.17 },
        { maxGross: 53800000, rate: 0.18 },
        { maxGross: 58500000, rate: 0.19 },
        { maxGross: 64000000, rate: 0.2 },
        { maxGross: 71000000, rate: 0.21 },
        { maxGross: 80000000, rate: 0.22 },
        { maxGross: 93000000, rate: 0.23 },
        { maxGross: 109000000, rate: 0.24 },
        { maxGross: 129000000, rate: 0.25 },
        { maxGross: 163000000, rate: 0.26 },
        { maxGross: 211000000, rate: 0.27 },
        { maxGross: 374000000, rate: 0.28 },
        { maxGross: 459000000, rate: 0.29 },
        { maxGross: 555000000, rate: 0.3 },
        { maxGross: 704000000, rate: 0.31 },
        { maxGross: 957000000, rate: 0.32 },
        { maxGross: 1405000000, rate: 0.33 },
        { maxGross: null, rate: 0.34 },
      ],
    },
  },
  {
    ruleType: "PPH21_TER",
    ruleCode: "TER_C",
    sourceRef: "PP 58/2023 Lampiran C (K/3) - Wajib verifikasi konsultan pajak",
    valueJson: {
      ptkpCodes: ["K3"],
      brackets: [
        { maxGross: 6600000, rate: 0 },
        { maxGross: 6950000, rate: 0.0025 },
        { maxGross: 7350000, rate: 0.005 },
        { maxGross: 7800000, rate: 0.0075 },
        { maxGross: 8850000, rate: 0.01 },
        { maxGross: 9800000, rate: 0.0125 },
        { maxGross: 10950000, rate: 0.015 },
        { maxGross: 11200000, rate: 0.0175 },
        { maxGross: 12050000, rate: 0.02 },
        { maxGross: 12950000, rate: 0.03 },
        { maxGross: 14150000, rate: 0.04 },
        { maxGross: 15550000, rate: 0.05 },
        { maxGross: 17050000, rate: 0.06 },
        { maxGross: 19500000, rate: 0.07 },
        { maxGross: 22700000, rate: 0.08 },
        { maxGross: 26600000, rate: 0.09 },
        { maxGross: 28100000, rate: 0.1 },
        { maxGross: 30100000, rate: 0.11 },
        { maxGross: 32600000, rate: 0.12 },
        { maxGross: 35400000, rate: 0.13 },
        { maxGross: 38900000, rate: 0.14 },
        { maxGross: 43000000, rate: 0.15 },
        { maxGross: 47400000, rate: 0.16 },
        { maxGross: 51200000, rate: 0.17 },
        { maxGross: 55800000, rate: 0.18 },
        { maxGross: 60400000, rate: 0.19 },
        { maxGross: 66700000, rate: 0.2 },
        { maxGross: 74500000, rate: 0.21 },
        { maxGross: 83200000, rate: 0.22 },
        { maxGross: 95600000, rate: 0.23 },
        { maxGross: 110000000, rate: 0.24 },
        { maxGross: 134000000, rate: 0.25 },
        { maxGross: 169000000, rate: 0.26 },
        { maxGross: 221000000, rate: 0.27 },
        { maxGross: 390000000, rate: 0.28 },
        { maxGross: 463000000, rate: 0.29 },
        { maxGross: 561000000, rate: 0.3 },
        { maxGross: 709000000, rate: 0.31 },
        { maxGross: 965000000, rate: 0.32 },
        { maxGross: 1419000000, rate: 0.33 },
        { maxGross: null, rate: 0.34 },
      ],
    },
  },
];

async function main() {
  for (const comp of DEFAULT_PAY_COMPONENTS) {
    await prisma.payComponent.upsert({
      where: { code: comp.code },
      update: {
        name: comp.name,
        kind: comp.kind,
        isTaxable: comp.isTaxable,
        isBpjsBase: comp.isBpjsBase,
        calcMethod: comp.calcMethod,
      },
      create: comp,
    });
  }

  for (const rule of DEFAULT_BPJS_RULES) {
    const exists = await prisma.ruleVersion.findFirst({
      where: {
        ruleType: rule.ruleType,
        ruleCode: rule.ruleCode,
        effectiveFrom: EFFECTIVE_2024,
      },
    });
    if (!exists) {
      await prisma.ruleVersion.create({
        data: {
          ruleType: rule.ruleType,
          ruleCode: rule.ruleCode,
          valueNumeric: rule.valueNumeric,
          effectiveFrom: EFFECTIVE_2024,
          effectiveTo: null,
          sourceRef: rule.sourceRef,
        },
      });
    }
  }

  for (const ter of PPH21_TER_RULES) {
    const exists = await prisma.ruleVersion.findFirst({
      where: {
        ruleType: ter.ruleType,
        ruleCode: ter.ruleCode,
        effectiveFrom: EFFECTIVE_2024,
      },
    });
    if (!exists) {
      await prisma.ruleVersion.create({
        data: {
          ruleType: ter.ruleType,
          ruleCode: ter.ruleCode,
          valueJson: ter.valueJson,
          effectiveFrom: EFFECTIVE_2024,
          effectiveTo: null,
          sourceRef: ter.sourceRef,
        },
      });
    }
  }

  const [compCount, ruleCount] = await Promise.all([
    prisma.payComponent.count(),
    prisma.ruleVersion.count(),
  ]);
  console.log(
    `Seeded Phase 2 payroll baseline: ${compCount} pay_components, ${ruleCount} rule_versions.`
  );
}

main()
  .catch((err) => {
    console.error("Payroll seed error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

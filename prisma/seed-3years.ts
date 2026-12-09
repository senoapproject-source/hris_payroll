import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { encryptSensitive } from "../src/lib/crypto";
import {
  calculateEmployeePayroll,
  calculateFinalPeriodPph21,
  calculateThrAmount,
  type PayLineInput,
} from "../src/lib/payroll-engine";
import { loadActivePayrollRules } from "../src/lib/payroll-rules";
import { ensureDefaultChartOfAccounts, postJournalEntry } from "../src/lib/accounting";

function loadDotEnv() {
  const envPath = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadDotEnv();

const prisma = new PrismaClient();

function pad(num: number, len: number): string {
  return String(num).padStart(len, "0");
}

function makeDate(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month - 1, day, 0, 0, 0));
}

function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

const DEMO_CLIENT_SPECS = [
  {
    code: "DEMO-CLN-01",
    feeType: "percent" as const,
    feeValue: 850n, // 8.50%
    ppnBaseMode: "fee_only" as const,
  },
  {
    code: "DEMO-CLN-02",
    feeType: "fixed_per_employee" as const,
    feeValue: 450_000n,
    ppnBaseMode: "fee_only" as const,
  },
  {
    code: "DEMO-CLN-03",
    feeType: "percent" as const,
    feeValue: 1000n, // 10.00%
    ppnBaseMode: "fee_only" as const,
  },
];

const RESIGNED_NAMES = [
  "Agung Prakoso", "Bima Sakti", "Candra Kusuma", "Dina Marlina", "Eko Prasetyo",
  "Fani Oktaviani", "Guntur Wibowo", "Hesti Wulandari", "Iwan Setiawan", "Jihan Nabila",
  "Kevin Wijaya", "Lina Marlina", "Miko Gunawan", "Nita Anggraini", "Oki Ramadhan",
];

async function main() {
  console.log("=== Seed Data Testing 3 Tahun Operasional (Jan 2024 - Des 2026) ===");

  // 1. Pastikan user admin tersedia
  const adminUser = await prisma.user.findFirst({
    where: { isActive: true },
    orderBy: { id: "asc" },
  });
  if (!adminUser) {
    throw new Error("User belum tersedia. Jalankan 'npm run db:seed' terlebih dahulu.");
  }
  const actorId = adminUser.id;

  // 2. Pastikan COA & PayComponents tersedia
  await ensureDefaultChartOfAccounts(prisma);
  const components = await prisma.payComponent.findMany();
  const compByCode = new Map(components.map((c) => [c.code, c]));
  for (const reqCode of ["BASIC", "OT", "THR", "BONUS", "LOAN_INST", "DED_ABSENCE"]) {
    if (!compByCode.has(reqCode)) {
      throw new Error(`PayComponent '${reqCode}' belum ditemukan. Jalankan 'npm run db:seed:payroll'.`);
    }
  }

  // 3. Pastikan Cash Accounts tersedia
  const cashAccountSpecs = [
    {
      code: "BANK-BCA",
      name: "Bank BCA Operasional",
      accountType: "bank",
      bankName: "BCA",
      accountNo: "5420-8819-01",
      openingBalance: 1_500_000_000n,
    },
    {
      code: "BANK-MANDIRI",
      name: "Bank Mandiri Payroll",
      accountType: "bank",
      bankName: "Bank Mandiri",
      accountNo: "124-000-991827-1",
      openingBalance: 1_000_000_000n,
    },
    {
      code: "KAS-KECIL",
      name: "Kas Kecil Operasional",
      accountType: "kas",
      bankName: null,
      accountNo: null,
      openingBalance: 50_000_000n,
    },
  ];

  const cashAccounts = new Map<string, bigint>();
  for (const spec of cashAccountSpecs) {
    const acc = await prisma.cashAccount.upsert({
      where: { code: spec.code },
      update: { isActive: true },
      create: spec,
    });
    cashAccounts.set(spec.code, acc.id);
  }
  const bcaId = cashAccounts.get("BANK-BCA")!;
  const mandiriId = cashAccounts.get("BANK-MANDIRI")!;

  // 4. Cek apakah seed 3-tahun sudah pernah dijalankan (cek periode 2024-01)
  const existing2024 = await prisma.payrollPeriod.findFirst({
    where: { year: 2024, month: 1 },
  });
  if (existing2024) {
    console.log("Data periode 2024-01 sudah ada. Menghapus data transaksi demo 2024-2026 untuk re-seed bersih...");
    await prisma.$transaction(async (tx) => {
      await tx.journalLine.deleteMany({});
      await tx.journalEntry.deleteMany({});
      await tx.cashTransaction.deleteMany({});
      await tx.clientPayment.deleteMany({});
      await tx.clientInvoiceLine.deleteMany({});
      await tx.clientInvoice.deleteMany({});
      await tx.statutoryRemittance.deleteMany({});
      await tx.loanPayment.deleteMany({});
      await tx.reimbursementRequest.deleteMany({});
      await tx.payrollApproval.deleteMany({});
      await tx.payrollSlipLine.deleteMany({});
      await tx.payrollSlip.deleteMany({});
      await tx.payrollRun.deleteMany({});
      await tx.payrollInput.deleteMany({});
      await tx.payrollPeriod.deleteMany({});
    });
    console.log("✓ Data transaksi lama berhasil dibersihkan.");
  }

  // 5. Posting Modal Awal (2024-01-01)
  await prisma.$transaction(async (tx) => {
    await postJournalEntry(tx, {
      entryDate: makeDate(2024, 1, 1),
      description: "Saldo Awal Kas & Bank dan Modal Disetor (2024-01-01)",
      sourceType: "manual",
      sourceId: "OPENING-2024",
      createdBy: actorId,
      lines: [
        { accountCode: "1101", debit: 2_550_000_000n, credit: 0n, memo: "Saldo awal BCA + Mandiri + Kas Kecil" },
        { accountCode: "3101", debit: 0n, credit: 2_550_000_000n, memo: "Modal disetor awal" },
      ],
    });
  });

  // 6. Backdate Client Contracts, Pay Structures, and Demo Employees ke 2024-01-01
  const clients: Array<{
    id: bigint;
    code: string;
    name: string;
    contractId: bigint;
    feeType: "percent" | "fixed_per_employee";
    feeValue: bigint;
    ppnBaseMode: "fee_only" | "full";
  }> = [];

  for (const spec of DEMO_CLIENT_SPECS) {
    const client = await prisma.client.findUnique({ where: { code: spec.code } });
    if (!client) {
      throw new Error(`Client ${spec.code} belum ada. Jalankan 'npm run db:seed:demo' terlebih dahulu.`);
    }
    const contract = await prisma.clientContract.findFirst({
      where: { clientId: client.id },
      orderBy: { id: "asc" },
    });
    if (!contract) {
      throw new Error(`Kontrak untuk ${spec.code} belum ada.`);
    }

    await prisma.clientContract.update({
      where: { id: contract.id },
      data: {
        startDate: makeDate(2024, 1, 1),
        endDate: makeDate(2027, 12, 31),
      },
    });

    await prisma.clientPayStructure.updateMany({
      where: { clientId: client.id },
      data: { effectiveFrom: makeDate(2024, 1, 1) },
    });

    clients.push({
      id: client.id,
      code: client.code,
      name: client.name,
      contractId: contract.id,
      feeType: spec.feeType,
      feeValue: spec.feeValue,
      ppnBaseMode: spec.ppnBaseMode,
    });
  }

  // Backdate hire dates of existing DEMO employees so ~85% hired in early 2024, ~10% in 2025, ~5% in 2026
  const demoEmployees = await prisma.employee.findMany({
    where: { nik: { startsWith: "DEMO-" }, deletedAt: null },
    orderBy: { id: "asc" },
    include: { placements: true, employmentContracts: true },
  });

  for (let idx = 0; idx < demoEmployees.length; idx++) {
    const emp = demoEmployees[idx];
    let hireYear = 2024;
    let hireMonth = (idx % 3) + 1; // Jan - Mar 2024
    if (idx % 10 === 8) {
      hireYear = 2025;
      hireMonth = ((idx * 3) % 10) + 1;
    } else if (idx % 20 === 19) {
      hireYear = 2026;
      hireMonth = ((idx * 2) % 8) + 1;
    }
    const hireDay = (idx % 15) + 1;
    const hireDate = makeDate(hireYear, hireMonth, hireDay);

    await prisma.employee.update({
      where: { id: emp.id },
      data: { hireDate, payrollCheckStatus: "verified" },
    });
    if (emp.employmentContracts.length > 0) {
      await prisma.employmentContract.updateMany({
        where: { employeeId: emp.id },
        data: { startDate: hireDate },
      });
    }
    if (emp.placements.length > 0) {
      await prisma.placement.updateMany({
        where: { employeeId: emp.id },
        data: { startDate: hireDate },
      });
    }
  }

  // Tambahkan 15 karyawan historis yang sudah resign (2024 - 2025) untuk realisme turnover
  for (let i = 0; i < RESIGNED_NAMES.length; i++) {
    const nik = `DEMO-RSG-${pad(i + 1, 4)}`;
    const exists = await prisma.employee.findUnique({ where: { nik } });
    if (exists) continue;

    const client = clients[i % clients.length];
    const hireDate = makeDate(2024, 1, (i % 10) + 1);
    const resignYear = i < 8 ? 2024 : 2025;
    const resignMonth = ((i * 2) % 10) + 2;
    const resignDate = makeDate(resignYear, resignMonth, 28);

    const emp = await prisma.employee.create({
      data: {
        nik,
        fullName: RESIGNED_NAMES[i],
        ktpNumber: encryptSensitive(`317401010190${pad(i + 100, 4)}`),
        npwp: encryptSensitive(`12.345.678.9-011.${pad(i + 1, 3)}`),
        birthDate: makeDate(1990 + (i % 8), (i % 12) + 1, (i % 25) + 1),
        birthPlace: "Jakarta",
        address: `Jl. Veteran No. ${10 + i}`,
        phone: `08139900${pad(i + 1000, 4)}`,
        email: `resign.${i + 1}@karyawan.example.id`,
        bankName: "BCA",
        bankAccountNo: encryptSensitive(`20000${pad(i + 1000, 5)}`),
        ptkpStatus: i % 2 === 0 ? "TK0" : "K1",
        bpjsKesNo: encryptSensitive(`0002${pad(i + 1000, 9)}`),
        bpjsTkNo: encryptSensitive(`2401${pad(i + 1000, 7)}`),
        hireDate,
        resignDate,
        resignReason: i % 2 === 0 ? "Mengundurkan diri (pindah kerja)" : "Kontrak selesai",
        status: "resign",
        payrollCheckStatus: "verified",
      },
    });

    await prisma.employmentContract.create({
      data: {
        employeeId: emp.id,
        contractNo: `DEMO-CTR/2024/R${pad(i + 1, 3)}`,
        startDate: hireDate,
        endDate: resignDate,
        contractType: "PKWT",
      },
    });

    await prisma.placement.create({
      data: {
        employeeId: emp.id,
        clientId: client.id,
        contractId: client.contractId,
        location: "Operasional",
        position: "Staf Operasional",
        startDate: hireDate,
        endDate: resignDate,
        status: "selesai",
      },
    });
  }

  console.log("✓ Karyawan, kontrak, dan penempatan historis 2024-2026 siap.");

  // 7. Load rule set & pay structures
  const { rules, snapshot } = await loadActivePayrollRules(makeDate(2026, 1, 1));

  // Preload all placements + pay structures for the 3 demo clients
  const allPlacements = await prisma.placement.findMany({
    where: { clientId: { in: clients.map((c) => c.id) } },
    include: {
      employee: true,
    },
  });

  const allPayStructures = await prisma.clientPayStructure.findMany({
    where: { clientId: { in: clients.map((c) => c.id) } },
    include: { component: true },
  });

  // 8. Loop 36 bulan (Jan 2024 - Des 2026) + THR (2024-04, 2025-03, 2026-03)
  interface PeriodJob {
    year: number;
    month: number;
    periodType: "regular" | "thr";
  }

  const jobs: PeriodJob[] = [];
  for (let year = 2024; year <= 2026; year++) {
    for (let month = 1; month <= 12; month++) {
      jobs.push({ year, month, periodType: "regular" });
      if ((year === 2024 && month === 4) || (year === 2025 && month === 3) || (year === 2026 && month === 3)) {
        jobs.push({ year, month, periodType: "thr" });
      }
    }
  }

  // Track YTD per employee per year for month 12 PPh 21 final calculation
  const ytdTracker = new Map<
    string,
    { monthsWorked: number; gross: bigint; jhtJpEmp: bigint; pph21: bigint }
  >();

  let invSeq = 1;
  let totalPeriods = 0;
  let totalSlips = 0;
  let totalInvoices = 0;

  for (const job of jobs) {
    const { year, month, periodType } = job;
    const isDec2026 = year === 2026 && month === 12;
    const periodStart = makeDate(year, month, 1);
    const periodEnd = makeDate(year, month, lastDayOfMonth(year, month));
    const payDate = periodType === "thr" ? makeDate(year, month, 15) : makeDate(year, month, 25);

    for (const client of clients) {
      // Untuk Dec 2026: buat 1 locked (CLN-02), 1 calculated (CLN-01), 1 draft (CLN-03)
      let periodStatus: "locked" | "calculated" | "draft" = "locked";
      if (isDec2026) {
        if (client.code === "DEMO-CLN-01") periodStatus = "calculated";
        else if (client.code === "DEMO-CLN-03") periodStatus = "draft";
      }

      const period = await prisma.payrollPeriod.create({
        data: {
          clientId: client.id,
          year,
          month,
          periodType,
          payDate,
          status: periodStatus,
          lockedAt: periodStatus === "locked" ? payDate : null,
          lockedBy: periodStatus === "locked" ? actorId : null,
          disbursedAt: periodStatus === "locked" ? payDate : null,
        },
      });
      totalPeriods += 1;

      if (periodStatus === "draft") {
        continue; // Draft belum dihitung
      }

      const run = await prisma.payrollRun.create({
        data: {
          periodId: period.id,
          revisionNo: 1,
          calculatedAt: payDate,
          calculatedBy: actorId,
          ruleSnapshot: snapshot as object,
        },
      });

      if (periodStatus === "locked") {
        await prisma.payrollApproval.createMany({
          data: [
            { runId: run.id, step: "hr_review", decidedBy: actorId, decision: "approve", decidedAt: payDate },
            { runId: run.id, step: "finance_approval", decidedBy: actorId, decision: "approve", decidedAt: payDate },
          ],
        });
      }

      // Filter karyawan yang aktif di client ini pada bulan tersebut
      const activePlacements = allPlacements.filter((pl) => {
        if (pl.clientId !== client.id) return false;
        if (pl.startDate > periodEnd) return false;
        if (pl.endDate && pl.endDate < periodStart) return false;
        return true;
      });

      const clientDefaults = allPayStructures.filter(
        (s) => s.clientId === client.id && s.placementId === null
      );

      let sumGross = 0n;
      let sumOtherDed = 0n;
      let sumBpjsEmp = 0n;
      let sumBpjsComp = 0n;
      let sumPph21 = 0n;
      let sumLoanInst = 0n;
      let sumThp = 0n;
      let sumBpjsKes = 0n;
      let sumBpjsTk = 0n;

      const slipLinesBatch: Array<{
        slipId: bigint;
        componentId: number;
        amount: bigint;
        calcDetail?: object;
      }> = [];

      for (let pIdx = 0; pIdx < activePlacements.length; pIdx++) {
        const pl = activePlacements[pIdx];
        const emp = pl.employee;
        const empOverrides = allPayStructures.filter(
          (s) => s.clientId === client.id && s.placementId === pl.id
        );

        const compAmounts = new Map<number, { code: string; name: string; kind: "earning" | "deduction"; isTaxable: boolean; isBpjsBase: boolean; amount: bigint }>();
        for (const def of clientDefaults) {
          compAmounts.set(def.componentId, {
            code: def.component.code,
            name: def.component.name,
            kind: def.component.kind as "earning" | "deduction",
            isTaxable: def.component.isTaxable,
            isBpjsBase: def.component.isBpjsBase,
            amount: def.amount,
          });
        }
        for (const ov of empOverrides) {
          compAmounts.set(ov.componentId, {
            code: ov.component.code,
            name: ov.component.name,
            kind: ov.component.kind as "earning" | "deduction",
            isTaxable: ov.component.isTaxable,
            isBpjsBase: ov.component.isBpjsBase,
            amount: ov.amount,
          });
        }

        // Kenaikan gaji berkala ~5% per tahun di 2025 dan 2026
        const yearMult = year === 2024 ? 100n : year === 2025 ? 105n : 110n;
        const payLines: PayLineInput[] = [];

        if (periodType === "thr") {
          const basicEntry = Array.from(compAmounts.values()).find((c) => c.code === "BASIC");
          const baseSalary = basicEntry ? (basicEntry.amount * yearMult) / 100n : 5_000_000n;
          const { amount: thrAmt } = calculateThrAmount(baseSalary, emp.hireDate, payDate);
          if (thrAmt <= 0n) continue;
          const thrComp = compByCode.get("THR")!;
          payLines.push({
            componentId: thrComp.id,
            code: "THR",
            name: thrComp.name,
            kind: "earning",
            isTaxable: true,
            isBpjsBase: false,
            amount: thrAmt,
          });
        } else {
          for (const [compId, c] of compAmounts.entries()) {
            const adjAmount = (c.amount * yearMult) / 100n;
            payLines.push({
              componentId: compId,
              code: c.code,
              name: c.name,
              kind: c.kind,
              isTaxable: c.isTaxable,
              isBpjsBase: c.isBpjsBase,
              amount: adjAmount,
            });
          }

          // Lembur acak (~20% karyawan tiap bulan)
          if ((pIdx + month + year) % 5 === 0) {
            const otComp = compByCode.get("OT")!;
            payLines.push({
              componentId: otComp.id,
              code: "OT",
              name: otComp.name,
              kind: "earning",
              isTaxable: true,
              isBpjsBase: false,
              amount: BigInt(250_000 + ((pIdx * 50_000) % 450_000)),
            });
          }

          // Bonus tahunan di bulan Desember (2024 & 2025)
          if (month === 12 && year < 2026 && pIdx % 3 === 0) {
            const bonusComp = compByCode.get("BONUS")!;
            payLines.push({
              componentId: bonusComp.id,
              code: "BONUS",
              name: bonusComp.name,
              kind: "earning",
              isTaxable: true,
              isBpjsBase: false,
              amount: 1_500_000n,
            });
          }

          // Potongan absen sesekali (~5% karyawan)
          if ((pIdx + month) % 20 === 3) {
            const absComp = compByCode.get("DED_ABSENCE")!;
            payLines.push({
              componentId: absComp.id,
              code: "DED_ABSENCE",
              name: absComp.name,
              kind: "deduction",
              isTaxable: false,
              isBpjsBase: false,
              amount: 200_000n,
            });
            sumOtherDed += 200_000n;
          }
        }

        const ytdKey = `${year}:${emp.id.toString()}`;
        const prevYtd = ytdTracker.get(ytdKey) ?? {
          monthsWorked: 0,
          gross: 0n,
          jhtJpEmp: 0n,
          pph21: 0n,
        };

        const calcResult = calculateEmployeePayroll(
          {
            employeeId: emp.id,
            placementId: pl.id,
            ptkpStatus: emp.ptkpStatus,
            hasBpjsKes: true,
            hasBpjsTk: true,
            lines: payLines,
            finalTaxContext:
              periodType === "regular" && month === 12
                ? {
                    isFinalTaxPeriod: true,
                    monthsWorkedInYear: Math.min(12, Math.max(1, prevYtd.monthsWorked + 1)),
                    ytdTaxableGrossBeforeCurrent: prevYtd.gross,
                    ytdBpjsJhtJpEmpBeforeCurrent: prevYtd.jhtJpEmp,
                    ytdPph21PaidBeforeCurrent: prevYtd.pph21,
                  }
                : undefined,
          },
          rules
        );

        // Update YTD tracker jika periode locked
        if (periodStatus === "locked") {
          ytdTracker.set(ytdKey, {
            monthsWorked: periodType === "regular" ? prevYtd.monthsWorked + 1 : prevYtd.monthsWorked,
            gross: prevYtd.gross + calcResult.grossTotal,
            jhtJpEmp: prevYtd.jhtJpEmp + calcResult.bpjsJhtEmp + calcResult.bpjsJpEmp,
            pph21: prevYtd.pph21 + calcResult.pph21Total,
          });
        }

        const slip = await prisma.payrollSlip.create({
          data: {
            runId: run.id,
            employeeId: emp.id,
            placementId: pl.id,
            grossTotal: calcResult.grossTotal,
            bpjsEmployeeTotal: calcResult.bpjsEmployeeTotal,
            bpjsCompanyTotal: calcResult.bpjsCompanyTotal,
            pph21Total: calcResult.pph21Total,
            deductionTotal: calcResult.deductionTotal,
            takeHomePay: calcResult.takeHomePay,
            slipSentAt: periodStatus === "locked" ? payDate : null,
          },
        });
        totalSlips += 1;

        for (const pline of payLines) {
          slipLinesBatch.push({
            slipId: slip.id,
            componentId: pline.componentId,
            amount: pline.amount,
          });
        }

        sumGross += calcResult.grossTotal;
        sumBpjsEmp += calcResult.bpjsEmployeeTotal;
        sumBpjsComp += calcResult.bpjsCompanyTotal;
        sumPph21 += calcResult.pph21Total - calcResult.pph21Overpaid;
        sumLoanInst += 0n;
        sumThp += calcResult.takeHomePay;
        sumBpjsKes += calcResult.bpjsKesEmp + calcResult.bpjsKesComp;
        sumBpjsTk +=
          calcResult.bpjsJhtEmp +
          calcResult.bpjsJhtComp +
          calcResult.bpjsJpEmp +
          calcResult.bpjsJpComp +
          calcResult.bpjsJkkComp +
          calcResult.bpjsJkmComp;
      }

      if (slipLinesBatch.length > 0) {
        await prisma.payrollSlipLine.createMany({ data: slipLinesBatch });
      }

      if (periodStatus !== "locked") {
        continue;
      }

      // 9. Posting Jurnal & Kas untuk Payroll yang Locked
      const netGrossExpense = sumGross - sumOtherDed;
      const isRemittancePaid = year < 2026 || (year === 2026 && month <= 10);
      const remitPaidDate = makeDate(
        month === 12 ? year + 1 : year,
        month === 12 ? 1 : month + 1,
        10
      );

      await prisma.$transaction(async (tx) => {
        // Akrual Payroll
        await postJournalEntry(tx, {
          entryDate: payDate,
          description: `Akrual ${periodType === "thr" ? "THR" : "Payroll"} ${client.code} (${year}-${pad(month, 2)})`,
          sourceType: "payroll_lock",
          sourceId: period.id.toString(),
          createdBy: actorId,
          lines: [
            {
              accountCode: periodType === "thr" ? "5103" : "5101",
              debit: netGrossExpense,
              credit: 0n,
              memo: "Beban gaji/THR bruto",
            },
            {
              accountCode: "5102",
              debit: sumBpjsComp,
              credit: 0n,
              memo: "Beban BPJS porsi perusahaan",
            },
            { accountCode: "2102", debit: 0n, credit: sumThp, memo: "Utang gaji (THP)" },
            { accountCode: "2103", debit: 0n, credit: sumPph21, memo: "Utang PPh 21" },
            {
              accountCode: "2104",
              debit: 0n,
              credit: sumBpjsEmp + sumBpjsComp,
              memo: "Utang iuran BPJS",
            },
            { accountCode: "1104", debit: 0n, credit: sumLoanInst, memo: "Potongan kasbon" },
          ],
        });

        // Pencairan Gaji (THP) via Bank Mandiri
        if (sumThp > 0n) {
          await tx.cashTransaction.create({
            data: {
              cashAccountId: mandiriId,
              txDate: payDate,
              txType: "out",
              category: "payroll_disbursement",
              amount: sumThp,
              description: `Pencairan ${periodType === "thr" ? "THR" : "Gaji"} ${client.code} ${year}-${pad(month, 2)}`,
              referenceNo: `TRF-PAY-${year}${pad(month, 2)}-${client.code}`,
              payrollPeriodId: period.id,
              recordedBy: actorId,
            },
          });

          await postJournalEntry(tx, {
            entryDate: payDate,
            description: `Pencairan Gaji ${client.code} (${year}-${pad(month, 2)})`,
            sourceType: "cash_tx",
            sourceId: period.id.toString(),
            createdBy: actorId,
            lines: [
              { accountCode: "2102", debit: sumThp, credit: 0n, memo: "Pelunasan utang gaji" },
              { accountCode: "1101", debit: 0n, credit: sumThp, memo: "Transfer Bank Mandiri" },
            ],
          });
        }

        // Statutory Remittances (PPh 21, BPJS Kes, BPJS TK)
        const remitDue = makeDate(
          month === 12 ? year + 1 : year,
          month === 12 ? 1 : month + 1,
          10
        );
        const remitSpecs = [
          { type: "PPH21", amount: sumPph21, coa: "2103" },
          { type: "BPJS_KES", amount: sumBpjsKes, coa: "2104" },
          { type: "BPJS_TK", amount: sumBpjsTk, coa: "2104" },
        ];

        for (const r of remitSpecs) {
          if (r.amount <= 0n) continue;
          await tx.statutoryRemittance.create({
            data: {
              payrollPeriodId: period.id,
              remittanceType: r.type,
              dueDate: remitDue,
              amount: r.amount,
              status: isRemittancePaid ? "paid" : "unpaid",
              billingCode: isRemittancePaid ? `IDB-${year}${pad(month, 2)}-${r.type.slice(0, 3)}` : null,
              ntpnOrRef: isRemittancePaid ? `NTPN-${year}${pad(month, 2)}-${client.id}` : null,
              paidDate: isRemittancePaid ? remitPaidDate : null,
              cashAccountId: isRemittancePaid ? bcaId : null,
              recordedBy: isRemittancePaid ? actorId : null,
            },
          });

          if (isRemittancePaid) {
            await tx.cashTransaction.create({
              data: {
                cashAccountId: bcaId,
                txDate: remitPaidDate,
                txType: "out",
                category: "bpjs_pajak",
                amount: r.amount,
                description: `Setor ${r.type} ${client.code} (${year}-${pad(month, 2)})`,
                referenceNo: `NTPN-${year}${pad(month, 2)}-${r.type}`,
                payrollPeriodId: period.id,
                recordedBy: actorId,
              },
            });

            await postJournalEntry(tx, {
              entryDate: remitPaidDate,
              description: `Setor ${r.type} ${client.code} (${year}-${pad(month, 2)})`,
              sourceType: "remittance",
              sourceId: period.id.toString(),
              createdBy: actorId,
              lines: [
                { accountCode: r.coa, debit: r.amount, credit: 0n, memo: `Setor ${r.type}` },
                { accountCode: "1101", debit: 0n, credit: r.amount, memo: "Bayar via Bank BCA" },
              ],
            });
          }
        }

        // 10. Invoice Client & Pelunasan (kecuali Dec 2026)
        if (!isDec2026) {
          const payrollCost = sumGross + sumBpjsComp;
          const empCount = BigInt(activePlacements.length);
          const managementFee =
            client.feeType === "percent"
              ? (payrollCost * client.feeValue) / 10_000n
              : empCount * client.feeValue;
          const subtotal = payrollCost + managementFee;
          const ppnAmount = (managementFee * 1100n) / 10_000n; // PPN 11% atas jasa/fee
          const pph23Amount = (managementFee * 200n) / 10_000n; // PPh 23 2% atas fee
          const totalAmount = subtotal + ppnAmount - pph23Amount;

          const issueDate = makeDate(year, month, 26);
          const dueDate = makeDate(
            month === 12 ? year + 1 : year,
            month === 12 ? 1 : month + 1,
            15
          );

          // Tentukan status pelunasan untuk menguji Aging Piutang di Dec 2026
          let paidAmount = totalAmount;
          let invStatus: "paid" | "partial" | "overdue" | "sent" = "paid";

          if (year === 2026 && month === 9 && client.code === "DEMO-CLN-03") {
            paidAmount = 0n;
            invStatus = "overdue"; // > 60 hari lewat tempo
          } else if (year === 2026 && month === 10) {
            if (client.code === "DEMO-CLN-01") {
              paidAmount = totalAmount / 2n;
              invStatus = "partial"; // 31-60 hari lewat tempo
            } else if (client.code === "DEMO-CLN-03") {
              paidAmount = 0n;
              invStatus = "overdue";
            }
          } else if (year === 2026 && month === 11) {
            paidAmount = 0n;
            invStatus = "sent"; // jatuh tempo 15 Des 2026 (belum jatuh tempo / current)
          }

          const invoiceNo = `INV/${year}/${pad(month, 2)}/${pad(invSeq++, 4)}`;
          const inv = await tx.clientInvoice.create({
            data: {
              invoiceNo,
              clientId: client.id,
              contractId: client.contractId,
              payrollPeriodId: period.id,
              issueDate,
              dueDate,
              subtotal,
              managementFee,
              ppnRateBps: 1100,
              ppnBaseMode: client.ppnBaseMode,
              ppnAmount,
              pph23RateBps: 200,
              pph23Amount,
              totalAmount,
              paidAmount,
              status: invStatus,
              createdBy: actorId,
              lines: {
                create: [
                  {
                    description: `Biaya Tenaga Kerja & BPJS (${activePlacements.length} personil)`,
                    quantity: activePlacements.length,
                    unitPrice: activePlacements.length > 0 ? payrollCost / empCount : 0n,
                    lineTotal: payrollCost,
                    category: "payroll_cost",
                  },
                  {
                    description: "Management Fee Outsourcing",
                    quantity: 1,
                    unitPrice: managementFee,
                    lineTotal: managementFee,
                    category: "management_fee",
                  },
                ],
              },
            },
          });
          totalInvoices += 1;

          // Jurnal Penerbitan Invoice
          await postJournalEntry(tx, {
            entryDate: issueDate,
            description: `Terbit Invoice ${invoiceNo} - ${client.name}`,
            sourceType: "invoice_issue",
            sourceId: inv.id.toString(),
            createdBy: actorId,
            lines: [
              { accountCode: "1103", debit: totalAmount, credit: 0n, memo: `Piutang ${invoiceNo}` },
              { accountCode: "1105", debit: pph23Amount, credit: 0n, memo: "PPh 23 dipotong client" },
              { accountCode: "4101", debit: 0n, credit: payrollCost, memo: "Pendapatan jasa tenaga kerja" },
              { accountCode: "4102", debit: 0n, credit: managementFee, memo: "Pendapatan management fee" },
              { accountCode: "2105", debit: 0n, credit: ppnAmount, memo: "PPN Keluaran 11%" },
            ],
          });

          // Pembayaran Invoice jika ada paidAmount > 0
          if (paidAmount > 0n) {
            const payRecvDate = makeDate(
              month === 12 ? year + 1 : year,
              month === 12 ? 1 : month + 1,
              5
            );
            await tx.clientPayment.create({
              data: {
                invoiceId: inv.id,
                cashAccountId: bcaId,
                paymentDate: payRecvDate,
                amount: paidAmount,
                method: "transfer",
                referenceNo: `PAY-${invoiceNo}`,
                recordedBy: actorId,
              },
            });

            await tx.cashTransaction.create({
              data: {
                cashAccountId: bcaId,
                txDate: payRecvDate,
                txType: "in",
                category: "invoice_payment",
                amount: paidAmount,
                description: `Pelunasan ${invoiceNo} - ${client.name}`,
                referenceNo: `PAY-${invoiceNo}`,
                invoiceId: inv.id,
                recordedBy: actorId,
              },
            });

            await postJournalEntry(tx, {
              entryDate: payRecvDate,
              description: `Penerimaan Pembayaran ${invoiceNo}`,
              sourceType: "invoice_payment",
              sourceId: inv.id.toString(),
              createdBy: actorId,
              lines: [
                { accountCode: "1101", debit: paidAmount, credit: 0n, memo: "Masuk Bank BCA" },
                { accountCode: "1103", debit: 0n, credit: paidAmount, memo: `Pelunasan ${invoiceNo}` },
              ],
            });
          }
        }
      });
    }

    // 11. Biaya Operasional Kantor Bulanan (2024-01 .. 2026-11)
    if (periodType === "regular" && !isDec2026) {
      const opDate = makeDate(year, month, 18);
      const rentAmt = 25_000_000n;
      const vendorAmt = 12_500_000n;
      await prisma.$transaction(async (tx) => {
        await tx.cashTransaction.createMany({
          data: [
            {
              cashAccountId: bcaId,
              txDate: opDate,
              txType: "out",
              category: "sewa_aset",
              amount: rentAmt,
              description: `Sewa Kantor Pusat (${year}-${pad(month, 2)})`,
              referenceNo: `RENT-${year}${pad(month, 2)}`,
              recordedBy: actorId,
            },
            {
              cashAccountId: bcaId,
              txDate: opDate,
              txType: "out",
              category: "operasional_vendor",
              amount: vendorAmt,
              description: `Operasional Kantor, Internet & ATK (${year}-${pad(month, 2)})`,
              referenceNo: `OPS-${year}${pad(month, 2)}`,
              recordedBy: actorId,
            },
          ],
        });

        await postJournalEntry(tx, {
          entryDate: opDate,
          description: `Beban Sewa & Operasional Kantor (${year}-${pad(month, 2)})`,
          sourceType: "cash_tx",
          sourceId: `OPS-${year}-${pad(month, 2)}`,
          createdBy: actorId,
          lines: [
            { accountCode: "5201", debit: rentAmt + vendorAmt, credit: 0n, memo: "Sewa & operasional kantor" },
            { accountCode: "1101", debit: 0n, credit: rentAmt + vendorAmt, memo: "Keluar Bank BCA" },
          ],
        });
      });
    }

    if (periodType === "regular" && month % 6 === 0) {
      console.log(`  ✓ Selesai proses periode s/d ${year}-${pad(month, 2)}...`);
    }
  }

  // 12. Reimbursement historis (paid) + pending Dec 2026
  const sampleEmps = demoEmployees.slice(0, 12);
  for (let i = 0; i < sampleEmps.length; i++) {
    const emp = sampleEmps[i];
    const isPending = i >= 9;
    const expYear = isPending ? 2026 : 2024 + (i % 3);
    const expMonth = isPending ? 12 : ((i * 2) % 11) + 1;
    await prisma.reimbursementRequest.create({
      data: {
        employeeId: emp.id,
        expenseDate: makeDate(expYear, expMonth, 12),
        category: i % 2 === 0 ? "transport" : "perjalanan_dinas",
        title: `Klaim Operasional Lapangan #${i + 1}`,
        description: "Biaya transportasi dan akomodasi kunjungan lokasi client.",
        amount: BigInt(250_000 + i * 50_000),
        status: isPending ? "pending" : "paid",
        approvedBy: isPending ? null : actorId,
        approvedAt: isPending ? null : makeDate(expYear, expMonth, 14),
      },
    });
  }

  console.log("\n=== Ringkasan Seed 3 Tahun ===");
  console.log(`✓ Periode Payroll dibuat : ${totalPeriods} periode (Jan 2024 - Des 2026 + THR)`);
  console.log(`✓ Slip Gaji diterbitkan  : ${totalSlips} slip`);
  console.log(`✓ Invoice Client dibuat  : ${totalInvoices} invoice`);
  console.log("Selesai! Silakan buka /laporan, /akuntansi, /pajak-bpjs, /billing, /kas-bank.");
}

main()
  .catch((err) => {
    console.error("Gagal seed data 3 tahun:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

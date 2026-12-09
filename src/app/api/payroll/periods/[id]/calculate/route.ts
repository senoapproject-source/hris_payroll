import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getSession, hasAnyRole } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";
import { loadActivePayrollRules } from "@/lib/payroll-rules";
import {
  calculateActiveCalendarDaysInMonth,
  calculateEmployeePayroll,
  calculateOvertimePayPP35,
  calculateThrAmount,
  multiplyRate,
  prorateAmount,
  type FinalTaxPeriodContext,
  type PayLineInput,
} from "@/lib/payroll-engine";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAnyRole(session, ["admin", "hr"])) {
    return NextResponse.json(
      { error: "Hanya Admin atau HR yang dapat menjalankan perhitungan payroll." },
      { status: 403 }
    );
  }

  const { id: rawId } = await context.params;
  let periodId: bigint;
  try {
    periodId = BigInt(rawId);
  } catch {
    return NextResponse.json({ error: "ID periode tidak valid." }, { status: 400 });
  }

  try {
    await assertWritableLicense();
    const period = await prisma.payrollPeriod.findUnique({
      where: { id: periodId },
      include: {
        client: true,
        runs: { orderBy: { revisionNo: "desc" }, take: 1 },
      },
    });

    if (!period) {
      return NextResponse.json(
        { error: "Periode payroll tidak ditemukan." },
        { status: 404 }
      );
    }

    if (period.status === "locked") {
      return NextResponse.json(
        {
          error:
            "Periode payroll sudah dikunci (locked) dan tidak boleh dihitung ulang.",
        },
        { status: 409 }
      );
    }

    const periodStart = new Date(Date.UTC(period.year, period.month - 1, 1));
    const periodEnd = new Date(Date.UTC(period.year, period.month, 0, 23, 59, 59, 999));

    // Sertakan karyawan aktif ATAU yang baru resign di dalam bulan periode berjalan (gaji terakhir pro-rata)
    const activePlacements = await prisma.placement.findMany({
      where: {
        clientId: period.clientId,
        startDate: { lte: periodEnd },
        OR: [
          { status: "aktif" },
          { endDate: { gte: periodStart } },
        ],
        employee: {
          deletedAt: null,
          hireDate: { lte: periodEnd },
          OR: [
            { status: "aktif" },
            { status: "resign", resignDate: { gte: periodStart } },
          ],
        },
      },
      include: {
        employee: true,
      },
    });

    if (activePlacements.length === 0) {
      return NextResponse.json(
        {
          error:
            "Tidak ada karyawan aktif yang ditempatkan di client ini untuk dihitung.",
        },
        { status: 400 }
      );
    }

    const empIds = activePlacements.map((p) => p.employeeId);
    const isThrPeriod = period.periodType === "thr";

    const [
      { rules, snapshot },
      clientStructures,
      effectiveCompensations,
      periodInputs,
      activeLoans,
      approvedOvertimes,
      approvedReimbursements,
      alphaAttendances,
      unpaidLeaves,
      ytdLockedSlips,
      allPayComponentsInitial,
    ] = await Promise.all([
      loadActivePayrollRules(period.payDate),
      prisma.clientPayStructure.findMany({
        where: {
          clientId: period.clientId,
          effectiveFrom: { lte: period.payDate },
          OR: [{ effectiveTo: null }, { effectiveTo: { gte: period.payDate } }],
        },
        orderBy: { effectiveFrom: "desc" },
        include: { component: true },
      }),
      prisma.employeeCompensation.findMany({
        where: {
          employeeId: { in: empIds },
          status: "approved",
          effectiveFrom: { lte: periodEnd },
        },
        orderBy: [{ effectiveFrom: "desc" }, { id: "desc" }],
      }),
      prisma.payrollInput.findMany({
        where: { periodId: period.id },
        include: { component: true },
      }),
      prisma.loan.findMany({
        where: {
          employeeId: { in: empIds },
          status: "aktif",
          approvalStatus: "approved",
          startPeriod: { lte: period.payDate },
          remaining: { gt: 0n },
        },
      }),
      prisma.overtimeRecord.findMany({
        where: {
          employeeId: { in: empIds },
          status: "approved",
          workDate: { gte: periodStart, lte: periodEnd },
        },
      }),
      prisma.reimbursementRequest.findMany({
        where: {
          employeeId: { in: empIds },
          status: "approved",
          paidInPeriodId: null,
        },
        orderBy: { expenseDate: "asc" },
      }),
      prisma.attendanceRecord.findMany({
        where: {
          employeeId: { in: empIds },
          status: "alpha",
          workDate: { gte: periodStart, lte: periodEnd },
        },
      }),
      prisma.leaveRequest.findMany({
        where: {
          employeeId: { in: empIds },
          status: "approved",
          leaveType: "cuti_tanpa_gaji",
          startDate: { lte: periodEnd },
          endDate: { gte: periodStart },
        },
      }),
      // Ambil slip terkunci tahun berjalan sebelum periode ini (untuk rekonsiliasi Pasal 17 Desember / Resign)
      prisma.payrollSlip.findMany({
        where: {
          employeeId: { in: empIds },
          run: {
            period: {
              year: period.year,
              status: "locked",
              id: { not: period.id },
              OR: [
                { month: { lt: period.month } },
                { month: period.month, periodType: { not: period.periodType } },
              ],
            },
          },
        },
        include: {
          lines: { include: { component: true } },
          run: { select: { period: { select: { month: true } } } },
        },
      }),
      prisma.payComponent.findMany(),
    ]);

    // Pastikan komponen sistem standar selalu tersedia
    const systemComponents: {
      code: string;
      name: string;
      kind: "earning" | "deduction";
      isTaxable: boolean;
      isBpjsBase: boolean;
    }[] = [
      { code: "BASIC", name: "Gaji Pokok", kind: "earning", isTaxable: true, isBpjsBase: true },
      { code: "ALLOW_POS", name: "Tunjangan Jabatan", kind: "earning", isTaxable: true, isBpjsBase: true },
      { code: "ALLOW_TRANS", name: "Tunjangan Transport", kind: "earning", isTaxable: true, isBpjsBase: false },
      { code: "ALLOW_MEAL", name: "Tunjangan Makan", kind: "earning", isTaxable: true, isBpjsBase: false },
      { code: "ALLOW_OTHER", name: "Tunjangan Tetap Lainnya", kind: "earning", isTaxable: true, isBpjsBase: true },
      { code: "OT", name: "Upah Lembur", kind: "earning", isTaxable: true, isBpjsBase: false },
      { code: "THR", name: "Tunjangan Hari Raya (THR)", kind: "earning", isTaxable: true, isBpjsBase: false },
      { code: "REIMB", name: "Reimbursement (Non-PPh 21)", kind: "earning", isTaxable: false, isBpjsBase: false },
      { code: "ALPHA_DED", name: "Potongan Alpha / Cuti Tanpa Gaji", kind: "deduction", isTaxable: false, isBpjsBase: false },
      { code: "LOAN_INST", name: "Cicilan Kasbon", kind: "deduction", isTaxable: false, isBpjsBase: false },
    ];

    const compByCode = new Map(allPayComponentsInitial.map((c) => [c.code, c]));
    for (const sc of systemComponents) {
      if (!compByCode.has(sc.code)) {
        const upserted = await prisma.payComponent.upsert({
          where: { code: sc.code },
          update: {},
          create: sc,
        });
        compByCode.set(sc.code, upserted);
      }
    }

    const loanComponent = compByCode.get("LOAN_INST")!;
    const otComponent = compByCode.get("OT")!;
    const thrComponent = compByCode.get("THR")!;
    const reimbComponent = compByCode.get("REIMB")!;
    const alphaComponent = compByCode.get("ALPHA_DED")!;

    // Map kompensasi efektif terbaru per karyawan
    const latestCompByEmp = new Map<string, (typeof effectiveCompensations)[0]>();
    for (const ec of effectiveCompensations) {
      const k = ec.employeeId.toString();
      if (!latestCompByEmp.has(k)) {
        latestCompByEmp.set(k, ec);
      }
    }

    const clientDefaultByComp = new Map<number, (typeof clientStructures)[0]>();
    const placementOverrideByKey = new Map<string, (typeof clientStructures)[0]>();
    for (const s of clientStructures) {
      if (s.placementId === null) {
        if (!clientDefaultByComp.has(s.componentId)) {
          clientDefaultByComp.set(s.componentId, s);
        }
      } else {
        const key = `${s.placementId.toString()}:${s.componentId}`;
        if (!placementOverrideByKey.has(key)) {
          placementOverrideByKey.set(key, s);
        }
      }
    }

    const ipAddress =
      req.headers.get("x-real-ip") ||
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      null;

    const latestRun = period.runs[0] || null;
    const nextRevision = (latestRun?.revisionNo ?? 0) + 1;

    // Deduplikasi karyawan jika ada >1 penempatan di bulan transisi yang sama
    const seenEmpIds = new Set<string>();
    const uniquePlacements = activePlacements.filter((p) => {
      const k = p.employeeId.toString();
      if (seenEmpIds.has(k)) return false;
      seenEmpIds.add(k);
      return true;
    });

    const calculatedSlips = uniquePlacements.map((placement) => {
      const emp = placement.employee;
      const empKey = emp.id.toString();
      const lines: PayLineInput[] = [];

      const effComp = latestCompByEmp.get(empKey);
      const effBase = effComp ? effComp.baseSalary : emp.baseSalary;
      const effPos = effComp ? effComp.allowancePosition : emp.allowancePosition;
      const effTrans = effComp ? effComp.allowanceTransport : emp.allowanceTransport;
      const effMeal = effComp ? effComp.allowanceMeal : emp.allowanceMeal;
      const effOther = effComp ? effComp.allowanceOther : 0n;

      // Resolusi komponen tetap (full sebulan sebelum pro-rata)
      const fullFixedLines: PayLineInput[] = [];
      const empProfileMap = new Map<
        number,
        { component: NonNullable<ReturnType<typeof compByCode.get>>; amount: bigint }
      >();
      const profilePairs: [string, bigint | null][] = [
        ["BASIC", effBase],
        ["ALLOW_POS", effPos],
        ["ALLOW_TRANS", effTrans],
        ["ALLOW_MEAL", effMeal],
        ["ALLOW_OTHER", effOther > 0n ? effOther : null],
      ];
      for (const [code, val] of profilePairs) {
        if (val !== null && val > 0n) {
          const comp = compByCode.get(code);
          if (comp) {
            empProfileMap.set(comp.id, { component: comp, amount: val });
          }
        }
      }

      const candidateCompIds = new Set<number>([
        ...clientDefaultByComp.keys(),
        ...empProfileMap.keys(),
      ]);
      for (const s of clientStructures) {
        if (s.placementId === placement.id) {
          candidateCompIds.add(s.componentId);
        }
      }

      for (const compId of candidateCompIds) {
        const override = placementOverrideByKey.get(
          `${placement.id.toString()}:${compId}`
        );
        const empProfile = empProfileMap.get(compId);
        const clientDefault = clientDefaultByComp.get(compId);

        if (override) {
          fullFixedLines.push({
            componentId: override.componentId,
            code: override.component.code,
            name: override.component.name,
            kind: override.component.kind === "deduction" ? "deduction" : "earning",
            isTaxable: override.component.isTaxable,
            isBpjsBase: override.component.isBpjsBase,
            amount: override.amount,
            calcDetail: { source: "placement_override" },
          });
        } else if (empProfile) {
          fullFixedLines.push({
            componentId: empProfile.component.id,
            code: empProfile.component.code,
            name: empProfile.component.name,
            kind: empProfile.component.kind === "deduction" ? "deduction" : "earning",
            isTaxable: empProfile.component.isTaxable,
            isBpjsBase: empProfile.component.isBpjsBase,
            amount: empProfile.amount,
            calcDetail: {
              source: effComp ? "compensation_history" : "employee_profile",
              compensationId: effComp?.id.toString(),
            },
          });
        } else if (clientDefault) {
          fullFixedLines.push({
            componentId: clientDefault.componentId,
            code: clientDefault.component.code,
            name: clientDefault.component.name,
            kind: clientDefault.component.kind === "deduction" ? "deduction" : "earning",
            isTaxable: clientDefault.component.isTaxable,
            isBpjsBase: clientDefault.component.isBpjsBase,
            amount: clientDefault.amount,
            calcDetail: { source: "client_structure" },
          });
        }
      }

      const fixedMonthlyWage = fullFixedLines
        .filter((l) => l.kind === "earning" && l.isBpjsBase)
        .reduce((acc, l) => acc + l.amount, 0n);

      if (isThrPeriod) {
        // MODE THR: Hitung THR proporsional masa kerja (PP 36/2021) tanpa gaji bulanan & tanpa BPJS
        const thrCalc = calculateThrAmount(
          fixedMonthlyWage,
          emp.hireDate,
          period.payDate
        );
        if (thrCalc.amount > 0n) {
          lines.push({
            componentId: thrComponent.id,
            code: thrComponent.code,
            name: thrComponent.name,
            kind: "earning",
            isTaxable: true,
            isBpjsBase: false,
            amount: thrCalc.amount,
            calcDetail: {
              source: "thr_pp36_2021",
              monthsOfService: thrCalc.monthsOfService,
              baseWage: fixedMonthlyWage.toString(),
            },
          });
        }
      } else {
        // MODE REGULER:
        // 1. Pro-rata otomatis jika karyawan baru masuk atau resign di tengah bulan
        const proRata = calculateActiveCalendarDaysInMonth({
          year: period.year,
          month: period.month,
          hireDate: emp.hireDate,
          resignDate: emp.resignDate,
        });

        for (const fl of fullFixedLines) {
          const finalAmt = proRata.isProrated
            ? prorateAmount(fl.amount, proRata.activeDays, proRata.totalDaysInMonth)
            : fl.amount;
          lines.push({
            ...fl,
            amount: finalAmt,
            calcDetail: {
              ...fl.calcDetail,
              ...(proRata.isProrated
                ? {
                    prorated: true,
                    activeDays: proRata.activeDays,
                    totalDaysInMonth: proRata.totalDaysInMonth,
                    fullAmount: fl.amount.toString(),
                  }
                : {}),
            },
          });
        }

        // 2. Potongan Alpha & Cuti Tanpa Gaji (1/25 x Gaji Pokok per hari tidak masuk tanpa upah)
        const empAlphaDays = alphaAttendances.filter(
          (a) => a.employeeId === emp.id
        ).length;
        let empUnpaidLeaveDays = 0;
        for (const ul of unpaidLeaves.filter((l) => l.employeeId === emp.id)) {
          const s = ul.startDate > periodStart ? ul.startDate : periodStart;
          const e = ul.endDate < periodEnd ? ul.endDate : periodEnd;
          if (e >= s) {
            empUnpaidLeaveDays +=
              Math.floor((e.getTime() - s.getTime()) / (24 * 60 * 60 * 1000)) + 1;
          }
        }
        const totalUnpaidDays = empAlphaDays + empUnpaidLeaveDays;
        const basicLine = fullFixedLines.find((l) => l.code === "BASIC");
        if (totalUnpaidDays > 0 && basicLine && basicLine.amount > 0n) {
          const perDayDed = (basicLine.amount + 12n) / 25n;
          const totalAlphaDed = perDayDed * BigInt(totalUnpaidDays);
          lines.push({
            componentId: alphaComponent.id,
            code: alphaComponent.code,
            name: alphaComponent.name,
            kind: "deduction",
            isTaxable: false,
            isBpjsBase: false,
            amount: totalAlphaDed,
            calcDetail: {
              source: "attendance_unpaid",
              alphaDays: empAlphaDays,
              unpaidLeaveDays: empUnpaidLeaveDays,
              totalUnpaidDays,
            },
          });
        }

        // 3. Lembur disetujui (Hari Kerja & Hari Libur sesuai PP 35/2021)
        const empOts = approvedOvertimes.filter((o) => o.employeeId === emp.id);
        if (empOts.length > 0 && fixedMonthlyWage > 0n) {
          let totalOtRupiah = 0n;
          let totalHoursNum = 0;
          for (const ot of empOts) {
            const h = Number(ot.hours);
            if (h <= 0) continue;
            totalHoursNum += h;
            const dt =
              ot.dayType === "holiday_5day" || ot.dayType === "holiday_6day"
                ? ot.dayType
                : "workday";
            totalOtRupiah += calculateOvertimePayPP35(fixedMonthlyWage, h, dt);
          }
          if (totalOtRupiah > 0n) {
            lines.push({
              componentId: otComponent.id,
              code: otComponent.code,
              name: otComponent.name,
              kind: "earning",
              isTaxable: otComponent.isTaxable,
              isBpjsBase: otComponent.isBpjsBase,
              amount: totalOtRupiah,
              calcDetail: {
                source: "overtime_approved",
                totalHours: Number(totalHoursNum.toFixed(2)),
                recordCount: empOts.length,
              },
            });
          }
        }

        // 4. Reimbursement disetujui Finance (Non-PPh 21 & Non-BPJS)
        const empReimbs = approvedReimbursements.filter(
          (r) => r.employeeId === emp.id
        );
        if (empReimbs.length > 0) {
          const totalReimb = empReimbs.reduce((acc, r) => acc + r.amount, 0n);
          if (totalReimb > 0n) {
            lines.push({
              componentId: reimbComponent.id,
              code: reimbComponent.code,
              name: reimbComponent.name,
              kind: "earning",
              isTaxable: false,
              isBpjsBase: false,
              amount: totalReimb,
              calcDetail: {
                source: "reimbursement_approved",
                reimbursementIds: empReimbs.map((r) => r.id.toString()),
                items: empReimbs.map((r) => ({
                  id: r.id.toString(),
                  title: r.title,
                  amount: r.amount.toString(),
                })),
              },
            });
          }
        }

        // 5. Cicilan kasbon aktif
        const empLoans = activeLoans.filter((l) => l.employeeId === emp.id);
        for (const loan of empLoans) {
          const inst =
            loan.monthlyInstallment < loan.remaining
              ? loan.monthlyInstallment
              : loan.remaining;
          if (inst > 0n) {
            lines.push({
              componentId: loanComponent.id,
              code: loanComponent.code,
              name: loanComponent.name,
              kind: "deduction",
              isTaxable: false,
              isBpjsBase: false,
              amount: inst,
              calcDetail: { source: "loan", loanId: loan.id.toString() },
            });
          }
        }
      }

      // 6. Input tambahan manual periode ini (berlaku di reguler maupun THR)
      const empInputs = periodInputs.filter((i) => i.employeeId === emp.id);
      for (const inp of empInputs) {
        lines.push({
          componentId: inp.componentId,
          code: inp.component.code,
          name: inp.component.name,
          kind: inp.component.kind === "deduction" ? "deduction" : "earning",
          isTaxable: inp.component.isTaxable,
          isBpjsBase: inp.component.isBpjsBase,
          amount: inp.amount,
          calcDetail: { source: inp.source, note: inp.note || undefined },
        });
      }

      // 7. Penentuan Masa Pajak Terakhir (Desember atau Karyawan Resign di Bulan Ini) — Pasal 17 PMK 168/2023
      const isResigningThisMonth = Boolean(
        emp.resignDate &&
          emp.resignDate >= periodStart &&
          emp.resignDate <= periodEnd
      );
      const isFinalTaxPeriod =
        !isThrPeriod && (period.month === 12 || isResigningThisMonth);

      let finalTaxContext: FinalTaxPeriodContext | undefined;
      if (isFinalTaxPeriod) {
        const prevSlips = ytdLockedSlips.filter((s) => s.employeeId === emp.id);
        let ytdTaxableGross = 0n;
        let ytdBpjsJhtJpEmp = 0n;
        let ytdPph21Paid = 0n;
        const distinctMonths = new Set<number>([period.month]);

        for (const ps of prevSlips) {
          distinctMonths.add(ps.run.period.month);
          ytdPph21Paid += ps.pph21Total;

          let psTaxableEarn = 0n;
          let psBpjsBase = 0n;
          for (const ln of ps.lines) {
            if (ln.component.kind === "earning") {
              if (ln.component.isTaxable) psTaxableEarn += ln.amount;
              if (ln.component.isBpjsBase) psBpjsBase += ln.amount;
            }
          }
          const hasKes = Boolean(emp.bpjsKesNo) && ps.bpjsEmployeeTotal > 0n;
          const hasTk = Boolean(emp.bpjsTkNo) && ps.bpjsEmployeeTotal > 0n;
          const kesComp = hasKes
            ? multiplyRate(
                psBpjsBase < rules.bpjs.kesCap ? psBpjsBase : rules.bpjs.kesCap,
                rules.bpjs.kesComp
              )
            : 0n;
          const jkkComp = hasTk ? multiplyRate(psBpjsBase, rules.bpjs.jkkComp) : 0n;
          const jkmComp = hasTk ? multiplyRate(psBpjsBase, rules.bpjs.jkmComp) : 0n;
          const jhtEmp = hasTk ? multiplyRate(psBpjsBase, rules.bpjs.jhtEmp) : 0n;
          const jpEmp = hasTk
            ? multiplyRate(
                psBpjsBase < rules.bpjs.jpCap ? psBpjsBase : rules.bpjs.jpCap,
                rules.bpjs.jpEmp
              )
            : 0n;

          ytdTaxableGross += psTaxableEarn + kesComp + jkkComp + jkmComp;
          ytdBpjsJhtJpEmp += jhtEmp + jpEmp;
        }

        // Hitung jumlah bulan bekerja dalam tahun pajak berjalan
        const startMonthInYear =
          emp.hireDate.getUTCFullYear() === period.year
            ? emp.hireDate.getUTCMonth() + 1
            : 1;
        const monthsWorked = Math.max(
          distinctMonths.size,
          period.month - startMonthInYear + 1
        );

        finalTaxContext = {
          isFinalTaxPeriod: true,
          monthsWorkedInYear: Math.min(12, Math.max(1, monthsWorked)),
          ytdTaxableGrossBeforeCurrent: ytdTaxableGross,
          ytdBpjsJhtJpEmpBeforeCurrent: ytdBpjsJhtJpEmp,
          ytdPph21PaidBeforeCurrent: ytdPph21Paid,
        };
      }

      return calculateEmployeePayroll(
        {
          employeeId: emp.id,
          placementId: placement.id,
          ptkpStatus: emp.ptkpStatus,
          hasBpjsKes: isThrPeriod ? false : Boolean(emp.bpjsKesNo),
          hasBpjsTk: isThrPeriod ? false : Boolean(emp.bpjsTkNo),
          lines,
          finalTaxContext,
        },
        rules
      );
    });

    // Fase 11: Batch Insert teroptimasi (chunked createManyAndReturn) agar ratusan karyawan tetap cepat & bebas timeout
    const createdRun = await prisma.$transaction(async (tx) => {
      const run = await tx.payrollRun.create({
        data: {
          periodId: period.id,
          revisionNo: nextRevision,
          parentRunId: latestRun?.id ?? null,
          calculatedBy: session.id,
          ruleSnapshot: {
            ...(snapshot as Record<string, unknown>),
            periodType: period.periodType,
          } as Prisma.InputJsonValue,
        },
      });

      const CHUNK_SIZE = 100;
      for (let i = 0; i < calculatedSlips.length; i += CHUNK_SIZE) {
        const chunk = calculatedSlips.slice(i, i + CHUNK_SIZE);
        const insertedSlips = await tx.payrollSlip.createManyAndReturn({
          data: chunk.map((s) => ({
            runId: run.id,
            employeeId: s.employeeId,
            placementId: s.placementId,
            grossTotal: s.grossTotal,
            bpjsEmployeeTotal: s.bpjsEmployeeTotal,
            bpjsCompanyTotal: s.bpjsCompanyTotal,
            pph21Total: s.pph21Total,
            deductionTotal: s.deductionTotal,
            takeHomePay: s.takeHomePay,
          })),
          select: { id: true, employeeId: true },
        });

        const slipIdByEmp = new Map(
          insertedSlips.map((sl) => [sl.employeeId.toString(), sl.id])
        );

        const batchLines: Prisma.PayrollSlipLineCreateManyInput[] = [];
        for (const s of chunk) {
          const slipId = slipIdByEmp.get(s.employeeId.toString());
          if (!slipId) continue;
          for (const l of s.lines) {
            batchLines.push({
              slipId,
              componentId: l.componentId,
              amount: l.amount,
              calcDetail: (l.calcDetail ?? undefined) as
                | Prisma.InputJsonValue
                | undefined,
            });
          }
        }

        if (batchLines.length > 0) {
          await tx.payrollSlipLine.createMany({ data: batchLines });
        }
      }

      await tx.payrollPeriod.update({
        where: { id: period.id },
        data: { status: "calculated" },
      });

      await recordAuditLog(
        {
          userId: session.id,
          action: "CALCULATE",
          entity: "payroll_runs",
          entityId: run.id,
          after: {
            periodId: period.id.toString(),
            periodType: period.periodType,
            revisionNo: nextRevision,
            employeeCount: calculatedSlips.length,
          },
          ipAddress,
        },
        tx
      );

      return run;
    });

    const unverifiedEmployees = activePlacements
      .filter((p) => p.employee.payrollCheckStatus !== "verified")
      .map((p) => ({
        id: p.employee.id.toString(),
        nik: p.employee.nik,
        fullName: p.employee.fullName,
        status: p.employee.payrollCheckStatus,
        note: p.employee.payrollCheckNote,
      }));

    return NextResponse.json({
      data: {
        runId: createdRun.id.toString(),
        revisionNo: createdRun.revisionNo,
        employeeCount: calculatedSlips.length,
        unverifiedCount: unverifiedEmployees.length,
        unverifiedEmployees,
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal menghitung payroll.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getSession, hasAnyRole } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";
import { loadActivePayrollRules } from "@/lib/payroll-rules";
import {
  calculateEmployeePayroll,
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

    const activePlacements = await prisma.placement.findMany({
      where: {
        clientId: period.clientId,
        status: "aktif",
        employee: { deletedAt: null, status: "aktif" },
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

    const periodStart = new Date(Date.UTC(period.year, period.month - 1, 1));
    const periodEnd = new Date(Date.UTC(period.year, period.month, 0, 23, 59, 59, 999));

    const [
      { rules, snapshot },
      clientStructures,
      periodInputs,
      activeLoans,
      approvedOvertimes,
      approvedReimbursements,
      allPayComponents,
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
      prisma.payrollInput.findMany({
        where: { periodId: period.id },
        include: { component: true },
      }),
      prisma.loan.findMany({
        where: {
          employeeId: { in: activePlacements.map((p) => p.employeeId) },
          status: "aktif",
          startPeriod: { lte: period.payDate },
          remaining: { gt: 0n },
        },
      }),
      prisma.overtimeRecord.findMany({
        where: {
          employeeId: { in: activePlacements.map((p) => p.employeeId) },
          status: "approved",
          workDate: { gte: periodStart, lte: periodEnd },
        },
      }),
      prisma.reimbursementRequest.findMany({
        where: {
          employeeId: { in: activePlacements.map((p) => p.employeeId) },
          status: "approved",
          paidInPeriodId: null,
        },
        orderBy: { expenseDate: "asc" },
      }),
      prisma.payComponent.findMany(),
    ]);

    const compByCode = new Map(allPayComponents.map((c) => [c.code, c]));
    const loanComponent = compByCode.get("LOAN_INST") || null;
    const otComponent = compByCode.get("OT") || null;

    let reimbComponent = compByCode.get("REIMB") || null;
    if (!reimbComponent && approvedReimbursements.length > 0) {
      reimbComponent = await prisma.payComponent.upsert({
        where: { code: "REIMB" },
        update: {
          name: "Reimbursement (Non-PPh 21)",
          kind: "earning",
          isTaxable: false,
          isBpjsBase: false,
        },
        create: {
          code: "REIMB",
          name: "Reimbursement (Non-PPh 21)",
          kind: "earning",
          isTaxable: false,
          isBpjsBase: false,
        },
      });
    }

    // Ambil struktur gaji default client terbaru per componentId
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
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;

    const latestRun = period.runs[0] || null;
    const nextRevision = (latestRun?.revisionNo ?? 0) + 1;

    const calculatedSlips = activePlacements.map((placement) => {
      const emp = placement.employee;
      const lines: PayLineInput[] = [];

      // 1. Komponen gaji tetap dengan 3 lapis prioritas:
      //    (1) Override khusus Penempatan di Client
      //    (2) Paket Gaji pada Profil Karyawan (baseSalary, allowancePosition, allowanceTransport, allowanceMeal)
      //    (3) Standar Default Client
      const empProfileMap = new Map<
        number,
        {
          component: (typeof allPayComponents)[0];
          amount: bigint;
        }
      >();
      const profilePairs: [string, bigint | null][] = [
        ["BASIC", emp.baseSalary],
        ["ALLOW_POS", emp.allowancePosition],
        ["ALLOW_TRANS", emp.allowanceTransport],
        ["ALLOW_MEAL", emp.allowanceMeal],
      ];
      for (const [code, val] of profilePairs) {
        if (val !== null && val > 0n) {
          const comp = compByCode.get(code);
          if (comp) {
            empProfileMap.set(comp.id, { component: comp, amount: val });
          }
        }
      }

      const compIds = new Set<number>([
        ...clientDefaultByComp.keys(),
        ...empProfileMap.keys(),
      ]);
      for (const s of clientStructures) {
        if (s.placementId === placement.id) compIds.add(s.componentId);
      }

      for (const compId of compIds) {
        const placementOverride = placementOverrideByKey.get(
          `${placement.id.toString()}:${compId}`
        );
        const empProfile = empProfileMap.get(compId);
        const clientDefault = clientDefaultByComp.get(compId);

        if (placementOverride) {
          lines.push({
            componentId: placementOverride.componentId,
            code: placementOverride.component.code,
            name: placementOverride.component.name,
            kind:
              placementOverride.component.kind === "deduction"
                ? "deduction"
                : "earning",
            isTaxable: placementOverride.component.isTaxable,
            isBpjsBase: placementOverride.component.isBpjsBase,
            amount: placementOverride.amount,
            calcDetail: { source: "placement_override" },
          });
        } else if (empProfile) {
          lines.push({
            componentId: empProfile.component.id,
            code: empProfile.component.code,
            name: empProfile.component.name,
            kind:
              empProfile.component.kind === "deduction"
                ? "deduction"
                : "earning",
            isTaxable: empProfile.component.isTaxable,
            isBpjsBase: empProfile.component.isBpjsBase,
            amount: empProfile.amount,
            calcDetail: { source: "employee_profile" },
          });
        } else if (clientDefault) {
          lines.push({
            componentId: clientDefault.componentId,
            code: clientDefault.component.code,
            name: clientDefault.component.name,
            kind:
              clientDefault.component.kind === "deduction"
                ? "deduction"
                : "earning",
            isTaxable: clientDefault.component.isTaxable,
            isBpjsBase: clientDefault.component.isBpjsBase,
            amount: clientDefault.amount,
            calcDetail: { source: "client_structure" },
          });
        }
      }

      // 2. Lembur disetujui bulan ini (rumus PP 35/2021: jam ke-1 = 1,5x, jam ke-2+ = 2x dari 1/173 upah tetap)
      if (otComponent) {
        const empOts = approvedOvertimes.filter((o) => o.employeeId === emp.id);
        if (empOts.length > 0) {
          const fixedMonthlyWage = lines
            .filter((l) => l.code === "BASIC" || l.code === "ALLOW_POS")
            .reduce((acc, l) => acc + l.amount, 0n);

          if (fixedMonthlyWage > 0n) {
            let totalOtRupiah = 0n;
            let totalHoursNum = 0;

            for (const ot of empOts) {
              const h = Number(ot.hours);
              if (h <= 0) continue;
              totalHoursNum += h;
              const hoursX100 = BigInt(Math.round(h * 100));
              const firstHourX100 = hoursX100 > 100n ? 100n : hoursX100;
              const restHoursX100 = hoursX100 > 100n ? hoursX100 - 100n : 0n;
              const weightedX100 =
                (firstHourX100 * 15n) / 10n + restHoursX100 * 2n;
              const otPay =
                (fixedMonthlyWage * weightedX100 + 8650n) / 17300n;
              totalOtRupiah += otPay;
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
        }
      }

      // 3. Reimbursement disetujui Finance yang belum dibayar (NON-PPh 21 & NON-BPJS)
      if (reimbComponent) {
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
      }

      // 4. Input tambahan periode ini (lembur manual, bonus, potongan manual, dll.)
      const empInputs = periodInputs.filter(
        (i) => i.employeeId === emp.id
      );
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

      // 3. Cicilan kasbon aktif
      if (loanComponent) {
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

      return calculateEmployeePayroll(
        {
          employeeId: emp.id,
          placementId: placement.id,
          ptkpStatus: emp.ptkpStatus,
          hasBpjsKes: Boolean(emp.bpjsKesNo),
          hasBpjsTk: Boolean(emp.bpjsTkNo),
          lines,
        },
        rules
      );
    });

    const createdRun = await prisma.$transaction(async (tx) => {
      const run = await tx.payrollRun.create({
        data: {
          periodId: period.id,
          revisionNo: nextRevision,
          parentRunId: latestRun?.id ?? null,
          calculatedBy: session.id,
          ruleSnapshot: snapshot as Prisma.InputJsonValue,
        },
      });

      for (const s of calculatedSlips) {
        const slip = await tx.payrollSlip.create({
          data: {
            runId: run.id,
            employeeId: s.employeeId,
            placementId: s.placementId,
            grossTotal: s.grossTotal,
            bpjsEmployeeTotal: s.bpjsEmployeeTotal,
            bpjsCompanyTotal: s.bpjsCompanyTotal,
            pph21Total: s.pph21Total,
            deductionTotal: s.deductionTotal,
            takeHomePay: s.takeHomePay,
          },
        });

        if (s.lines.length > 0) {
          await tx.payrollSlipLine.createMany({
            data: s.lines.map((l) => ({
              slipId: slip.id,
              componentId: l.componentId,
              amount: l.amount,
              calcDetail: (l.calcDetail ?? undefined) as
                | Prisma.InputJsonValue
                | undefined,
            })),
          });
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
            revisionNo: run.revisionNo,
            employeeCount: calculatedSlips.length,
          },
          ipAddress,
        },
        tx
      );

      return run;
    });

    return NextResponse.json({
      data: {
        runId: createdRun.id.toString(),
        revisionNo: createdRun.revisionNo,
        employeeCount: calculatedSlips.length,
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal menghitung payroll.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

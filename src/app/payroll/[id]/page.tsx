import { notFound, redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { requireSession, hasAnyRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { evaluatePeriodVerification } from "@/lib/payroll-verification";
import {
  PayrollDetailManager,
  type PayrollPeriodDetail,
  type SlipRow,
} from "@/components/payroll/PayrollDetailManager";

export const dynamic = "force-dynamic";

export default async function PayrollDetailPage(props: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireSession();
  if (!hasAnyRole(session, ["admin", "owner", "hr", "finance", "manajer"])) {
    redirect("/portal");
  }

  const { id: rawId } = await props.params;
  let periodId: bigint;
  try {
    periodId = BigInt(rawId);
  } catch {
    notFound();
  }

  const [period, periodInputsRaw, activeClientPlacements, payComponentsRaw, cashAccountsRaw] =
    await Promise.all([
      prisma.payrollPeriod.findUnique({
        where: { id: periodId },
        include: {
          client: {
            select: {
              id: true,
              code: true,
              name: true,
              _count: {
                select: {
                  placements: { where: { status: "aktif" } },
                  payStructures: { where: { effectiveTo: null } },
                },
              },
            },
          },
          locker: { select: { name: true } },
          runs: {
            orderBy: { revisionNo: "desc" },
            take: 1,
            include: {
              calculator: { select: { name: true } },
              approvals: {
                orderBy: { decidedAt: "desc" },
                include: { decider: { select: { name: true } } },
              },
              slips: {
                orderBy: { employee: { fullName: "asc" } },
                include: {
                  employee: {
                    select: {
                      id: true,
                      nik: true,
                      fullName: true,
                      ptkpStatus: true,
                      bpjsKesNo: true,
                      bpjsTkNo: true,
                      payrollCheckStatus: true,
                      payrollCheckNote: true,
                      payrollChangedAt: true,
                    },
                  },
                  placement: {
                    select: {
                      position: true,
                      location: true,
                    },
                  },
                  lines: {
                    include: {
                      component: {
                        select: {
                          code: true,
                          name: true,
                          kind: true,
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      }),
      prisma.payrollInput.findMany({
        where: { periodId },
        orderBy: { createdAt: "desc" },
        include: {
          employee: { select: { id: true, nik: true, fullName: true } },
          component: { select: { id: true, code: true, name: true, kind: true } },
        },
      }),
      prisma.placement.findMany({
        where: {
          status: "aktif",
          client: { payrollPeriods: { some: { id: periodId } } },
        },
        orderBy: { employee: { fullName: "asc" } },
        include: {
          employee: { select: { id: true, nik: true, fullName: true } },
        },
      }),
      prisma.payComponent.findMany({
        where: { code: { not: "LOAN_INST" } },
        orderBy: [{ kind: "desc" }, { id: "asc" }],
      }),
      prisma.cashAccount.findMany({
        where: { isActive: true },
        orderBy: { code: "asc" },
        select: { id: true, code: true, name: true },
      }),
    ]);

  if (!period) {
    notFound();
  }

  const latestRun = period.runs[0] ?? null;
  let serializedRun: PayrollPeriodDetail["latestRun"] = null;

  if (latestRun) {
    const slips: SlipRow[] = latestRun.slips.map((s) => {
      let basicSalary = 0n;
      let allowancesTotal = 0n;
      let overtimeBonusTotal = 0n;

      for (const line of s.lines) {
        if (line.component.code === "BASIC") {
          basicSalary += line.amount;
        } else if (
          line.component.code === "OT" ||
          line.component.code === "BONUS" ||
          line.component.code === "THR"
        ) {
          overtimeBonusTotal += line.amount;
        } else if (line.component.kind === "earning") {
          allowancesTotal += line.amount;
        }
      }

      return {
        id: s.id.toString(),
        employeeId: s.employee.id.toString(),
        employeeNo: s.employee.nik,
        fullName: s.employee.fullName,
        ptkpStatus: s.employee.ptkpStatus,
        position: s.placement.position,
        workLocation: s.placement.location,
        hasBpjsKes: Boolean(s.employee.bpjsKesNo && s.employee.bpjsKesNo.length > 0),
        hasBpjsTk: Boolean(s.employee.bpjsTkNo && s.employee.bpjsTkNo.length > 0),
        basicSalary: basicSalary.toString(),
        allowancesTotal: allowancesTotal.toString(),
        overtimeBonusTotal: overtimeBonusTotal.toString(),
        grossTotal: s.grossTotal.toString(),
        bpjsEmployeeTotal: s.bpjsEmployeeTotal.toString(),
        bpjsCompanyTotal: s.bpjsCompanyTotal.toString(),
        pph21Total: s.pph21Total.toString(),
        deductionTotal: s.deductionTotal.toString(),
        takeHomePay: s.takeHomePay.toString(),
        lines: s.lines.map((l) => ({
          id: l.id.toString(),
          componentCode: l.component.code,
          componentName: l.component.name,
          componentType: l.component.kind,
          amount: l.amount.toString(),
        })),
      };
    });

    const snapshot = latestRun.ruleSnapshot as { asOfDate?: string } | null;
    const verificationSummary = evaluatePeriodVerification({
      employees: latestRun.slips.map((s) => ({
        id: s.employee.id.toString(),
        nik: s.employee.nik,
        fullName: s.employee.fullName,
        payrollCheckStatus: s.employee.payrollCheckStatus,
        payrollCheckNote: s.employee.payrollCheckNote,
        payrollChangedAt: s.employee.payrollChangedAt,
      })),
      calculatedAt: latestRun.calculatedAt,
    });

    serializedRun = {
      id: latestRun.id.toString(),
      revisionNo: latestRun.revisionNo,
      calculatedAt: latestRun.calculatedAt.toISOString(),
      calculatorName: latestRun.calculator.name,
      asOfDate: snapshot?.asOfDate ?? null,
      slips,
      verificationSummary,
      approvals: latestRun.approvals.map((a) => ({
        id: a.id.toString(),
        step: a.step,
        decision: a.decision,
        note: a.note,
        decidedAt: a.decidedAt.toISOString(),
        deciderName: a.decider.name,
      })),
    };
  }

  const detail: PayrollPeriodDetail = {
    id: period.id.toString(),
    clientId: period.client.id.toString(),
    clientCode: period.client.code,
    clientName: period.client.name,
    year: period.year,
    month: period.month,
    periodType: period.periodType,
    disbursedAt: period.disbursedAt ? period.disbursedAt.toISOString() : null,
    cashAccounts: cashAccountsRaw.map((c) => ({
      id: c.id.toString(),
      code: c.code,
      name: c.name,
    })),
    payDate: period.payDate.toISOString(),
    status: period.status,
    lockedAt: period.lockedAt ? period.lockedAt.toISOString() : null,
    lockerName: period.locker?.name ?? null,
    activePlacementCount: period.client._count.placements,
    payStructureCount: period.client._count.payStructures,
    periodInputs: periodInputsRaw.map((inp) => ({
      id: inp.id.toString(),
      employeeId: inp.employee.id.toString(),
      employeeNik: inp.employee.nik,
      employeeName: inp.employee.fullName,
      componentId: inp.component.id,
      componentCode: inp.component.code,
      componentName: inp.component.name,
      componentKind: inp.component.kind,
      amount: inp.amount.toString(),
      note: inp.note,
      createdAt: inp.createdAt.toISOString(),
    })),
    eligibleEmployees: activeClientPlacements.map((p) => ({
      id: p.employee.id.toString(),
      nik: p.employee.nik,
      fullName: p.employee.fullName,
    })),
    adjustableComponents: payComponentsRaw.map((c) => ({
      id: c.id,
      code: c.code,
      name: c.name,
      kind: c.kind,
    })),
    latestRun: serializedRun,
  };

  return (
    <AppShell
      session={session}
      breadcrumb={`Beranda / Keuangan / Payroll / ${period.client.code}`}
    >
      <PayrollDetailManager period={detail} userRoles={session.roles} />
    </AppShell>
  );
}

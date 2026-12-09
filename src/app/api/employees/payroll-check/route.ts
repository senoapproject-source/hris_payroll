import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession, hasAnyRole } from "@/lib/auth";
import { decryptSensitive } from "@/lib/crypto";

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAnyRole(session, ["admin", "owner", "finance", "hr"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const statusFilter = searchParams.get("status")?.trim() || "pending";
  const now = new Date();

  const [countsRaw, umkRule, employees] = await Promise.all([
    prisma.employee.groupBy({
      by: ["payrollCheckStatus"],
      where: { deletedAt: null },
      _count: { _all: true },
    }),
    prisma.ruleVersion.findFirst({
      where: {
        ruleType: "UMK",
        effectiveFrom: { lte: now },
        OR: [{ effectiveTo: null }, { effectiveTo: { gte: now } }],
      },
      orderBy: { effectiveFrom: "desc" },
    }),
    prisma.employee.findMany({
      where: {
        deletedAt: null,
        ...(statusFilter !== "all" ? { payrollCheckStatus: statusFilter } : {}),
      },
      orderBy: [{ payrollChangedAt: "desc" }, { createdAt: "desc" }],
      include: {
        payrollChecker: { select: { name: true } },
        payrollChanger: { select: { name: true } },
        compensations: {
          where: { status: "pending" },
          orderBy: { id: "desc" },
          take: 1,
        },
        placements: {
          where: { status: "aktif" },
          orderBy: { startDate: "desc" },
          take: 1,
          include: {
            client: { select: { id: true, code: true, name: true } },
            contract: {
              select: {
                id: true,
                contractNo: true,
                rateCards: {
                  select: {
                    position: true,
                    monthlyRate: true,
                  },
                },
              },
            },
          },
        },
      },
    }),
  ]);

  const counts = { pending: 0, revision: 0, verified: 0 };
  for (const row of countsRaw) {
    if (row.payrollCheckStatus === "pending") counts.pending = row._count._all;
    else if (row.payrollCheckStatus === "revision") counts.revision = row._count._all;
    else if (row.payrollCheckStatus === "verified") counts.verified = row._count._all;
  }

  const umkValue = umkRule?.valueNumeric
    ? Math.round(Number(umkRule.valueNumeric))
    : null;

  return NextResponse.json({
    counts,
    umkRef: umkRule
      ? {
          code: umkRule.ruleCode,
          amount: umkValue,
        }
      : null,
    data: employees.map((emp) => {
      const bankAccountNo = emp.bankAccountNo
        ? decryptSensitive(emp.bankAccountNo)
        : null;
      const npwp = emp.npwp ? decryptSensitive(emp.npwp) : null;
      const bpjsKesNo = emp.bpjsKesNo ? decryptSensitive(emp.bpjsKesNo) : null;
      const bpjsTkNo = emp.bpjsTkNo ? decryptSensitive(emp.bpjsTkNo) : null;
      const activePlacement = emp.placements[0] || null;
      const pendingComp = emp.compensations[0] || null;

      const matchedRateCard =
        activePlacement?.contract?.rateCards.find(
          (rc) =>
            rc.position.toLowerCase() ===
            (activePlacement.position || "").toLowerCase()
        ) ||
        activePlacement?.contract?.rateCards[0] ||
        null;

      const baseSalaryNum = Number(emp.baseSalary ?? 0n);
      const allowancePositionNum = Number(emp.allowancePosition ?? 0n);
      const fixedWage = baseSalaryNum + allowancePositionNum;
      const belowUmk = umkValue !== null && baseSalaryNum > 0 && fixedWage < umkValue;

      return {
        id: emp.id.toString(),
        nik: emp.nik,
        fullName: emp.fullName,
        status: emp.status,
        hireDate: emp.hireDate.toISOString(),
        bankName: emp.bankName,
        bankAccountNo,
        ptkpStatus: emp.ptkpStatus,
        npwp,
        bpjsKesNo,
        bpjsTkNo,
        baseSalary: emp.baseSalary !== null ? emp.baseSalary.toString() : null,
        allowancePosition:
          emp.allowancePosition !== null ? emp.allowancePosition.toString() : null,
        allowanceTransport:
          emp.allowanceTransport !== null ? emp.allowanceTransport.toString() : null,
        allowanceMeal:
          emp.allowanceMeal !== null ? emp.allowanceMeal.toString() : null,
        belowUmk,
        payrollCheckStatus: emp.payrollCheckStatus,
        payrollCheckNote: emp.payrollCheckNote,
        payrollCheckedAt: emp.payrollCheckedAt?.toISOString() || null,
        payrollCheckerName: emp.payrollChecker?.name || null,
        payrollChangedAt: emp.payrollChangedAt?.toISOString() || null,
        payrollChangerName: emp.payrollChanger?.name || null,
        payrollChangedByMe:
          emp.payrollChangedBy !== null && emp.payrollChangedBy === session.id,
        payrollDiff: emp.payrollDiffJson || null,
        pendingCompensation: pendingComp
          ? {
              id: pendingComp.id.toString(),
              baseSalary: pendingComp.baseSalary.toString(),
              allowancePosition: pendingComp.allowancePosition.toString(),
              allowanceTransport: pendingComp.allowanceTransport.toString(),
              allowanceMeal: pendingComp.allowanceMeal.toString(),
              reason: pendingComp.reason,
              effectiveFrom: pendingComp.effectiveFrom.toISOString(),
            }
          : null,
        activePlacement: activePlacement
          ? {
              clientName: activePlacement.client.name,
              clientCode: activePlacement.client.code,
              position: activePlacement.position,
              location: activePlacement.location,
              contractNo: activePlacement.contract?.contractNo || null,
              rateCard: matchedRateCard
                ? {
                    roleName: matchedRateCard.position,
                    billingRate: matchedRateCard.monthlyRate.toString(),
                    billingUnit: "bulan",
                  }
                : null,
            }
          : null,
      };
    }),
  });
}

import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { requireSession, hasAnyRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  PayrollListManager,
  type PayrollPeriodRow,
  type ClientOption,
} from "@/components/payroll/PayrollListManager";

export const dynamic = "force-dynamic";

export default async function PayrollPage() {
  const session = await requireSession();
  if (!hasAnyRole(session, ["admin", "owner", "hr", "finance", "manajer"])) {
    redirect("/portal");
  }

  const [periodsRaw, clientsRaw] = await Promise.all([
    prisma.payrollPeriod.findMany({
      include: {
        client: { select: { id: true, code: true, name: true } },
        runs: {
          orderBy: { revisionNo: "desc" },
          take: 1,
          include: {
            slips: {
              select: {
                grossTotal: true,
                bpjsEmployeeTotal: true,
                pph21Total: true,
                takeHomePay: true,
              },
            },
          },
        },
      },
      orderBy: [{ year: "desc" }, { month: "desc" }, { id: "desc" }],
    }),
    prisma.client.findMany({
      where: { deletedAt: null, status: "aktif" },
      orderBy: { name: "asc" },
      include: {
        _count: {
          select: {
            placements: { where: { status: "aktif" } },
            payStructures: { where: { effectiveTo: null } },
          },
        },
      },
    }),
  ]);

  const periods: PayrollPeriodRow[] = periodsRaw.map((p) => {
    const latestRun = p.runs[0];
    let grossTotal = 0n;
    let bpjsEmployeeTotal = 0n;
    let pph21Total = 0n;
    let takeHomePayTotal = 0n;

    if (latestRun) {
      for (const s of latestRun.slips) {
        grossTotal += s.grossTotal;
        bpjsEmployeeTotal += s.bpjsEmployeeTotal;
        pph21Total += s.pph21Total;
        takeHomePayTotal += s.takeHomePay;
      }
    }

    return {
      id: p.id.toString(),
      clientId: p.client.id.toString(),
      clientCode: p.client.code,
      clientName: p.client.name,
      year: p.year,
      month: p.month,
      periodType: p.periodType,
      disbursedAt: p.disbursedAt ? p.disbursedAt.toISOString() : null,
      payDate: p.payDate.toISOString(),
      status: p.status,
      revisionNo: latestRun?.revisionNo ?? 0,
      employeeCount: latestRun?.slips.length ?? 0,
      grossTotal: grossTotal.toString(),
      bpjsEmployeeTotal: bpjsEmployeeTotal.toString(),
      pph21Total: pph21Total.toString(),
      takeHomePayTotal: takeHomePayTotal.toString(),
    };
  });

  const clients: ClientOption[] = clientsRaw.map((c) => ({
    id: c.id.toString(),
    code: c.code,
    name: c.name,
    activePlacements: c._count.placements,
    payStructureCount: c._count.payStructures,
  }));

  const canCreate = hasAnyRole(session, ["admin", "hr", "finance"]);

  return (
    <AppShell session={session} breadcrumb="Beranda / Keuangan / Payroll">
      <PayrollListManager
        periods={periods}
        clients={clients}
        canCreate={canCreate}
      />
    </AppShell>
  );
}

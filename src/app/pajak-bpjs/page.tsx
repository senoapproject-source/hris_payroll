import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { requireSession, hasAnyRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  TaxBpjsManager,
  type Annual1721EmployeeRow,
  type RemittanceRow,
} from "@/components/tax/TaxBpjsManager";

export const dynamic = "force-dynamic";

export default async function PajakBpjsPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string }>;
}) {
  const session = await requireSession();
  if (!hasAnyRole(session, ["admin", "owner", "finance", "hr", "manajer"])) {
    redirect("/");
  }

  const sp = await searchParams;
  const currentYear = new Date().getUTCFullYear();
  const parsedYear = Number(sp.year || currentYear);
  const selectedYear =
    Number.isInteger(parsedYear) && parsedYear >= 2020 && parsedYear <= 2100
      ? parsedYear
      : currentYear;

  const [remittancesRaw, employeesRaw, lockedPeriods, cashAccountsRaw] =
    await Promise.all([
      prisma.statutoryRemittance.findMany({
        orderBy: [{ status: "desc" }, { dueDate: "asc" }, { id: "desc" }],
        take: 200,
        include: {
          payrollPeriod: {
            include: { client: { select: { name: true } } },
          },
          cashAccount: { select: { name: true } },
        },
      }),
      prisma.employee.findMany({
        where: { deletedAt: null },
        orderBy: { fullName: "asc" },
        select: {
          id: true,
          nik: true,
          fullName: true,
          ptkpStatus: true,
          status: true,
        },
      }),
      prisma.payrollPeriod.findMany({
        where: { year: selectedYear, status: "locked" },
        include: {
          runs: {
            orderBy: { revisionNo: "desc" },
            take: 1,
            include: {
              slips: {
                select: {
                  employeeId: true,
                  grossTotal: true,
                  pph21Total: true,
                },
              },
            },
          },
        },
      }),
      prisma.cashAccount.findMany({
        where: { isActive: true },
        orderBy: { code: "asc" },
        select: { id: true, code: true, name: true },
      }),
    ]);

  const ytdByEmp = new Map<
    string,
    { slipsCount: number; gross: bigint; pph21: bigint }
  >();
  for (const p of lockedPeriods) {
    const run = p.runs[0];
    if (!run) continue;
    for (const sl of run.slips) {
      const key = sl.employeeId.toString();
      const prev = ytdByEmp.get(key) ?? { slipsCount: 0, gross: 0n, pph21: 0n };
      prev.slipsCount += 1;
      prev.gross += sl.grossTotal;
      prev.pph21 += sl.pph21Total;
      ytdByEmp.set(key, prev);
    }
  }

  const remittances: RemittanceRow[] = remittancesRaw.map((r) => ({
    id: r.id.toString(),
    periodYear: r.payrollPeriod.year,
    periodMonth: r.payrollPeriod.month,
    periodType: r.payrollPeriod.periodType,
    clientName: r.payrollPeriod.client.name,
    remittanceType: r.remittanceType,
    dueDate: r.dueDate.toISOString().slice(0, 10),
    amount: r.amount.toString(),
    status: r.status,
    billingCode: r.billingCode,
    ntpnOrRef: r.ntpnOrRef,
    paidDate: r.paidDate ? r.paidDate.toISOString().slice(0, 10) : null,
    cashAccountName: r.cashAccount?.name ?? null,
  }));

  const annualRows: Annual1721EmployeeRow[] = employeesRaw.map((e) => {
    const agg = ytdByEmp.get(e.id.toString()) ?? {
      slipsCount: 0,
      gross: 0n,
      pph21: 0n,
    };
    return {
      employeeId: e.id.toString(),
      nik: e.nik,
      fullName: e.fullName,
      ptkpStatus: e.ptkpStatus,
      status: e.status,
      lockedSlipsCount: agg.slipsCount,
      ytdGross: agg.gross.toString(),
      ytdPph21: agg.pph21.toString(),
    };
  });

  const canPay = hasAnyRole(session, ["admin", "finance"]);

  return (
    <AppShell session={session} breadcrumb="Beranda / Keuangan / Pajak & BPJS">
      <TaxBpjsManager
        selectedYear={selectedYear}
        remittances={remittances}
        annualRows={annualRows}
        cashAccounts={cashAccountsRaw.map((c) => ({
          id: c.id.toString(),
          code: c.code,
          name: c.name,
        }))}
        canPay={canPay}
      />
    </AppShell>
  );
}

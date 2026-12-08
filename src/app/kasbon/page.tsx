import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { requireSession, hasAnyRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { LoansManager, type LoanRow } from "@/components/loans/LoansManager";

export const dynamic = "force-dynamic";

export default async function KasbonPage() {
  const session = await requireSession();
  if (!hasAnyRole(session, ["admin", "owner", "finance", "hr", "manajer"])) {
    redirect("/portal");
  }

  const [loansRaw, employeesRaw, cashAccountsRaw] = await Promise.all([
    prisma.loan.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        employee: { select: { id: true, nik: true, fullName: true } },
        approver: { select: { name: true } },
        installments: {
          orderBy: { paidAt: "desc" },
          include: { period: { select: { year: true, month: true } } },
        },
      },
    }),
    prisma.employee.findMany({
      where: { deletedAt: null, status: "aktif" },
      orderBy: { fullName: "asc" },
      select: { id: true, nik: true, fullName: true },
    }),
    prisma.cashAccount.findMany({
      where: { isActive: true },
      orderBy: { code: "asc" },
      select: { id: true, code: true, name: true },
    }),
  ]);

  const loans: LoanRow[] = loansRaw.map((l) => ({
    id: l.id.toString(),
    employeeId: l.employeeId.toString(),
    employeeNik: l.employee.nik,
    employeeName: l.employee.fullName,
    principal: l.principal.toString(),
    monthlyInstallment: l.monthlyInstallment.toString(),
    remaining: l.remaining.toString(),
    startPeriod: l.startPeriod.toISOString(),
    status: l.status,
    approvalStatus: l.approvalStatus,
    approverName: l.approver?.name ?? null,
    note: l.note,
    installments: l.installments.map((inst) => ({
      id: inst.id.toString(),
      amount: inst.amount.toString(),
      periodLabel: `${inst.period.month}/${inst.period.year}`,
      paidAt: inst.paidAt.toISOString(),
    })),
  }));

  return (
    <AppShell session={session} breadcrumb="Beranda / Keuangan / Kasbon Karyawan">
      <LoansManager
        loans={loans}
        employees={employeesRaw.map((e) => ({
          id: e.id.toString(),
          nik: e.nik,
          fullName: e.fullName,
        }))}
        cashAccounts={cashAccountsRaw.map((c) => ({
          id: c.id.toString(),
          code: c.code,
          name: c.name,
        }))}
        canCreate={hasAnyRole(session, ["admin", "hr", "finance"])}
        canApprove={hasAnyRole(session, ["admin", "finance"])}
      />
    </AppShell>
  );
}

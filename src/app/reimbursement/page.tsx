import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { hasAnyRole, requireSession } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";
import {
  ReimbursementsManager,
  type ReimbursementItem,
} from "@/components/reimbursements/ReimbursementsManager";

export const dynamic = "force-dynamic";

export default async function ReimbursementPage() {
  const session = await requireSession();
  if (!hasAnyRole(session, ["admin", "owner", "finance", "hr", "manajer"])) {
    redirect("/portal");
  }

  const canApprove = hasAnyRole(session, ["admin", "finance"]);

  const rows = await prisma.reimbursementRequest.findMany({
    orderBy: [{ createdAt: "desc" }],
    take: 200,
    include: {
      employee: { select: { id: true, nik: true, fullName: true } },
      approver: { select: { name: true } },
      paidInPeriod: { select: { id: true, year: true, month: true } },
    },
  });

  const serialized: ReimbursementItem[] = rows.map((r) => ({
    id: r.id.toString(),
    employeeId: r.employeeId.toString(),
    employeeNik: r.employee.nik,
    employeeName: r.employee.fullName,
    expenseDate: r.expenseDate.toISOString(),
    category: r.category,
    title: r.title,
    description: r.description,
    amount: r.amount.toString(),
    receiptDataUrl: r.receiptDataUrl,
    status: r.status,
    approverName: r.approver?.name ?? null,
    approvedAt: r.approvedAt?.toISOString() ?? null,
    rejectionReason: r.rejectionReason,
    paidInPeriod: r.paidInPeriod
      ? {
          id: r.paidInPeriod.id.toString(),
          year: r.paidInPeriod.year,
          month: r.paidInPeriod.month,
        }
      : null,
    createdAt: r.createdAt.toISOString(),
  }));

  return (
    <AppShell session={session} breadcrumb="Beranda / Keuangan / Reimbursement">
      <ReimbursementsManager
        initialItems={serialized}
        canApprove={canApprove}
      />
    </AppShell>
  );
}

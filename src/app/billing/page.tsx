import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { requireSession, hasAnyRole } from "@/lib/auth";
import { INTERNAL_HO_CLIENT_CODE } from "@/lib/ho-placement";
import { prisma } from "@/lib/db";
import {
  BillingManager,
  type InvoiceRow,
  type BillingClientOption,
} from "@/components/billing/BillingManager";

export const dynamic = "force-dynamic";

export default async function BillingPage() {
  const session = await requireSession();
  if (!hasAnyRole(session, ["admin", "owner", "finance", "manajer"])) {
    redirect("/");
  }

  // Fase 6.1: Otomatis tandai invoice yang sudah melewati jatuh tempo menjadi 'overdue'
  const todayUtc = new Date();
  todayUtc.setUTCHours(0, 0, 0, 0);
  await prisma.clientInvoice.updateMany({
    where: {
      status: { in: ["sent", "partial"] },
      dueDate: { lt: todayUtc },
    },
    data: { status: "overdue" },
  });

  const [invoicesRaw, clientsRaw, cashAccountsRaw] = await Promise.all([
    prisma.clientInvoice.findMany({
      orderBy: [{ issueDate: "desc" }, { id: "desc" }],
      include: {
        client: { select: { id: true, code: true, name: true } },
        contract: { select: { contractNo: true } },
      },
    }),
    prisma.client.findMany({
      where: {
        deletedAt: null,
        status: "aktif",
        code: { not: INTERNAL_HO_CLIENT_CODE },
      },
      orderBy: { name: "asc" },
      include: {
        contracts: {
          orderBy: { endDate: "desc" },
          select: { id: true, contractNo: true, feeType: true },
        },
        payrollPeriods: {
          where: { status: { in: ["calculated", "hr_reviewed", "finance_approved", "locked"] } },
          orderBy: [{ year: "desc" }, { month: "desc" }],
          select: { id: true, year: true, month: true, status: true },
        },
      },
    }),
    prisma.cashAccount.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: { id: true, code: true, name: true },
    }),
  ]);

  const invoices: InvoiceRow[] = invoicesRaw.map((inv) => ({
    id: inv.id.toString(),
    invoiceNo: inv.invoiceNo,
    clientId: inv.client.id.toString(),
    clientCode: inv.client.code,
    clientName: inv.client.name,
    contractNo: inv.contract?.contractNo ?? null,
    poNumber: inv.poNumber,
    bastRef: inv.bastRef,
    issueDate: inv.issueDate.toISOString(),
    dueDate: inv.dueDate.toISOString(),
    subtotal: inv.subtotal.toString(),
    ppnAmount: inv.ppnAmount.toString(),
    totalAmount: inv.totalAmount.toString(),
    paidAmount: inv.paidAmount.toString(),
    status: inv.status,
  }));

  const clients: BillingClientOption[] = clientsRaw.map((c) => ({
    id: c.id.toString(),
    code: c.code,
    name: c.name,
    contracts: c.contracts.map((ct) => ({
      id: ct.id.toString(),
      contractNo: ct.contractNo,
      feeType: ct.feeType,
    })),
    payrollPeriods: c.payrollPeriods.map((pp) => ({
      id: pp.id.toString(),
      year: pp.year,
      month: pp.month,
      status: pp.status,
    })),
  }));

  const canManage = hasAnyRole(session, ["admin", "finance"]);

  return (
    <AppShell session={session} breadcrumb="Beranda / Keuangan / Billing">
      <BillingManager
        invoices={invoices}
        clients={clients}
        cashAccounts={cashAccountsRaw.map((a) => ({
          id: a.id.toString(),
          code: a.code,
          name: a.name,
        }))}
        canManage={canManage}
      />
    </AppShell>
  );
}

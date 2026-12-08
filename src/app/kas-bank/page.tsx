import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { requireSession, hasAnyRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  CashBankManager,
  type CashAccountRow,
  type CashTxRow,
} from "@/components/cash/CashBankManager";

export const dynamic = "force-dynamic";

export default async function KasBankPage() {
  const session = await requireSession();
  if (!hasAnyRole(session, ["admin", "owner", "finance", "manajer"])) {
    redirect("/");
  }

  const [accountsRaw, txsRaw] = await Promise.all([
    prisma.cashAccount.findMany({
      where: { isActive: true },
      orderBy: { code: "asc" },
      include: {
        transactions: { select: { txType: true, amount: true } },
      },
    }),
    prisma.cashTransaction.findMany({
      orderBy: [{ txDate: "desc" }, { id: "desc" }],
      take: 200,
      include: {
        cashAccount: { select: { name: true } },
        recorder: { select: { name: true } },
      },
    }),
  ]);

  const accounts: CashAccountRow[] = accountsRaw.map((acc) => {
    let bal = acc.openingBalance;
    for (const t of acc.transactions) {
      if (t.txType === "in") bal += t.amount;
      else bal -= t.amount;
    }
    return {
      id: acc.id.toString(),
      code: acc.code,
      name: acc.name,
      accountType: acc.accountType,
      bankName: acc.bankName,
      accountNo: acc.accountNo,
      openingBalance: acc.openingBalance.toString(),
      currentBalance: bal.toString(),
    };
  });

  const transactions: CashTxRow[] = txsRaw.map((t) => ({
    id: t.id.toString(),
    cashAccountId: t.cashAccountId.toString(),
    accountName: t.cashAccount.name,
    txDate: t.txDate.toISOString(),
    txType: t.txType,
    category: t.category,
    amount: t.amount.toString(),
    description: t.description,
    referenceNo: t.referenceNo,
    invoiceId: t.invoiceId ? t.invoiceId.toString() : null,
    isReversed: t.isReversed,
    reversalOfId: t.reversalOfId ? t.reversalOfId.toString() : null,
    recorderName: t.recorder.name,
  }));

  const canManage = hasAnyRole(session, ["admin", "finance"]);

  return (
    <AppShell session={session} breadcrumb="Beranda / Keuangan / Kas dan Bank">
      <CashBankManager
        accounts={accounts}
        transactions={transactions}
        canManage={canManage}
      />
    </AppShell>
  );
}

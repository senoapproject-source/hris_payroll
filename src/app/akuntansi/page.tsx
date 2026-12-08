import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { requireSession, hasAnyRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { ensureDefaultChartOfAccounts } from "@/lib/accounting";
import {
  AccountingManager,
  type CoaAccountRow,
  type JournalEntryRow,
} from "@/components/accounting/AccountingManager";

export const dynamic = "force-dynamic";

export default async function AkuntansiPage() {
  const session = await requireSession();
  if (!hasAnyRole(session, ["admin", "owner", "finance", "manajer"])) {
    redirect("/");
  }

  await ensureDefaultChartOfAccounts();

  const [accountsRaw, journalsRaw] = await Promise.all([
    prisma.chartOfAccount.findMany({
      where: { isActive: true },
      orderBy: { code: "asc" },
      include: {
        lines: {
          select: { debit: true, credit: true },
        },
      },
    }),
    prisma.journalEntry.findMany({
      orderBy: [{ entryDate: "desc" }, { id: "desc" }],
      take: 150,
      include: {
        creator: { select: { name: true } },
        lines: {
          include: {
            account: { select: { code: true, name: true } },
          },
        },
      },
    }),
  ]);

  const accounts: CoaAccountRow[] = accountsRaw.map((acc) => {
    let d = 0n;
    let c = 0n;
    for (const l of acc.lines) {
      d += l.debit;
      c += l.credit;
    }
    const net = acc.normalBalance === "debit" ? d - c : c - d;
    return {
      id: acc.id.toString(),
      code: acc.code,
      name: acc.name,
      accountType: acc.accountType,
      normalBalance: acc.normalBalance,
      accurateCode: acc.accurateCode,
      totalDebit: d.toString(),
      totalCredit: c.toString(),
      netBalance: net.toString(),
    };
  });

  const journals: JournalEntryRow[] = journalsRaw.map((j) => ({
    id: j.id.toString(),
    entryNo: j.entryNo,
    entryDate: j.entryDate.toISOString().slice(0, 10),
    description: j.description,
    sourceType: j.sourceType,
    status: j.status,
    creatorName: j.creator.name,
    lines: j.lines.map((l) => ({
      id: l.id.toString(),
      accountCode: l.account.code,
      accountName: l.account.name,
      debit: l.debit.toString(),
      credit: l.credit.toString(),
      memo: l.memo,
    })),
  }));

  const now = new Date();
  const defaultFrom = `${now.getUTCFullYear()}-${String(
    now.getUTCMonth() + 1
  ).padStart(2, "0")}-01`;
  const defaultTo = now.toISOString().slice(0, 10);

  return (
    <AppShell session={session} breadcrumb="Beranda / Keuangan / Akuntansi (GL)">
      <AccountingManager
        accounts={accounts}
        journals={journals}
        defaultFrom={defaultFrom}
        defaultTo={defaultTo}
        canCreateManual={hasAnyRole(session, ["admin", "finance"])}
      />
    </AppShell>
  );
}

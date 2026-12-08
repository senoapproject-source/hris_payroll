import { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { generateNextNumber } from "./numbering";

export interface DefaultCoaSeed {
  code: string;
  name: string;
  accountType: "asset" | "liability" | "equity" | "revenue" | "expense";
  normalBalance: "debit" | "credit";
  accurateCode: string;
}

export const DEFAULT_COA_LIST: DefaultCoaSeed[] = [
  { code: "1101", name: "Kas & Bank Operasional", accountType: "asset", normalBalance: "debit", accurateCode: "1101-01" },
  { code: "1103", name: "Piutang Usaha Client", accountType: "asset", normalBalance: "debit", accurateCode: "1103-01" },
  { code: "1104", name: "Piutang Kasbon Karyawan", accountType: "asset", normalBalance: "debit", accurateCode: "1104-01" },
  { code: "1105", name: "Pajak Dibayar Dimuka — PPh 23", accountType: "asset", normalBalance: "debit", accurateCode: "1105-23" },
  { code: "2101", name: "Utang Usaha Vendor", accountType: "liability", normalBalance: "credit", accurateCode: "2101-01" },
  { code: "2102", name: "Utang Gaji Karyawan (THP)", accountType: "liability", normalBalance: "credit", accurateCode: "2102-01" },
  { code: "2103", name: "Utang Pajak PPh 21", accountType: "liability", normalBalance: "credit", accurateCode: "2103-21" },
  { code: "2104", name: "Utang Iuran BPJS (Kesehatan & TK)", accountType: "liability", normalBalance: "credit", accurateCode: "2104-01" },
  { code: "2105", name: "PPN Keluaran", accountType: "liability", normalBalance: "credit", accurateCode: "2105-11" },
  { code: "3101", name: "Modal & Saldo Laba Ditahan", accountType: "equity", normalBalance: "credit", accurateCode: "3101-01" },
  { code: "4101", name: "Pendapatan Jasa Penyediaan Tenaga Kerja", accountType: "revenue", normalBalance: "credit", accurateCode: "4101-01" },
  { code: "4102", name: "Pendapatan Management Fee Outsourcing", accountType: "revenue", normalBalance: "credit", accurateCode: "4102-01" },
  { code: "5101", name: "Beban Gaji, Tunjangan & Lembur", accountType: "expense", normalBalance: "debit", accurateCode: "5101-01" },
  { code: "5102", name: "Beban Iuran BPJS Ditanggung Perusahaan", accountType: "expense", normalBalance: "debit", accurateCode: "5102-01" },
  { code: "5103", name: "Beban THR & Kompensasi Akhir Kontrak", accountType: "expense", normalBalance: "debit", accurateCode: "5103-01" },
  { code: "5104", name: "Beban Reimbursement Operasional Karyawan", accountType: "expense", normalBalance: "debit", accurateCode: "5104-01" },
  { code: "5201", name: "Beban Operasional Kantor & Vendor", accountType: "expense", normalBalance: "debit", accurateCode: "5201-01" },
];

export async function ensureDefaultChartOfAccounts(
  tx: Prisma.TransactionClient | typeof prisma = prisma
): Promise<Map<string, bigint>> {
  const existing = await tx.chartOfAccount.findMany({
    select: { id: true, code: true },
  });
  const map = new Map<string, bigint>(existing.map((a) => [a.code, a.id]));

  for (const item of DEFAULT_COA_LIST) {
    if (!map.has(item.code)) {
      const created = await tx.chartOfAccount.upsert({
        where: { code: item.code },
        update: {},
        create: item,
      });
      map.set(item.code, created.id);
    }
  }
  return map;
}

export interface JournalLineSpec {
  accountCode: string;
  debit: bigint;
  credit: bigint;
  memo?: string;
}

export async function postJournalEntry(
  tx: Prisma.TransactionClient,
  params: {
    entryDate: Date;
    description: string;
    sourceType: string;
    sourceId?: string | null;
    createdBy: bigint;
    lines: JournalLineSpec[];
  }
) {
  const nonZeroLines = params.lines.filter((l) => l.debit > 0n || l.credit > 0n);
  if (nonZeroLines.length < 2) return null;

  let totalDebit = 0n;
  let totalCredit = 0n;
  for (const l of nonZeroLines) {
    if (l.debit < 0n || l.credit < 0n) {
      throw new Error("Nominal debit/kredit jurnal tidak boleh negatif.");
    }
    totalDebit += l.debit;
    totalCredit += l.credit;
  }
  if (totalDebit !== totalCredit) {
    throw new Error(
      `Jurnal tidak seimbang (Debit Rp ${totalDebit} != Kredit Rp ${totalCredit}).`
    );
  }

  const coaMap = await ensureDefaultChartOfAccounts(tx);
  const entryNo = await generateNextNumber(
    tx,
    "journal_format",
    params.entryDate,
    params.createdBy
  );

  return tx.journalEntry.create({
    data: {
      entryNo,
      entryDate: params.entryDate,
      description: params.description.slice(0, 255),
      sourceType: params.sourceType,
      sourceId: params.sourceId ?? null,
      status: "posted",
      createdBy: params.createdBy,
      lines: {
        create: nonZeroLines.map((l) => {
          const accountId = coaMap.get(l.accountCode);
          if (!accountId) {
            throw new Error(`Kode COA ${l.accountCode} tidak ditemukan.`);
          }
          return {
            accountId,
            debit: l.debit,
            credit: l.credit,
            memo: l.memo?.slice(0, 255) ?? null,
          };
        }),
      },
    },
  });
}

export async function reverseJournalsBySource(
  tx: Prisma.TransactionClient,
  params: {
    sourceType: string;
    sourceId: string;
    reversalDate: Date;
    reason: string;
    createdBy: bigint;
  }
) {
  const originals = await tx.journalEntry.findMany({
    where: {
      sourceType: params.sourceType,
      sourceId: params.sourceId,
      status: "posted",
    },
    include: { lines: { include: { account: { select: { code: true } } } } },
  });

  for (const orig of originals) {
    const rev = await postJournalEntry(tx, {
      entryDate: params.reversalDate,
      description: `[REVERSAL ${orig.entryNo}] ${params.reason}`.slice(0, 255),
      sourceType: `${params.sourceType}_reversal`,
      sourceId: params.sourceId,
      createdBy: params.createdBy,
      lines: orig.lines.map((l) => ({
        accountCode: l.account.code,
        debit: l.credit,
        credit: l.debit,
        memo: `Pembalik ${orig.entryNo}`,
      })),
    });

    if (rev) {
      await tx.journalEntry.update({
        where: { id: orig.id },
        data: { status: "reversed", reversedById: rev.id },
      });
    }
  }
}

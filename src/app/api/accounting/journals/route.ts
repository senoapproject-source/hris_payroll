import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession, getTrustedClientIp, hasAnyRole } from "@/lib/auth";
import { ensureDefaultChartOfAccounts, postJournalEntry } from "@/lib/accounting";
import { recordAuditLog } from "@/lib/audit";

const manualJournalSchema = z.object({
  entryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal jurnal harus YYYY-MM-DD"),
  description: z.string().trim().min(3, "Keterangan jurnal minimal 3 karakter").max(255),
  lines: z
    .array(
      z.object({
        accountCode: z.string().trim().min(1),
        debit: z.union([z.string(), z.number()]).transform((v) => {
          const c = String(v).replace(/[^\d]/g, "").trim();
          return c ? BigInt(c) : 0n;
        }),
        credit: z.union([z.string(), z.number()]).transform((v) => {
          const c = String(v).replace(/[^\d]/g, "").trim();
          return c ? BigInt(c) : 0n;
        }),
        memo: z.string().trim().max(255).optional().default(""),
      })
    )
    .min(2, "Jurnal minimal terdiri dari 2 baris akun (Debit & Kredit)"),
});

export async function GET() {
  const session = await getSession();
  if (!session || !hasAnyRole(session, ["admin", "owner", "finance", "manajer"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  await ensureDefaultChartOfAccounts();

  const entries = await prisma.journalEntry.findMany({
    orderBy: [{ entryDate: "desc" }, { id: "desc" }],
    take: 200,
    include: {
      creator: { select: { name: true } },
      lines: {
        include: {
          account: { select: { code: true, name: true, accurateCode: true } },
        },
      },
    },
  });

  return NextResponse.json({
    data: entries.map((e) => ({
      id: e.id.toString(),
      entryNo: e.entryNo,
      entryDate: e.entryDate.toISOString().slice(0, 10),
      description: e.description,
      sourceType: e.sourceType,
      status: e.status,
      creatorName: e.creator.name,
      lines: e.lines.map((l) => ({
        id: l.id.toString(),
        accountCode: l.account.code,
        accurateCode: l.account.accurateCode,
        accountName: l.account.name,
        debit: l.debit.toString(),
        credit: l.credit.toString(),
        memo: l.memo,
      })),
    })),
  });
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session || !hasAnyRole(session, ["admin", "finance"])) {
    return NextResponse.json(
      { error: "Hanya Finance atau Admin yang dapat membuat Jurnal Umum manual." },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const parsed = manualJournalSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data jurnal tidak valid." },
        { status: 400 }
      );
    }

    const entryDate = new Date(`${parsed.data.entryDate}T00:00:00.000Z`);
    const ipAddress = getTrustedClientIp(req.headers);

    const created = await prisma.$transaction(async (tx) => {
      const journal = await postJournalEntry(tx, {
        entryDate,
        description: parsed.data.description,
        sourceType: "manual",
        sourceId: null,
        createdBy: session.id,
        lines: parsed.data.lines.map((l) => ({
          accountCode: l.accountCode,
          debit: l.debit,
          credit: l.credit,
          memo: l.memo || undefined,
        })),
      });

      if (!journal) {
        throw new Error("Jurnal harus memiliki nilai Debit dan Kredit lebih dari Rp 0.");
      }

      await recordAuditLog(
        {
          userId: session.id,
          action: "CREATE",
          entity: "journal_entries",
          entityId: journal.id,
          after: {
            entryNo: journal.entryNo,
            description: journal.description,
          },
          ipAddress,
        },
        tx
      );
      return journal;
    });

    return NextResponse.json(
      { data: { id: created.id.toString(), entryNo: created.entryNo } },
      { status: 201 }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal menyimpan jurnal.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

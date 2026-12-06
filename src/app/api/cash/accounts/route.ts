import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession, hasAnyRole } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";

const createAccountSchema = z.object({
  code: z.string().trim().min(2, "Kode akun minimal 2 karakter").max(30),
  name: z.string().trim().min(2, "Nama akun wajib diisi").max(120),
  accountType: z.enum(["bank", "kas"]).default("bank"),
  bankName: z.string().trim().max(80).optional().nullable(),
  accountNo: z.string().trim().max(60).optional().nullable(),
  openingBalance: z
    .union([z.string(), z.number()])
    .optional()
    .default(0)
    .transform((v) => String(v).replace(/[^\d]/g, "").trim() || "0"),
});

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAnyRole(session, ["admin", "finance"])) {
    return NextResponse.json(
      { error: "Hanya Admin atau Finance yang dapat menambah rekening kas/bank." },
      { status: 403 }
    );
  }

  try {
    await assertWritableLicense();
    const body = await req.json();
    const parsed = createAccountSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data akun tidak valid." },
        { status: 400 }
      );
    }

    const code = parsed.data.code.toUpperCase();
    const existing = await prisma.cashAccount.findUnique({ where: { code } });
    if (existing) {
      return NextResponse.json(
        { error: `Kode akun "${code}" sudah terdaftar.` },
        { status: 409 }
      );
    }

    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;

    const created = await prisma.$transaction(async (tx) => {
      const acc = await tx.cashAccount.create({
        data: {
          code,
          name: parsed.data.name,
          accountType: parsed.data.accountType,
          bankName: parsed.data.bankName || null,
          accountNo: parsed.data.accountNo || null,
          openingBalance: BigInt(parsed.data.openingBalance),
        },
      });

      await recordAuditLog(
        {
          userId: session.id,
          action: "CREATE",
          entity: "cash_accounts",
          entityId: acc.id,
          after: acc,
          ipAddress,
        },
        tx
      );

      return acc;
    });

    return NextResponse.json(
      { data: { id: created.id.toString() } },
      { status: 201 }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal menambah rekening kas/bank.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

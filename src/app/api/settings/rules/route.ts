import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession, hasAnyRole } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";

const createRuleSchema = z.object({
  ruleType: z.enum(["BPJS_RATE", "UMK", "PTKP", "THR_RULE"]),
  ruleCode: z.string().trim().min(2).max(60),
  valueNumeric: z.coerce.number().min(0),
  effectiveFrom: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal berlaku harus format YYYY-MM-DD"),
  sourceRef: z.string().trim().min(3, "Referensi regulasi wajib diisi").max(255),
});

const verifyRuleSchema = z.object({
  ruleId: z.string().min(1),
});

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAnyRole(session, ["admin"])) {
    return NextResponse.json(
      { error: "Hanya Administrator yang dapat menambah versi tarif baru." },
      { status: 403 }
    );
  }

  try {
    await assertWritableLicense();
    const body = await req.json();
    const parsed = createRuleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data tarif tidak valid." },
        { status: 400 }
      );
    }

    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;

    const created = await prisma.$transaction(async (tx) => {
      const rule = await tx.ruleVersion.create({
        data: {
          ruleType: parsed.data.ruleType,
          ruleCode: parsed.data.ruleCode.toUpperCase(),
          valueNumeric: parsed.data.valueNumeric,
          effectiveFrom: new Date(`${parsed.data.effectiveFrom}T00:00:00.000Z`),
          sourceRef: parsed.data.sourceRef,
        },
      });

      await recordAuditLog(
        {
          userId: session.id,
          action: "CREATE",
          entity: "rule_versions",
          entityId: rule.id,
          after: rule,
          ipAddress,
        },
        tx
      );

      return rule;
    });

    return NextResponse.json(
      { data: { id: created.id.toString() } },
      { status: 201 }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal menambah versi tarif.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAnyRole(session, ["admin"])) {
    return NextResponse.json(
      { error: "Hanya Administrator yang dapat memverifikasi tarif." },
      { status: 403 }
    );
  }

  try {
    await assertWritableLicense();
    const body = await req.json();
    const parsed = verifyRuleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "ruleId tidak valid." }, { status: 400 });
    }

    const ruleId = BigInt(parsed.data.ruleId);
    const before = await prisma.ruleVersion.findUnique({ where: { id: ruleId } });
    if (!before) {
      return NextResponse.json({ error: "Aturan tarif tidak ditemukan." }, { status: 404 });
    }

    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;

    await prisma.$transaction(async (tx) => {
      const after = await tx.ruleVersion.update({
        where: { id: ruleId },
        data: { verifiedBy: session.id },
      });

      await recordAuditLog(
        {
          userId: session.id,
          action: "VERIFY",
          entity: "rule_versions",
          entityId: after.id,
          before,
          after,
          ipAddress,
        },
        tx
      );
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal memverifikasi aturan tarif.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

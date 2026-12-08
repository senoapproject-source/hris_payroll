import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession, hasAnyRole } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";
import {
  ALL_NUMBERING_KEYS,
  formatNumberPreview,
  INITIAL_SETUP_KEY,
  NUMBERING_REGISTRY,
  type NumberingConfig,
} from "@/lib/numbering";
import { COMPANY_PROFILE_KEY, companyProfileSchema } from "@/lib/company";
import { sendCompanyVerificationEmail } from "@/lib/company-verification";

const singleRuleSchema = z.object({
  prefix: z
    .string()
    .trim()
    .max(10, "Prefix maksimal 10 karakter")
    .regex(/^[A-Za-z0-9]*$/, "Prefix hanya boleh huruf dan angka")
    .transform((v) => v.toUpperCase()),
  separator: z.enum(["", "-", "/"]),
  includeYear: z.boolean(),
  seqDigits: z.coerce.number().int().min(3).max(6),
  nextSeq: z.coerce.number().int().min(1).max(999999),
});

const setupSchema = z.object({
  company_profile: companyProfileSchema,
  nik_format: singleRuleSchema,
  client_code_format: singleRuleSchema,
  client_contract_format: singleRuleSchema,
  employee_contract_format: singleRuleSchema,
  invoice_format: singleRuleSchema.optional(),
  journal_format: singleRuleSchema.optional(),
});

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAnyRole(session, ["admin", "hr"])) {
    return NextResponse.json(
      { error: "Hanya Admin atau HR yang dapat menyelesaikan pengaturan awal." },
      { status: 403 }
    );
  }

  try {
    await assertWritableLicense();
    const body = await req.json();
    const parsed = setupSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Format penomoran tidak valid." },
        { status: 400 }
      );
    }

    const resolvedConfigs: Record<string, NumberingConfig> = {};
    for (const key of ALL_NUMBERING_KEYS) {
      const cfg =
        (parsed.data[key] as NumberingConfig | undefined) ??
        NUMBERING_REGISTRY[key].defaults;
      resolvedConfigs[key] = cfg;
      const preview = formatNumberPreview(key, cfg);
      const maxLen = NUMBERING_REGISTRY[key].maxLength;
      if (preview.length > maxLen) {
        return NextResponse.json(
          {
            error: `Format ${NUMBERING_REGISTRY[key].label} melebihi ${maxLen} karakter.`,
          },
          { status: 400 }
        );
      }
    }

    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;

    const companyProfile = {
      ...parsed.data.company_profile,
      emailVerified: false,
    };

    await prisma.$transaction(async (tx) => {
      await tx.appSetting.upsert({
        where: { key: COMPANY_PROFILE_KEY },
        update: {
          valueJson: companyProfile as unknown as Prisma.InputJsonValue,
          updatedBy: session.id,
        },
        create: {
          key: COMPANY_PROFILE_KEY,
          valueJson: companyProfile as unknown as Prisma.InputJsonValue,
          updatedBy: session.id,
        },
      });

      for (const key of ALL_NUMBERING_KEYS) {
        await tx.appSetting.upsert({
          where: { key },
          update: {
            valueJson: resolvedConfigs[key] as unknown as Prisma.InputJsonValue,
            updatedBy: session.id,
          },
          create: {
            key,
            valueJson: resolvedConfigs[key] as unknown as Prisma.InputJsonValue,
            updatedBy: session.id,
          },
        });
      }

      await tx.appSetting.upsert({
        where: { key: INITIAL_SETUP_KEY },
        update: {
          valueJson: {
            completed: true,
            completedAt: new Date().toISOString(),
            completedBy: session.id.toString(),
          },
          updatedBy: session.id,
        },
        create: {
          key: INITIAL_SETUP_KEY,
          valueJson: {
            completed: true,
            completedAt: new Date().toISOString(),
            completedBy: session.id.toString(),
          },
          updatedBy: session.id,
        },
      });

      await recordAuditLog(
        {
          userId: session.id,
          action: "SETUP_COMPLETED",
          entity: "app_settings",
          entityId: INITIAL_SETUP_KEY,
          after: parsed.data,
          ipAddress,
        },
        tx
      );
      return;
    });

    // Kirim email verifikasi profil perusahaan otomatis via Brevo (best-effort)
    if (companyProfile.email) {
      await sendCompanyVerificationEmail(
        companyProfile.email,
        companyProfile.name,
        req.nextUrl.origin
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal menyimpan pengaturan awal.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

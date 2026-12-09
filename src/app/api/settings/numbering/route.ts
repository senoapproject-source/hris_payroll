import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession, hasAnyRole } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";
import {
  formatNumberPreview,
  getAllNumberingConfigs,
  getNumberingConfig,
  NUMBERING_REGISTRY,
  type NumberingKey,
} from "@/lib/numbering";

const numberingUpdateSchema = z.object({
  key: z.enum([
    "nik_format",
    "client_code_format",
    "client_contract_format",
    "employee_contract_format",
  ]),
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

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAnyRole(session, ["admin", "owner", "hr", "finance"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const configs = await getAllNumberingConfigs();
  return NextResponse.json({ data: configs });
}

export async function PUT(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!session.roles.includes("admin")) {
    return NextResponse.json(
      { error: "Hanya Administrator yang dapat mengubah pengaturan penomoran." },
      { status: 403 }
    );
  }

  try {
    await assertWritableLicense();
    const body = await req.json();
    const parsed = numberingUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Format penomoran tidak valid." },
        { status: 400 }
      );
    }

    const { key, ...config } = parsed.data;
    const meta = NUMBERING_REGISTRY[key as NumberingKey];
    const preview = formatNumberPreview(key, config);

    if (preview.length > meta.maxLength) {
      return NextResponse.json(
        {
          error: `Hasil format melebihi ${meta.maxLength} karakter. Pendekkan prefix atau digit.`,
        },
        { status: 400 }
      );
    }

    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;

    const before = await getNumberingConfig(key);
    if (config.nextSeq < before.nextSeq) {
      return NextResponse.json(
        {
          error: `Nomor urut berikutnya tidak boleh lebih kecil dari angka saat ini (${before.nextSeq}).`,
        },
        { status: 400 }
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.appSetting.upsert({
        where: { key },
        update: {
          valueJson: config as unknown as Prisma.InputJsonValue,
          updatedBy: session.id,
        },
        create: {
          key,
          valueJson: config as unknown as Prisma.InputJsonValue,
          updatedBy: session.id,
        },
      });

      await recordAuditLog(
        {
          userId: session.id,
          action: "UPDATE",
          entity: "app_settings",
          entityId: key,
          before,
          after: config,
          ipAddress,
        },
        tx
      );
    });

    return NextResponse.json({
      key,
      data: config,
      preview,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal menyimpan pengaturan penomoran.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

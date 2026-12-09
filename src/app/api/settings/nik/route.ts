import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession, hasAnyRole } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";
import {
  formatNikPreview,
  getNikFormatConfig,
  NIK_SETTING_KEY,
} from "@/lib/nik";

const nikSettingSchema = z.object({
  prefix: z
    .string()
    .trim()
    .max(8, "Prefix maksimal 8 karakter")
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

  const config = await getNikFormatConfig();
  return NextResponse.json({
    data: config,
    preview: formatNikPreview(config),
  });
}

export async function PUT(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!session.roles.includes("admin")) {
    return NextResponse.json(
      { error: "Hanya Administrator yang dapat mengubah pengaturan NIK." },
      { status: 403 }
    );
  }

  try {
    await assertWritableLicense();
    const body = await req.json();
    const parsed = nikSettingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Format NIK tidak valid." },
        { status: 400 }
      );
    }

    const preview = formatNikPreview(parsed.data);
    if (preview.length > 20) {
      return NextResponse.json(
        { error: "Hasil format NIK melebihi 20 karakter. Pendekkan prefix atau digit." },
        { status: 400 }
      );
    }

    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;

    const before = await getNikFormatConfig();
    if (parsed.data.nextSeq < before.nextSeq) {
      return NextResponse.json(
        {
          error: `Nomor urut berikutnya tidak boleh lebih kecil dari angka saat ini (${before.nextSeq}).`,
        },
        { status: 400 }
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.appSetting.upsert({
        where: { key: NIK_SETTING_KEY },
        update: {
          valueJson: parsed.data as unknown as Prisma.InputJsonValue,
          updatedBy: session.id,
        },
        create: {
          key: NIK_SETTING_KEY,
          valueJson: parsed.data as unknown as Prisma.InputJsonValue,
          updatedBy: session.id,
        },
      });

      await recordAuditLog(
        {
          userId: session.id,
          action: "UPDATE",
          entity: "app_settings",
          entityId: NIK_SETTING_KEY,
          before,
          after: parsed.data,
          ipAddress,
        },
        tx
      );
    });

    return NextResponse.json({
      data: parsed.data,
      preview,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal menyimpan pengaturan NIK.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

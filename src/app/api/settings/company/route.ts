import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getSession, hasAnyRole } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";
import {
  COMPANY_PROFILE_KEY,
  companyProfileSchema,
  getCompanyProfile,
} from "@/lib/company";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAnyRole(session, ["admin", "owner", "hr", "finance"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const profile = await getCompanyProfile();
  return NextResponse.json({ data: profile });
}

export async function PUT(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!session.roles.includes("admin")) {
    return NextResponse.json(
      { error: "Hanya Administrator yang dapat mengubah profil perusahaan." },
      { status: 403 }
    );
  }

  try {
    await assertWritableLicense();
    const body = await req.json();
    const parsed = companyProfileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data perusahaan tidak valid." },
        { status: 400 }
      );
    }

    const before = await getCompanyProfile();
    const emailChanged = before.email !== parsed.data.email;
    const nextProfile = {
      ...parsed.data,
      emailVerified: emailChanged ? false : before.emailVerified,
    };

    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;

    await prisma.$transaction(async (tx) => {
      await tx.appSetting.upsert({
        where: { key: COMPANY_PROFILE_KEY },
        update: {
          valueJson: nextProfile as unknown as Prisma.InputJsonValue,
          updatedBy: session.id,
        },
        create: {
          key: COMPANY_PROFILE_KEY,
          valueJson: nextProfile as unknown as Prisma.InputJsonValue,
          updatedBy: session.id,
        },
      });

      await recordAuditLog(
        {
          userId: session.id,
          action: "UPDATE",
          entity: "app_settings",
          entityId: COMPANY_PROFILE_KEY,
          before,
          after: nextProfile,
          ipAddress,
        },
        tx
      );
    });

    return NextResponse.json({ data: nextProfile });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal menyimpan profil perusahaan.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

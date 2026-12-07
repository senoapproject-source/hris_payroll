import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";
import { COMPANY_PROFILE_KEY, getCompanyProfile } from "@/lib/company";
import {
  sendCompanyVerificationEmail,
  verifyCompanyVerifyToken,
} from "@/lib/company-verification";
import { getPublicAppUrl, isBrevoConfigured } from "@/lib/email";

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!session.roles.includes("admin")) {
    return NextResponse.json(
      { error: "Hanya Administrator yang dapat mengirim verifikasi email." },
      { status: 403 }
    );
  }

  try {
    await assertWritableLicense();
    const profile = await getCompanyProfile();
    if (!profile.email) {
      return NextResponse.json(
        { error: "Email resmi perusahaan belum diisi." },
        { status: 400 }
      );
    }
    if (profile.emailVerified) {
      return NextResponse.json({
        message: "Email perusahaan sudah terverifikasi.",
      });
    }
    if (!isBrevoConfigured()) {
      return NextResponse.json(
        {
          error:
            "Konfigurasi Brevo (BREVO_API_KEY & BREVO_SENDER_EMAIL) belum aktif di server.",
        },
        { status: 503 }
      );
    }

    const res = await sendCompanyVerificationEmail(
      profile.email,
      profile.name,
      req.nextUrl.origin
    );
    if (!res.sent) {
      return NextResponse.json(
        {
          error:
            res.error ||
            "Gagal mengirim email verifikasi via Brevo. Cek log server / status sender Brevo.",
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      message: `Email verifikasi berhasil dikirim ke ${profile.email}. Silakan cek inbox atau folder Spam.`,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal mengirim email verifikasi.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token") || "";
  const baseUrl = getPublicAppUrl(req.nextUrl.origin);

  const payload = verifyCompanyVerifyToken(token);
  if (!payload) {
    return NextResponse.redirect(
      `${baseUrl}/pengaturan?verify_error=invalid_or_expired`
    );
  }

  const profile = await getCompanyProfile();
  if (!profile.email || profile.email.toLowerCase() !== payload.email) {
    return NextResponse.redirect(
      `${baseUrl}/pengaturan?verify_error=email_mismatch`
    );
  }

  const updatedProfile = {
    ...profile,
    emailVerified: true,
  };

  const ipAddress =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    null;

  await prisma.$transaction(async (tx) => {
    await tx.appSetting.upsert({
      where: { key: COMPANY_PROFILE_KEY },
      update: {
        valueJson: updatedProfile as unknown as Prisma.InputJsonValue,
      },
      create: {
        key: COMPANY_PROFILE_KEY,
        valueJson: updatedProfile as unknown as Prisma.InputJsonValue,
      },
    });

    await recordAuditLog(
      {
        userId: null,
        action: "VERIFY_EMAIL",
        entity: "app_settings",
        entityId: COMPANY_PROFILE_KEY,
        after: { email: profile.email, emailVerified: true },
        ipAddress,
      },
      tx
    );
  });

  return NextResponse.redirect(`${baseUrl}/pengaturan?verified=1`);
}

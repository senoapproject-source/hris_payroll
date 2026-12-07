import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { createPasswordResetToken } from "@/lib/tokens";
import { recordAuditLog } from "@/lib/audit";
import {
  getPublicAppUrl,
  sendBrevoEmail,
  wrapEmailLayout,
} from "@/lib/email";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!session.roles.includes("admin")) {
    return NextResponse.json(
      { error: "Hanya Administrator yang dapat membuat link reset kata sandi." },
      { status: 403 }
    );
  }

  const { id: rawId } = await context.params;
  let targetUserId: bigint;
  try {
    targetUserId = BigInt(rawId);
  } catch {
    return NextResponse.json({ error: "ID pengguna tidak valid." }, { status: 400 });
  }

  try {
    await assertWritableLicense();
    const targetUser = await prisma.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, name: true, email: true, isActive: true },
    });

    if (!targetUser || !targetUser.isActive) {
      return NextResponse.json(
        { error: "Pengguna tidak ditemukan atau tidak aktif." },
        { status: 404 }
      );
    }

    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;

    const { rawToken, expiresAt } = await prisma.$transaction(async (tx) => {
      const created = await createPasswordResetToken(targetUser.id, tx);
      await recordAuditLog(
        {
          userId: session.id,
          action: "ADMIN_RESET_LINK",
          entity: "users",
          entityId: targetUser.id,
          after: {
            targetEmail: targetUser.email,
            expiresAt: created.expiresAt.toISOString(),
          },
          ipAddress,
        },
        tx
      );
      return created;
    });

    const resetUrl = `${getPublicAppUrl(req.nextUrl.origin)}/reset-password?token=${rawToken}`;

    const mailRes = await sendBrevoEmail({
      toEmail: targetUser.email,
      toName: targetUser.name,
      subject: "Tautan Reset Kata Sandi — HRIS & Payroll",
      htmlContent: wrapEmailLayout(
        "Reset Kata Sandi oleh Administrator",
        `
          <p>Halo <strong>${targetUser.name}</strong>,</p>
          <p>Administrator telah membuatkan tautan reset kata sandi untuk akun Anda. Klik tombol berikut untuk mengatur kata sandi baru (berlaku <strong>1 jam</strong>):</p>
          <p style="margin: 22px 0;">
            <a href="${resetUrl}" style="display:inline-block;background:#18181b;color:#ffffff;text-decoration:none;padding:11px 20px;border-radius:8px;font-weight:600;font-size:13px;">Atur Kata Sandi Baru</a>
          </p>
        `
      ),
    });

    return NextResponse.json({
      resetUrl,
      expiresAt: expiresAt.toISOString(),
      userName: targetUser.name,
      emailSent: mailRes.sent,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal membuat link reset.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

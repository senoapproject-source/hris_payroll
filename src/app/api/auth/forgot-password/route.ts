import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { createPasswordResetToken } from "@/lib/tokens";
import { recordAuditLog } from "@/lib/audit";
import {
  getPublicAppUrl,
  isBrevoConfigured,
  sendBrevoEmail,
  wrapEmailLayout,
} from "@/lib/email";

const forgotSchema = z.object({
  email: z.string().trim().email("Format email tidak valid"),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = forgotSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Email tidak valid." },
        { status: 400 }
      );
    }

    const email = parsed.data.email.toLowerCase();
    const user = await prisma.user.findUnique({
      where: { email },
      select: { id: true, name: true, email: true, isActive: true },
    });

    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;

    const brevoReady = isBrevoConfigured();
    const isDevNoEmail = process.env.NODE_ENV !== "production" && !brevoReady;

    if (user && user.isActive) {
      const { rawToken, expiresAt } = await prisma.$transaction(async (tx) => {
        const created = await createPasswordResetToken(user.id, tx);
        await recordAuditLog(
          {
            userId: user.id,
            action: "PASSWORD_RESET_REQUEST",
            entity: "users",
            entityId: user.id,
            after: { expiresAt: created.expiresAt.toISOString() },
            ipAddress,
          },
          tx
        );
        return created;
      });

      const resetPath = `/reset-password?token=${rawToken}`;
      const resetFullUrl = `${getPublicAppUrl(req.nextUrl.origin)}${resetPath}`;

      if (brevoReady) {
        await sendBrevoEmail({
          toEmail: user.email,
          toName: user.name,
          subject: "Permintaan Reset Kata Sandi — HRIS & Payroll",
          htmlContent: wrapEmailLayout(
            "Reset Kata Sandi",
            `
              <p>Halo <strong>${user.name}</strong>,</p>
              <p>Kami menerima permintaan untuk mereset kata sandi akun Anda. Klik tombol di bawah ini untuk membuat kata sandi baru (berlaku <strong>1 jam</strong>, 1 kali pakai):</p>
              <p style="margin: 22px 0;">
                <a href="${resetFullUrl}" style="display:inline-block;background:#18181b;color:#ffffff;text-decoration:none;padding:11px 20px;border-radius:8px;font-weight:600;font-size:13px;">Buat Kata Sandi Baru</a>
              </p>
              <p style="font-size:12px;color:#52525b;">Jika Anda tidak meminta reset kata sandi, abaikan email ini.</p>
            `
          ),
        });
      } else if (isDevNoEmail) {
        console.info(
          `[HRIS Password Reset - DEV] Email: ${user.email} | Exp: ${expiresAt.toISOString()} | Link: ${resetFullUrl}`
        );
        return NextResponse.json({
          redirectUrl: resetPath,
          message: "Mengarahkan ke halaman buat kata sandi baru...",
        });
      }
    } else if (isDevNoEmail) {
      return NextResponse.json(
        { error: "Email tidak terdaftar atau akun tidak aktif." },
        { status: 404 }
      );
    }

    if (!brevoReady) {
      return NextResponse.json({
        message:
          "Permintaan tercatat. Silakan hubungi Administrator perusahaan Anda untuk mendapatkan tautan reset kata sandi melalui menu Pengaturan.",
      });
    }

    return NextResponse.json({
      message:
        "Jika email terdaftar dan aktif, tautan reset kata sandi telah dikirim ke email Anda.",
    });
  } catch (err) {
    console.error("Forgot password error:", err);
    return NextResponse.json(
      { error: "Gagal memproses permintaan reset kata sandi." },
      { status: 500 }
    );
  }
}

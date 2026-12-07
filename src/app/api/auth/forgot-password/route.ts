import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { createPasswordResetToken } from "@/lib/tokens";
import { recordAuditLog } from "@/lib/audit";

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
      select: { id: true, email: true, isActive: true },
    });

    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;

    const isDevNoEmail =
      process.env.NODE_ENV !== "production" && !process.env.SMTP_HOST;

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

      if (isDevNoEmail) {
        console.info(
          `[HRIS Password Reset - DEV] Email: ${user.email} | Exp: ${expiresAt.toISOString()} | Link: ${req.nextUrl.origin}${resetPath}`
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

    if (!process.env.SMTP_HOST) {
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

import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getTrustedClientIp, setSessionCookie } from "@/lib/auth";
import { decryptSensitive } from "@/lib/crypto";
import { verifyTotpCode } from "@/lib/totp";
import { recordAuditLog } from "@/lib/audit";

const loginSchema = z.object({
  email: z.string().trim().email("Format email tidak valid"),
  password: z.string().min(1, "Kata sandi wajib diisi"),
  totpCode: z.string().trim().optional(),
});

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_WINDOW_MS = 15 * 60 * 1000; // 15 menit

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = loginSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Input tidak valid" },
        { status: 400 }
      );
    }

    const email = parsed.data.email.toLowerCase();
    const ipAddress = getTrustedClientIp(req.headers);
    const windowStart = new Date(Date.now() - LOCKOUT_WINDOW_MS);

    // Fase 7.1: Rate Limit & Account Lockout (maks 5 gagal dalam 15 menit per email / IP)
    const recentFailures = await prisma.loginAttempt.count({
      where: {
        succeeded: false,
        attemptedAt: { gte: windowStart },
        OR: [
          { email },
          ...(ipAddress ? [{ ipAddress }] : []),
        ],
      },
    });

    if (recentFailures >= MAX_FAILED_ATTEMPTS) {
      return NextResponse.json(
        {
          error:
            "Terlalu banyak percobaan login gagal. Akun dikunci sementara selama 15 menit demi keamanan.",
        },
        { status: 429 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { email },
      include: {
        userRoles: { include: { role: true } },
      },
    });

    if (!user || !user.isActive) {
      await prisma.loginAttempt.create({
        data: { email, ipAddress, succeeded: false },
      });
      return NextResponse.json(
        { error: "Email atau kata sandi salah." },
        { status: 401 }
      );
    }

    const passwordValid = await bcrypt.compare(parsed.data.password, user.passwordHash);
    if (!passwordValid) {
      await prisma.loginAttempt.create({
        data: { email, ipAddress, succeeded: false },
      });
      return NextResponse.json(
        { error: "Email atau kata sandi salah." },
        { status: 401 }
      );
    }

    // Fase 7.1: Verifikasi 2FA TOTP jika diaktifkan pada akun
    if (user.totpSecret) {
      if (!parsed.data.totpCode) {
        return NextResponse.json(
          {
            requireTotp: true,
            message: "Masukkan 6 digit kode autentikator (2FA).",
          },
          { status: 200 }
        );
      }
      const secretBase32 = decryptSensitive(user.totpSecret);
      if (!verifyTotpCode(secretBase32, parsed.data.totpCode)) {
        await prisma.loginAttempt.create({
          data: { email, ipAddress, succeeded: false },
        });
        return NextResponse.json(
          { error: "Kode autentikator 2FA tidak valid atau sudah kedaluwarsa." },
          { status: 401 }
        );
      }
    }

    await prisma.loginAttempt.create({
      data: { email, ipAddress, succeeded: true },
    });

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    await recordAuditLog({
      userId: user.id,
      action: "LOGIN",
      entity: "users",
      entityId: user.id,
      after: { email: user.email, twoFactor: Boolean(user.totpSecret) },
      ipAddress,
    });

    await setSessionCookie(user.id, {
      ipAddress,
      userAgent: req.headers.get("user-agent"),
    });

    return NextResponse.json({
      user: {
        id: user.id.toString(),
        name: user.name,
        email: user.email,
        roles: user.userRoles.map((ur) => ur.role.code),
      },
    });
  } catch (err) {
    console.error("Login error:", err);
    return NextResponse.json(
      { error: "Terjadi kesalahan saat memproses login." },
      { status: 500 }
    );
  }
}

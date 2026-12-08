import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession, getTrustedClientIp } from "@/lib/auth";
import { encryptSensitive } from "@/lib/crypto";
import {
  buildOtpAuthUri,
  generateTotpSecretBase32,
  verifyTotpCode,
} from "@/lib/totp";
import { recordAuditLog } from "@/lib/audit";

/**
 * GET /api/auth/totp -> Membuat kandidat secret Base32 & URI otpauth:// untuk setup aplikasi Authenticator
 */
export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const secret = generateTotpSecretBase32();
  const uri = buildOtpAuthUri({
    secretBase32: secret,
    email: session.email,
  });

  return NextResponse.json({
    data: {
      enabled: Boolean(session.hasTotp),
      secret,
      otpAuthUri: uri,
    },
  });
}

const enableTotpSchema = z.object({
  secret: z.string().trim().min(16),
  code: z.string().trim().regex(/^\d{6}$/, "Kode harus 6 digit angka"),
});

/**
 * POST /api/auth/totp -> Memverifikasi 6 digit kode pertama lalu mengaktifkan 2FA TOTP terenkripsi AES-256-GCM
 */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const parsed = enableTotpSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Input tidak valid." },
      { status: 400 }
    );
  }

  if (!verifyTotpCode(parsed.data.secret, parsed.data.code)) {
    return NextResponse.json(
      { error: "Kode verifikasi 6 digit tidak cocok. Pastikan jam perangkat sinkron." },
      { status: 400 }
    );
  }

  await prisma.user.update({
    where: { id: session.id },
    data: { totpSecret: encryptSensitive(parsed.data.secret) },
  });

  await recordAuditLog({
    userId: session.id,
    action: "ENABLE_2FA_TOTP",
    entity: "users",
    entityId: session.id,
    ipAddress: getTrustedClientIp(req.headers),
  });

  return NextResponse.json({ message: "Autentikasi Dua Faktor (2FA TOTP) berhasil diaktifkan." });
}

export async function DELETE(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await prisma.user.update({
    where: { id: session.id },
    data: { totpSecret: null },
  });

  await recordAuditLog({
    userId: session.id,
    action: "DISABLE_2FA_TOTP",
    entity: "users",
    entityId: session.id,
    ipAddress: getTrustedClientIp(req.headers),
  });

  return NextResponse.json({ message: "2FA TOTP dinonaktifkan." });
}

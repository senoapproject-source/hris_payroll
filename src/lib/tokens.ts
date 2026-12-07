import crypto from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "./db";

export const TOKEN_TYPE_RESET_PASSWORD = "RESET_PASSWORD";
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000; // 1 jam

export function hashToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

/**
 * Membuat token reset password sekali pakai (1 jam).
 * Database hanya menyimpan SHA-256 hash; rawToken dikembalikan sekali untuk link reset.
 */
export async function createPasswordResetToken(
  userId: bigint,
  tx: Prisma.TransactionClient | typeof prisma = prisma,
  ttlMs: number = RESET_TOKEN_TTL_MS
): Promise<{ rawToken: string; expiresAt: Date }> {
  // Invalidasi token reset lama yang belum dipakai milik user ini
  await tx.authToken.updateMany({
    where: {
      userId,
      type: TOKEN_TYPE_RESET_PASSWORD,
      usedAt: null,
    },
    data: { usedAt: new Date() },
  });

  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + ttlMs);

  await tx.authToken.create({
    data: {
      userId,
      type: TOKEN_TYPE_RESET_PASSWORD,
      tokenHash,
      expiresAt,
    },
  });

  return { rawToken, expiresAt };
}

export type ResetTokenStatus = "valid" | "used" | "expired" | "invalid";

export async function inspectResetToken(rawToken: string): Promise<{
  status: ResetTokenStatus;
  userName?: string;
}> {
  if (!rawToken || rawToken.trim().length < 32) {
    return { status: "invalid" };
  }
  const tokenHash = hashToken(rawToken.trim());
  const token = await prisma.authToken.findUnique({
    where: { tokenHash },
    include: {
      user: { select: { id: true, name: true, isActive: true } },
    },
  });

  if (!token || token.type !== TOKEN_TYPE_RESET_PASSWORD || !token.user.isActive) {
    return { status: "invalid" };
  }
  if (token.usedAt !== null) {
    return { status: "used" };
  }
  if (token.expiresAt.getTime() < Date.now()) {
    return { status: "expired" };
  }
  return { status: "valid", userName: token.user.name };
}

export async function findValidResetToken(rawToken: string) {
  const tokenHash = hashToken(rawToken);
  const token = await prisma.authToken.findUnique({
    where: { tokenHash },
    include: {
      user: { select: { id: true, name: true, email: true, isActive: true } },
    },
  });

  if (!token) return null;
  if (token.type !== TOKEN_TYPE_RESET_PASSWORD) return null;
  if (token.usedAt !== null) return null;
  if (token.expiresAt.getTime() < Date.now()) return null;
  if (!token.user.isActive) return null;

  return token;
}

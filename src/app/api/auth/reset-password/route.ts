import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { findValidResetToken } from "@/lib/tokens";
import { recordAuditLog } from "@/lib/audit";
import { isStrongPassword } from "@/lib/input-format";

const resetSchema = z.object({
  token: z.string().trim().min(32, "Token reset tidak valid"),
  password: z
    .string()
    .min(8, "Kata sandi baru minimal 8 karakter")
    .max(100, "Kata sandi maksimal 100 karakter")
    .refine(
      isStrongPassword,
      "Kata sandi wajib mengandung huruf besar, huruf kecil, angka, dan simbol."
    ),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = resetSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Input tidak valid." },
        { status: 400 }
      );
    }

    const tokenRecord = await findValidResetToken(parsed.data.token);
    if (!tokenRecord) {
      return NextResponse.json(
        {
          error:
            "Tautan reset tidak valid atau sudah kedaluwarsa. Minta tautan baru.",
        },
        { status: 400 }
      );
    }

    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: tokenRecord.userId },
        data: { passwordHash },
      });

      await tx.authToken.update({
        where: { id: tokenRecord.id },
        data: { usedAt: new Date() },
      });

      await recordAuditLog(
        {
          userId: tokenRecord.userId,
          action: "PASSWORD_RESET",
          entity: "users",
          entityId: tokenRecord.userId,
          ipAddress,
        },
        tx
      );
    });

    return NextResponse.json({
      message: "Kata sandi berhasil diperbarui. Silakan masuk dengan kata sandi baru.",
    });
  } catch (err) {
    console.error("Reset password error:", err);
    return NextResponse.json(
      { error: "Gagal memperbarui kata sandi." },
      { status: 500 }
    );
  }
}

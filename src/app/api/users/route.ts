import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";
import { createPasswordResetToken } from "@/lib/tokens";
import {
  getPublicAppUrl,
  sendBrevoEmail,
  wrapEmailLayout,
} from "@/lib/email";

const createUserSchema = z.object({
  name: z.string().trim().min(2, "Nama wajib diisi").max(120),
  email: z.string().trim().email("Format email tidak valid").max(160),
  roleCodes: z
    .array(z.enum(["admin", "hr", "finance", "marketing", "manajer", "karyawan"]))
    .length(1, "Pilih tepat 1 role akses untuk pengguna"),
});

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!session.roles.includes("admin")) {
    return NextResponse.json(
      { error: "Hanya administrator yang dapat menambah pengguna." },
      { status: 403 }
    );
  }

  try {
    await assertWritableLicense();
    const body = await req.json();
    const parsed = createUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data pengguna tidak valid." },
        { status: 400 }
      );
    }

    const email = parsed.data.email.toLowerCase();
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return NextResponse.json(
        { error: `Email "${email}" sudah terdaftar.` },
        { status: 409 }
      );
    }

    const roles = await prisma.role.findMany({
      where: { code: { in: parsed.data.roleCodes } },
    });
    if (roles.length === 0) {
      return NextResponse.json({ error: "Role tidak ditemukan." }, { status: 400 });
    }

    // Password acak sementara — pengguna wajib mengatur kata sandi sendiri lewat tautan aktivasi 24 jam
    const passwordHash = await bcrypt.hash(
      crypto.randomBytes(24).toString("hex"),
      12
    );
    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;

    const { user: created, activationToken } = await prisma.$transaction(
      async (tx) => {
        const user = await tx.user.create({
          data: {
            name: parsed.data.name,
            email,
            passwordHash,
            isActive: true,
            userRoles: {
              create: roles.map((r) => ({ roleId: r.id })),
            },
          },
        });

        const tokenObj = await createPasswordResetToken(
          user.id,
          tx,
          24 * 60 * 60 * 1000
        );

        await recordAuditLog(
          {
            userId: session.id,
            action: "CREATE",
            entity: "users",
            entityId: user.id,
            after: {
              name: user.name,
              email: user.email,
              roles: parsed.data.roleCodes,
            },
            ipAddress,
          },
          tx
        );

        return { user, activationToken: tokenObj.rawToken };
      }
    );

    const activationUrl = `${getPublicAppUrl(req.nextUrl.origin)}/reset-password?token=${activationToken}`;
    const rolesLabel = parsed.data.roleCodes.map((r) => r.toUpperCase()).join(", ");

    const mailRes = await sendBrevoEmail({
      toEmail: created.email,
      toName: created.name,
      subject: "Undangan Aktivasi Akun — HRIS & Payroll",
      htmlContent: wrapEmailLayout(
        "Aktivasi Akun Pengguna Baru",
        `
          <p>Halo <strong>${created.name}</strong>,</p>
          <p>Administrator telah membuatkan akun untuk Anda di sistem <strong>HRIS &amp; Payroll</strong>:</p>
          <ul style="padding-left: 18px; color: #3f3f46;">
            <li><strong>Email Login:</strong> ${created.email}</li>
            <li><strong>Role Akses:</strong> ${rolesLabel}</li>
          </ul>
          <p>Silakan klik tombol di bawah ini untuk membuat kata sandi dan mengaktifkan akun Anda (tautan berlaku <strong>24 jam</strong>):</p>
          <p style="margin: 22px 0;">
            <a href="${activationUrl}" style="display:inline-block;background:#18181b;color:#ffffff;text-decoration:none;padding:11px 20px;border-radius:8px;font-weight:600;font-size:13px;">Aktifkan Akun &amp; Buat Password</a>
          </p>
        `
      ),
    });

    return NextResponse.json(
      {
        data: {
          id: created.id.toString(),
          name: created.name,
          email: created.email,
          activationUrl,
          emailSent: mailRes.sent,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal membuat pengguna.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

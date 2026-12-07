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

const createExecutiveSchema = z.object({
  name: z.string().trim().min(2, "Nama lengkap wajib diisi").max(120),
  email: z.string().trim().email("Format email tidak valid").max(160),
  roleCode: z.enum(["owner", "admin"], {
    message: "Role di menu Pengaturan khusus Owner atau Administrator",
  }),
});

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!session.roles.includes("admin")) {
    return NextResponse.json(
      { error: "Hanya Administrator yang dapat menambah akun Owner atau Administrator." },
      { status: 403 }
    );
  }

  try {
    await assertWritableLicense();
    const body = await req.json();
    const parsed = createExecutiveSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data tidak valid." },
        { status: 400 }
      );
    }

    const email = parsed.data.email.toLowerCase();
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return NextResponse.json(
        { error: `Email "${email}" sudah terdaftar pada akun lain.` },
        { status: 409 }
      );
    }

    const role = await prisma.role.findUnique({
      where: { code: parsed.data.roleCode },
    });
    if (!role) {
      return NextResponse.json(
        { error: `Role "${parsed.data.roleCode}" belum tersedia di database.` },
        { status: 400 }
      );
    }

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
              create: [{ roleId: role.id }],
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
              roles: [parsed.data.roleCode],
            },
            ipAddress,
          },
          tx
        );

        return { user, activationToken: tokenObj.rawToken };
      }
    );

    const activationUrl = `${getPublicAppUrl(req.nextUrl.origin)}/reset-password?token=${activationToken}`;
    const roleLabel =
      parsed.data.roleCode === "owner"
        ? "OWNER (Pemantauan & Laporan Bulanan)"
        : "ADMINISTRATOR";

    const mailRes = await sendBrevoEmail({
      toEmail: created.email,
      toName: created.name,
      subject: `Undangan Akun ${parsed.data.roleCode === "owner" ? "Owner" : "Administrator"} — HRIS & Payroll`,
      htmlContent: wrapEmailLayout(
        `Aktivasi Akun ${parsed.data.roleCode === "owner" ? "Owner" : "Administrator"}`,
        `
          <p>Halo <strong>${created.name}</strong>,</p>
          <p>Akun Anda di sistem <strong>HRIS &amp; Payroll</strong> telah dibuat:</p>
          <ul style="padding-left: 18px; color: #3f3f46;">
            <li><strong>Email Login:</strong> ${created.email}</li>
            <li><strong>Role Akses:</strong> ${roleLabel}</li>
          </ul>
          <p>Klik tombol di bawah ini untuk membuat kata sandi dan mengaktifkan akun Anda (berlaku <strong>24 jam</strong>):</p>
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
      err instanceof Error ? err.message : "Gagal membuat akun.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

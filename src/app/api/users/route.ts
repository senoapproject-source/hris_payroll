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

const activateEmployeeAccountSchema = z.object({
  employeeId: z.string().min(1, "Pilih karyawan terlebih dahulu"),
  email: z.string().trim().email("Format email tidak valid").max(160).optional(),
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
      { error: "Hanya administrator yang dapat mengaktifkan akun pengguna." },
      { status: 403 }
    );
  }

  try {
    await assertWritableLicense();
    const body = await req.json();
    const parsed = activateEmployeeAccountSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data aktivasi tidak valid." },
        { status: 400 }
      );
    }

    let employeeId: bigint;
    try {
      employeeId = BigInt(parsed.data.employeeId);
    } catch {
      return NextResponse.json({ error: "ID karyawan tidak valid." }, { status: 400 });
    }

    const emp = await prisma.employee.findFirst({
      where: { id: employeeId, deletedAt: null },
      include: { user: { select: { id: true } } },
    });
    if (!emp) {
      return NextResponse.json({ error: "Karyawan tidak ditemukan." }, { status: 404 });
    }
    if (emp.user) {
      return NextResponse.json(
        { error: `Karyawan "${emp.fullName}" sudah memiliki akun login.` },
        { status: 409 }
      );
    }

    const targetEmail = (parsed.data.email || emp.email || "").trim().toLowerCase();
    if (!targetEmail) {
      return NextResponse.json(
        { error: "Email wajib diisi agar tautan aktivasi dapat dikirim." },
        { status: 400 }
      );
    }

    const existingUser = await prisma.user.findUnique({
      where: { email: targetEmail },
    });
    if (existingUser) {
      return NextResponse.json(
        { error: `Email "${targetEmail}" sudah digunakan oleh akun lain.` },
        { status: 409 }
      );
    }

    const roleCode = parsed.data.roleCodes[0];
    const role = await prisma.role.findUnique({ where: { code: roleCode } });
    if (!role) {
      return NextResponse.json({ error: "Role tidak ditemukan." }, { status: 400 });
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
        // Sinkronkan email di profil karyawan jika sebelumnya kosong
        if (!emp.email || emp.email.toLowerCase() !== targetEmail) {
          await tx.employee.update({
            where: { id: emp.id },
            data: { email: targetEmail },
          });
        }

        const user = await tx.user.create({
          data: {
            employeeId: emp.id,
            name: emp.fullName,
            email: targetEmail,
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
              employeeId: emp.id.toString(),
              nik: emp.nik,
              roles: [roleCode],
            },
            ipAddress,
          },
          tx
        );

        return { user, activationToken: tokenObj.rawToken };
      }
    );

    const activationUrl = `${getPublicAppUrl(req.nextUrl.origin)}/reset-password?token=${activationToken}`;

    const mailRes = await sendBrevoEmail({
      toEmail: created.email,
      toName: created.name,
      subject: `Aktivasi Akun HRIS & Payroll (${emp.nik})`,
      htmlContent: wrapEmailLayout(
        "Undangan Aktivasi Akun",
        `
          <p>Halo <strong>${created.name}</strong>,</p>
          <p>Administrator telah mengaktifkan akun login Anda di sistem <strong>HRIS &amp; Payroll</strong>:</p>
          <ul style="padding-left: 18px; color: #3f3f46;">
            <li><strong>NIK:</strong> ${emp.nik}</li>
            <li><strong>Email Login:</strong> ${created.email}</li>
            <li><strong>Role Akses:</strong> ${roleCode.toUpperCase()}</li>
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
          nik: emp.nik,
          activationUrl,
          emailSent: mailRes.sent,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal mengaktifkan akun karyawan.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

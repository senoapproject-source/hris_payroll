import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";
import { isStrongPassword } from "@/lib/input-format";

const createUserSchema = z.object({
  name: z.string().trim().min(2, "Nama wajib diisi").max(120),
  email: z.string().trim().email("Format email tidak valid").max(160),
  password: z
    .string()
    .min(8, "Kata sandi minimal 8 karakter")
    .max(100)
    .refine(
      isStrongPassword,
      "Kata sandi wajib mengandung huruf besar, huruf kecil, angka, dan simbol."
    ),
  roleCodes: z
    .array(z.enum(["admin", "hr", "finance", "marketing", "manajer", "karyawan"]))
    .min(1, "Pilih minimal 1 role"),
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

    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;

    const created = await prisma.$transaction(async (tx) => {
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

      return user;
    });

    return NextResponse.json(
      {
        data: {
          id: created.id.toString(),
          name: created.name,
          email: created.email,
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

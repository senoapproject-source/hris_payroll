import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession, hasAnyRole } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";
import { encryptSensitive } from "@/lib/crypto";
import { generateNextNik } from "@/lib/nik";
import { assertInitialSetupCompleted, generateNextNumber } from "@/lib/numbering";
import { getCompanyProfile } from "@/lib/company";
import { ensureInternalHoPlacement, isHoRole } from "@/lib/ho-placement";
import { createPasswordResetToken } from "@/lib/tokens";
import {
  getPublicAppUrl,
  sendBrevoEmail,
  wrapEmailLayout,
} from "@/lib/email";
import {
  isValidBankAccount,
  isValidBpjsKes,
  isValidBpjsTk,
  isValidKtp,
  isValidNpwp,
  isValidOfficePhone,
} from "@/lib/input-format";
import { INITIAL_COMPENSATION_REASON } from "@/lib/payroll-verification";
import { isManagerOnlyScope } from "@/lib/rbac";

const PTKP_OPTIONS = [
  "TK0",
  "TK1",
  "TK2",
  "TK3",
  "K0",
  "K1",
  "K2",
  "K3",
  "K/I/0",
  "K/I/1",
  "K/I/2",
  "K/I/3",
] as const;

const createEmployeeSchema = z.object({
  nik: z
    .string()
    .trim()
    .min(2, "NIK karyawan minimal 2 karakter")
    .max(20, "NIK karyawan maksimal 20 karakter")
    .optional()
    .or(z.literal("")),
  fullName: z.string().trim().min(2, "Nama lengkap wajib diisi").max(160),
  ktpNumber: z
    .string()
    .trim()
    .refine(isValidKtp, "Nomor KTP harus tepat 16 digit angka"),
  npwp: z
    .string()
    .trim()
    .optional()
    .nullable()
    .refine(
      (v) => !v || isValidNpwp(v),
      "NPWP harus 15 atau 16 digit"
    ),
  birthDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal lahir YYYY-MM-DD")
    .optional()
    .or(z.literal(""))
    .nullable(),
  birthPlace: z.string().trim().max(100).optional().nullable(),
  address: z.string().trim().optional().nullable(),
  phone: z
    .string()
    .trim()
    .optional()
    .nullable()
    .refine(
      (v) => !v || isValidOfficePhone(v),
      "Nomor telepon/WA harus 7-15 digit angka"
    ),
  email: z
    .string()
    .trim()
    .email("Format email tidak valid")
    .max(160)
    .optional()
    .or(z.literal(""))
    .nullable(),
  bankName: z.string().trim().max(80).optional().nullable(),
  bankAccountNo: z
    .string()
    .trim()
    .optional()
    .nullable()
    .refine(
      (v) => !v || isValidBankAccount(v),
      "Nomor rekening harus 8-20 digit angka"
    ),
  ptkpStatus: z.enum(PTKP_OPTIONS).default("TK0"),
  bpjsKesNo: z
    .string()
    .trim()
    .optional()
    .nullable()
    .refine(
      (v) => !v || isValidBpjsKes(v),
      "No. BPJS Kesehatan harus tepat 13 digit angka"
    ),
  bpjsTkNo: z
    .string()
    .trim()
    .optional()
    .nullable()
    .refine(
      (v) => !v || isValidBpjsTk(v),
      "No. BPJS Ketenagakerjaan harus 11 atau 16 digit angka"
    ),
  hireDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal masuk wajib format YYYY-MM-DD"),
  baseSalary: z.union([z.string(), z.number()]).optional().nullable(),
  allowancePosition: z.union([z.string(), z.number()]).optional().nullable(),
  allowanceTransport: z.union([z.string(), z.number()]).optional().nullable(),
  allowanceMeal: z.union([z.string(), z.number()]).optional().nullable(),
  status: z.enum(["aktif", "nonaktif", "resign"]).default("aktif"),
  createLoginAccount: z.boolean().default(false),
  accountRole: z
    .enum(["karyawan", "hr", "finance", "marketing", "manajer"])
    .default("karyawan"),
  initialContract: z
    .object({
      contractType: z.enum(["PKWT", "PKWTT"]),
      startDate: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal mulai kontrak YYYY-MM-DD"),
      endDate: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal berakhir kontrak YYYY-MM-DD")
        .optional()
        .or(z.literal(""))
        .nullable(),
    })
    .refine((c) => !(c.contractType === "PKWT" && !c.endDate), {
      message: "Tanggal berakhir wajib diisi untuk kontrak PKWT.",
      path: ["endDate"],
    })
    .refine((c) => !(c.endDate && c.endDate < c.startDate), {
      message: "Tanggal berakhir kontrak harus sama atau setelah tanggal mulai.",
      path: ["endDate"],
    })
    .optional()
    .nullable(),
});

function parseOptionalRupiah(val: string | number | null | undefined): bigint | null {
  if (val === null || val === undefined) return null;
  const cleaned = String(val).replace(/[^\d]/g, "").trim();
  if (!cleaned) return null;
  return BigInt(cleaned);
}

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAnyRole(session, ["admin", "owner", "hr", "finance", "manajer"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim();
  const status = searchParams.get("status")?.trim();
  const payrollCheckStatus = searchParams.get("payrollCheckStatus")?.trim();
  const managerScoped = isManagerOnlyScope(session.roles);

  const employees = await prisma.employee.findMany({
    where: {
      deletedAt: null,
      ...(managerScoped ? { managerId: session.employeeId ?? -1n } : {}),
      ...(status && status !== "all" ? { status } : {}),
      ...(payrollCheckStatus && payrollCheckStatus !== "all"
        ? { payrollCheckStatus }
        : {}),
      ...(q
        ? {
            OR: [
              { nik: { contains: q, mode: "insensitive" } },
              { fullName: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    orderBy: { fullName: "asc" },
    include: {
      placements: {
        where: { status: "aktif" },
        orderBy: { startDate: "desc" },
        take: 1,
        include: { client: { select: { id: true, code: true, name: true } } },
      },
      employmentContracts: {
        orderBy: { startDate: "desc" },
        take: 1,
      },
    },
  });

  return NextResponse.json({
    data: employees.map((e) => {
      const activePlacement = e.placements[0] || null;
      const latestContract = e.employmentContracts[0] || null;
      return {
        id: e.id.toString(),
        nik: e.nik,
        fullName: e.fullName,
        phone: e.phone,
        email: e.email,
        bankName: e.bankName,
        ptkpStatus: e.ptkpStatus,
        hasBpjsKes: Boolean(e.bpjsKesNo),
        hasBpjsTk: Boolean(e.bpjsTkNo),
        hireDate: e.hireDate.toISOString(),
        status: e.status,
        payrollCheckStatus: e.payrollCheckStatus,
        payrollCheckNote: e.payrollCheckNote,
        payrollCheckedAt: e.payrollCheckedAt?.toISOString() || null,
        activePlacement: activePlacement
          ? {
              id: activePlacement.id.toString(),
              clientId: activePlacement.client.id.toString(),
              clientCode: activePlacement.client.code,
              clientName: activePlacement.client.name,
              location: activePlacement.location,
              position: activePlacement.position,
              startDate: activePlacement.startDate.toISOString(),
            }
          : null,
        latestContract: latestContract
          ? {
              id: latestContract.id.toString(),
              contractNo: latestContract.contractNo,
              contractType: latestContract.contractType,
              startDate: latestContract.startDate.toISOString(),
              endDate: latestContract.endDate?.toISOString() || null,
            }
          : null,
      };
    }),
  });
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAnyRole(session, ["admin", "hr"])) {
    return NextResponse.json(
      { error: "Anda tidak memiliki izin menambah karyawan." },
      { status: 403 }
    );
  }

  try {
    await assertWritableLicense();
    await assertInitialSetupCompleted();
    const body = await req.json();
    const parsed = createEmployeeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data karyawan tidak valid." },
        { status: 400 }
      );
    }

    const manualNik = parsed.data.nik?.trim() || null;
    if (manualNik) {
      const existing = await prisma.employee.findUnique({
        where: { nik: manualNik },
      });
      if (existing) {
        return NextResponse.json(
          { error: `NIK "${manualNik}" sudah terdaftar.` },
          { status: 409 }
        );
      }
    }

    const normalizedEmail = parsed.data.email
      ? parsed.data.email.trim().toLowerCase()
      : null;

    const shouldCreateLogin = Boolean(
      parsed.data.createLoginAccount && normalizedEmail
    );

    if (normalizedEmail) {
      const [companyProfile, existingEmpEmail, existingUser] = await Promise.all([
        getCompanyProfile(),
        prisma.employee.findFirst({
          where: {
            deletedAt: null,
            email: { equals: normalizedEmail, mode: "insensitive" },
          },
          select: { id: true, fullName: true },
        }),
        prisma.user.findUnique({
          where: { email: normalizedEmail },
          select: { id: true },
        }),
      ]);
      if (
        companyProfile.email &&
        normalizedEmail === companyProfile.email.trim().toLowerCase()
      ) {
        return NextResponse.json(
          {
            error: `Email "${normalizedEmail}" adalah email resmi perusahaan dan tidak boleh digunakan untuk data karyawan.`,
          },
          { status: 409 }
        );
      }
      if (existingEmpEmail) {
        return NextResponse.json(
          {
            error: `Email "${normalizedEmail}" sudah digunakan oleh karyawan lain (${existingEmpEmail.fullName}).`,
          },
          { status: 409 }
        );
      }
      if (existingUser) {
        return NextResponse.json(
          {
            error: `Email "${normalizedEmail}" sudah digunakan oleh akun login lain.`,
          },
          { status: 409 }
        );
      }
    }

    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;

    const hireDate = new Date(`${parsed.data.hireDate}T00:00:00.000Z`);
    const randomPasswordHash = shouldCreateLogin
      ? await bcrypt.hash(crypto.randomBytes(24).toString("hex"), 12)
      : null;

    const result = await prisma.$transaction(async (tx) => {
      const finalNik =
        manualNik || (await generateNextNik(tx, hireDate, session.id));

      const parsedBaseSalary = parseOptionalRupiah(parsed.data.baseSalary);
      const parsedAllowancePos = parseOptionalRupiah(parsed.data.allowancePosition);
      const parsedAllowanceTr = parseOptionalRupiah(parsed.data.allowanceTransport);
      const parsedAllowanceMeal = parseOptionalRupiah(parsed.data.allowanceMeal);
      const now = new Date();

      const emp = await tx.employee.create({
        data: {
          nik: finalNik,
          fullName: parsed.data.fullName,
          ktpNumber: encryptSensitive(parsed.data.ktpNumber),
          npwp: parsed.data.npwp ? encryptSensitive(parsed.data.npwp) : null,
          birthDate: parsed.data.birthDate
            ? new Date(`${parsed.data.birthDate}T00:00:00.000Z`)
            : null,
          birthPlace: parsed.data.birthPlace || null,
          address: parsed.data.address || null,
          phone: parsed.data.phone || null,
          email: normalizedEmail,
          bankName: parsed.data.bankName || null,
          bankAccountNo: parsed.data.bankAccountNo
            ? encryptSensitive(parsed.data.bankAccountNo)
            : null,
          ptkpStatus: parsed.data.ptkpStatus,
          bpjsKesNo: parsed.data.bpjsKesNo
            ? encryptSensitive(parsed.data.bpjsKesNo)
            : null,
          bpjsTkNo: parsed.data.bpjsTkNo
            ? encryptSensitive(parsed.data.bpjsTkNo)
            : null,
          baseSalary: parsedBaseSalary,
          allowancePosition: parsedAllowancePos,
          allowanceTransport: parsedAllowanceTr,
          allowanceMeal: parsedAllowanceMeal,
          hireDate,
          status: parsed.data.status,
          payrollCheckStatus: "pending",
          payrollChangedBy: session.id,
          payrollChangedAt: now,
        },
      });

      // Fase 13.2: Catat gaji awal sebagai kompensasi pending agar ikut disetujui saat Finance klik "Data Benar"
      if (parsedBaseSalary !== null && parsedBaseSalary > 0n) {
        await tx.employeeCompensation.create({
          data: {
            employeeId: emp.id,
            effectiveFrom: hireDate,
            baseSalary: parsedBaseSalary,
            allowancePosition: parsedAllowancePos ?? 0n,
            allowanceTransport: parsedAllowanceTr ?? 0n,
            allowanceMeal: parsedAllowanceMeal ?? 0n,
            allowanceOther: 0n,
            reason: INITIAL_COMPENSATION_REASON,
            status: "pending",
            createdBy: session.id,
          },
        });
      }

      await recordAuditLog(
        {
          userId: session.id,
          action: "CREATE",
          entity: "employees",
          entityId: emp.id,
          after: emp,
          ipAddress,
        },
        tx
      );

      let activationToken: string | null = null;
      if (normalizedEmail && randomPasswordHash) {
        const targetRole = await tx.role.findUnique({
          where: { code: parsed.data.accountRole },
        });
        if (targetRole) {
          const createdUser = await tx.user.create({
            data: {
              employeeId: emp.id,
              name: emp.fullName,
              email: normalizedEmail,
              passwordHash: randomPasswordHash,
              isActive: emp.status === "aktif",
              userRoles: {
                create: { roleId: targetRole.id },
              },
            },
          });

          const tokenRes = await createPasswordResetToken(
            createdUser.id,
            tx,
            24 * 60 * 60 * 1000 // 24 jam untuk aktivasi akun baru
          );
          activationToken = tokenRes.rawToken;

          await recordAuditLog(
            {
              userId: session.id,
              action: "CREATE",
              entity: "users",
              entityId: createdUser.id,
              after: {
                email: createdUser.email,
                employeeId: emp.id.toString(),
                role: parsed.data.accountRole,
              },
              ipAddress,
            },
            tx
          );

          // Otomatis tempatkan staf internal (HR, Finance, Marketing, Manajer) di Head Office (HO)
          if (isHoRole(parsed.data.accountRole)) {
            await ensureInternalHoPlacement(tx, {
              employeeId: emp.id,
              roleCode: parsed.data.accountRole,
              startDate: hireDate,
            });
          }
        }
      }

      if (parsed.data.initialContract) {
        const ic = parsed.data.initialContract;
        const cStart = new Date(`${ic.startDate}T00:00:00.000Z`);
        const contractNo = await generateNextNumber(
          tx,
          "employee_contract_format",
          cStart,
          session.id
        );
        const ct = await tx.employmentContract.create({
          data: {
            employeeId: emp.id,
            contractNo,
            contractType: ic.contractType,
            startDate: cStart,
            endDate:
              ic.contractType === "PKWTT" || !ic.endDate
                ? null
                : new Date(`${ic.endDate}T00:00:00.000Z`),
          },
        });
        await recordAuditLog(
          {
            userId: session.id,
            action: "CREATE",
            entity: "employment_contracts",
            entityId: ct.id,
            after: ct,
            ipAddress,
          },
          tx
        );
      }

      return { emp, activationToken };
    });

    const activationUrl = result.activationToken
      ? `${getPublicAppUrl(req.nextUrl.origin)}/reset-password?token=${result.activationToken}`
      : null;

    let emailSent = false;
    if (activationUrl && normalizedEmail) {
      const mailRes = await sendBrevoEmail({
        toEmail: normalizedEmail,
        toName: result.emp.fullName,
        subject: `Aktivasi Akun HRIS & Payroll (${result.emp.nik})`,
        htmlContent: wrapEmailLayout(
          "Selamat Datang — Aktivasi Akun Anda",
          `
            <p>Halo <strong>${result.emp.fullName}</strong>,</p>
            <p>Akun Anda di sistem <strong>HRIS &amp; Payroll</strong> telah dibuat dengan detail berikut:</p>
            <ul style="padding-left: 18px; color: #3f3f46;">
              <li><strong>NIK:</strong> ${result.emp.nik}</li>
              <li><strong>Email Login:</strong> ${normalizedEmail}</li>
              <li><strong>Role Akses:</strong> ${parsed.data.accountRole.toUpperCase()}</li>
            </ul>
            <p>Silakan klik tombol di bawah ini untuk membuat kata sandi dan mengaktifkan akun Anda (berlaku <strong>24 jam</strong>):</p>
            <p style="margin: 22px 0;">
              <a href="${activationUrl}" style="display:inline-block;background:#18181b;color:#ffffff;text-decoration:none;padding:11px 20px;border-radius:8px;font-weight:600;font-size:13px;">Aktifkan Akun &amp; Buat Password</a>
            </p>
          `
        ),
      });
      emailSent = mailRes.sent;
      if (!emailSent && process.env.NODE_ENV !== "production") {
        console.info(
          `[HRIS Akun Baru - DEV] Email: ${normalizedEmail} | Role: ${parsed.data.accountRole} | Aktivasi (24j): ${activationUrl}`
        );
      }
    }

    return NextResponse.json(
      {
        data: {
          id: result.emp.id.toString(),
          nik: result.emp.nik,
          fullName: result.emp.fullName,
          status: result.emp.status,
          email: normalizedEmail,
          accountRole: shouldCreateLogin ? parsed.data.accountRole : null,
          activationUrl,
          emailSent,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal menyimpan data karyawan.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

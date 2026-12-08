import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession, hasAnyRole } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";
import { decryptSensitive, encryptSensitive, maskSensitive } from "@/lib/crypto";
import { getCompanyProfile } from "@/lib/company";
import {
  isValidBankAccount,
  isValidBpjsKes,
  isValidBpjsTk,
  isValidKtp,
  isValidNpwp,
  isValidOfficePhone,
} from "@/lib/input-format";

const updateEmployeeSchema = z.object({
  fullName: z.string().trim().min(2).max(160).optional(),
  ktpNumber: z
    .string()
    .trim()
    .optional()
    .or(z.literal(""))
    .refine((v) => !v || isValidKtp(v), "Nomor KTP harus tepat 16 digit angka"),
  npwp: z
    .string()
    .trim()
    .optional()
    .nullable()
    .refine((v) => !v || isValidNpwp(v), "NPWP harus 15 atau 16 digit"),
  birthDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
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
  ptkpStatus: z.string().trim().max(10).optional(),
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
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  baseSalary: z.union([z.string(), z.number()]).optional().nullable(),
  allowancePosition: z.union([z.string(), z.number()]).optional().nullable(),
  allowanceTransport: z.union([z.string(), z.number()]).optional().nullable(),
  allowanceMeal: z.union([z.string(), z.number()]).optional().nullable(),
  managerId: z.string().optional().nullable(),
  department: z.string().trim().max(80).optional().nullable(),
  emergencyContactName: z.string().trim().max(120).optional().nullable(),
  emergencyContactPhone: z.string().trim().max(30).optional().nullable(),
  status: z.enum(["aktif", "nonaktif", "resign"]).optional(),
});

function parseOptionalRupiah(val: string | number | null | undefined): bigint | null {
  if (val === null || val === undefined) return null;
  const cleaned = String(val).replace(/[^\d]/g, "").trim();
  if (!cleaned) return null;
  return BigInt(cleaned);
}

function parseId(raw: string): bigint | null {
  try {
    return BigInt(raw);
  } catch {
    return null;
  }
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: rawId } = await context.params;
  const id = parseId(rawId);
  if (!id) {
    return NextResponse.json({ error: "ID karyawan tidak valid." }, { status: 400 });
  }

  const emp = await prisma.employee.findFirst({
    where: { id, deletedAt: null },
    include: {
      placements: {
        orderBy: { startDate: "desc" },
        include: {
          client: { select: { id: true, code: true, name: true } },
          contract: { select: { id: true, contractNo: true } },
        },
      },
      employmentContracts: { orderBy: { startDate: "desc" } },
      positionHistory: { orderBy: { effectiveDate: "desc" } },
    },
  });

  if (!emp) {
    return NextResponse.json({ error: "Karyawan tidak ditemukan." }, { status: 404 });
  }

  const canReveal = hasAnyRole(session, ["admin", "hr"]);
  const ktpPlain = decryptSensitive(emp.ktpNumber);
  const npwpPlain = emp.npwp ? decryptSensitive(emp.npwp) : null;
  const bankPlain = emp.bankAccountNo ? decryptSensitive(emp.bankAccountNo) : null;
  const bpjsKesPlain = emp.bpjsKesNo ? decryptSensitive(emp.bpjsKesNo) : null;
  const bpjsTkPlain = emp.bpjsTkNo ? decryptSensitive(emp.bpjsTkNo) : null;

  return NextResponse.json({
    data: {
      id: emp.id.toString(),
      nik: emp.nik,
      fullName: emp.fullName,
      ktpMasked: maskSensitive(ktpPlain, 4),
      ktpNumber: canReveal ? ktpPlain : null,
      npwpMasked: npwpPlain ? maskSensitive(npwpPlain, 4) : null,
      npwp: canReveal ? npwpPlain : null,
      bankAccountMasked: bankPlain ? maskSensitive(bankPlain, 4) : null,
      bankAccountNo: canReveal ? bankPlain : null,
      bpjsKesMasked: bpjsKesPlain ? maskSensitive(bpjsKesPlain, 4) : null,
      bpjsKesNo: canReveal ? bpjsKesPlain : null,
      bpjsTkMasked: bpjsTkPlain ? maskSensitive(bpjsTkPlain, 4) : null,
      bpjsTkNo: canReveal ? bpjsTkPlain : null,
      birthDate: emp.birthDate?.toISOString() || null,
      birthPlace: emp.birthPlace,
      address: emp.address,
      phone: emp.phone,
      email: emp.email,
      bankName: emp.bankName,
      ptkpStatus: emp.ptkpStatus,
      baseSalary: emp.baseSalary !== null ? emp.baseSalary.toString() : null,
      allowancePosition:
        emp.allowancePosition !== null ? emp.allowancePosition.toString() : null,
      allowanceTransport:
        emp.allowanceTransport !== null ? emp.allowanceTransport.toString() : null,
      allowanceMeal:
        emp.allowanceMeal !== null ? emp.allowanceMeal.toString() : null,
      hireDate: emp.hireDate.toISOString(),
      resignDate: emp.resignDate?.toISOString() || null,
      resignReason: emp.resignReason || null,
      managerId: emp.managerId ? emp.managerId.toString() : null,
      department: emp.department || null,
      emergencyContactName: emp.emergencyContactName || null,
      emergencyContactPhone: emp.emergencyContactPhone || null,
      status: emp.status,
    },
  });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAnyRole(session, ["admin", "hr"])) {
    return NextResponse.json(
      { error: "Anda tidak memiliki izin mengubah karyawan." },
      { status: 403 }
    );
  }

  const { id: rawId } = await context.params;
  const id = parseId(rawId);
  if (!id) {
    return NextResponse.json({ error: "ID karyawan tidak valid." }, { status: 400 });
  }

  try {
    await assertWritableLicense();
    const body = await req.json();
    const parsed = updateEmployeeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data tidak valid." },
        { status: 400 }
      );
    }

    const before = await prisma.employee.findFirst({
      where: { id, deletedAt: null },
    });
    if (!before) {
      return NextResponse.json({ error: "Karyawan tidak ditemukan." }, { status: 404 });
    }

    const normalizedEmail =
      parsed.data.email !== undefined
        ? parsed.data.email?.trim().toLowerCase() || null
        : undefined;

    if (normalizedEmail) {
      const [companyProfile, dupEmp, dupUser] = await Promise.all([
        getCompanyProfile(),
        prisma.employee.findFirst({
          where: {
            deletedAt: null,
            id: { not: id },
            email: { equals: normalizedEmail, mode: "insensitive" },
          },
          select: { fullName: true },
        }),
        prisma.user.findFirst({
          where: {
            email: normalizedEmail,
            OR: [{ employeeId: null }, { employeeId: { not: id } }],
          },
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
      if (dupEmp) {
        return NextResponse.json(
          {
            error: `Email "${normalizedEmail}" sudah digunakan oleh karyawan lain (${dupEmp.fullName}).`,
          },
          { status: 409 }
        );
      }
      if (dupUser) {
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

    const updated = await prisma.$transaction(async (tx) => {
      const emp = await tx.employee.update({
        where: { id },
        data: {
          ...(parsed.data.fullName !== undefined
            ? { fullName: parsed.data.fullName }
            : {}),
          ...(parsed.data.ktpNumber && parsed.data.ktpNumber.length >= 16
            ? { ktpNumber: encryptSensitive(parsed.data.ktpNumber) }
            : {}),
          ...(parsed.data.npwp !== undefined
            ? {
                npwp: parsed.data.npwp
                  ? encryptSensitive(parsed.data.npwp)
                  : null,
              }
            : {}),
          ...(parsed.data.birthDate !== undefined
            ? {
                birthDate: parsed.data.birthDate
                  ? new Date(`${parsed.data.birthDate}T00:00:00.000Z`)
                  : null,
              }
            : {}),
          ...(parsed.data.birthPlace !== undefined
            ? { birthPlace: parsed.data.birthPlace || null }
            : {}),
          ...(parsed.data.address !== undefined
            ? { address: parsed.data.address || null }
            : {}),
          ...(parsed.data.phone !== undefined
            ? { phone: parsed.data.phone || null }
            : {}),
          ...(parsed.data.email !== undefined
            ? { email: parsed.data.email || null }
            : {}),
          ...(parsed.data.bankName !== undefined
            ? { bankName: parsed.data.bankName || null }
            : {}),
          ...(parsed.data.bankAccountNo !== undefined &&
          parsed.data.bankAccountNo !== ""
            ? {
                bankAccountNo: parsed.data.bankAccountNo
                  ? encryptSensitive(parsed.data.bankAccountNo)
                  : null,
              }
            : {}),
          ...(parsed.data.ptkpStatus !== undefined
            ? { ptkpStatus: parsed.data.ptkpStatus }
            : {}),
          ...(parsed.data.bpjsKesNo !== undefined &&
          parsed.data.bpjsKesNo !== ""
            ? {
                bpjsKesNo: parsed.data.bpjsKesNo
                  ? encryptSensitive(parsed.data.bpjsKesNo)
                  : null,
              }
            : {}),
          ...(parsed.data.bpjsTkNo !== undefined &&
          parsed.data.bpjsTkNo !== ""
            ? {
                bpjsTkNo: parsed.data.bpjsTkNo
                  ? encryptSensitive(parsed.data.bpjsTkNo)
                  : null,
              }
            : {}),
          ...(parsed.data.hireDate !== undefined
            ? { hireDate: new Date(`${parsed.data.hireDate}T00:00:00.000Z`) }
            : {}),
          ...(parsed.data.baseSalary !== undefined
            ? { baseSalary: parseOptionalRupiah(parsed.data.baseSalary) }
            : {}),
          ...(parsed.data.allowancePosition !== undefined
            ? {
                allowancePosition: parseOptionalRupiah(
                  parsed.data.allowancePosition
                ),
              }
            : {}),
          ...(parsed.data.allowanceTransport !== undefined
            ? {
                allowanceTransport: parseOptionalRupiah(
                  parsed.data.allowanceTransport
                ),
              }
            : {}),
          ...(parsed.data.allowanceMeal !== undefined
            ? { allowanceMeal: parseOptionalRupiah(parsed.data.allowanceMeal) }
            : {}),
          ...(parsed.data.managerId !== undefined
            ? {
                managerId:
                  parsed.data.managerId &&
                  /^\d+$/.test(parsed.data.managerId) &&
                  BigInt(parsed.data.managerId) !== id
                    ? BigInt(parsed.data.managerId)
                    : null,
              }
            : {}),
          ...(parsed.data.department !== undefined
            ? { department: parsed.data.department || null }
            : {}),
          ...(parsed.data.emergencyContactName !== undefined
            ? { emergencyContactName: parsed.data.emergencyContactName || null }
            : {}),
          ...(parsed.data.emergencyContactPhone !== undefined
            ? { emergencyContactPhone: parsed.data.emergencyContactPhone || null }
            : {}),
          ...(parsed.data.status !== undefined
            ? { status: parsed.data.status }
            : {}),
        },
      });

      // Sinkronisasi 2 arah ke akun login (users) jika karyawan punya akun tertaut
      const linkedUser = await tx.user.findUnique({
        where: { employeeId: id },
        select: { id: true },
      });
      if (linkedUser) {
        const userSyncData: Record<string, unknown> = {};
        if (parsed.data.fullName !== undefined) {
          userSyncData.name = parsed.data.fullName;
        }
        if (normalizedEmail) {
          userSyncData.email = normalizedEmail;
        }
        if (parsed.data.status !== undefined) {
          userSyncData.isActive = parsed.data.status === "aktif";
        }
        if (Object.keys(userSyncData).length > 0) {
          await tx.user.update({
            where: { id: linkedUser.id },
            data: userSyncData,
          });
        }
      }

      await recordAuditLog(
        {
          userId: session.id,
          action: "UPDATE",
          entity: "employees",
          entityId: emp.id,
          before,
          after: emp,
          ipAddress,
        },
        tx
      );

      return emp;
    });

    return NextResponse.json({
      data: {
        id: updated.id.toString(),
        nik: updated.nik,
        fullName: updated.fullName,
        status: updated.status,
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal memperbarui karyawan.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAnyRole(session, ["admin", "hr"])) {
    return NextResponse.json(
      { error: "Anda tidak memiliki izin menghapus karyawan." },
      { status: 403 }
    );
  }

  const { id: rawId } = await context.params;
  const id = parseId(rawId);
  if (!id) {
    return NextResponse.json({ error: "ID karyawan tidak valid." }, { status: 400 });
  }

  try {
    await assertWritableLicense();
    const before = await prisma.employee.findFirst({
      where: { id, deletedAt: null },
      include: {
        _count: { select: { placements: { where: { status: "aktif" } } } },
      },
    });
    if (!before) {
      return NextResponse.json({ error: "Karyawan tidak ditemukan." }, { status: 404 });
    }
    if (before._count.placements > 0) {
      return NextResponse.json(
        {
          error:
            "Karyawan masih memiliki penempatan aktif. Selesaikan penempatan terlebih dahulu.",
        },
        { status: 409 }
      );
    }

    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;

    await prisma.$transaction(async (tx) => {
      const deleted = await tx.employee.update({
        where: { id },
        data: { deletedAt: new Date(), status: "nonaktif" },
      });

      // Otomatis hapus atau nonaktifkan akun login yang tertaut ke karyawan ini
      const linkedUser = await tx.user.findUnique({
        where: { employeeId: id },
        include: {
          _count: {
            select: {
              calculatedRuns: true,
              payrollApprovals: true,
              bankBatches: true,
              createdInvoices: true,
              recordedPayments: true,
              recordedCashTxs: true,
            },
          },
        },
      });

      if (linkedUser && linkedUser.id !== session.id) {
        const hasRestrictedHistory =
          linkedUser._count.calculatedRuns +
            linkedUser._count.payrollApprovals +
            linkedUser._count.bankBatches +
            linkedUser._count.createdInvoices +
            linkedUser._count.recordedPayments +
            linkedUser._count.recordedCashTxs >
          0;

        if (!hasRestrictedHistory) {
          await tx.user.delete({ where: { id: linkedUser.id } });
        } else {
          await tx.authToken.deleteMany({ where: { userId: linkedUser.id } });
          await tx.user.update({
            where: { id: linkedUser.id },
            data: { isActive: false, employeeId: null },
          });
        }
      }

      await recordAuditLog(
        {
          userId: session.id,
          action: "DELETE",
          entity: "employees",
          entityId: id,
          before,
          after: deleted,
          ipAddress,
        },
        tx
      );
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal menghapus karyawan.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

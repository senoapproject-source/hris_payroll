import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";
import { encryptSensitive } from "@/lib/crypto";
import {
  isValidBankAccount,
  isValidBpjsKes,
  isValidBpjsTk,
  isValidNpwp,
  isValidOfficePhone,
} from "@/lib/input-format";

const portalProfileSchema = z.object({
  npwp: z
    .string()
    .trim()
    .optional()
    .nullable()
    .refine(
      (v) => !v || isValidNpwp(v),
      "NPWP harus 15 atau 16 digit angka (contoh: 01.234.567.8-901.000)"
    ),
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
  phone: z
    .string()
    .trim()
    .optional()
    .nullable()
    .refine(
      (v) => !v || isValidOfficePhone(v),
      "No. telepon/WA harus berupa angka (7-15 digit)"
    ),
  birthPlace: z.string().trim().max(100).optional().nullable(),
  birthDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal lahir YYYY-MM-DD")
    .optional()
    .or(z.literal(""))
    .nullable(),
  address: z.string().trim().max(500).optional().nullable(),
});

export async function PATCH(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!session.employeeId) {
    return NextResponse.json(
      { error: "Akun Anda belum tertaut ke data karyawan." },
      { status: 400 }
    );
  }

  try {
    await assertWritableLicense();
    const body = await req.json();
    const parsed = portalProfileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data tidak valid." },
        { status: 400 }
      );
    }

    const emp = await prisma.employee.findFirst({
      where: { id: session.employeeId, deletedAt: null },
    });
    if (!emp) {
      return NextResponse.json(
        { error: "Data karyawan tidak ditemukan." },
        { status: 404 }
      );
    }

    // Hanya izinkan mengisi field yang BELUM diisi oleh HRD
    const updateData: Record<string, unknown> = {};
    const changedFields: string[] = [];

    if (parsed.data.npwp && !emp.npwp) {
      updateData.npwp = encryptSensitive(parsed.data.npwp);
      changedFields.push("npwp");
    }
    if (parsed.data.bankName && !emp.bankName) {
      updateData.bankName = parsed.data.bankName;
      changedFields.push("bankName");
    }
    if (parsed.data.bankAccountNo && !emp.bankAccountNo) {
      updateData.bankAccountNo = encryptSensitive(parsed.data.bankAccountNo);
      changedFields.push("bankAccountNo");
    }
    if (parsed.data.bpjsKesNo && !emp.bpjsKesNo) {
      updateData.bpjsKesNo = encryptSensitive(parsed.data.bpjsKesNo);
      changedFields.push("bpjsKesNo");
    }
    if (parsed.data.bpjsTkNo && !emp.bpjsTkNo) {
      updateData.bpjsTkNo = encryptSensitive(parsed.data.bpjsTkNo);
      changedFields.push("bpjsTkNo");
    }
    if (parsed.data.phone && !emp.phone) {
      updateData.phone = parsed.data.phone;
      changedFields.push("phone");
    }
    if (parsed.data.birthPlace && !emp.birthPlace) {
      updateData.birthPlace = parsed.data.birthPlace;
      changedFields.push("birthPlace");
    }
    if (parsed.data.birthDate && !emp.birthDate) {
      updateData.birthDate = new Date(`${parsed.data.birthDate}T00:00:00.000Z`);
      changedFields.push("birthDate");
    }
    if (parsed.data.address && !emp.address) {
      updateData.address = parsed.data.address;
      changedFields.push("address");
    }

    if (changedFields.length === 0) {
      return NextResponse.json(
        {
          error:
            "Tidak ada data kosong yang diisi. Data yang sudah terisi oleh HRD tidak dapat diubah sendiri.",
        },
        { status: 400 }
      );
    }

    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;

    await prisma.$transaction(async (tx) => {
      await tx.employee.update({
        where: { id: emp.id },
        data: updateData,
      });

      await recordAuditLog(
        {
          userId: session.id,
          action: "UPDATE",
          entity: "employees",
          entityId: emp.id,
          after: { selfCompletedFields: changedFields },
          ipAddress,
        },
        tx
      );
    });

    return NextResponse.json({
      message: "Data pribadi berhasil dilengkapi.",
      updatedFields: changedFields,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal menyimpan data.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

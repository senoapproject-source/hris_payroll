import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession, hasAnyRole } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { encryptSensitive } from "@/lib/crypto";
import { recordAuditLog } from "@/lib/audit";
import { generateNextNik } from "@/lib/nik";
import { assertInitialSetupCompleted, generateNextNumber } from "@/lib/numbering";
import { getCompanyProfile } from "@/lib/company";
import {
  isValidBankAccount,
  isValidBpjsKes,
  isValidBpjsTk,
  isValidKtp,
  isValidNpwp,
  isValidOfficePhone,
} from "@/lib/input-format";
import { INITIAL_COMPENSATION_REASON } from "@/lib/payroll-verification";

const VALID_PTKP = new Set([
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
]);

const rowSchema = z
  .object({
    nik: z.string().trim().max(20).optional().or(z.literal("")),
    full_name: z.string().trim().min(2, "Nama lengkap wajib diisi").max(160),
    ktp_number: z
      .string()
      .trim()
      .refine(isValidKtp, "No. KTP harus tepat 16 digit angka"),
    npwp: z
      .string()
      .trim()
      .optional()
      .refine((v) => !v || isValidNpwp(v), "NPWP harus 15 atau 16 digit"),
    ptkp_status: z
      .string()
      .trim()
      .toUpperCase()
      .refine((v) => VALID_PTKP.has(v), "PTKP tidak valid (contoh: TK0, K1)"),
    hire_date: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "hire_date harus format YYYY-MM-DD"),
    phone: z
      .string()
      .trim()
      .optional()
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
      .or(z.literal("")),
    bank_name: z.string().trim().max(80).optional(),
    bank_account_no: z
      .string()
      .trim()
      .optional()
      .refine(
        (v) => !v || isValidBankAccount(v),
        "Nomor rekening harus 8-20 digit angka"
      ),
    bpjs_kes_no: z
      .string()
      .trim()
      .optional()
      .refine(
        (v) => !v || isValidBpjsKes(v),
        "No. BPJS Kesehatan harus tepat 13 digit angka"
      ),
    bpjs_tk_no: z
      .string()
      .trim()
      .optional()
      .refine(
        (v) => !v || isValidBpjsTk(v),
        "No. BPJS Ketenagakerjaan harus 11 atau 16 digit angka"
      ),
    status: z.enum(["aktif", "nonaktif", "resign"]).default("aktif"),
    base_salary: z.string().trim().optional().or(z.literal("")),
    allowance_position: z.string().trim().optional().or(z.literal("")),
    allowance_transport: z.string().trim().optional().or(z.literal("")),
    allowance_meal: z.string().trim().optional().or(z.literal("")),
    contract_type: z
      .enum(["PKWT", "PKWTT"])
      .optional()
      .or(z.literal("")),
    contract_start_date: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "contract_start_date harus format YYYY-MM-DD")
      .optional()
      .or(z.literal("")),
    contract_end_date: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "contract_end_date harus format YYYY-MM-DD")
      .optional()
      .or(z.literal("")),
  })
  .refine((d) => !(d.contract_type === "PKWT" && !d.contract_end_date), {
    message: "contract_end_date wajib diisi jika contract_type adalah PKWT.",
    path: ["contract_end_date"],
  })
  .refine(
    (d) => {
      if (!d.contract_type || !d.contract_end_date) return true;
      const start = d.contract_start_date || d.hire_date;
      return d.contract_end_date >= start;
    },
    {
      message: "contract_end_date harus sama atau setelah tanggal mulai kontrak.",
      path: ["contract_end_date"],
    }
  );

function parseExcelRupiah(raw: string | undefined): bigint | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[^\d]/g, "").trim();
  if (!cleaned) return null;
  return BigInt(cleaned);
}

function cellToString(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === "object") {
    if ("text" in value && typeof value.text === "string") {
      return value.text.trim();
    }
    if ("result" in value && value.result !== undefined) {
      return cellToString(value.result as ExcelJS.CellValue);
    }
  }
  return String(value).trim();
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAnyRole(session, ["admin", "hr"])) {
    return NextResponse.json(
      { error: "Anda tidak memiliki izin mengimpor data karyawan." },
      { status: 403 }
    );
  }

  try {
    await assertWritableLicense();
    await assertInitialSetupCompleted();
    const formData = await req.formData();
    const file = formData.get("file");

    if (!file || !(file instanceof File)) {
      return NextResponse.json(
        { error: "File Excel (.xlsx) wajib diunggah." },
        { status: 400 }
      );
    }

    if (!file.name.toLowerCase().endsWith(".xlsx")) {
      return NextResponse.json(
        { error: "Hanya file berformat .xlsx yang didukung." },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(arrayBuffer);

    const sheet =
      workbook.getWorksheet("Karyawan") || workbook.worksheets[0];
    if (!sheet) {
      return NextResponse.json(
        { error: "File Excel tidak memiliki worksheet." },
        { status: 400 }
      );
    }

    const headerMap = new Map<string, number>();
    const headerRow = sheet.getRow(1);
    headerRow.eachCell((cell, colNumber) => {
      const key = cellToString(cell.value).toLowerCase();
      if (key) headerMap.set(key, colNumber);
    });

    const requiredHeaders = ["full_name", "ktp_number", "hire_date"];
    const missingHeaders = requiredHeaders.filter((h) => !headerMap.has(h));
    if (missingHeaders.length > 0) {
      return NextResponse.json(
        {
          error: `Kolom wajib tidak ditemukan di header baris 1: ${missingHeaders.join(", ")}. Gunakan template resmi.`,
        },
        { status: 400 }
      );
    }

    const validRows: z.infer<typeof rowSchema>[] = [];
    const errors: { row: number; nik?: string; message: string }[] = [];
    const seenNiks = new Set<string>();

    const getVal = (row: ExcelJS.Row, colName: string): string => {
      const idx = headerMap.get(colName);
      if (!idx) return "";
      return cellToString(row.getCell(idx).value);
    };

    for (let r = 2; r <= sheet.rowCount; r++) {
      const row = sheet.getRow(r);
      const nik = getVal(row, "nik");
      const fullName = getVal(row, "full_name");

      // Lewati baris kosong
      if (!nik && !fullName) continue;

      const raw = {
        nik,
        full_name: fullName,
        ktp_number: getVal(row, "ktp_number"),
        npwp: getVal(row, "npwp") || undefined,
        ptkp_status: getVal(row, "ptkp_status") || "TK0",
        hire_date: getVal(row, "hire_date"),
        phone: getVal(row, "phone") || undefined,
        email: getVal(row, "email") || "",
        bank_name: getVal(row, "bank_name") || undefined,
        bank_account_no: getVal(row, "bank_account_no") || undefined,
        bpjs_kes_no: getVal(row, "bpjs_kes_no") || undefined,
        bpjs_tk_no: getVal(row, "bpjs_tk_no") || undefined,
        status: (getVal(row, "status").toLowerCase() || "aktif") as
          | "aktif"
          | "nonaktif"
          | "resign",
        base_salary: getVal(row, "base_salary"),
        allowance_position: getVal(row, "allowance_position"),
        allowance_transport: getVal(row, "allowance_transport"),
        allowance_meal: getVal(row, "allowance_meal"),
        contract_type: getVal(row, "contract_type").toUpperCase() as
          | "PKWT"
          | "PKWTT"
          | "",
        contract_start_date: getVal(row, "contract_start_date"),
        contract_end_date: getVal(row, "contract_end_date"),
      };

      const parsed = rowSchema.safeParse(raw);
      if (!parsed.success) {
        errors.push({
          row: r,
          nik,
          message: parsed.error.issues[0]?.message || "Data baris tidak valid",
        });
        continue;
      }

      if (parsed.data.nik) {
        if (seenNiks.has(parsed.data.nik)) {
          errors.push({
            row: r,
            nik: parsed.data.nik,
            message: `NIK "${parsed.data.nik}" duplikat di dalam file Excel.`,
          });
          continue;
        }
        seenNiks.add(parsed.data.nik);
      }
      if (parsed.data.email) {
        const lowerEmail = parsed.data.email.toLowerCase();
        if (validRows.some((v) => v.email?.toLowerCase() === lowerEmail)) {
          errors.push({
            row: r,
            nik: parsed.data.nik || "",
            message: `Email "${lowerEmail}" duplikat di dalam file Excel.`,
          });
          continue;
        }
      }
      validRows.push(parsed.data);
    }

    if (validRows.length === 0 && errors.length === 0) {
      return NextResponse.json(
        { error: "Tidak ada baris data karyawan di dalam file Excel." },
        { status: 400 }
      );
    }

    // Cek Email yang sudah dipakai di database (karyawan aktif, akun login, atau email resmi perusahaan)
    const excelEmails = validRows
      .map((v) => v.email?.toLowerCase())
      .filter((e): e is string => Boolean(e));
    if (excelEmails.length > 0) {
      const [companyProfile, existingEmpEmails, existingUserEmails] = await Promise.all([
        getCompanyProfile(),
        prisma.employee.findMany({
          where: { deletedAt: null, email: { in: excelEmails, mode: "insensitive" } },
          select: { email: true },
        }),
        prisma.user.findMany({
          where: { email: { in: excelEmails } },
          select: { email: true },
        }),
      ]);
      const companyOfficialEmail = companyProfile.email.trim().toLowerCase();
      const usedEmailSet = new Set([
        ...existingEmpEmails.map((e) => (e.email || "").toLowerCase()),
        ...existingUserEmails.map((u) => u.email.toLowerCase()),
      ]);
      for (const row of validRows) {
        const em = row.email?.toLowerCase();
        if (em && companyOfficialEmail && em === companyOfficialEmail) {
          errors.push({
            row: 0,
            nik: row.nik || "",
            message: `Email "${em}" adalah email resmi perusahaan dan tidak boleh digunakan untuk data karyawan.`,
          });
        } else if (em && usedEmailSet.has(em)) {
          errors.push({
            row: 0,
            nik: row.nik || "",
            message: `Email "${em}" sudah terdaftar di database.`,
          });
        }
      }
    }

    // Cek NIK yang sudah ada di database (hanya untuk baris yang mengisi NIK manual)
    const manualNiks = validRows
      .map((v) => v.nik)
      .filter((n): n is string => Boolean(n));
    if (manualNiks.length > 0) {
      const existing = await prisma.employee.findMany({
        where: { nik: { in: manualNiks } },
        select: { nik: true },
      });
      const existingSet = new Set(existing.map((e) => e.nik));
      for (const row of validRows) {
        if (row.nik && existingSet.has(row.nik)) {
          errors.push({
            row: 0,
            nik: row.nik,
            message: `NIK "${row.nik}" sudah terdaftar di database.`,
          });
        }
      }
    }

    if (errors.length > 0) {
      return NextResponse.json(
        {
          error: `Ditemukan ${errors.length} kesalahan data. Perbaiki file Excel lalu unggah ulang.`,
          details: errors.slice(0, 25),
        },
        { status: 422 }
      );
    }

    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;

    let contractsCreated = 0;

    await prisma.$transaction(async (tx) => {
      for (const row of validRows) {
        const hireDate = new Date(`${row.hire_date}T00:00:00.000Z`);
        const finalNik =
          row.nik || (await generateNextNik(tx, hireDate, session.id));

        const parsedBaseSalary = parseExcelRupiah(row.base_salary);
        const parsedAllowancePos = parseExcelRupiah(row.allowance_position);
        const parsedAllowanceTr = parseExcelRupiah(row.allowance_transport);
        const parsedAllowanceMeal = parseExcelRupiah(row.allowance_meal);
        const now = new Date();

        const emp = await tx.employee.create({
          data: {
            nik: finalNik,
            fullName: row.full_name,
            ktpNumber: encryptSensitive(row.ktp_number),
            npwp: row.npwp ? encryptSensitive(row.npwp) : null,
            ptkpStatus: row.ptkp_status,
            hireDate,
            phone: row.phone || null,
            email: row.email || null,
            bankName: row.bank_name || null,
            bankAccountNo: row.bank_account_no
              ? encryptSensitive(row.bank_account_no)
              : null,
            bpjsKesNo: row.bpjs_kes_no
              ? encryptSensitive(row.bpjs_kes_no)
              : null,
            bpjsTkNo: row.bpjs_tk_no
              ? encryptSensitive(row.bpjs_tk_no)
              : null,
            baseSalary: parsedBaseSalary,
            allowancePosition: parsedAllowancePos,
            allowanceTransport: parsedAllowanceTr,
            allowanceMeal: parsedAllowanceMeal,
            status: row.status,
            payrollCheckStatus: "pending",
            payrollChangedBy: session.id,
            payrollChangedAt: now,
          },
        });

        // Fase 13.2: Catat gaji awal impor Excel sebagai kompensasi pending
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

        if (row.contract_type === "PKWT" || row.contract_type === "PKWTT") {
          const cStartStr = row.contract_start_date || row.hire_date;
          const cStart = new Date(`${cStartStr}T00:00:00.000Z`);
          const contractNo = await generateNextNumber(
            tx,
            "employee_contract_format",
            cStart,
            session.id
          );
          await tx.employmentContract.create({
            data: {
              employeeId: emp.id,
              contractNo,
              contractType: row.contract_type,
              startDate: cStart,
              endDate:
                row.contract_type === "PKWTT" || !row.contract_end_date
                  ? null
                  : new Date(`${row.contract_end_date}T00:00:00.000Z`),
            },
          });
          contractsCreated += 1;
        }
      }

      await recordAuditLog(
        {
          userId: session.id,
          action: "IMPORT",
          entity: "employees",
          entityId: `batch-${validRows.length}`,
          after: {
            fileName: file.name,
            importedCount: validRows.length,
            contractsCreated,
          },
          ipAddress,
        },
        tx
      );
    });

    return NextResponse.json(
      { importedCount: validRows.length, contractsCreated },
      { status: 201 }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal memproses impor Excel.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

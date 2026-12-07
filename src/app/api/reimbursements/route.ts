import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession, hasAnyRole } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";

export const REIMBURSEMENT_CATEGORIES = [
  "transport",
  "makan",
  "medis",
  "perjalanan_dinas",
  "operasional",
  "lainnya",
] as const;

const createReimbursementSchema = z.object({
  employeeId: z.string().trim().optional(),
  expenseDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal pengeluaran wajib format YYYY-MM-DD"),
  category: z.enum(REIMBURSEMENT_CATEGORIES, {
    message: "Kategori reimbursement tidak valid",
  }),
  title: z
    .string()
    .trim()
    .min(3, "Judul keperluan minimal 3 karakter")
    .max(160, "Judul keperluan maksimal 160 karakter"),
  description: z
    .string()
    .trim()
    .min(5, "Detail keperluan reimbursement wajib diisi (minimal 5 karakter)")
    .max(2000, "Detail keperluan maksimal 2000 karakter"),
  amount: z.union([z.string(), z.number()]).transform((v) => {
    const cleaned = String(v).replace(/[^\d]/g, "").trim();
    return cleaned ? BigInt(cleaned) : 0n;
  }),
  receiptDataUrl: z
    .string()
    .trim()
    .max(3_000_000, "Ukuran file bukti terlalu besar (maksimal ~2 MB)")
    .refine(
      (v) =>
        !v ||
        /^data:(image\/(png|jpeg|jpg|webp)|application\/pdf);base64,[A-Za-z0-9+/=]+$/.test(
          v
        ),
      "Bukti struk harus berupa gambar (PNG/JPG/WebP) atau PDF."
    )
    .optional()
    .nullable(),
});

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const canViewAll = hasAnyRole(session, [
    "admin",
    "owner",
    "finance",
    "hr",
    "manajer",
  ]);
  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status")?.trim();

  const where: Record<string, unknown> = {};
  if (!canViewAll) {
    if (!session.employeeId) {
      return NextResponse.json({ data: [] });
    }
    where.employeeId = session.employeeId;
  }
  if (status && status !== "all") {
    where.status = status;
  }

  const rows = await prisma.reimbursementRequest.findMany({
    where,
    orderBy: [{ createdAt: "desc" }],
    take: 200,
    include: {
      employee: { select: { id: true, nik: true, fullName: true } },
      approver: { select: { name: true } },
      paidInPeriod: { select: { id: true, year: true, month: true } },
    },
  });

  return NextResponse.json({
    data: rows.map((r) => ({
      id: r.id.toString(),
      employeeId: r.employeeId.toString(),
      employeeNik: r.employee.nik,
      employeeName: r.employee.fullName,
      expenseDate: r.expenseDate.toISOString(),
      category: r.category,
      title: r.title,
      description: r.description,
      amount: r.amount.toString(),
      hasReceipt: Boolean(r.receiptDataUrl),
      receiptDataUrl: r.receiptDataUrl,
      status: r.status,
      approverName: r.approver?.name ?? null,
      approvedAt: r.approvedAt?.toISOString() ?? null,
      rejectionReason: r.rejectionReason,
      paidInPeriod: r.paidInPeriod
        ? {
            id: r.paidInPeriod.id.toString(),
            year: r.paidInPeriod.year,
            month: r.paidInPeriod.month,
          }
        : null,
      createdAt: r.createdAt.toISOString(),
    })),
  });
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    await assertWritableLicense();
    const body = await req.json();
    const parsed = createReimbursementSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data reimbursement tidak valid." },
        { status: 400 }
      );
    }

    if (parsed.data.amount <= 0n) {
      return NextResponse.json(
        { error: "Nominal reimbursement harus lebih dari Rp 0." },
        { status: 400 }
      );
    }

    const canSubmitOnBehalf = hasAnyRole(session, ["admin", "finance", "hr"]);
    let targetEmployeeId: bigint | null = session.employeeId;

    if (parsed.data.employeeId && canSubmitOnBehalf) {
      try {
        targetEmployeeId = BigInt(parsed.data.employeeId);
      } catch {
        return NextResponse.json(
          { error: "ID karyawan tidak valid." },
          { status: 400 }
        );
      }
    }

    if (!targetEmployeeId) {
      return NextResponse.json(
        { error: "Akun Anda tidak tertaut ke data karyawan." },
        { status: 400 }
      );
    }

    const emp = await prisma.employee.findFirst({
      where: { id: targetEmployeeId, deletedAt: null },
      select: { id: true, fullName: true },
    });
    if (!emp) {
      return NextResponse.json(
        { error: "Data karyawan tidak ditemukan." },
        { status: 404 }
      );
    }

    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;

    const created = await prisma.$transaction(async (tx) => {
      const rec = await tx.reimbursementRequest.create({
        data: {
          employeeId: emp.id,
          expenseDate: new Date(`${parsed.data.expenseDate}T00:00:00.000Z`),
          category: parsed.data.category,
          title: parsed.data.title,
          description: parsed.data.description,
          amount: parsed.data.amount,
          receiptDataUrl: parsed.data.receiptDataUrl || null,
          status: "pending",
        },
      });

      await recordAuditLog(
        {
          userId: session.id,
          action: "CREATE",
          entity: "reimbursement_requests",
          entityId: rec.id,
          after: {
            employeeId: emp.id.toString(),
            category: rec.category,
            title: rec.title,
            amount: rec.amount.toString(),
          },
          ipAddress,
        },
        tx
      );

      return rec;
    });

    return NextResponse.json(
      {
        data: {
          id: created.id.toString(),
          status: created.status,
        },
        message:
          "Pengajuan reimbursement berhasil dikirim dan menunggu persetujuan Finance.",
      },
      { status: 201 }
    );
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Gagal menyimpan pengajuan reimbursement.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

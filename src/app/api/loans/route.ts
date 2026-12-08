import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession, hasAnyRole } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";
import { postJournalEntry } from "@/lib/accounting";

const createLoanSchema = z.object({
  employeeId: z.string().optional(),
  principal: z
    .union([z.string(), z.number()])
    .transform((v) => String(v).replace(/[^\d]/g, "").trim())
    .refine((v) => v.length > 0 && BigInt(v) > 0n, "Pokok kasbon harus > Rp 0"),
  monthlyInstallment: z
    .union([z.string(), z.number()])
    .transform((v) => String(v).replace(/[^\d]/g, "").trim())
    .refine((v) => v.length > 0 && BigInt(v) > 0n, "Cicilan bulanan harus > Rp 0"),
  startPeriod: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Mulai potong harus format YYYY-MM-DD"),
  note: z.string().trim().min(3, "Keperluan kasbon minimal 3 karakter").max(500),
});

export async function GET() {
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
  const where = canViewAll
    ? {}
    : session.employeeId
    ? { employeeId: session.employeeId }
    : { employeeId: -1n };

  const loans = await prisma.loan.findMany({
    where,
    orderBy: { createdAt: "desc" },
    include: {
      employee: { select: { id: true, nik: true, fullName: true } },
      approver: { select: { name: true } },
      installments: {
        orderBy: { paidAt: "desc" },
        include: { period: { select: { year: true, month: true } } },
      },
    },
  });

  return NextResponse.json({
    data: loans.map((l) => ({
      id: l.id.toString(),
      employeeId: l.employeeId.toString(),
      employeeNik: l.employee.nik,
      employeeName: l.employee.fullName,
      principal: l.principal.toString(),
      monthlyInstallment: l.monthlyInstallment.toString(),
      remaining: l.remaining.toString(),
      startPeriod: l.startPeriod.toISOString(),
      status: l.status,
      approvalStatus: l.approvalStatus,
      approverName: l.approver?.name ?? null,
      note: l.note,
      createdAt: l.createdAt.toISOString(),
      installments: l.installments.map((inst) => ({
        id: inst.id.toString(),
        amount: inst.amount.toString(),
        periodLabel: `${inst.period.month}/${inst.period.year}`,
        paidAt: inst.paidAt.toISOString(),
      })),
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
    const parsed = createLoanSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data kasbon tidak valid." },
        { status: 400 }
      );
    }

    const canSubmitForOthers = hasAnyRole(session, ["admin", "hr", "finance"]);
    let targetEmpId: bigint | null = session.employeeId;
    if (parsed.data.employeeId && canSubmitForOthers) {
      targetEmpId = BigInt(parsed.data.employeeId);
    }
    if (!targetEmpId) {
      return NextResponse.json(
        { error: "Akun Anda belum tertaut ke profil karyawan." },
        { status: 400 }
      );
    }

    const principal = BigInt(parsed.data.principal);
    const monthlyInstallment = BigInt(parsed.data.monthlyInstallment);
    if (monthlyInstallment > principal) {
      return NextResponse.json(
        { error: "Cicilan per bulan tidak boleh melebihi pokok kasbon." },
        { status: 400 }
      );
    }

    const ipAddress =
      req.headers.get("x-real-ip") ||
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      null;

    const created = await prisma.$transaction(async (tx) => {
      const loan = await tx.loan.create({
        data: {
          employeeId: targetEmpId,
          principal,
          monthlyInstallment,
          remaining: principal,
          startPeriod: new Date(`${parsed.data.startPeriod}T00:00:00.000Z`),
          status: "pending",
          approvalStatus: "pending",
          note: parsed.data.note,
        },
      });

      await recordAuditLog(
        {
          userId: session.id,
          action: "CREATE",
          entity: "loans",
          entityId: loan.id,
          after: loan,
          ipAddress,
        },
        tx
      );
      return loan;
    });

    return NextResponse.json(
      {
        data: { id: created.id.toString() },
        message: "Pengajuan kasbon terkirim dan menunggu persetujuan & pencairan Finance.",
      },
      { status: 201 }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal mengajukan kasbon.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

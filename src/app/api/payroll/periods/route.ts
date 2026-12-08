import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession, hasAnyRole } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";

const createPeriodSchema = z.object({
  clientId: z.string().min(1, "Client wajib dipilih"),
  year: z.coerce.number().int().min(2020).max(2100),
  month: z.coerce.number().int().min(1).max(12),
  periodType: z.enum(["regular", "thr"]).default("regular"),
  payDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal gajian harus format YYYY-MM-DD"),
});

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAnyRole(session, ["admin", "hr", "finance"])) {
    return NextResponse.json(
      { error: "Anda tidak memiliki izin membuat periode payroll." },
      { status: 403 }
    );
  }

  try {
    await assertWritableLicense();
    const body = await req.json();
    const parsed = createPeriodSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data periode tidak valid." },
        { status: 400 }
      );
    }

    const clientId = BigInt(parsed.data.clientId);
    const client = await prisma.client.findFirst({
      where: { id: clientId, deletedAt: null },
    });
    if (!client) {
      return NextResponse.json({ error: "Client tidak ditemukan." }, { status: 404 });
    }

    const existing = await prisma.payrollPeriod.findUnique({
      where: {
        clientId_year_month_periodType: {
          clientId,
          year: parsed.data.year,
          month: parsed.data.month,
          periodType: parsed.data.periodType,
        },
      },
    });
    if (existing) {
      const typeLabel = parsed.data.periodType === "thr" ? "THR" : "Reguler";
      return NextResponse.json(
        {
          error: `Periode payroll ${typeLabel} ${parsed.data.month}/${parsed.data.year} untuk ${client.name} sudah ada.`,
        },
        { status: 409 }
      );
    }

    const ipAddress =
      req.headers.get("x-relay-ip") ||
      req.headers.get("x-real-ip") ||
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      null;

    const created = await prisma.$transaction(async (tx) => {
      const period = await tx.payrollPeriod.create({
        data: {
          clientId,
          year: parsed.data.year,
          month: parsed.data.month,
          periodType: parsed.data.periodType,
          payDate: new Date(`${parsed.data.payDate}T00:00:00.000Z`),
          status: "draft",
        },
      });

      await recordAuditLog(
        {
          userId: session.id,
          action: "CREATE",
          entity: "payroll_periods",
          entityId: period.id,
          after: period,
          ipAddress,
        },
        tx
      );

      return period;
    });

    return NextResponse.json(
      { data: { id: created.id.toString() } },
      { status: 201 }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal membuat periode payroll.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

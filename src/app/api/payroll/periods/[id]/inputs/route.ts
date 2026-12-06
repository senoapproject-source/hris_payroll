import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession, hasAnyRole } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";

const createInputSchema = z.object({
  employeeId: z.string().min(1, "Karyawan wajib dipilih"),
  componentId: z.coerce.number().int().positive("Komponen wajib dipilih"),
  amount: z
    .union([z.string(), z.number()])
    .transform((v) => String(v).replace(/[^\d]/g, "").trim())
    .refine((v) => v.length > 0 && BigInt(v) > 0n, "Nominal harus lebih dari 0"),
  note: z.string().trim().max(500).optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAnyRole(session, ["admin", "hr", "finance"])) {
    return NextResponse.json(
      { error: "Anda tidak memiliki izin menambahkan penyesuaian payroll." },
      { status: 403 }
    );
  }

  const { id: rawId } = await context.params;
  let periodId: bigint;
  try {
    periodId = BigInt(rawId);
  } catch {
    return NextResponse.json({ error: "ID periode tidak valid." }, { status: 400 });
  }

  try {
    await assertWritableLicense();
    const body = await req.json();
    const parsed = createInputSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data penyesuaian tidak valid." },
        { status: 400 }
      );
    }

    const period = await prisma.payrollPeriod.findUnique({
      where: { id: periodId },
    });
    if (!period) {
      return NextResponse.json(
        { error: "Periode payroll tidak ditemukan." },
        { status: 404 }
      );
    }
    if (period.status === "locked") {
      return NextResponse.json(
        { error: "Periode payroll sudah terkunci permanen dan tidak bisa diubah." },
        { status: 409 }
      );
    }

    const employeeId = BigInt(parsed.data.employeeId);
    const amount = BigInt(parsed.data.amount);

    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;

    const created = await prisma.$transaction(async (tx) => {
      const inp = await tx.payrollInput.create({
        data: {
          periodId,
          employeeId,
          componentId: parsed.data.componentId,
          amount,
          source: "manual",
          note: parsed.data.note || null,
        },
      });

      await recordAuditLog(
        {
          userId: session.id,
          action: "CREATE",
          entity: "payroll_inputs",
          entityId: inp.id,
          after: inp,
          ipAddress,
        },
        tx
      );

      return inp;
    });

    return NextResponse.json(
      { data: { id: created.id.toString() } },
      { status: 201 }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal menyimpan penyesuaian payroll.";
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
  if (!hasAnyRole(session, ["admin", "hr", "finance"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id: rawId } = await context.params;
  const rawInputId = new URL(req.url).searchParams.get("inputId");
  if (!rawInputId) {
    return NextResponse.json({ error: "inputId wajib diisi." }, { status: 400 });
  }

  let periodId: bigint;
  let inputId: bigint;
  try {
    periodId = BigInt(rawId);
    inputId = BigInt(rawInputId);
  } catch {
    return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });
  }

  try {
    await assertWritableLicense();
    const period = await prisma.payrollPeriod.findUnique({
      where: { id: periodId },
    });
    if (!period) {
      return NextResponse.json(
        { error: "Periode payroll tidak ditemukan." },
        { status: 404 }
      );
    }
    if (period.status === "locked") {
      return NextResponse.json(
        { error: "Periode payroll sudah terkunci permanen." },
        { status: 409 }
      );
    }

    const existing = await prisma.payrollInput.findFirst({
      where: { id: inputId, periodId },
    });
    if (!existing) {
      return NextResponse.json(
        { error: "Penyesuaian tidak ditemukan." },
        { status: 404 }
      );
    }

    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;

    await prisma.$transaction(async (tx) => {
      await tx.payrollInput.delete({ where: { id: inputId } });
      await recordAuditLog(
        {
          userId: session.id,
          action: "DELETE",
          entity: "payroll_inputs",
          entityId: inputId,
          before: existing,
          ipAddress,
        },
        tx
      );
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal menghapus penyesuaian.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession, hasAnyRole } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";

const createLeaveSchema = z
  .object({
    employeeId: z.string().optional(),
    leaveType: z.enum([
      "cuti_tahunan",
      "sakit",
      "izin",
      "cuti_khusus",
      "cuti_tanpa_gaji",
    ]),
    startDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal mulai harus format YYYY-MM-DD"),
    endDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal selesai harus format YYYY-MM-DD"),
    reason: z.string().trim().min(3, "Alasan pengajuan minimal 3 karakter").max(500),
  })
  .refine((d) => d.endDate >= d.startDate, {
    message: "Tanggal selesai harus sama atau setelah tanggal mulai.",
    path: ["endDate"],
  });

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    await assertWritableLicense();
    const body = await req.json();
    const parsed = createLeaveSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data cuti tidak valid." },
        { status: 400 }
      );
    }

    const isHrOrAdmin = hasAnyRole(session, ["admin", "hr"]);
    let targetEmployeeId: bigint | null = session.employeeId;

    if (parsed.data.employeeId && isHrOrAdmin) {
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

    const start = new Date(`${parsed.data.startDate}T00:00:00.000Z`);
    const end = new Date(`${parsed.data.endDate}T00:00:00.000Z`);
    const totalDays =
      Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1;

    if (totalDays > 60) {
      return NextResponse.json(
        { error: "Durasi pengajuan cuti/izin maksimal 60 hari per pengajuan." },
        { status: 400 }
      );
    }

    // Fase 5.2: Validasi Saldo Cuti Tahunan
    const year = start.getUTCFullYear();
    if (parsed.data.leaveType === "cuti_tahunan") {
      const balance = await prisma.leaveBalance.upsert({
        where: { employeeId_year: { employeeId: targetEmployeeId, year } },
        update: {},
        create: { employeeId: targetEmployeeId, year, quotaDays: 12, usedDays: 0 },
      });
      const remainingDays =
        balance.quotaDays + balance.carriedOverDays - balance.usedDays;
      if (totalDays > remainingDays) {
        return NextResponse.json(
          {
            error: `Sisa saldo cuti tahunan ${year} tidak mencukupi (sisa ${remainingDays} hari, diajukan ${totalDays} hari). Gunakan Cuti Tanpa Gaji jika kuota habis.`,
          },
          { status: 400 }
        );
      }
    }

    const ipAddress =
      req.headers.get("x-real-ip") ||
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      null;

    const created = await prisma.$transaction(async (tx) => {
      const leave = await tx.leaveRequest.create({
        data: {
          employeeId: targetEmployeeId,
          leaveType: parsed.data.leaveType,
          startDate: start,
          endDate: end,
          totalDays,
          reason: parsed.data.reason,
          status: "pending",
        },
      });

      await recordAuditLog(
        {
          userId: session.id,
          action: "CREATE",
          entity: "leave_requests",
          entityId: leave.id,
          after: leave,
          ipAddress,
        },
        tx
      );

      return leave;
    });

    return NextResponse.json(
      { data: { id: created.id.toString() } },
      { status: 201 }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal mengajukan cuti/izin.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

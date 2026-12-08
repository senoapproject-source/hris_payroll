import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession, hasAnyRole } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";

const createOvertimeSchema = z.object({
  employeeId: z.string().optional(),
  workDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal lembur harus format YYYY-MM-DD"),
  dayType: z
    .enum(["workday", "holiday_5day", "holiday_6day"])
    .default("workday"),
  hours: z.coerce
    .number()
    .min(0.5, "Minimal durasi lembur 0,5 jam")
    .max(12, "Maksimal durasi lembur 12 jam per hari"),
  reason: z.string().trim().min(3, "Keterangan lembur minimal 3 karakter").max(500),
});

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    await assertWritableLicense();
    const body = await req.json();
    const parsed = createOvertimeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data lembur tidak valid." },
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

    const ipAddress =
      req.headers.get("x-real-ip") ||
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      null;

    const created = await prisma.$transaction(async (tx) => {
      const ot = await tx.overtimeRecord.create({
        data: {
          employeeId: targetEmployeeId,
          workDate: new Date(`${parsed.data.workDate}T00:00:00.000Z`),
          dayType: parsed.data.dayType,
          hours: parsed.data.hours,
          reason: parsed.data.reason,
          status: "pending",
        },
      });

      await recordAuditLog(
        {
          userId: session.id,
          action: "CREATE",
          entity: "overtime_records",
          entityId: ot.id,
          after: ot,
          ipAddress,
        },
        tx
      );

      return ot;
    });

    return NextResponse.json(
      { data: { id: created.id.toString() } },
      { status: 201 }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal mengajukan lembur.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

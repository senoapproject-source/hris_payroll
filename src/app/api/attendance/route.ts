import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession, hasAnyRole } from "@/lib/auth";
import { isManagerOnlyScope } from "@/lib/rbac";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";
import { getTodayWibDate } from "@/lib/wib";

const clockSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("check_in"),
  }),
  z.object({
    action: z.literal("check_out"),
  }),
  z.object({
    action: z.literal("manual"),
    employeeId: z.string().trim().min(1),
    workDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal YYYY-MM-DD"),
    status: z.enum(["hadir", "alpha", "sakit", "izin", "cuti"]),
    checkInTime: z
      .string()
      .regex(/^\d{2}:\d{2}$/)
      .optional()
      .or(z.literal("")),
    checkOutTime: z
      .string()
      .regex(/^\d{2}:\d{2}$/)
      .optional()
      .or(z.literal("")),
  }),
]);

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const canViewAll = hasAnyRole(session, ["admin", "owner", "hr"]);
  const managerScoped = isManagerOnlyScope(session.roles);
  const { searchParams } = new URL(req.url);
  const dateParam = searchParams.get("date")?.trim();

  const where: Record<string, unknown> = {};
  if (managerScoped) {
    where.employee = { managerId: session.employeeId ?? -1n };
  } else if (!canViewAll) {
    if (!session.employeeId) return NextResponse.json({ data: [] });
    where.employeeId = session.employeeId;
  }
  if (dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
    where.workDate = new Date(`${dateParam}T00:00:00.000Z`);
  }

  const records = await prisma.attendanceRecord.findMany({
    where,
    orderBy: [{ workDate: "desc" }, { checkIn: "desc" }],
    take: 200,
    include: {
      employee: { select: { id: true, nik: true, fullName: true } },
    },
  });

  return NextResponse.json({
    data: records.map((r) => ({
      id: r.id.toString(),
      employeeId: r.employeeId.toString(),
      employeeNik: r.employee.nik,
      employeeName: r.employee.fullName,
      workDate: r.workDate.toISOString(),
      status: r.status,
      checkIn: r.checkIn?.toISOString() ?? null,
      checkOut: r.checkOut?.toISOString() ?? null,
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
    const parsed = clockSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data absensi tidak valid." },
        { status: 400 }
      );
    }

    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;

    if (parsed.data.action === "check_in" || parsed.data.action === "check_out") {
      if (!session.employeeId) {
        return NextResponse.json(
          { error: "Akun Anda belum tertaut ke data karyawan." },
          { status: 400 }
        );
      }

      const now = new Date();
      const workDate = getTodayWibDate(now);
      const existing = await prisma.attendanceRecord.findUnique({
        where: {
          employeeId_workDate: {
            employeeId: session.employeeId,
            workDate,
          },
        },
      });

      if (parsed.data.action === "check_in") {
        if (existing?.checkIn) {
          return NextResponse.json(
            { error: "Anda sudah melakukan absen masuk hari ini." },
            { status: 409 }
          );
        }

        const record = existing
          ? await prisma.attendanceRecord.update({
              where: { id: existing.id },
              data: { status: "hadir", checkIn: now },
            })
          : await prisma.attendanceRecord.create({
              data: {
                employeeId: session.employeeId,
                workDate,
                status: "hadir",
                checkIn: now,
              },
            });

        await recordAuditLog({
          userId: session.id,
          action: "CHECK_IN",
          entity: "attendance_records",
          entityId: record.id,
          after: { workDate: workDate.toISOString().slice(0, 10), checkIn: now.toISOString() },
          ipAddress,
        });

        return NextResponse.json({
          message: "Absen masuk berhasil dicatat.",
          data: {
            id: record.id.toString(),
            checkIn: record.checkIn?.toISOString() ?? null,
            checkOut: record.checkOut?.toISOString() ?? null,
          },
        });
      }

      // check_out
      if (!existing || !existing.checkIn) {
        return NextResponse.json(
          { error: "Anda belum melakukan absen masuk hari ini." },
          { status: 400 }
        );
      }
      if (existing.checkOut) {
        return NextResponse.json(
          { error: "Anda sudah melakukan absen pulang hari ini." },
          { status: 409 }
        );
      }

      const record = await prisma.attendanceRecord.update({
        where: { id: existing.id },
        data: { checkOut: now },
      });

      await recordAuditLog({
        userId: session.id,
        action: "CHECK_OUT",
        entity: "attendance_records",
        entityId: record.id,
        after: { workDate: workDate.toISOString().slice(0, 10), checkOut: now.toISOString() },
        ipAddress,
      });

      return NextResponse.json({
        message: "Absen pulang berhasil dicatat.",
        data: {
          id: record.id.toString(),
          checkIn: record.checkIn?.toISOString() ?? null,
          checkOut: record.checkOut?.toISOString() ?? null,
        },
      });
    }

    // Manual entry by HR / Admin
    if (!hasAnyRole(session, ["admin", "hr"])) {
      return NextResponse.json(
        { error: "Hanya HR atau Administrator yang dapat mencatat absensi manual." },
        { status: 403 }
      );
    }

    let empId: bigint;
    try {
      empId = BigInt(parsed.data.employeeId);
    } catch {
      return NextResponse.json({ error: "ID karyawan tidak valid." }, { status: 400 });
    }

    const workDate = new Date(`${parsed.data.workDate}T00:00:00.000Z`);
    const checkIn = parsed.data.checkInTime
      ? new Date(`${parsed.data.workDate}T${parsed.data.checkInTime}:00+07:00`)
      : null;
    const checkOut = parsed.data.checkOutTime
      ? new Date(`${parsed.data.workDate}T${parsed.data.checkOutTime}:00+07:00`)
      : null;

    const record = await prisma.attendanceRecord.upsert({
      where: {
        employeeId_workDate: { employeeId: empId, workDate },
      },
      update: {
        status: parsed.data.status,
        checkIn,
        checkOut,
      },
      create: {
        employeeId: empId,
        workDate,
        status: parsed.data.status,
        checkIn,
        checkOut,
      },
    });

    await recordAuditLog({
      userId: session.id,
      action: "UPSERT",
      entity: "attendance_records",
      entityId: record.id,
      after: {
        employeeId: empId.toString(),
        workDate: parsed.data.workDate,
        status: parsed.data.status,
      },
      ipAddress,
    });

    return NextResponse.json({
      message: "Data absensi berhasil disimpan.",
      data: { id: record.id.toString() },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal mencatat absensi.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

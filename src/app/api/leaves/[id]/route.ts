import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession, hasAnyRole } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";
import { sendBrevoEmail, wrapEmailLayout } from "@/lib/email";
import { formatDateID } from "@/lib/format";

const decideLeaveSchema = z.object({
  decision: z.enum(["approved", "rejected"]),
  decisionNote: z.string().trim().max(500).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAnyRole(session, ["admin", "hr", "manajer"])) {
    return NextResponse.json(
      { error: "Hanya Admin, HR, atau Manajer yang dapat memproses persetujuan cuti." },
      { status: 403 }
    );
  }

  const { id: rawId } = await context.params;
  let leaveId: bigint;
  try {
    leaveId = BigInt(rawId);
  } catch {
    return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });
  }

  try {
    await assertWritableLicense();
    const body = await req.json();
    const parsed = decideLeaveSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Keputusan tidak valid." },
        { status: 400 }
      );
    }

    const before = await prisma.leaveRequest.findUnique({
      where: { id: leaveId },
      include: {
        employee: { select: { id: true, fullName: true, email: true, managerId: true } },
      },
    });
    if (!before) {
      return NextResponse.json(
        { error: "Pengajuan cuti tidak ditemukan." },
        { status: 404 }
      );
    }
    if (before.status !== "pending") {
      return NextResponse.json(
        { error: "Pengajuan ini sudah diproses sebelumnya." },
        { status: 409 }
      );
    }

    // Fase 7.2: Pemisahan Tugas — dilarang menyetujui pengajuan milik sendiri
    if (session.employeeId && session.employeeId === before.employeeId) {
      return NextResponse.json(
        {
          error:
            "Pemisahan Tugas (SoD): Anda tidak dapat menyetujui atau menolak pengajuan cuti milik Anda sendiri.",
        },
        { status: 403 }
      );
    }

    // Fase 7.2: Manajer (yang bukan HR/Admin) hanya boleh menyetujui bawahan di timnya
    const isHrOrAdmin = hasAnyRole(session, ["admin", "hr"]);
    if (
      !isHrOrAdmin &&
      before.employee.managerId !== null &&
      before.employee.managerId !== session.employeeId
    ) {
      return NextResponse.json(
        {
          error:
            "Anda hanya dapat memproses pengajuan cuti anggota tim yang berada di bawah supervisi Anda.",
        },
        { status: 403 }
      );
    }

    const ipAddress =
      req.headers.get("x-real-ip") ||
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      null;

    const updated = await prisma.$transaction(async (tx) => {
      if (
        parsed.data.decision === "approved" &&
        before.leaveType === "cuti_tahunan"
      ) {
        const year = before.startDate.getUTCFullYear();
        const bal = await tx.leaveBalance.upsert({
          where: { employeeId_year: { employeeId: before.employeeId, year } },
          update: {},
          create: { employeeId: before.employeeId, year, quotaDays: 12, usedDays: 0 },
        });
        const rem = bal.quotaDays + bal.carriedOverDays - bal.usedDays;
        if (before.totalDays > rem) {
          throw new Error(
            `Sisa saldo cuti tahunan karyawan tidak mencukupi (tersisa ${rem} hari).`
          );
        }
        await tx.leaveBalance.update({
          where: { id: bal.id },
          data: { usedDays: { increment: before.totalDays } },
        });
      }

      const leave = await tx.leaveRequest.update({
        where: { id: leaveId },
        data: {
          status: parsed.data.decision,
          decidedBy: session.id,
          decidedAt: new Date(),
          decisionNote: parsed.data.decisionNote || null,
        },
      });

      // Fase 5.2: Otomatis isi AttendanceRecord untuk setiap tanggal dalam rentang cuti yang disetujui
      if (parsed.data.decision === "approved") {
        const attStatus =
          before.leaveType === "sakit"
            ? "sakit"
            : before.leaveType === "izin" || before.leaveType === "cuti_tanpa_gaji"
            ? "izin"
            : "cuti";

        const cursor = new Date(before.startDate.getTime());
        const endMs = before.endDate.getTime();
        while (cursor.getTime() <= endMs) {
          const workDate = new Date(cursor.getTime());
          await tx.attendanceRecord.upsert({
            where: {
              employeeId_workDate: {
                employeeId: before.employeeId,
                workDate,
              },
            },
            update: { status: attStatus },
            create: {
              employeeId: before.employeeId,
              workDate,
              status: attStatus,
            },
          });
          cursor.setUTCDate(cursor.getUTCDate() + 1);
        }
      }

      await recordAuditLog(
        {
          userId: session.id,
          action: "UPDATE",
          entity: "leave_requests",
          entityId: leave.id,
          before,
          after: leave,
          ipAddress,
        },
        tx
      );

      return leave;
    });

    if (before.employee.email) {
      const statusLabel =
        updated.status === "approved" ? "DISETUJUI" : "DITOLAK";
      await sendBrevoEmail({
        toEmail: before.employee.email,
        toName: before.employee.fullName,
        subject: `Status Pengajuan Cuti/Izin: ${statusLabel}`,
        htmlContent: wrapEmailLayout(
          "Notifikasi Pengajuan Cuti / Izin",
          `
            <p>Halo <strong>${before.employee.fullName}</strong>,</p>
            <p>Pengajuan cuti/izin Anda untuk tanggal <strong>${formatDateID(before.startDate)}</strong> s/d <strong>${formatDateID(before.endDate)}</strong> (${before.totalDays} hari) telah <strong>${statusLabel}</strong> oleh ${session.name}.</p>
            ${updated.decisionNote ? `<p><strong>Catatan:</strong> ${updated.decisionNote}</p>` : ""}
          `
        ),
      });
    }

    return NextResponse.json({
      data: { id: updated.id.toString(), status: updated.status },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal memproses persetujuan cuti.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

// Fase 6.2: Soft-cancel (dilarang hard delete)
export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: rawId } = await context.params;
  let leaveId: bigint;
  try {
    leaveId = BigInt(rawId);
  } catch {
    return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });
  }

  try {
    await assertWritableLicense();
    const existing = await prisma.leaveRequest.findUnique({
      where: { id: leaveId },
    });
    if (!existing) {
      return NextResponse.json(
        { error: "Pengajuan tidak ditemukan." },
        { status: 404 }
      );
    }

    const isOwner =
      session.employeeId !== null && existing.employeeId === session.employeeId;
    const isAdminOrHr = hasAnyRole(session, ["admin", "hr"]);
    if (!isOwner && !isAdminOrHr) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (existing.status !== "pending") {
      return NextResponse.json(
        { error: "Hanya pengajuan berstatus Menunggu yang dapat dibatalkan." },
        { status: 409 }
      );
    }

    const ipAddress =
      req.headers.get("x-real-ip") ||
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      null;

    await prisma.$transaction(async (tx) => {
      const updated = await tx.leaveRequest.update({
        where: { id: leaveId },
        data: {
          status: "cancelled",
          decisionNote: "Dibatalkan oleh pengguna",
        },
      });
      await recordAuditLog(
        {
          userId: session.id,
          action: "CANCEL",
          entity: "leave_requests",
          entityId: leaveId,
          before: existing,
          after: updated,
          ipAddress,
        },
        tx
      );
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal membatalkan pengajuan.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

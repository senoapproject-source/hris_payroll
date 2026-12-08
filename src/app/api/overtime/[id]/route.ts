import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession, hasAnyRole } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";
import { sendBrevoEmail, wrapEmailLayout } from "@/lib/email";
import { formatDateID } from "@/lib/format";

const decideOvertimeSchema = z.object({
  decision: z.enum(["approved", "rejected"]),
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
      { error: "Hanya Admin, HR, atau Manajer yang dapat memproses persetujuan lembur." },
      { status: 403 }
    );
  }

  const { id: rawId } = await context.params;
  let otId: bigint;
  try {
    otId = BigInt(rawId);
  } catch {
    return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });
  }

  try {
    await assertWritableLicense();
    const body = await req.json();
    const parsed = decideOvertimeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Keputusan tidak valid." },
        { status: 400 }
      );
    }

    const before = await prisma.overtimeRecord.findUnique({
      where: { id: otId },
      include: {
        employee: { select: { fullName: true, email: true, managerId: true } },
      },
    });
    if (!before) {
      return NextResponse.json(
        { error: "Pengajuan lembur tidak ditemukan." },
        { status: 404 }
      );
    }
    if (before.status !== "pending") {
      return NextResponse.json(
        { error: "Pengajuan ini sudah diproses sebelumnya." },
        { status: 409 }
      );
    }

    // Fase 7.2: SoD — dilarang menyetujui lembur milik sendiri
    if (session.employeeId && session.employeeId === before.employeeId) {
      return NextResponse.json(
        {
          error:
            "Pemisahan Tugas (SoD): Anda tidak dapat menyetujui lembur milik Anda sendiri.",
        },
        { status: 403 }
      );
    }

    const isHrOrAdmin = hasAnyRole(session, ["admin", "hr"]);
    if (
      !isHrOrAdmin &&
      before.employee.managerId !== null &&
      before.employee.managerId !== session.employeeId
    ) {
      return NextResponse.json(
        {
          error:
            "Anda hanya dapat memproses pengajuan lembur anggota tim di bawah supervisi Anda.",
        },
        { status: 403 }
      );
    }

    const ipAddress =
      req.headers.get("x-real-ip") ||
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      null;

    const updated = await prisma.$transaction(async (tx) => {
      const ot = await tx.overtimeRecord.update({
        where: { id: otId },
        data: {
          status: parsed.data.decision,
          approvedBy: session.id,
          approvedAt: new Date(),
        },
      });

      await recordAuditLog(
        {
          userId: session.id,
          action: "UPDATE",
          entity: "overtime_records",
          entityId: ot.id,
          before,
          after: ot,
          ipAddress,
        },
        tx
      );

      return ot;
    });

    if (before.employee.email) {
      const statusLabel =
        updated.status === "approved" ? "DISETUJUI" : "DITOLAK";
      await sendBrevoEmail({
        toEmail: before.employee.email,
        toName: before.employee.fullName,
        subject: `Status Pengajuan Lembur: ${statusLabel}`,
        htmlContent: wrapEmailLayout(
          "Notifikasi Pengajuan Lembur",
          `
            <p>Halo <strong>${before.employee.fullName}</strong>,</p>
            <p>Pengajuan lembur Anda pada tanggal <strong>${formatDateID(before.workDate)}</strong> (${Number(before.hours)} jam) telah <strong>${statusLabel}</strong> oleh ${session.name}.</p>
          `
        ),
      });
    }

    return NextResponse.json({
      data: { id: updated.id.toString(), status: updated.status },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal memproses persetujuan lembur.";
    return NextResponse.json({ error: message }, { status: 500 });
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
  let otId: bigint;
  try {
    otId = BigInt(rawId);
  } catch {
    return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });
  }

  try {
    await assertWritableLicense();
    const existing = await prisma.overtimeRecord.findUnique({
      where: { id: otId },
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
      const updated = await tx.overtimeRecord.update({
        where: { id: otId },
        data: { status: "cancelled" },
      });
      await recordAuditLog(
        {
          userId: session.id,
          action: "CANCEL",
          entity: "overtime_records",
          entityId: otId,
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

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession, hasAnyRole } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";
import { formatDateID, formatRupiah } from "@/lib/format";
import {
  getPublicAppUrl,
  isBrevoConfigured,
  sendBrevoEmail,
  wrapEmailLayout,
} from "@/lib/email";

const reviewSchema = z.object({
  action: z.enum(["approve", "reject"]),
  rejectionReason: z.string().trim().max(500).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  // Persetujuan reimbursement KHUSUS Finance & Administrator
  if (!hasAnyRole(session, ["admin", "finance"])) {
    return NextResponse.json(
      {
        error:
          "Hanya Finance atau Administrator yang dapat menyetujui atau menolak reimbursement.",
      },
      { status: 403 }
    );
  }

  const { id: rawId } = await context.params;
  let id: bigint;
  try {
    id = BigInt(rawId);
  } catch {
    return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });
  }

  try {
    await assertWritableLicense();
    const body = await req.json();
    const parsed = reviewSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Aksi tidak valid." },
        { status: 400 }
      );
    }

    if (parsed.data.action === "reject" && !parsed.data.rejectionReason?.trim()) {
      return NextResponse.json(
        { error: "Alasan penolakan wajib diisi." },
        { status: 400 }
      );
    }

    const existing = await prisma.reimbursementRequest.findUnique({
      where: { id },
      include: {
        employee: { select: { id: true, fullName: true, email: true } },
      },
    });
    if (!existing) {
      return NextResponse.json(
        { error: "Pengajuan reimbursement tidak ditemukan." },
        { status: 404 }
      );
    }
    if (existing.status !== "pending") {
      return NextResponse.json(
        { error: "Pengajuan ini sudah diproses sebelumnya." },
        { status: 409 }
      );
    }

    // Fase 7.2: Pemisahan Tugas — dilarang menyetujui reimbursement milik sendiri
    if (session.employeeId && session.employeeId === existing.employeeId) {
      return NextResponse.json(
        {
          error:
            "Pemisahan Tugas (SoD): Anda tidak dapat menyetujui atau menolak reimbursement milik Anda sendiri.",
        },
        { status: 403 }
      );
    }

    const nextStatus = parsed.data.action === "approve" ? "approved" : "rejected";
    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;

    await prisma.$transaction(async (tx) => {
      await tx.reimbursementRequest.update({
        where: { id },
        data: {
          status: nextStatus,
          approvedBy: session.id,
          approvedAt: new Date(),
          rejectionReason:
            nextStatus === "rejected"
              ? parsed.data.rejectionReason?.trim() || null
              : null,
        },
      });

      await recordAuditLog(
        {
          userId: session.id,
          action: nextStatus === "approved" ? "APPROVE" : "REJECT",
          entity: "reimbursement_requests",
          entityId: id,
          after: {
            status: nextStatus,
            amount: existing.amount.toString(),
            title: existing.title,
            rejectionReason: parsed.data.rejectionReason || null,
          },
          ipAddress,
        },
        tx
      );
    });

    // Kirim notifikasi email Brevo ke karyawan (best-effort)
    if (existing.employee.email && isBrevoConfigured()) {
      const origin = getPublicAppUrl(req.nextUrl.origin);
      const portalUrl = `${origin}/portal`;
      const isApproved = nextStatus === "approved";
      const subject = isApproved
        ? `Reimbursement Disetujui — ${existing.title}`
        : `Reimbursement Ditolak — ${existing.title}`;

      const bodyHtml = isApproved
        ? `
          <p>Halo <strong>${existing.employee.fullName}</strong>,</p>
          <p>Pengajuan reimbursement Anda telah <strong>disetujui oleh Finance</strong>:</p>
          <ul style="padding-left:18px;color:#3f3f46;">
            <li>Keperluan: <strong>${existing.title}</strong></li>
            <li>Tanggal Pengeluaran: ${formatDateID(existing.expenseDate)}</li>
            <li>Nominal: <strong>${formatRupiah(existing.amount)}</strong></li>
          </ul>
          <p>Dana penggantian ini akan <strong>otomatis ditambahkan pada penggajian periode berikutnya</strong> dan <strong>tidak dikenakan potongan PPh 21</strong>.</p>
          <p style="margin-top:20px;">
            <a href="${portalUrl}" style="display:inline-block;background:#18181b;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600;font-size:13px;">Buka Portal Saya</a>
          </p>
        `
        : `
          <p>Halo <strong>${existing.employee.fullName}</strong>,</p>
          <p>Mohon maaf, pengajuan reimbursement Anda untuk <strong>${existing.title}</strong> (${formatRupiah(existing.amount)}) <strong>ditolak oleh Finance</strong>.</p>
          <p><strong>Alasan:</strong> ${parsed.data.rejectionReason}</p>
          <p style="margin-top:20px;">
            <a href="${portalUrl}" style="display:inline-block;background:#18181b;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600;font-size:13px;">Lihat di Portal Saya</a>
          </p>
        `;

      sendBrevoEmail({
        toEmail: existing.employee.email,
        toName: existing.employee.fullName,
        subject,
        htmlContent: wrapEmailLayout(subject, bodyHtml),
      }).catch((e) => console.error("Reimbursement email error:", e));
    }

    return NextResponse.json({
      message:
        nextStatus === "approved"
          ? "Reimbursement disetujui. Nominal akan otomatis masuk saat hitung payroll berikutnya (non-PPh 21)."
          : "Reimbursement ditolak.",
    });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Gagal memproses reimbursement.";
    return NextResponse.json({ error: msg }, { status: 400 });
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

  const { id: rawId } = await context.params;
  let id: bigint;
  try {
    id = BigInt(rawId);
  } catch {
    return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });
  }

  try {
    await assertWritableLicense();
    const existing = await prisma.reimbursementRequest.findUnique({
      where: { id },
    });
    if (!existing) {
      return NextResponse.json(
        { error: "Pengajuan tidak ditemukan." },
        { status: 404 }
      );
    }

    const isOwner =
      session.employeeId !== null && existing.employeeId === session.employeeId;
    const isFinanceOrAdmin = hasAnyRole(session, ["admin", "finance"]);
    if (!isOwner && !isFinanceOrAdmin) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (existing.status !== "pending") {
      return NextResponse.json(
        { error: "Hanya pengajuan berstatus Menunggu yang dapat dibatalkan." },
        { status: 409 }
      );
    }

    await prisma.$transaction(async (tx) => {
      const updated = await tx.reimbursementRequest.update({
        where: { id },
        data: {
          status: "cancelled",
          rejectionReason: "Dibatalkan oleh pengguna",
        },
      });
      await recordAuditLog(
        {
          userId: session.id,
          action: "CANCEL",
          entity: "reimbursement_requests",
          entityId: id,
          before: existing,
          after: updated,
          ipAddress:
            req.headers.get("x-real-ip") ||
            req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
            null,
        },
        tx
      );
    });
    return NextResponse.json({ message: "Pengajuan reimbursement dibatalkan." });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal membatalkan.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

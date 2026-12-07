import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession, hasAnyRole } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";
import {
  getPublicAppUrl,
  isBrevoConfigured,
  sendBrevoEmail,
  wrapEmailLayout,
} from "@/lib/email";
import { formatRupiah } from "@/lib/format";

const workflowSchema = z.object({
  action: z.enum(["hr_approve", "finance_approve", "reject", "lock"]),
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
    const parsed = workflowSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Aksi tidak valid." },
        { status: 400 }
      );
    }

    const period = await prisma.payrollPeriod.findUnique({
      where: { id: periodId },
      include: {
        runs: { orderBy: { revisionNo: "desc" }, take: 1 },
      },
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

    const latestRun = period.runs[0];
    if (!latestRun) {
      return NextResponse.json(
        { error: "Jalankan perhitungan payroll terlebih dahulu." },
        { status: 400 }
      );
    }

    const { action, note } = parsed.data;

    // Cek RBAC & transisi status bertingkat
    if (action === "hr_approve") {
      if (!hasAnyRole(session, ["admin", "hr"])) {
        return NextResponse.json(
          { error: "Hanya HR atau Admin yang dapat menyetujui tahap Review HR." },
          { status: 403 }
        );
      }
      if (period.status !== "calculated") {
        return NextResponse.json(
          { error: "Review HR hanya bisa dilakukan setelah status Calculated." },
          { status: 409 }
        );
      }
    } else if (action === "finance_approve") {
      if (!hasAnyRole(session, ["admin", "finance"])) {
        return NextResponse.json(
          { error: "Hanya Finance atau Admin yang dapat menyetujui tahap Finance." },
          { status: 403 }
        );
      }
      if (period.status !== "hr_reviewed") {
        return NextResponse.json(
          { error: "Persetujuan Finance hanya bisa dilakukan setelah Review HR selesai." },
          { status: 409 }
        );
      }
    } else if (action === "lock") {
      if (!hasAnyRole(session, ["admin", "finance"])) {
        return NextResponse.json(
          { error: "Hanya Finance atau Admin yang dapat mengunci periode payroll." },
          { status: 403 }
        );
      }
      if (period.status !== "finance_approved") {
        return NextResponse.json(
          { error: "Kunci periode hanya bisa dilakukan setelah Persetujuan Finance." },
          { status: 409 }
        );
      }
    } else if (action === "reject") {
      if (!hasAnyRole(session, ["admin", "hr", "finance"])) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }

    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;

    await prisma.$transaction(async (tx) => {
      if (action === "hr_approve") {
        await tx.payrollApproval.create({
          data: {
            runId: latestRun.id,
            step: "hr_review",
            decidedBy: session.id,
            decision: "approve",
            note: note || null,
          },
        });
        await tx.payrollPeriod.update({
          where: { id: period.id },
          data: { status: "hr_reviewed" },
        });
      } else if (action === "finance_approve") {
        await tx.payrollApproval.create({
          data: {
            runId: latestRun.id,
            step: "finance_approval",
            decidedBy: session.id,
            decision: "approve",
            note: note || null,
          },
        });
        await tx.payrollPeriod.update({
          where: { id: period.id },
          data: { status: "finance_approved" },
        });
      } else if (action === "reject") {
        const step =
          period.status === "hr_reviewed" ? "finance_approval" : "hr_review";
        await tx.payrollApproval.create({
          data: {
            runId: latestRun.id,
            step,
            decidedBy: session.id,
            decision: "reject",
            note: note || "Perlu dihitung ulang",
          },
        });
        await tx.payrollPeriod.update({
          where: { id: period.id },
          data: { status: "calculated" },
        });
      } else if (action === "lock") {
        await tx.payrollPeriod.update({
          where: { id: period.id },
          data: {
            status: "locked",
            lockedAt: new Date(),
            lockedBy: session.id,
          },
        });

        // Tandai semua reimbursement yang ikut dihitung di run ini sebagai sudah dibayar (paid)
        const reimbLines = await tx.payrollSlipLine.findMany({
          where: {
            slip: { runId: latestRun.id },
            component: { code: "REIMB" },
          },
          select: { calcDetail: true },
        });
        const paidReimbIds: bigint[] = [];
        for (const rl of reimbLines) {
          const detail = rl.calcDetail as { reimbursementIds?: string[] } | null;
          if (Array.isArray(detail?.reimbursementIds)) {
            for (const rid of detail.reimbursementIds) {
              try {
                paidReimbIds.push(BigInt(rid));
              } catch {
                // ignore invalid id
              }
            }
          }
        }
        if (paidReimbIds.length > 0) {
          await tx.reimbursementRequest.updateMany({
            where: {
              id: { in: paidReimbIds },
              status: "approved",
              paidInPeriodId: null,
            },
            data: {
              status: "paid",
              paidInPeriodId: period.id,
            },
          });
        }
      }

      await recordAuditLog(
        {
          userId: session.id,
          action: action === "lock" ? "LOCK" : action === "reject" ? "REJECT" : "APPROVE",
          entity: "payroll_periods",
          entityId: period.id,
          after: { action, runId: latestRun.id.toString(), note: note || null },
          ipAddress,
        },
        tx
      );
      return;
    });

    // Kirim notifikasi Slip Gaji terbit via Brevo saat periode dikunci (best-effort)
    if (action === "lock" && isBrevoConfigured()) {
      const slipsWithEmail = await prisma.payrollSlip.findMany({
        where: { runId: latestRun.id },
        include: {
          employee: { select: { fullName: true, email: true } },
        },
      });
      const portalUrl = `${getPublicAppUrl(req.nextUrl.origin)}/portal`;
      const monthNames = [
        "",
        "Januari",
        "Februari",
        "Maret",
        "April",
        "Mei",
        "Juni",
        "Juli",
        "Agustus",
        "September",
        "Oktober",
        "November",
        "Desember",
      ];
      const periodLabel = `${monthNames[period.month]} ${period.year}`;

      await Promise.allSettled(
        slipsWithEmail
          .filter((s) => Boolean(s.employee.email))
          .map((s) =>
            sendBrevoEmail({
              toEmail: s.employee.email!,
              toName: s.employee.fullName,
              subject: `Slip Gaji ${periodLabel} Tersedia — HRIS & Payroll`,
              htmlContent: wrapEmailLayout(
                `Slip Gaji Periode ${periodLabel}`,
                `
                  <p>Halo <strong>${s.employee.fullName}</strong>,</p>
                  <p>Slip gaji Anda untuk periode <strong>${periodLabel}</strong> sudah diterbitkan dengan Take Home Pay sebesar <strong>${formatRupiah(s.takeHomePay)}</strong>.</p>
                  <p style="margin: 22px 0;">
                    <a href="${portalUrl}" style="display:inline-block;background:#18181b;color:#ffffff;text-decoration:none;padding:11px 20px;border-radius:8px;font-weight:600;font-size:13px;">Lihat &amp; Unduh Slip Gaji</a>
                  </p>
                `
              ),
            })
          )
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal memproses persetujuan payroll.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

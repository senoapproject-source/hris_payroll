import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession, hasAnyRole } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";
import {
  canVerifyPayrollCheck,
  INITIAL_COMPENSATION_REASON,
} from "@/lib/payroll-verification";

const payrollCheckSchema = z
  .object({
    decision: z.enum(["verified", "revision"]),
    note: z.string().trim().max(1000).optional().nullable(),
  })
  .refine(
    (d) => !(d.decision === "revision" && (!d.note || d.note.trim().length < 3)),
    {
      message: "Catatan perbaikan wajib diisi (minimal 3 karakter) saat meminta perbaikan HR.",
      path: ["note"],
    }
  );

function parseId(raw: string): bigint | null {
  try {
    return BigInt(raw);
  } catch {
    return null;
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAnyRole(session, ["admin", "finance", "owner"])) {
    return NextResponse.json(
      { error: "Hanya Finance, Owner, atau Admin yang dapat memverifikasi data payroll karyawan." },
      { status: 403 }
    );
  }

  const { id: rawId } = await context.params;
  const empId = parseId(rawId);
  if (!empId) {
    return NextResponse.json({ error: "ID karyawan tidak valid." }, { status: 400 });
  }

  try {
    await assertWritableLicense();
    const body = await req.json();
    const parsed = payrollCheckSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data verifikasi tidak valid." },
        { status: 400 }
      );
    }

    const before = await prisma.employee.findFirst({
      where: { id: empId, deletedAt: null },
    });
    if (!before) {
      return NextResponse.json(
        { error: "Karyawan tidak ditemukan." },
        { status: 404 }
      );
    }

    // Fase 13.3: SoD — pembuat/pengubah terakhir tidak boleh memverifikasi sendiri jika ada >= 2 approver
    const activeApproverCount = await prisma.user.count({
      where: {
        isActive: true,
        userRoles: {
          some: { role: { code: { in: ["admin", "finance", "owner"] } } },
        },
      },
    });
    const sod = canVerifyPayrollCheck({
      actorId: session.id,
      changedById: before.payrollChangedBy,
      activeApproverCount,
    });
    if (!sod.allowed) {
      return NextResponse.json({ error: sod.reason }, { status: 403 });
    }

    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;

    const { decision, note } = parsed.data;
    const now = new Date();

    const result = await prisma.$transaction(async (tx) => {
      let autoApprovedCompId: bigint | null = null;

      if (decision === "verified") {
        // Fase 13.3: Satu klik "Data Benar" ikut meng-approve kompensasi gaji awal yang pending
        const pendingInitialComp = await tx.employeeCompensation.findFirst({
          where: {
            employeeId: empId,
            status: "pending",
            reason: INITIAL_COMPENSATION_REASON,
          },
          orderBy: { id: "desc" },
        });

        if (pendingInitialComp) {
          const approvedComp = await tx.employeeCompensation.update({
            where: { id: pendingInitialComp.id },
            data: {
              status: "approved",
              approvedBy: session.id,
              approvedAt: now,
              rejectionNote: null,
            },
          });
          autoApprovedCompId = approvedComp.id;

          if (pendingInitialComp.effectiveFrom <= now) {
            await tx.employee.update({
              where: { id: empId },
              data: {
                baseSalary: pendingInitialComp.baseSalary,
                allowancePosition: pendingInitialComp.allowancePosition,
                allowanceTransport: pendingInitialComp.allowanceTransport,
                allowanceMeal: pendingInitialComp.allowanceMeal,
              },
            });
          }

          await recordAuditLog(
            {
              userId: session.id,
              action: "APPROVE",
              entity: "employee_compensations",
              entityId: approvedComp.id,
              before: pendingInitialComp,
              after: approvedComp,
              ipAddress,
            },
            tx
          );
        }
      }

      const updated = await tx.employee.update({
        where: { id: empId },
        data: {
          payrollCheckStatus: decision,
          payrollCheckedBy: session.id,
          payrollCheckedAt: now,
          payrollCheckNote: decision === "revision" ? (note?.trim() || null) : null,
          ...(decision === "verified" ? { payrollDiffJson: Prisma.JsonNull } : {}),
        },
      });

      await recordAuditLog(
        {
          userId: session.id,
          action: decision === "verified" ? "VERIFY" : "REVISION",
          entity: "employees",
          entityId: empId,
          before: {
            payrollCheckStatus: before.payrollCheckStatus,
            payrollCheckNote: before.payrollCheckNote,
            payrollCheckedBy: before.payrollCheckedBy?.toString() ?? null,
          },
          after: {
            payrollCheckStatus: updated.payrollCheckStatus,
            payrollCheckNote: updated.payrollCheckNote,
            payrollCheckedBy: updated.payrollCheckedBy?.toString() ?? null,
            autoApprovedCompId: autoApprovedCompId?.toString() ?? null,
          },
          ipAddress,
        },
        tx
      );

      return { updated, autoApprovedCompId };
    });

    return NextResponse.json({
      data: {
        id: result.updated.id.toString(),
        payrollCheckStatus: result.updated.payrollCheckStatus,
        payrollCheckedAt: result.updated.payrollCheckedAt?.toISOString() ?? null,
        payrollCheckNote: result.updated.payrollCheckNote,
        autoApprovedCompId: result.autoApprovedCompId?.toString() ?? null,
      },
      message:
        decision === "verified"
          ? result.autoApprovedCompId
            ? "Data payroll karyawan dinyatakan Siap Payroll dan gaji awal otomatis disetujui."
            : "Data payroll karyawan dinyatakan Siap Payroll."
          : "Permintaan perbaikan dikirim kembali ke HR.",
    });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Gagal memproses verifikasi payroll.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

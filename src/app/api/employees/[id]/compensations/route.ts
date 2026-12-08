import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession, hasAnyRole } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";

function parseRupiah(val: string | number | null | undefined): bigint {
  if (val === null || val === undefined) return 0n;
  const cleaned = String(val).replace(/[^\d]/g, "").trim();
  return cleaned ? BigInt(cleaned) : 0n;
}

const createCompSchema = z.object({
  effectiveFrom: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal efektif harus format YYYY-MM-DD"),
  baseSalary: z.union([z.string(), z.number()]),
  allowancePosition: z.union([z.string(), z.number()]).optional().default(0),
  allowanceTransport: z.union([z.string(), z.number()]).optional().default(0),
  allowanceMeal: z.union([z.string(), z.number()]).optional().default(0),
  allowanceOther: z.union([z.string(), z.number()]).optional().default(0),
  reason: z.string().trim().min(3, "Alasan perubahan gaji wajib diisi").max(255),
  skNumber: z.string().trim().max(80).optional().nullable(),
});

const decideCompSchema = z.object({
  compensationId: z.string().min(1),
  decision: z.enum(["approved", "rejected"]),
  rejectionNote: z.string().trim().max(500).optional().nullable(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAnyRole(session, ["admin", "owner", "hr", "finance"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id: rawId } = await context.params;
  let empId: bigint;
  try {
    empId = BigInt(rawId);
  } catch {
    return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });
  }

  const rows = await prisma.employeeCompensation.findMany({
    where: { employeeId: empId },
    orderBy: [{ effectiveFrom: "desc" }, { id: "desc" }],
    include: {
      creator: { select: { name: true } },
      approver: { select: { name: true } },
    },
  });

  return NextResponse.json({
    data: rows.map((r) => ({
      id: r.id.toString(),
      effectiveFrom: r.effectiveFrom.toISOString(),
      baseSalary: r.baseSalary.toString(),
      allowancePosition: r.allowancePosition.toString(),
      allowanceTransport: r.allowanceTransport.toString(),
      allowanceMeal: r.allowanceMeal.toString(),
      allowanceOther: r.allowanceOther.toString(),
      reason: r.reason,
      skNumber: r.skNumber,
      status: r.status,
      creatorName: r.creator.name,
      approverName: r.approver?.name ?? null,
      approvedAt: r.approvedAt?.toISOString() ?? null,
      rejectionNote: r.rejectionNote,
    })),
  });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAnyRole(session, ["admin", "hr"])) {
    return NextResponse.json(
      { error: "Hanya HR atau Admin yang dapat mengajukan perubahan kompensasi." },
      { status: 403 }
    );
  }

  const { id: rawId } = await context.params;
  let empId: bigint;
  try {
    empId = BigInt(rawId);
  } catch {
    return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });
  }

  try {
    await assertWritableLicense();
    const body = await req.json();
    const parsed = createCompSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data kompensasi tidak valid." },
        { status: 400 }
      );
    }

    const baseSalary = parseRupiah(parsed.data.baseSalary);
    if (baseSalary <= 0n) {
      return NextResponse.json(
        { error: "Gaji pokok harus lebih dari Rp 0." },
        { status: 400 }
      );
    }

    const effDate = new Date(`${parsed.data.effectiveFrom}T00:00:00.000Z`);

    // Fase 5.1: Cek aturan UMK/UMP aktif untuk peringatan kepatuhan upah minimum
    const umkRule = await prisma.ruleVersion.findFirst({
      where: {
        ruleType: "UMK",
        effectiveFrom: { lte: effDate },
        OR: [{ effectiveTo: null }, { effectiveTo: { gte: effDate } }],
      },
      orderBy: { effectiveFrom: "desc" },
    });

    const fixedWage =
      baseSalary +
      parseRupiah(parsed.data.allowancePosition) +
      parseRupiah(parsed.data.allowanceOther);
    let umkWarning: string | null = null;
    if (umkRule?.valueNumeric) {
      const umkMin = BigInt(Math.round(Number(umkRule.valueNumeric)));
      if (fixedWage < umkMin) {
        umkWarning = `Perhatian: Upah tetap (Rp ${fixedWage.toLocaleString("id-ID")}) berada di bawah referensi UMK (${umkRule.ruleCode}: Rp ${umkMin.toLocaleString("id-ID")}).`;
      }
    }

    const ipAddress =
      req.headers.get("x-real-ip") ||
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      null;

    const created = await prisma.$transaction(async (tx) => {
      const comp = await tx.employeeCompensation.create({
        data: {
          employeeId: empId,
          effectiveFrom: effDate,
          baseSalary,
          allowancePosition: parseRupiah(parsed.data.allowancePosition),
          allowanceTransport: parseRupiah(parsed.data.allowanceTransport),
          allowanceMeal: parseRupiah(parsed.data.allowanceMeal),
          allowanceOther: parseRupiah(parsed.data.allowanceOther),
          reason: parsed.data.reason,
          skNumber: parsed.data.skNumber || null,
          status: "pending",
          createdBy: session.id,
        },
      });

      await recordAuditLog(
        {
          userId: session.id,
          action: "CREATE",
          entity: "employee_compensations",
          entityId: comp.id,
          after: comp,
          ipAddress,
        },
        tx
      );
      return comp;
    });

    return NextResponse.json(
      {
        data: { id: created.id.toString(), status: created.status },
        umkWarning,
        message: "Pengajuan perubahan gaji tersimpan dan menunggu persetujuan Finance/Owner.",
      },
      { status: 201 }
    );
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Gagal menyimpan kompensasi.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAnyRole(session, ["admin", "finance", "owner"])) {
    return NextResponse.json(
      { error: "Hanya Finance, Owner, atau Admin yang dapat menyetujui perubahan gaji." },
      { status: 403 }
    );
  }

  const { id: rawId } = await context.params;
  let empId: bigint;
  try {
    empId = BigInt(rawId);
  } catch {
    return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });
  }

  try {
    await assertWritableLicense();
    const body = await req.json();
    const parsed = decideCompSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data tidak valid." },
        { status: 400 }
      );
    }

    const compId = BigInt(parsed.data.compensationId);
    const comp = await prisma.employeeCompensation.findFirst({
      where: { id: compId, employeeId: empId },
    });
    if (!comp) {
      return NextResponse.json(
        { error: "Data riwayat kompensasi tidak ditemukan." },
        { status: 404 }
      );
    }
    if (comp.status !== "pending") {
      return NextResponse.json(
        { error: "Perubahan gaji ini sudah diproses sebelumnya." },
        { status: 409 }
      );
    }

    // Fase 7.2: SoD — penginput tidak boleh menyetujui sendiri jika ada approver lain
    const approverCount = await prisma.user.count({
      where: {
        isActive: true,
        userRoles: {
          some: { role: { code: { in: ["admin", "finance", "owner"] } } },
        },
      },
    });
    if (approverCount >= 2 && comp.createdBy === session.id) {
      return NextResponse.json(
        {
          error:
            "Pemisahan Tugas (SoD): Pengaju perubahan gaji tidak dapat menyetujui pengajuannya sendiri.",
        },
        { status: 403 }
      );
    }

    const ipAddress =
      req.headers.get("x-real-ip") ||
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      null;

    await prisma.$transaction(async (tx) => {
      const updated = await tx.employeeCompensation.update({
        where: { id: compId },
        data: {
          status: parsed.data.decision,
          approvedBy: session.id,
          approvedAt: new Date(),
          rejectionNote:
            parsed.data.decision === "rejected"
              ? parsed.data.rejectionNote || "Ditolak"
              : null,
        },
      });

      // Sinkronkan ringkasan gaji di profil karyawan jika sudah efektif hari ini atau sebelumnya
      if (
        parsed.data.decision === "approved" &&
        comp.effectiveFrom <= new Date()
      ) {
        await tx.employee.update({
          where: { id: empId },
          data: {
            baseSalary: comp.baseSalary,
            allowancePosition: comp.allowancePosition,
            allowanceTransport: comp.allowanceTransport,
            allowanceMeal: comp.allowanceMeal,
          },
        });
      }

      await recordAuditLog(
        {
          userId: session.id,
          action: parsed.data.decision === "approved" ? "APPROVE" : "REJECT",
          entity: "employee_compensations",
          entityId: compId,
          before: comp,
          after: updated,
          ipAddress,
        },
        tx
      );
    });

    return NextResponse.json({
      message:
        parsed.data.decision === "approved"
          ? "Perubahan gaji disetujui dan aktif mulai tanggal efektif."
          : "Perubahan gaji ditolak.",
    });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Gagal memproses persetujuan gaji.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

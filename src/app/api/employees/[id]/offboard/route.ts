import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession, getTrustedClientIp, hasAnyRole } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";

const offboardSchema = z.object({
  resignDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal efektif keluar harus YYYY-MM-DD"),
  resignReason: z
    .string()
    .trim()
    .min(5, "Alasan keluar / PHK / habis kontrak minimal 5 karakter")
    .max(500),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session || !hasAnyRole(session, ["admin", "hr"])) {
    return NextResponse.json(
      { error: "Hanya HR atau Admin yang dapat memproses offboarding karyawan." },
      { status: 403 }
    );
  }

  const { id: rawId } = await context.params;
  if (!/^\d+$/.test(rawId)) {
    return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });
  }
  const empId = BigInt(rawId);

  try {
    await assertWritableLicense();
    const body = await req.json();
    const parsed = offboardSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data offboarding tidak valid." },
        { status: 400 }
      );
    }

    const emp = await prisma.employee.findFirst({
      where: { id: empId, deletedAt: null },
      include: {
        loans: { where: { status: "aktif", remaining: { gt: 0n } } },
      },
    });
    if (!emp) {
      return NextResponse.json({ error: "Karyawan tidak ditemukan." }, { status: 404 });
    }
    if (emp.status === "resign") {
      return NextResponse.json(
        { error: "Karyawan ini sudah berstatus resign / offboarded." },
        { status: 409 }
      );
    }

    const resignDate = new Date(`${parsed.data.resignDate}T00:00:00.000Z`);
    if (resignDate < emp.hireDate) {
      return NextResponse.json(
        { error: "Tanggal keluar tidak boleh lebih awal dari tanggal masuk." },
        { status: 400 }
      );
    }

    const ipAddress = getTrustedClientIp(req.headers);

    await prisma.$transaction(async (tx) => {
      const updated = await tx.employee.update({
        where: { id: empId },
        data: {
          status: "resign",
          resignDate,
          resignReason: parsed.data.resignReason,
        },
      });

      // Tutup penempatan aktif per tanggal keluar (sehingga masih masuk pro-rata & Pasal 17 final di bulan keluar)
      await tx.placement.updateMany({
        where: { employeeId: empId, status: "aktif" },
        data: {
          status: "selesai",
          endDate: resignDate,
        },
      });

      // Nonaktifkan akun login & cabut semua sesi aktif karyawan
      const linkedUser = await tx.user.findUnique({
        where: { employeeId: empId },
        select: { id: true },
      });
      if (linkedUser && linkedUser.id !== session.id) {
        await tx.user.update({
          where: { id: linkedUser.id },
          data: { isActive: false },
        });
        await tx.userSession.updateMany({
          where: { userId: linkedUser.id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      await recordAuditLog(
        {
          userId: session.id,
          action: "OFFBOARD",
          entity: "employees",
          entityId: empId,
          before: { status: emp.status },
          after: {
            status: updated.status,
            resignDate: parsed.data.resignDate,
            resignReason: parsed.data.resignReason,
            remainingLoansCount: emp.loans.length,
          },
          ipAddress,
        },
        tx
      );
    });

    const loanWarning =
      emp.loans.length > 0
        ? `Perhatian: Karyawan masih memiliki ${emp.loans.length} kasbon aktif yang belum lunas. Pastikan diperhitungkan pada payroll final.`
        : null;

    return NextResponse.json({
      ok: true,
      loanWarning,
      message:
        "Offboarding selesai: status diubah ke Resign, penempatan aktif ditutup pada tanggal keluar, akses login dinonaktifkan, dan payroll bulan keluar otomatis menghitung pro-rata & rekonsiliasi PPh 21 Pasal 17.",
    });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Gagal memproses offboarding.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

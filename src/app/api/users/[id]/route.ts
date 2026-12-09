import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";
import {
  ensureInternalHoPlacement,
  HO_ROLE_POSITIONS,
  INTERNAL_HO_CLIENT_CODE,
  isHoRole,
} from "@/lib/ho-placement";

const patchUserSchema = z.object({
  roleCode: z
    .enum(["admin", "owner", "hr", "finance", "marketing", "manajer", "karyawan"])
    .optional(),
  isActive: z.boolean().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!session.roles.includes("admin")) {
    return NextResponse.json(
      { error: "Hanya Administrator yang dapat mengubah hak akses pengguna." },
      { status: 403 }
    );
  }

  const { id: rawId } = await context.params;
  let targetUserId: bigint;
  try {
    targetUserId = BigInt(rawId);
  } catch {
    return NextResponse.json({ error: "ID pengguna tidak valid." }, { status: 400 });
  }

  try {
    await assertWritableLicense();
    const body = await req.json();
    const parsed = patchUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data tidak valid." },
        { status: 400 }
      );
    }

    if (
      targetUserId === session.id &&
      (parsed.data.isActive === false ||
        (parsed.data.roleCode && parsed.data.roleCode !== "admin"))
    ) {
      return NextResponse.json(
        { error: "Anda tidak dapat menonaktifkan atau menurunkan role akun Anda sendiri." },
        { status: 409 }
      );
    }

    const before = await prisma.user.findUnique({
      where: { id: targetUserId },
      include: { userRoles: { include: { role: { select: { code: true } } } } },
    });
    if (!before) {
      return NextResponse.json({ error: "Pengguna tidak ditemukan." }, { status: 404 });
    }

    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;

    await prisma.$transaction(async (tx) => {
      if (parsed.data.roleCode) {
        const role = await tx.role.findUnique({
          where: { code: parsed.data.roleCode },
        });
        if (!role) throw new Error("Role tidak ditemukan.");
        await tx.userRole.deleteMany({ where: { userId: targetUserId } });
        await tx.userRole.create({
          data: { userId: targetUserId, roleId: role.id },
        });

        // Sinkronisasi penempatan & jabatan Head Office (HO) saat role karyawan diubah
        if (before.employeeId && isHoRole(parsed.data.roleCode)) {
          const activePlacement = await tx.placement.findFirst({
            where: { employeeId: before.employeeId, status: "aktif" },
            include: { client: { select: { code: true } } },
          });
          const nextPosition = HO_ROLE_POSITIONS[parsed.data.roleCode];
          if (!activePlacement) {
            await ensureInternalHoPlacement(tx, {
              employeeId: before.employeeId,
              roleCode: parsed.data.roleCode,
              startDate: new Date(),
            });
          } else if (
            activePlacement.client.code === INTERNAL_HO_CLIENT_CODE &&
            activePlacement.position !== nextPosition
          ) {
            await tx.placement.update({
              where: { id: activePlacement.id },
              data: { position: nextPosition },
            });
            await tx.positionHistory.create({
              data: {
                employeeId: before.employeeId,
                position: nextPosition,
                effectiveDate: new Date(),
              },
            });
          }
        }
      }

      if (parsed.data.isActive !== undefined) {
        await tx.user.update({
          where: { id: targetUserId },
          data: { isActive: parsed.data.isActive },
        });
      }

      await recordAuditLog(
        {
          userId: session.id,
          action: "UPDATE",
          entity: "users",
          entityId: targetUserId,
          before: {
            isActive: before.isActive,
            roles: before.userRoles.map((ur) => ur.role.code),
          },
          after: {
            isActive: parsed.data.isActive ?? before.isActive,
            roles: parsed.data.roleCode
              ? [parsed.data.roleCode]
              : before.userRoles.map((ur) => ur.role.code),
          },
          ipAddress,
        },
        tx
      );
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[PATCH /api/users/[id]]", err);
    const knownMessages = [
      "Role tidak ditemukan.",
      "Lisensi aplikasi dalam mode read-only atau tidak aktif. Hubungi administrator untuk perpanjangan.",
    ];
    const message =
      err instanceof Error && knownMessages.includes(err.message)
        ? err.message
        : "Terjadi kesalahan saat memperbarui data pengguna. Silakan coba lagi.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE() {
  return NextResponse.json(
    {
      error:
        "Akun pengguna tidak dapat dihapus permanen demi menjaga integritas riwayat aktivitas (audit log). Gunakan fitur Nonaktifkan sebagai gantinya.",
    },
    { status: 405 }
  );
}

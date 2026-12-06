import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession, hasAnyRole } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";

const patchPlacementSchema = z.object({
  status: z.enum(["aktif", "selesai", "dibatalkan"]),
  endDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal selesai YYYY-MM-DD")
    .optional()
    .or(z.literal(""))
    .nullable(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string; placementId: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAnyRole(session, ["admin", "hr"])) {
    return NextResponse.json(
      { error: "Anda tidak memiliki izin mengubah penempatan." },
      { status: 403 }
    );
  }

  const { id: rawEmpId, placementId: rawPlacementId } = await context.params;
  let employeeId: bigint;
  let placementId: bigint;
  try {
    employeeId = BigInt(rawEmpId);
    placementId = BigInt(rawPlacementId);
  } catch {
    return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });
  }

  try {
    await assertWritableLicense();
    const before = await prisma.placement.findFirst({
      where: { id: placementId, employeeId },
    });
    if (!before) {
      return NextResponse.json(
        { error: "Penempatan tidak ditemukan." },
        { status: 404 }
      );
    }

    const body = await req.json();
    const parsed = patchPlacementSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data tidak valid." },
        { status: 400 }
      );
    }

    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;

    const updated = await prisma.$transaction(async (tx) => {
      const p = await tx.placement.update({
        where: { id: placementId },
        data: {
          status: parsed.data.status,
          endDate:
            parsed.data.endDate !== undefined
              ? parsed.data.endDate
                ? new Date(`${parsed.data.endDate}T00:00:00.000Z`)
                : null
              : before.endDate ?? new Date(),
        },
      });

      await recordAuditLog(
        {
          userId: session.id,
          action: "UPDATE",
          entity: "placements",
          entityId: p.id,
          before,
          after: p,
          ipAddress,
        },
        tx
      );

      return p;
    });

    return NextResponse.json({
      data: {
        id: updated.id.toString(),
        status: updated.status,
        endDate: updated.endDate?.toISOString() || null,
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.includes("placements_no_overlap") || msg.includes("23P01")) {
      return NextResponse.json(
        {
          error:
            "Rentang tanggal penempatan aktif bertabrakan dengan penempatan lain.",
        },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { error: msg || "Gagal memperbarui penempatan." },
      { status: 500 }
    );
  }
}

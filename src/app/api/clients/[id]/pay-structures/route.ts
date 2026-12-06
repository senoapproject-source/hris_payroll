import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession, hasAnyRole } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";

const createStructureSchema = z.object({
  componentId: z.coerce.number().int().positive("Komponen gaji wajib dipilih"),
  amount: z.coerce
    .number()
    .int("Nominal harus rupiah utuh (bilangan bulat)")
    .min(0, "Nominal tidak boleh negatif"),
  effectiveFrom: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal berlaku YYYY-MM-DD"),
  placementId: z.string().optional().nullable(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAnyRole(session, ["admin", "hr", "finance"])) {
    return NextResponse.json(
      { error: "Anda tidak memiliki izin mengatur struktur gaji client." },
      { status: 403 }
    );
  }

  const { id: rawId } = await context.params;
  let clientId: bigint;
  try {
    clientId = BigInt(rawId);
  } catch {
    return NextResponse.json({ error: "ID client tidak valid." }, { status: 400 });
  }

  try {
    await assertWritableLicense();
    const body = await req.json();
    const parsed = createStructureSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data tidak valid." },
        { status: 400 }
      );
    }

    const placementId =
      parsed.data.placementId && parsed.data.placementId.trim()
        ? BigInt(parsed.data.placementId)
        : null;

    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;

    const created = await prisma.$transaction(async (tx) => {
      const row = await tx.clientPayStructure.create({
        data: {
          clientId,
          placementId,
          componentId: parsed.data.componentId,
          amount: BigInt(parsed.data.amount),
          effectiveFrom: new Date(`${parsed.data.effectiveFrom}T00:00:00.000Z`),
          effectiveTo: null,
        },
        include: { component: true },
      });

      await recordAuditLog(
        {
          userId: session.id,
          action: "CREATE",
          entity: "client_pay_structures",
          entityId: row.id,
          after: row,
          ipAddress,
        },
        tx
      );

      return row;
    });

    return NextResponse.json(
      {
        data: {
          id: created.id.toString(),
          componentName: created.component.name,
          amount: created.amount.toString(),
        },
      },
      { status: 201 }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal menyimpan struktur gaji.";
    return NextResponse.json({ error: message }, { status: 500 });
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
  if (!hasAnyRole(session, ["admin", "hr", "finance"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id: rawClientId } = await context.params;
  const { searchParams } = new URL(req.url);
  const rawStructureId = searchParams.get("structureId") || "";

  let clientId: bigint;
  let structureId: bigint;
  try {
    clientId = BigInt(rawClientId);
    structureId = BigInt(rawStructureId);
  } catch {
    return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });
  }

  try {
    await assertWritableLicense();
    const before = await prisma.clientPayStructure.findFirst({
      where: { id: structureId, clientId },
    });
    if (!before) {
      return NextResponse.json({ error: "Komponen tidak ditemukan." }, { status: 404 });
    }

    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;

    await prisma.$transaction(async (tx) => {
      await tx.clientPayStructure.delete({ where: { id: structureId } });
      await recordAuditLog(
        {
          userId: session.id,
          action: "DELETE",
          entity: "client_pay_structures",
          entityId: structureId,
          before,
          ipAddress,
        },
        tx
      );
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal menghapus komponen gaji.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession, hasAnyRole } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";
import { isValidNpwp, isValidOfficePhone } from "@/lib/input-format";

const updateClientSchema = z.object({
  name: z.string().trim().min(2, "Nama client wajib diisi").max(160).optional(),
  npwp: z
    .string()
    .trim()
    .optional()
    .nullable()
    .refine((v) => !v || isValidNpwp(v), "NPWP client harus 15 atau 16 digit"),
  address: z.string().trim().optional().nullable(),
  picName: z.string().trim().max(120).optional().nullable(),
  picPhone: z
    .string()
    .trim()
    .optional()
    .nullable()
    .refine(
      (v) => !v || isValidOfficePhone(v),
      "Nomor telepon PIC harus 7-15 digit angka"
    ),
  picEmail: z
    .string()
    .trim()
    .email("Format email PIC tidak valid")
    .max(160)
    .optional()
    .or(z.literal(""))
    .nullable(),
  status: z.enum(["aktif", "nonaktif"]).optional(),
});

function parseId(raw: string): bigint | null {
  try {
    return BigInt(raw);
  } catch {
    return null;
  }
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAnyRole(session, ["admin", "owner", "hr", "finance", "marketing"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id: rawId } = await context.params;
  const id = parseId(rawId);
  if (!id) {
    return NextResponse.json({ error: "ID client tidak valid." }, { status: 400 });
  }

  const client = await prisma.client.findFirst({
    where: { id, deletedAt: null },
    include: {
      contracts: { orderBy: { endDate: "desc" } },
      _count: { select: { placements: { where: { status: "aktif" } } } },
    },
  });

  if (!client) {
    return NextResponse.json({ error: "Client tidak ditemukan." }, { status: 404 });
  }

  return NextResponse.json({
    data: {
      id: client.id.toString(),
      code: client.code,
      name: client.name,
      npwp: client.npwp,
      address: client.address,
      picName: client.picName,
      picPhone: client.picPhone,
      picEmail: client.picEmail,
      status: client.status,
      activePlacements: client._count.placements,
      contracts: client.contracts.map((ct) => ({
        id: ct.id.toString(),
        contractNo: ct.contractNo,
        startDate: ct.startDate.toISOString(),
        endDate: ct.endDate.toISOString(),
        feeType: ct.feeType,
        feeValue: ct.feeValue.toString(),
        documentPath: ct.documentPath,
      })),
    },
  });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAnyRole(session, ["admin", "hr", "marketing"])) {
    return NextResponse.json(
      { error: "Anda tidak memiliki izin mengubah client." },
      { status: 403 }
    );
  }

  const { id: rawId } = await context.params;
  const id = parseId(rawId);
  if (!id) {
    return NextResponse.json({ error: "ID client tidak valid." }, { status: 400 });
  }

  try {
    await assertWritableLicense();
    const body = await req.json();
    const parsed = updateClientSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data tidak valid." },
        { status: 400 }
      );
    }

    const before = await prisma.client.findFirst({
      where: { id, deletedAt: null },
    });
    if (!before) {
      return NextResponse.json({ error: "Client tidak ditemukan." }, { status: 404 });
    }

    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;

    const updated = await prisma.$transaction(async (tx) => {
      const client = await tx.client.update({
        where: { id },
        data: {
          ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
          ...(parsed.data.npwp !== undefined ? { npwp: parsed.data.npwp || null } : {}),
          ...(parsed.data.address !== undefined
            ? { address: parsed.data.address || null }
            : {}),
          ...(parsed.data.picName !== undefined
            ? { picName: parsed.data.picName || null }
            : {}),
          ...(parsed.data.picPhone !== undefined
            ? { picPhone: parsed.data.picPhone || null }
            : {}),
          ...(parsed.data.picEmail !== undefined
            ? { picEmail: parsed.data.picEmail || null }
            : {}),
          ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),
        },
      });

      await recordAuditLog(
        {
          userId: session.id,
          action: "UPDATE",
          entity: "clients",
          entityId: client.id,
          before,
          after: client,
          ipAddress,
        },
        tx
      );

      return client;
    });

    return NextResponse.json({
      data: {
        ...updated,
        id: updated.id.toString(),
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal memperbarui client.";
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
  if (!hasAnyRole(session, ["admin", "hr", "marketing"])) {
    return NextResponse.json(
      { error: "Anda tidak memiliki izin menghapus client." },
      { status: 403 }
    );
  }

  const { id: rawId } = await context.params;
  const id = parseId(rawId);
  if (!id) {
    return NextResponse.json({ error: "ID client tidak valid." }, { status: 400 });
  }

  try {
    await assertWritableLicense();
    const before = await prisma.client.findFirst({
      where: { id, deletedAt: null },
      include: {
        _count: { select: { placements: { where: { status: "aktif" } } } },
      },
    });
    if (!before) {
      return NextResponse.json({ error: "Client tidak ditemukan." }, { status: 404 });
    }
    if (before._count.placements > 0) {
      return NextResponse.json(
        {
          error: `Client tidak dapat dihapus karena masih memiliki ${before._count.placements} penempatan aktif.`,
        },
        { status: 409 }
      );
    }

    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;

    await prisma.$transaction(async (tx) => {
      const deleted = await tx.client.update({
        where: { id },
        data: { deletedAt: new Date(), status: "nonaktif" },
      });

      await recordAuditLog(
        {
          userId: session.id,
          action: "DELETE",
          entity: "clients",
          entityId: id,
          before,
          after: deleted,
          ipAddress,
        },
        tx
      );
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal menghapus client.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

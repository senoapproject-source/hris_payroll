import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession, hasAnyRole } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";

const rateCardItemSchema = z.object({
  position: z.string().trim().min(1).max(100),
  monthlyRate: z
    .union([z.string(), z.number()])
    .transform((v) => String(v).replace(/[^\d]/g, "").trim())
    .refine((v) => v.length > 0 && BigInt(v) > 0n, "Tarif bulanan harus > 0"),
  quota: z.coerce.number().int().min(1).optional().nullable(),
});

const updateContractSchema = z
  .object({
    docType: z
      .enum(["PKS_PAYUNG", "PPJP", "ADDENDUM", "LOI_MOU", "PERFORMANCE_BOND"])
      .optional(),
    parentContractId: z.string().optional().nullable(),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    contractValue: z.union([z.string(), z.number()]).optional().nullable(),
    headcountQuota: z.coerce.number().int().min(1).optional().nullable(),
    paymentTermsDays: z.coerce.number().int().min(0).max(365).optional(),
    feeType: z.enum(["percent", "fixed_per_employee", "fixed_monthly", "rate_card"]),
    feeValue: z
      .union([z.string(), z.number()])
      .optional()
      .default(0)
      .transform((v) => String(v).replace(/[^\d]/g, "").trim() || "0"),
    notes: z.string().trim().max(1000).optional().nullable(),
    rateCards: z.array(rateCardItemSchema).optional(),
  })
  .refine((d) => d.endDate >= d.startDate, {
    message: "Tanggal berakhir harus sama atau setelah tanggal mulai.",
    path: ["endDate"],
  })
  .refine((d) => !(d.feeType === "percent" && BigInt(d.feeValue) > 10000n), {
    message: "Management fee persentase maksimal 100% (10000 basis poin).",
    path: ["feeValue"],
  });

function parseOptionalBigInt(val: string | number | null | undefined): bigint | null {
  if (val === null || val === undefined) return null;
  const cleaned = String(val).replace(/[^\d]/g, "").trim();
  if (!cleaned) return null;
  return BigInt(cleaned);
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string; contractId: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAnyRole(session, ["admin", "hr", "marketing"])) {
    return NextResponse.json(
      { error: "Anda tidak memiliki izin mengubah kontrak client." },
      { status: 403 }
    );
  }

  const { id: rawClientId, contractId: rawContractId } = await context.params;
  let clientId: bigint;
  let contractId: bigint;
  try {
    clientId = BigInt(rawClientId);
    contractId = BigInt(rawContractId);
  } catch {
    return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });
  }

  try {
    await assertWritableLicense();
    const before = await prisma.clientContract.findFirst({
      where: { id: contractId, clientId },
    });
    if (!before) {
      return NextResponse.json({ error: "Kontrak tidak ditemukan." }, { status: 404 });
    }

    const body = await req.json();
    const parsed = updateContractSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data kontrak tidak valid." },
        { status: 400 }
      );
    }

    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;

    const updated = await prisma.$transaction(async (tx) => {
      if (parsed.data.rateCards !== undefined) {
        await tx.clientContractRateCard.deleteMany({
          where: { contractId },
        });
      }

      const contract = await tx.clientContract.update({
        where: { id: contractId },
        data: {
          ...(parsed.data.docType ? { docType: parsed.data.docType } : {}),
          ...(parsed.data.parentContractId !== undefined
            ? {
                parentContractId: parsed.data.parentContractId
                  ? BigInt(parsed.data.parentContractId)
                  : null,
              }
            : {}),
          startDate: new Date(`${parsed.data.startDate}T00:00:00.000Z`),
          endDate: new Date(`${parsed.data.endDate}T00:00:00.000Z`),
          ...(parsed.data.contractValue !== undefined
            ? { contractValue: parseOptionalBigInt(parsed.data.contractValue) }
            : {}),
          ...(parsed.data.headcountQuota !== undefined
            ? { headcountQuota: parsed.data.headcountQuota || null }
            : {}),
          ...(parsed.data.paymentTermsDays !== undefined
            ? { paymentTermsDays: parsed.data.paymentTermsDays }
            : {}),
          feeType: parsed.data.feeType,
          feeValue: BigInt(parsed.data.feeValue),
          ...(parsed.data.notes !== undefined
            ? { notes: parsed.data.notes || null }
            : {}),
          ...(parsed.data.rateCards && parsed.data.rateCards.length > 0
            ? {
                rateCards: {
                  create: parsed.data.rateCards.map((rc) => ({
                    position: rc.position,
                    monthlyRate: BigInt(rc.monthlyRate),
                    quota: rc.quota || null,
                  })),
                },
              }
            : {}),
        },
        include: { rateCards: true },
      });

      await recordAuditLog(
        {
          userId: session.id,
          action: "UPDATE",
          entity: "client_contracts",
          entityId: contract.id,
          before,
          after: contract,
          ipAddress,
        },
        tx
      );

      return contract;
    });

    return NextResponse.json({
      data: {
        id: updated.id.toString(),
        clientId: updated.clientId.toString(),
        contractNo: updated.contractNo,
        startDate: updated.startDate.toISOString(),
        endDate: updated.endDate.toISOString(),
        feeType: updated.feeType,
        feeValue: updated.feeValue.toString(),
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal memperbarui kontrak client.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string; contractId: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAnyRole(session, ["admin", "hr", "marketing"])) {
    return NextResponse.json(
      { error: "Anda tidak memiliki izin menghapus kontrak client." },
      { status: 403 }
    );
  }

  const { id: rawClientId, contractId: rawContractId } = await context.params;
  let clientId: bigint;
  let contractId: bigint;
  try {
    clientId = BigInt(rawClientId);
    contractId = BigInt(rawContractId);
  } catch {
    return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });
  }

  try {
    await assertWritableLicense();
    const before = await prisma.clientContract.findFirst({
      where: { id: contractId, clientId },
      include: { _count: { select: { placements: true } } },
    });
    if (!before) {
      return NextResponse.json({ error: "Kontrak tidak ditemukan." }, { status: 404 });
    }
    if (before._count.placements > 0) {
      return NextResponse.json(
        {
          error: `Kontrak tidak bisa dihapus karena digunakan oleh ${before._count.placements} data penempatan.`,
        },
        { status: 409 }
      );
    }

    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;

    await prisma.$transaction(async (tx) => {
      await tx.clientContract.delete({ where: { id: contractId } });
      await recordAuditLog(
        {
          userId: session.id,
          action: "DELETE",
          entity: "client_contracts",
          entityId: contractId,
          before,
          ipAddress,
        },
        tx
      );
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal menghapus kontrak client.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

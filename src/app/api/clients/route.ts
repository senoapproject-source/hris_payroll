import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession, hasAnyRole } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";
import { assertInitialSetupCompleted, generateNextNumber } from "@/lib/numbering";
import { INTERNAL_HO_CLIENT_CODE } from "@/lib/ho-placement";
import { isValidNpwp, isValidOfficePhone } from "@/lib/input-format";

const createClientSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, "Kode client minimal 2 karakter")
    .max(20, "Kode client maksimal 20 karakter")
    .regex(/^[A-Za-z0-9_-]+$/, "Kode hanya boleh huruf, angka, -, atau _")
    .transform((v) => v.toUpperCase())
    .optional()
    .or(z.literal("")),
  name: z.string().trim().min(2, "Nama client wajib diisi").max(160),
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
  status: z.enum(["aktif", "nonaktif"]).default("aktif"),
  initialContract: z
    .object({
      startDate: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal mulai kontrak YYYY-MM-DD"),
      endDate: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal berakhir kontrak YYYY-MM-DD"),
      feeType: z.enum(["percent", "fixed_per_employee"]),
      feeValue: z.coerce.number().int().min(0),
    })
    .refine((c) => c.endDate >= c.startDate, {
      message: "Tanggal berakhir kontrak harus sama atau setelah tanggal mulai.",
      path: ["endDate"],
    })
    .refine((c) => !(c.feeType === "percent" && c.feeValue > 10000), {
      message: "Management fee persentase maksimal 100%.",
      path: ["feeValue"],
    })
    .optional()
    .nullable(),
});

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAnyRole(session, ["admin", "owner", "hr", "finance", "marketing"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim();
  const status = searchParams.get("status")?.trim();

  const clients = await prisma.client.findMany({
    where: {
      deletedAt: null,
      code: { not: INTERNAL_HO_CLIENT_CODE },
      ...(status && status !== "all" ? { status } : {}),
      ...(q
        ? {
            OR: [
              { code: { contains: q, mode: "insensitive" } },
              { name: { contains: q, mode: "insensitive" } },
              { picName: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    orderBy: { name: "asc" },
    include: {
      _count: {
        select: {
          contracts: true,
          placements: { where: { status: "aktif" } },
        },
      },
      contracts: {
        orderBy: { endDate: "desc" },
        take: 1,
      },
    },
  });

  return NextResponse.json({
    data: clients.map((c) => ({
      id: c.id.toString(),
      code: c.code,
      name: c.name,
      npwp: c.npwp,
      address: c.address,
      picName: c.picName,
      picPhone: c.picPhone,
      picEmail: c.picEmail,
      status: c.status,
      activePlacements: c._count.placements,
      totalContracts: c._count.contracts,
      latestContract: c.contracts[0]
        ? {
            id: c.contracts[0].id.toString(),
            contractNo: c.contracts[0].contractNo,
            startDate: c.contracts[0].startDate.toISOString(),
            endDate: c.contracts[0].endDate.toISOString(),
            feeType: c.contracts[0].feeType,
            feeValue: c.contracts[0].feeValue.toString(),
          }
        : null,
    })),
  });
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAnyRole(session, ["admin", "hr", "marketing"])) {
    return NextResponse.json(
      { error: "Anda tidak memiliki izin menambah client." },
      { status: 403 }
    );
  }

  try {
    await assertWritableLicense();
    await assertInitialSetupCompleted();
    const body = await req.json();
    const parsed = createClientSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data tidak valid." },
        { status: 400 }
      );
    }

    const manualCode = parsed.data.code?.trim() || null;
    if (manualCode) {
      const existing = await prisma.client.findUnique({
        where: { code: manualCode },
      });
      if (existing) {
        return NextResponse.json(
          { error: `Kode client "${manualCode}" sudah terdaftar.` },
          { status: 409 }
        );
      }
    }

    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;

    const created = await prisma.$transaction(async (tx) => {
      const finalCode =
        manualCode ||
        (await generateNextNumber(tx, "client_code_format", new Date(), session.id));

      const client = await tx.client.create({
        data: {
          code: finalCode,
          name: parsed.data.name,
          npwp: parsed.data.npwp || null,
          address: parsed.data.address || null,
          picName: parsed.data.picName || null,
          picPhone: parsed.data.picPhone || null,
          picEmail: parsed.data.picEmail || null,
          status: parsed.data.status,
        },
      });

      await recordAuditLog(
        {
          userId: session.id,
          action: "CREATE",
          entity: "clients",
          entityId: client.id,
          after: client,
          ipAddress,
        },
        tx
      );

      if (parsed.data.initialContract) {
        const ic = parsed.data.initialContract;
        const cStart = new Date(`${ic.startDate}T00:00:00.000Z`);
        const contractNo = await generateNextNumber(
          tx,
          "client_contract_format",
          cStart,
          session.id
        );
        const ct = await tx.clientContract.create({
          data: {
            clientId: client.id,
            contractNo,
            startDate: cStart,
            endDate: new Date(`${ic.endDate}T00:00:00.000Z`),
            feeType: ic.feeType,
            feeValue: BigInt(ic.feeValue),
          },
        });
        await recordAuditLog(
          {
            userId: session.id,
            action: "CREATE",
            entity: "client_contracts",
            entityId: ct.id,
            after: ct,
            ipAddress,
          },
          tx
        );
      }

      return client;
    });

    return NextResponse.json(
      {
        data: {
          ...created,
          id: created.id.toString(),
        },
      },
      { status: 201 }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal menyimpan data client.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

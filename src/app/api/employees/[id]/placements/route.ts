import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession, hasAnyRole } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";

const placementSchema = z
  .object({
    clientId: z.string().min(1, "Client wajib dipilih"),
    contractId: z.string().min(1, "Kontrak client wajib dipilih"),
    location: z.string().trim().min(2, "Lokasi penempatan wajib diisi").max(120),
    position: z.string().trim().min(2, "Jabatan wajib diisi").max(100),
    startDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal mulai YYYY-MM-DD"),
    endDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal selesai YYYY-MM-DD")
      .optional()
      .or(z.literal(""))
      .nullable(),
  })
  .refine((d) => !(d.endDate && d.endDate < d.startDate), {
    message: "Tanggal selesai harus sama atau setelah tanggal mulai.",
    path: ["endDate"],
  });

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
      { error: "Anda tidak memiliki izin membuat penempatan." },
      { status: 403 }
    );
  }

  const { id: rawId } = await context.params;
  let employeeId: bigint;
  try {
    employeeId = BigInt(rawId);
  } catch {
    return NextResponse.json({ error: "ID karyawan tidak valid." }, { status: 400 });
  }

  try {
    await assertWritableLicense();
    const body = await req.json();
    const parsed = placementSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data penempatan tidak valid." },
        { status: 400 }
      );
    }

    let clientId: bigint;
    let contractId: bigint;
    try {
      clientId = BigInt(parsed.data.clientId);
      contractId = BigInt(parsed.data.contractId);
    } catch {
      return NextResponse.json(
        { error: "ID client atau kontrak tidak valid." },
        { status: 400 }
      );
    }

    const [emp, contract] = await Promise.all([
      prisma.employee.findFirst({ where: { id: employeeId, deletedAt: null } }),
      prisma.clientContract.findFirst({ where: { id: contractId, clientId } }),
    ]);

    if (!emp) {
      return NextResponse.json({ error: "Karyawan tidak ditemukan." }, { status: 404 });
    }
    if (!contract) {
      return NextResponse.json(
        { error: "Kontrak client tidak ditemukan atau tidak sesuai dengan client." },
        { status: 400 }
      );
    }

    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;

    const startDate = new Date(`${parsed.data.startDate}T00:00:00.000Z`);
    const endDate = parsed.data.endDate
      ? new Date(`${parsed.data.endDate}T00:00:00.000Z`)
      : null;

    const created = await prisma.$transaction(async (tx) => {
      const placement = await tx.placement.create({
        data: {
          employeeId,
          clientId,
          contractId,
          location: parsed.data.location,
          position: parsed.data.position,
          startDate,
          endDate,
          status: "aktif",
        },
      });

      await tx.positionHistory.create({
        data: {
          employeeId,
          position: parsed.data.position,
          effectiveDate: startDate,
        },
      });

      await recordAuditLog(
        {
          userId: session.id,
          action: "CREATE",
          entity: "placements",
          entityId: placement.id,
          after: placement,
          ipAddress,
        },
        tx
      );

      return placement;
    });

    return NextResponse.json(
      {
        data: {
          id: created.id.toString(),
          location: created.location,
          position: created.position,
          status: created.status,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.includes("placements_no_overlap") || msg.includes("23P01")) {
      return NextResponse.json(
        {
          error:
            "Karyawan sudah memiliki penempatan aktif dengan rentang tanggal yang tumpang tindih. Selesaikan penempatan lama terlebih dahulu.",
        },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { error: msg || "Gagal menyimpan penempatan." },
      { status: 500 }
    );
  }
}

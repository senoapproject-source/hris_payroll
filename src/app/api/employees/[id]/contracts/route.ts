import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession, hasAnyRole } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";
import { assertInitialSetupCompleted, generateNextNumber } from "@/lib/numbering";

const empContractSchema = z
  .object({
    contractNo: z
      .string()
      .trim()
      .min(3, "Nomor kontrak minimal 3 karakter")
      .max(60)
      .optional()
      .or(z.literal("")),
    contractType: z.enum(["PKWT", "PKWTT"]),
    startDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal mulai YYYY-MM-DD"),
    endDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal berakhir YYYY-MM-DD")
      .optional()
      .or(z.literal(""))
      .nullable(),
  })
  .refine((d) => !(d.contractType === "PKWT" && !d.endDate), {
    message: "Tanggal berakhir wajib diisi untuk kontrak PKWT.",
    path: ["endDate"],
  })
  .refine((d) => !(d.endDate && d.endDate < d.startDate), {
    message: "Tanggal berakhir harus sama atau setelah tanggal mulai.",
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
      { error: "Anda tidak memiliki izin menambah kontrak karyawan." },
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
    await assertInitialSetupCompleted();
    const emp = await prisma.employee.findFirst({
      where: { id: employeeId, deletedAt: null },
    });
    if (!emp) {
      return NextResponse.json({ error: "Karyawan tidak ditemukan." }, { status: 404 });
    }

    const body = await req.json();
    const parsed = empContractSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data kontrak tidak valid." },
        { status: 400 }
      );
    }

    const manualNo = parsed.data.contractNo?.trim() || null;
    if (manualNo) {
      const dup = await prisma.employmentContract.findUnique({
        where: { contractNo: manualNo },
      });
      if (dup) {
        return NextResponse.json(
          { error: `Nomor kontrak "${manualNo}" sudah terdaftar.` },
          { status: 409 }
        );
      }
    }

    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;

    const startDate = new Date(`${parsed.data.startDate}T00:00:00.000Z`);
    const endDate =
      parsed.data.contractType === "PKWTT" || !parsed.data.endDate
        ? null
        : new Date(`${parsed.data.endDate}T00:00:00.000Z`);

    // Jagaan: karyawan yang sudah PKWTT (Tetap) tidak boleh ditambah kontrak baru,
    // dan kontrak baru tidak boleh tumpang tindih dengan kontrak PKWT yang masih aktif.
    const existingContracts = await prisma.employmentContract.findMany({
      where: { employeeId },
      orderBy: { startDate: "desc" },
    });

    const existingPkwtt = existingContracts.find(
      (c) => c.contractType === "PKWTT" || c.endDate === null
    );
    if (existingPkwtt) {
      return NextResponse.json(
        {
          error: `Karyawan ini sudah berstatus PKWTT / Tetap (${existingPkwtt.contractNo}) sehingga tidak dapat ditambahkan kontrak kerja baru.`,
        },
        { status: 409 }
      );
    }

    const overlapping = existingContracts.find((c) => {
      const cStart = c.startDate.getTime();
      const cEnd = c.endDate ? c.endDate.getTime() : Number.POSITIVE_INFINITY;
      const nStart = startDate.getTime();
      const nEnd = endDate ? endDate.getTime() : Number.POSITIVE_INFINITY;
      return nStart <= cEnd && cStart <= nEnd;
    });
    if (overlapping) {
      return NextResponse.json(
        {
          error: `Periode kontrak baru bertabrakan dengan kontrak yang sudah ada (${overlapping.contractNo}). Kontrak perpanjangan/pengangkatan harus dimulai setelah tanggal berakhir kontrak sebelumnya.`,
        },
        { status: 409 }
      );
    }

    const created = await prisma.$transaction(async (tx) => {
      const finalNo =
        manualNo ||
        (await generateNextNumber(
          tx,
          "employee_contract_format",
          startDate,
          session.id
        ));

      const ct = await tx.employmentContract.create({
        data: {
          employeeId,
          contractNo: finalNo,
          contractType: parsed.data.contractType,
          startDate,
          endDate,
        },
      });

      await recordAuditLog(
        {
          userId: session.id,
          action: "CREATE",
          entity: "employment_contracts",
          entityId: ct.id,
          after: ct,
          ipAddress,
        },
        tx
      );

      return ct;
    });

    return NextResponse.json(
      {
        data: {
          id: created.id.toString(),
          contractNo: created.contractNo,
          contractType: created.contractType,
          startDate: created.startDate.toISOString(),
          endDate: created.endDate?.toISOString() || null,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal menyimpan kontrak karyawan.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

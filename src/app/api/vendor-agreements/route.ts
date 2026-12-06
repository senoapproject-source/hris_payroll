import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession, hasAnyRole } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";

const createVendorAgreementSchema = z
  .object({
    agreementNo: z.string().trim().min(3, "Nomor perjanjian minimal 3 karakter").max(60),
    category: z.enum([
      "pengadaan",
      "sewa_aset",
      "subkontrak",
      "pelatihan",
      "asuransi",
      "lainnya",
    ]),
    vendorName: z.string().trim().min(2, "Nama vendor/pihak wajib diisi").max(160),
    title: z.string().trim().min(3, "Judul perjanjian wajib diisi").max(200),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal mulai YYYY-MM-DD"),
    endDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal berakhir YYYY-MM-DD")
      .optional()
      .or(z.literal(""))
      .nullable(),
    contractValue: z.union([z.string(), z.number()]).optional().nullable(),
    notes: z.string().trim().max(1000).optional().nullable(),
  })
  .refine((d) => !(d.endDate && d.endDate < d.startDate), {
    message: "Tanggal berakhir harus sama atau setelah tanggal mulai.",
    path: ["endDate"],
  });

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAnyRole(session, ["admin", "hr", "finance", "marketing"])) {
    return NextResponse.json(
      { error: "Anda tidak memiliki izin menambah perjanjian vendor." },
      { status: 403 }
    );
  }

  try {
    await assertWritableLicense();
    const body = await req.json();
    const parsed = createVendorAgreementSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data perjanjian tidak valid." },
        { status: 400 }
      );
    }

    const existing = await prisma.vendorAgreement.findUnique({
      where: { agreementNo: parsed.data.agreementNo },
    });
    if (existing) {
      return NextResponse.json(
        { error: `Nomor perjanjian "${parsed.data.agreementNo}" sudah terdaftar.` },
        { status: 409 }
      );
    }

    const valClean = parsed.data.contractValue
      ? String(parsed.data.contractValue).replace(/[^\d]/g, "").trim()
      : "";

    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;

    const created = await prisma.$transaction(async (tx) => {
      const ag = await tx.vendorAgreement.create({
        data: {
          agreementNo: parsed.data.agreementNo,
          category: parsed.data.category,
          vendorName: parsed.data.vendorName,
          title: parsed.data.title,
          startDate: new Date(`${parsed.data.startDate}T00:00:00.000Z`),
          endDate: parsed.data.endDate
            ? new Date(`${parsed.data.endDate}T00:00:00.000Z`)
            : null,
          contractValue: valClean ? BigInt(valClean) : null,
          notes: parsed.data.notes || null,
        },
      });

      await recordAuditLog(
        {
          userId: session.id,
          action: "CREATE",
          entity: "vendor_agreements",
          entityId: ag.id,
          after: ag,
          ipAddress,
        },
        tx
      );

      return ag;
    });

    return NextResponse.json(
      { data: { id: created.id.toString() } },
      { status: 201 }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal menyimpan perjanjian vendor.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAnyRole(session, ["admin", "finance"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const rawId = new URL(req.url).searchParams.get("id");
  if (!rawId) {
    return NextResponse.json({ error: "id wajib diisi." }, { status: 400 });
  }

  let id: bigint;
  try {
    id = BigInt(rawId);
  } catch {
    return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });
  }

  try {
    await assertWritableLicense();
    const existing = await prisma.vendorAgreement.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Perjanjian tidak ditemukan." }, { status: 404 });
    }

    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;

    await prisma.$transaction(async (tx) => {
      await tx.vendorAgreement.delete({ where: { id } });
      await recordAuditLog(
        {
          userId: session.id,
          action: "DELETE",
          entity: "vendor_agreements",
          entityId: id,
          before: existing,
          ipAddress,
        },
        tx
      );
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal menghapus perjanjian vendor.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

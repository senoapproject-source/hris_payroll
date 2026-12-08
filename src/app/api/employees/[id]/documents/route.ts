import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession, getTrustedClientIp, hasAnyRole } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";

const uploadDocSchema = z.object({
  docType: z.enum(["ktp", "npwp", "kontrak", "ijazah", "kk", "sertifikat", "lainnya"]),
  title: z.string().trim().min(2, "Judul dokumen minimal 2 karakter").max(160),
  fileName: z.string().trim().min(1).max(200),
  fileDataUrl: z
    .string()
    .max(2_900_000, "Ukuran dokumen maksimal 2 MB")
    .refine(
      (v) =>
        /^data:(application\/pdf|image\/(png|jpeg|jpg|webp));base64,[A-Za-z0-9+/=]+$/.test(
          v
        ),
      "Format file harus PDF, PNG, JPG, atau WebP."
    ),
  expiresAt: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .or(z.literal(""))
    .nullable(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: rawId } = await context.params;
  if (!/^\d+$/.test(rawId)) {
    return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });
  }
  const empId = BigInt(rawId);

  const isStaff = hasAnyRole(session, ["admin", "owner", "hr", "finance", "manajer"]);
  const isSelf = session.employeeId !== null && session.employeeId === empId;
  if (!isStaff && !isSelf) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const docs = await prisma.employeeDocument.findMany({
    where: { employeeId: empId },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({
    data: docs.map((d) => ({
      id: d.id.toString(),
      docType: d.docType,
      title: d.title || d.filePath,
      filePath: d.filePath,
      fileDataUrl: d.fileDataUrl,
      expiresAt: d.expiresAt ? d.expiresAt.toISOString().slice(0, 10) : null,
      createdAt: d.createdAt.toISOString(),
    })),
  });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session || !hasAnyRole(session, ["admin", "hr"])) {
    return NextResponse.json(
      { error: "Hanya HR atau Admin yang dapat mengunggah dokumen karyawan." },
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
    const parsed = uploadDocSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data dokumen tidak valid." },
        { status: 400 }
      );
    }

    const created = await prisma.employeeDocument.create({
      data: {
        employeeId: empId,
        docType: parsed.data.docType,
        title: parsed.data.title,
        filePath: parsed.data.fileName,
        fileDataUrl: parsed.data.fileDataUrl,
        expiresAt: parsed.data.expiresAt
          ? new Date(`${parsed.data.expiresAt}T00:00:00.000Z`)
          : null,
      },
    });

    await recordAuditLog({
      userId: session.id,
      action: "CREATE",
      entity: "employee_documents",
      entityId: created.id,
      after: {
        employeeId: empId.toString(),
        docType: created.docType,
        title: created.title,
        expiresAt: created.expiresAt?.toISOString() ?? null,
      },
      ipAddress: getTrustedClientIp(req.headers),
    });

    return NextResponse.json(
      { data: { id: created.id.toString() } },
      { status: 201 }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal mengunggah dokumen.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session || !hasAnyRole(session, ["admin", "hr"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id: rawId } = await context.params;
  const docIdRaw = req.nextUrl.searchParams.get("docId") || "";
  if (!/^\d+$/.test(rawId) || !/^\d+$/.test(docIdRaw)) {
    return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });
  }

  const empId = BigInt(rawId);
  const docId = BigInt(docIdRaw);

  const doc = await prisma.employeeDocument.findFirst({
    where: { id: docId, employeeId: empId },
  });
  if (!doc) {
    return NextResponse.json({ error: "Dokumen tidak ditemukan." }, { status: 404 });
  }

  await prisma.employeeDocument.delete({ where: { id: docId } });
  await recordAuditLog({
    userId: session.id,
    action: "DELETE",
    entity: "employee_documents",
    entityId: docId,
    before: { title: doc.title, docType: doc.docType },
    ipAddress: getTrustedClientIp(req.headers),
  });

  return NextResponse.json({ ok: true });
}

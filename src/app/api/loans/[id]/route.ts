import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession, hasAnyRole } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";
import { postJournalEntry } from "@/lib/accounting";

const reviewLoanSchema = z.object({
  action: z.enum(["approve", "reject", "cancel"]),
  cashAccountId: z.string().optional().nullable(),
  note: z.string().trim().max(500).optional().nullable(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: rawId } = await context.params;
  let loanId: bigint;
  try {
    loanId = BigInt(rawId);
  } catch {
    return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });
  }

  try {
    await assertWritableLicense();
    const body = await req.json();
    const parsed = reviewLoanSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data tidak valid." },
        { status: 400 }
      );
    }

    const loan = await prisma.loan.findUnique({
      where: { id: loanId },
      include: { employee: { select: { id: true, nik: true, fullName: true } } },
    });
    if (!loan) {
      return NextResponse.json({ error: "Kasbon tidak ditemukan." }, { status: 404 });
    }

    const ipAddress =
      req.headers.get("x-real-ip") ||
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      null;

    if (parsed.data.action === "cancel") {
      const isOwner =
        session.employeeId !== null && session.employeeId === loan.employeeId;
      if (!isOwner && !hasAnyRole(session, ["admin", "finance"])) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      if (loan.approvalStatus !== "pending") {
        return NextResponse.json(
          { error: "Kasbon yang sudah diproses tidak dapat dibatalkan." },
          { status: 409 }
        );
      }

      await prisma.$transaction(async (tx) => {
        const updated = await tx.loan.update({
          where: { id: loanId },
          data: { status: "dibatalkan", approvalStatus: "rejected" },
        });
        await recordAuditLog(
          {
            userId: session.id,
            action: "CANCEL",
            entity: "loans",
            entityId: loanId,
            before: loan,
            after: updated,
            ipAddress,
          },
          tx
        );
      });
      return NextResponse.json({ message: "Pengajuan kasbon dibatalkan." });
    }

    if (!hasAnyRole(session, ["admin", "finance"])) {
      return NextResponse.json(
        { error: "Hanya Finance atau Admin yang dapat menyetujui/mencairkan kasbon." },
        { status: 403 }
      );
    }
    if (loan.approvalStatus !== "pending") {
      return NextResponse.json(
        { error: "Pengajuan kasbon ini sudah diproses sebelumnya." },
        { status: 409 }
      );
    }

    // Fase 7.2: Pemisahan Tugas — tidak boleh menyetujui kasbon milik sendiri
    if (session.employeeId && session.employeeId === loan.employeeId) {
      return NextResponse.json(
        {
          error:
            "Pemisahan Tugas (SoD): Anda tidak dapat menyetujui pengajuan kasbon milik Anda sendiri.",
        },
        { status: 403 }
      );
    }

    if (parsed.data.action === "reject") {
      await prisma.$transaction(async (tx) => {
        const updated = await tx.loan.update({
          where: { id: loanId },
          data: {
            status: "ditolak",
            approvalStatus: "rejected",
            approvedBy: session.id,
            approvedAt: new Date(),
          },
        });
        await recordAuditLog(
          {
            userId: session.id,
            action: "REJECT",
            entity: "loans",
            entityId: loanId,
            before: loan,
            after: updated,
            ipAddress,
          },
          tx
        );
      });
      return NextResponse.json({ message: "Pengajuan kasbon ditolak." });
    }

    // action === "approve" -> Wajib pilih rekening Kas/Bank untuk pencairan & jurnal piutang kasbon
    if (!parsed.data.cashAccountId) {
      return NextResponse.json(
        { error: "Pilih Rekening Kas/Bank sumber pencairan kasbon." },
        { status: 400 }
      );
    }
    const cashAccountId = BigInt(parsed.data.cashAccountId);
    const cashAcc = await prisma.cashAccount.findUnique({
      where: { id: cashAccountId },
    });
    if (!cashAcc || !cashAcc.isActive) {
      return NextResponse.json(
        { error: "Rekening Kas/Bank tidak valid." },
        { status: 400 }
      );
    }

    const now = new Date();
    await prisma.$transaction(async (tx) => {
      const cashTx = await tx.cashTransaction.create({
        data: {
          cashAccountId,
          txDate: now,
          txType: "out",
          category: "kasbon",
          amount: loan.principal,
          description: `Pencairan Kasbon Karyawan — ${loan.employee.fullName} (${loan.employee.nik})`,
          referenceNo: `LOAN-${loan.id.toString()}`,
          recordedBy: session.id,
        },
      });

      const updated = await tx.loan.update({
        where: { id: loanId },
        data: {
          status: "aktif",
          approvalStatus: "approved",
          approvedBy: session.id,
          approvedAt: now,
          disbursedCashTxId: cashTx.id,
        },
      });

      await postJournalEntry(tx, {
        entryDate: now,
        description: `Pencairan Kasbon ${loan.employee.fullName} (${loan.employee.nik})`,
        sourceType: "loan_disbursement",
        sourceId: loan.id.toString(),
        createdBy: session.id,
        lines: [
          {
            accountCode: "1104",
            debit: loan.principal,
            credit: 0n,
            memo: `Piutang kasbon ${loan.employee.fullName}`,
          },
          {
            accountCode: "1101",
            debit: 0n,
            credit: loan.principal,
            memo: `Keluar dari ${cashAcc.name}`,
          },
        ],
      });

      await recordAuditLog(
        {
          userId: session.id,
          action: "APPROVE_LOAN",
          entity: "loans",
          entityId: loanId,
          before: loan,
          after: updated,
          ipAddress,
        },
        tx
      );
    });

    return NextResponse.json({
      message:
        "Kasbon disetujui & dicairkan dari Kas/Bank, dijurnal ke Piutang Kasbon, dan otomatis dipotong saat payroll.",
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal memproses kasbon.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

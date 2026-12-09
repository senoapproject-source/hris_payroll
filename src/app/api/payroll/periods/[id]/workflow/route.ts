import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession, hasAnyRole } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";
import { evaluatePeriodVerification } from "@/lib/payroll-verification";
import { postJournalEntry } from "@/lib/accounting";
import {
  getPublicAppUrl,
  isBrevoConfigured,
  sendBrevoEmail,
  wrapEmailLayout,
} from "@/lib/email";
import { formatRupiah } from "@/lib/format";

const workflowSchema = z.object({
  action: z.enum(["hr_approve", "finance_approve", "reject", "lock"]),
  note: z.string().trim().max(500).optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: rawId } = await context.params;
  let periodId: bigint;
  try {
    periodId = BigInt(rawId);
  } catch {
    return NextResponse.json({ error: "ID periode tidak valid." }, { status: 400 });
  }

  try {
    await assertWritableLicense();
    const body = await req.json();
    const parsed = workflowSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Aksi tidak valid." },
        { status: 400 }
      );
    }

    const period = await prisma.payrollPeriod.findUnique({
      where: { id: periodId },
      include: {
        client: { select: { name: true, code: true } },
        runs: {
          orderBy: { revisionNo: "desc" },
          take: 1,
          include: {
            approvals: { orderBy: { decidedAt: "desc" } },
          },
        },
      },
    });
    if (!period) {
      return NextResponse.json(
        { error: "Periode payroll tidak ditemukan." },
        { status: 404 }
      );
    }
    if (period.status === "locked") {
      return NextResponse.json(
        { error: "Periode payroll sudah terkunci permanen." },
        { status: 409 }
      );
    }

    const latestRun = period.runs[0];
    if (!latestRun) {
      return NextResponse.json(
        { error: "Jalankan perhitungan payroll terlebih dahulu." },
        { status: 400 }
      );
    }

    const { action, note } = parsed.data;

    // Fase 7.2: Pemisahan Tugas (Segregation of Duties)
    // Cek jumlah user aktif yang punya role Finance/Admin agar pilot 1-user tidak macet,
    // namun begitu ada >= 2 staf, 1 orang dilarang menyetujui tahap HR sekaligus Finance!
    const financeOrAdminCount = await prisma.user.count({
      where: {
        isActive: true,
        userRoles: { some: { role: { code: { in: ["admin", "finance"] } } } },
      },
    });

    if (action === "hr_approve") {
      if (!hasAnyRole(session, ["admin", "hr"])) {
        return NextResponse.json(
          { error: "Hanya HR atau Admin yang dapat menyetujui tahap Review HR." },
          { status: 403 }
        );
      }
      if (period.status !== "calculated") {
        return NextResponse.json(
          { error: "Review HR hanya bisa dilakukan setelah status Calculated." },
          { status: 409 }
        );
      }
    } else if (action === "finance_approve") {
      if (!hasAnyRole(session, ["admin", "finance"])) {
        return NextResponse.json(
          { error: "Hanya Finance atau Admin yang dapat menyetujui tahap Finance." },
          { status: 403 }
        );
      }
      if (period.status !== "hr_reviewed") {
        return NextResponse.json(
          { error: "Persetujuan Finance hanya bisa dilakukan setelah Review HR selesai." },
          { status: 409 }
        );
      }
      const lastHrApprove = latestRun.approvals.find(
        (a) => a.step === "hr_review" && a.decision === "approve"
      );
      if (
        financeOrAdminCount >= 2 &&
        lastHrApprove &&
        lastHrApprove.decidedBy === session.id
      ) {
        return NextResponse.json(
          {
            error:
              "Pemisahan Tugas (SoD): Pengguna yang menyetujui Review HR tidak boleh merangkap menyetujui tahap Finance.",
          },
          { status: 403 }
        );
      }

      // Fase 13.4: Pastikan semua karyawan dalam periode sudah Siap Payroll & data tidak berubah setelah dihitung
      const runSlips = await prisma.payrollSlip.findMany({
        where: { runId: latestRun.id },
        select: {
          employee: {
            select: {
              id: true,
              nik: true,
              fullName: true,
              payrollCheckStatus: true,
              payrollCheckNote: true,
              payrollChangedAt: true,
            },
          },
        },
      });
      const checkEval = evaluatePeriodVerification({
        employees: runSlips.map((s) => ({
          id: s.employee.id.toString(),
          nik: s.employee.nik,
          fullName: s.employee.fullName,
          payrollCheckStatus: s.employee.payrollCheckStatus,
          payrollCheckNote: s.employee.payrollCheckNote,
          payrollChangedAt: s.employee.payrollChangedAt,
        })),
        calculatedAt: latestRun.calculatedAt,
      });

      if (checkEval.unverifiedEmployees.length > 0) {
        const previewNames = checkEval.unverifiedEmployees
          .slice(0, 3)
          .map((e) => e.fullName)
          .join(", ");
        const extra =
          checkEval.unverifiedEmployees.length > 3
            ? ` (+${checkEval.unverifiedEmployees.length - 3} lainnya)`
            : "";
        return NextResponse.json(
          {
            error: `Persetujuan Finance ditolak: ${checkEval.unverifiedEmployees.length} karyawan belum Siap Payroll (${previewNames}${extra}). Selesaikan di menu Verifikasi Payroll terlebih dahulu.`,
            unverifiedEmployees: checkEval.unverifiedEmployees,
          },
          { status: 409 }
        );
      }

      if (checkEval.needsRecalculation) {
        const previewNames = checkEval.staleEmployees
          .slice(0, 3)
          .map((e) => e.fullName)
          .join(", ");
        const extra =
          checkEval.staleEmployees.length > 3
            ? ` (+${checkEval.staleEmployees.length - 3} lainnya)`
            : "";
        return NextResponse.json(
          {
            error: `Data payroll ${checkEval.staleEmployees.length} karyawan (${previewNames}${extra}) berubah setelah periode dihitung. Harap jalankan Hitung Ulang terlebih dahulu.`,
            staleEmployees: checkEval.staleEmployees,
          },
          { status: 409 }
        );
      }
    } else if (action === "lock") {
      if (!hasAnyRole(session, ["admin", "finance"])) {
        return NextResponse.json(
          { error: "Hanya Finance atau Admin yang dapat mengunci periode payroll." },
          { status: 403 }
        );
      }
      if (period.status !== "finance_approved") {
        return NextResponse.json(
          { error: "Kunci periode hanya bisa dilakukan setelah Persetujuan Finance." },
          { status: 409 }
        );
      }
    } else if (action === "reject") {
      // Stage-bound reject: HR hanya reject di tahap calculated/hr_reviewed; Finance di hr_reviewed/finance_approved
      if (period.status === "calculated" || period.status === "hr_reviewed") {
        if (!hasAnyRole(session, ["admin", "hr", "finance"])) {
          return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }
      } else if (period.status === "finance_approved") {
        if (!hasAnyRole(session, ["admin", "finance"])) {
          return NextResponse.json(
            { error: "Hanya Finance atau Admin yang dapat membatalkan persetujuan Finance." },
            { status: 403 }
          );
        }
      } else {
        return NextResponse.json(
          { error: "Status periode saat ini tidak dapat di-reject." },
          { status: 409 }
        );
      }
    }

    const ipAddress =
      req.headers.get("x-real-ip") ||
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      null;

    await prisma.$transaction(async (tx) => {
      if (action === "hr_approve") {
        await tx.payrollApproval.create({
          data: {
            runId: latestRun.id,
            step: "hr_review",
            decidedBy: session.id,
            decision: "approve",
            note: note || null,
          },
        });
        await tx.payrollPeriod.update({
          where: { id: period.id },
          data: { status: "hr_reviewed" },
        });
      } else if (action === "finance_approve") {
        await tx.payrollApproval.create({
          data: {
            runId: latestRun.id,
            step: "finance_approval",
            decidedBy: session.id,
            decision: "approve",
            note: note || null,
          },
        });
        await tx.payrollPeriod.update({
          where: { id: period.id },
          data: { status: "finance_approved" },
        });
      } else if (action === "reject") {
        const step =
          period.status === "hr_reviewed" || period.status === "finance_approved"
            ? "finance_approval"
            : "hr_review";
        await tx.payrollApproval.create({
          data: {
            runId: latestRun.id,
            step,
            decidedBy: session.id,
            decision: "reject",
            note: note || "Perlu dihitung ulang",
          },
        });
        await tx.payrollPeriod.update({
          where: { id: period.id },
          data: { status: "calculated" },
        });
      } else if (action === "lock") {
        const now = new Date();
        await tx.payrollPeriod.update({
          where: { id: period.id },
          data: {
            status: "locked",
            lockedAt: now,
            lockedBy: session.id,
          },
        });

        const slips = await tx.payrollSlip.findMany({
          where: { runId: latestRun.id },
          include: {
            lines: { include: { component: true } },
          },
        });

        let totalGross = 0n;
        let totalReimb = 0n;
        let totalLoanCut = 0n;
        let totalOtherDeduction = 0n;
        let totalBpjsEmp = 0n;
        let totalBpjsComp = 0n;
        let totalPph21 = 0n;
        let totalThp = 0n;

        const paidReimbIds: bigint[] = [];
        const loanCuts: { loanId: bigint; amount: bigint }[] = [];

        for (const sl of slips) {
          totalGross += sl.grossTotal;
          totalBpjsEmp += sl.bpjsEmployeeTotal;
          totalBpjsComp += sl.bpjsCompanyTotal;
          totalPph21 += sl.pph21Total;
          totalThp += sl.takeHomePay;

          for (const ln of sl.lines) {
            if (ln.component.code === "REIMB") {
              totalReimb += ln.amount;
              const detail = ln.calcDetail as { reimbursementIds?: string[] } | null;
              if (Array.isArray(detail?.reimbursementIds)) {
                for (const rid of detail.reimbursementIds) {
                  try {
                    paidReimbIds.push(BigInt(rid));
                  } catch {
                    // ignore
                  }
                }
              }
            } else if (ln.component.code === "LOAN_INST") {
              totalLoanCut += ln.amount;
              const detail = ln.calcDetail as { loanId?: string } | null;
              if (detail?.loanId) {
                try {
                  loanCuts.push({
                    loanId: BigInt(detail.loanId),
                    amount: ln.amount,
                  });
                } catch {
                  // ignore
                }
              }
            } else if (ln.component.kind === "deduction") {
              totalOtherDeduction += ln.amount;
            }
          }
        }

        // 1. Ikat Reimbursement ke periode terkunci agar tidak pernah dihitung 2x
        //    (status menjadi 'paid' saat pencairan bank dikonfirmasi)
        if (paidReimbIds.length > 0) {
          await tx.reimbursementRequest.updateMany({
            where: {
              id: { in: paidReimbIds },
              paidInPeriodId: null,
            },
            data: {
              paidInPeriodId: period.id,
            },
          });
        }

        // 2. Fase 5.4: Kurangi sisa saldo Kasbon (Loan.remaining) secara atomik & anti-potong-lebih
        for (const lc of loanCuts) {
          const loan = await tx.loan.findUnique({ where: { id: lc.loanId } });
          if (!loan) continue;
          const alreadyRecorded = await tx.loanPayment.findUnique({
            where: {
              loanId_periodId: { loanId: loan.id, periodId: period.id },
            },
          });
          if (alreadyRecorded) continue;

          const actualCut = lc.amount < loan.remaining ? lc.amount : loan.remaining;
          const nextRemaining = loan.remaining - actualCut;
          await tx.loanPayment.create({
            data: {
              loanId: loan.id,
              periodId: period.id,
              amount: actualCut,
            },
          });
          await tx.loan.update({
            where: { id: loan.id },
            data: {
              remaining: nextRemaining,
              status: nextRemaining <= 0n ? "lunas" : "aktif",
            },
          });
        }

        // 3. Fase 8: Bentuk Jadwal Kewajiban Setor Pajak PPh 21 (Tgl 10 bulan depan) & BPJS (Tgl 15 bulan depan)
        const nextMonthYear = period.month === 12 ? period.year + 1 : period.year;
        const nextMonth = period.month === 12 ? 1 : period.month + 1;
        const pphDueDate = new Date(Date.UTC(nextMonthYear, nextMonth - 1, 10));
        const bpjsDueDate = new Date(Date.UTC(nextMonthYear, nextMonth - 1, 15));

        if (totalPph21 > 0n) {
          await tx.statutoryRemittance.upsert({
            where: {
              payrollPeriodId_remittanceType: {
                payrollPeriodId: period.id,
                remittanceType: "PPH21",
              },
            },
            update: { amount: totalPph21, dueDate: pphDueDate },
            create: {
              payrollPeriodId: period.id,
              remittanceType: "PPH21",
              dueDate: pphDueDate,
              amount: totalPph21,
              status: "unpaid",
            },
          });
        }

        const totalBpjsCombined = totalBpjsEmp + totalBpjsComp;
        if (totalBpjsCombined > 0n) {
          await tx.statutoryRemittance.upsert({
            where: {
              payrollPeriodId_remittanceType: {
                payrollPeriodId: period.id,
                remittanceType: "BPJS_GABUNGAN",
              },
            },
            update: { amount: totalBpjsCombined, dueDate: bpjsDueDate },
            create: {
              payrollPeriodId: period.id,
              remittanceType: "BPJS_GABUNGAN",
              dueDate: bpjsDueDate,
              amount: totalBpjsCombined,
              status: "unpaid",
            },
          });
        }

        // 4. Fase 10: Jurnal Akuntansi Double-Entry Otomatis saat Payroll Dikunci
        //    Beban Gaji Neto = Gross - Reimb - OtherDeduction (Alpha/Unpaid)
        const netWageExpense =
          totalGross > totalReimb + totalOtherDeduction
            ? totalGross - totalReimb - totalOtherDeduction
            : 0n;
        const wageAccountCode = period.periodType === "thr" ? "5103" : "5101";
        const totalDebit = netWageExpense + totalReimb + totalBpjsComp;
        const totalCreditKnown =
          totalThp + totalPph21 + totalBpjsCombined + totalLoanCut;

        // Pastikan keseimbangan sempurna bahkan jika ada slip yang di-cap ke Rp 0
        const balancingDiff = totalDebit - totalCreditKnown;
        const adjustedThpCredit =
          balancingDiff > 0n ? totalThp + balancingDiff : totalThp;
        const adjustedWageDebit =
          balancingDiff < 0n ? netWageExpense - balancingDiff : netWageExpense;

        await postJournalEntry(tx, {
          entryDate: period.payDate,
          description: `Beban Payroll ${period.periodType.toUpperCase()} ${period.month}/${period.year} — ${period.client.name}`,
          sourceType: "payroll_lock",
          sourceId: period.id.toString(),
          createdBy: session.id,
          lines: [
            {
              accountCode: wageAccountCode,
              debit: adjustedWageDebit,
              credit: 0n,
              memo: "Beban gaji, tunjangan & lembur",
            },
            {
              accountCode: "5104",
              debit: totalReimb,
              credit: 0n,
              memo: "Beban reimbursement karyawan",
            },
            {
              accountCode: "5102",
              debit: totalBpjsComp,
              credit: 0n,
              memo: "Beban BPJS ditanggung perusahaan",
            },
            {
              accountCode: "2102",
              debit: 0n,
              credit: adjustedThpCredit,
              memo: "Utang gaji karyawan (Take Home Pay)",
            },
            {
              accountCode: "2103",
              debit: 0n,
              credit: totalPph21,
              memo: "Utang PPh 21 masa berjalan",
            },
            {
              accountCode: "2104",
              debit: 0n,
              credit: totalBpjsCombined,
              memo: "Utang iuran BPJS (karyawan + perusahaan)",
            },
            {
              accountCode: "1104",
              debit: 0n,
              credit: totalLoanCut,
              memo: "Pelunasan cicilan piutang kasbon karyawan",
            },
          ],
        });
      }

      await recordAuditLog(
        {
          userId: session.id,
          action:
            action === "lock" ? "LOCK" : action === "reject" ? "REJECT" : "APPROVE",
          entity: "payroll_periods",
          entityId: period.id,
          after: { action, runId: latestRun.id.toString(), note: note || null },
          ipAddress,
        },
        tx
      );
    });

    // Kirim notifikasi Slip Gaji terbit via Brevo saat periode dikunci (best-effort)
    if (action === "lock" && isBrevoConfigured()) {
      const slipsWithEmail = await prisma.payrollSlip.findMany({
        where: { runId: latestRun.id },
        include: {
          employee: { select: { fullName: true, email: true } },
        },
      });
      const portalUrl = `${getPublicAppUrl(req.nextUrl.origin)}/portal`;
      const monthNames = [
        "",
        "Januari",
        "Februari",
        "Maret",
        "April",
        "Mei",
        "Juni",
        "Juli",
        "Agustus",
        "September",
        "Oktober",
        "November",
        "Desember",
      ];
      const periodLabel = `${monthNames[period.month]} ${period.year}${
        period.periodType === "thr" ? " (THR)" : ""
      }`;

      await Promise.allSettled(
        slipsWithEmail
          .filter((s) => Boolean(s.employee.email))
          .map(async (s) => {
            const res = await sendBrevoEmail({
              toEmail: s.employee.email!,
              toName: s.employee.fullName,
              subject: `Slip Gaji ${periodLabel} Telah Terbit`,
              htmlContent: wrapEmailLayout(
                `Slip Gaji ${periodLabel}`,
                `
                  <p>Halo <strong>${s.employee.fullName}</strong>,</p>
                  <p>Slip gaji Anda untuk periode <strong>${periodLabel}</strong> telah selesai diproses dan dikunci oleh bagian Finance.</p>
                  <p><strong>Take Home Pay:</strong> ${formatRupiah(s.takeHomePay)}</p>
                  <p style="margin:20px 0;">
                    <a href="${portalUrl}" style="display:inline-block;background:#18181b;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600;">Lihat &amp; Unduh Slip Gaji PDF</a>
                  </p>
                `
              ),
            });
            if (res.sent) {
              await prisma.payrollSlip.update({
                where: { id: s.id },
                data: { slipSentAt: new Date() },
              });
            }
          })
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal memproses alur persetujuan payroll.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

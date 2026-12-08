import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession, hasAnyRole } from "@/lib/auth";
import { assertWritableLicense } from "@/lib/license";
import { recordAuditLog } from "@/lib/audit";
import { generateNextNumber } from "@/lib/numbering";

const createInvoiceSchema = z.object({
  clientId: z.string().min(1, "Client wajib dipilih"),
  contractId: z.string().optional().nullable(),
  payrollPeriodId: z.string().optional().nullable(),
  poNumber: z.string().trim().max(80).optional().nullable(),
  bastRef: z.string().trim().max(120).optional().nullable(),
  issueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal terbit harus YYYY-MM-DD"),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal jatuh tempo harus YYYY-MM-DD").optional().nullable(),
  ppnRatePercent: z.coerce.number().min(0).max(20).default(11),
  ppnBaseMode: z.enum(["full", "fee_only"]).default("full"),
  pph23RatePercent: z.coerce.number().min(0).max(15).default(0),
  fakturPajakNo: z.string().trim().max(40).optional().nullable(),
  manualAmount: z.union([z.string(), z.number()]).optional().nullable(),
  manualDescription: z.string().trim().max(255).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

const MONTH_NAMES = [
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

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAnyRole(session, ["admin", "finance"])) {
    return NextResponse.json(
      { error: "Hanya Admin atau Finance yang dapat membuat invoice." },
      { status: 403 }
    );
  }

  try {
    await assertWritableLicense();
    const body = await req.json();
    const parsed = createInvoiceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data invoice tidak valid." },
        { status: 400 }
      );
    }

    const clientId = BigInt(parsed.data.clientId);
    const client = await prisma.client.findFirst({
      where: { id: clientId, deletedAt: null },
    });
    if (!client) {
      return NextResponse.json({ error: "Client tidak ditemukan." }, { status: 404 });
    }

    const contract = parsed.data.contractId
      ? await prisma.clientContract.findFirst({
          where: { id: BigInt(parsed.data.contractId), clientId },
          include: { rateCards: true },
        })
      : await prisma.clientContract.findFirst({
          where: { clientId },
          orderBy: { endDate: "desc" },
          include: { rateCards: true },
        });

    const payrollPeriod = parsed.data.payrollPeriodId
      ? await prisma.payrollPeriod.findFirst({
          where: { id: BigInt(parsed.data.payrollPeriodId), clientId },
          include: {
            runs: {
              orderBy: { revisionNo: "desc" },
              take: 1,
              include: {
                slips: {
                  include: {
                    placement: { select: { position: true } },
                  },
                },
              },
            },
          },
        })
      : null;

    const lines: {
      description: string;
      quantity: number;
      unitPrice: bigint;
      lineTotal: bigint;
      category: string;
    }[] = [];

    let managementFee = 0n;
    const periodLabel = payrollPeriod
      ? `${MONTH_NAMES[payrollPeriod.month]} ${payrollPeriod.year}`
      : "";

    if (payrollPeriod && payrollPeriod.runs[0]) {
      const slips = payrollPeriod.runs[0].slips;
      const empCount = slips.length;
      let totalGross = 0n;
      let totalBpjsCompany = 0n;
      for (const s of slips) {
        totalGross += s.grossTotal;
        totalBpjsCompany += s.bpjsCompanyTotal;
      }
      const totalPayrollCost = totalGross + totalBpjsCompany;
      const feeType = contract?.feeType || "percent";
      const feeValue = contract?.feeValue ?? 0n;

      if (feeType === "fixed_monthly") {
        lines.push({
          description: `Jasa Penyediaan Tenaga Kerja ${periodLabel} (Lump Sum — ${empCount} personil)`,
          quantity: 1,
          unitPrice: feeValue,
          lineTotal: feeValue,
          category: "lump_sum",
        });
      } else if (feeType === "rate_card" && contract && contract.rateCards.length > 0) {
        const rateByPos = new Map(
          contract.rateCards.map((rc) => [rc.position.toLowerCase(), rc])
        );
        const countByPos = new Map<string, { label: string; count: number; fallbackCost: bigint }>();
        for (const s of slips) {
          const key = s.placement.position.toLowerCase();
          const cur = countByPos.get(key) || {
            label: s.placement.position,
            count: 0,
            fallbackCost: 0n,
          };
          cur.count += 1;
          cur.fallbackCost += s.grossTotal + s.bpjsCompanyTotal;
          countByPos.set(key, cur);
        }
        for (const [key, group] of countByPos.entries()) {
          const rc = rateByPos.get(key);
          if (rc) {
            const lineTotal = rc.monthlyRate * BigInt(group.count);
            lines.push({
              description: `Jasa Tenaga Kerja — ${rc.position} (${periodLabel})`,
              quantity: group.count,
              unitPrice: rc.monthlyRate,
              lineTotal,
              category: "rate_card",
            });
          } else {
            lines.push({
              description: `Biaya Tenaga Kerja — ${group.label} (${periodLabel}, non-rate card)`,
              quantity: group.count,
              unitPrice: group.fallbackCost / BigInt(Math.max(1, group.count)),
              lineTotal: group.fallbackCost,
              category: "payroll_cost",
            });
          }
        }
      } else {
        // Cost-Plus: Biaya Payroll + BPJS Perusahaan + Management Fee (% atau Rp/org)
        lines.push({
          description: `Reimbursement Gaji Bruto Karyawan ${periodLabel} (${empCount} orang)`,
          quantity: empCount,
          unitPrice: empCount > 0 ? totalGross / BigInt(empCount) : 0n,
          lineTotal: totalGross,
          category: "payroll_cost",
        });
        if (totalBpjsCompany > 0n) {
          lines.push({
            description: `Reimbursement Iuran BPJS Perusahaan ${periodLabel} (${empCount} orang)`,
            quantity: empCount,
            unitPrice: empCount > 0 ? totalBpjsCompany / BigInt(empCount) : 0n,
            lineTotal: totalBpjsCompany,
            category: "payroll_cost",
          });
        }
        if (feeType === "percent" && feeValue > 0n) {
          managementFee = (totalPayrollCost * feeValue + 5000n) / 10000n;
          const pctLabel = (Number(feeValue) / 100).toLocaleString("id-ID", {
            maximumFractionDigits: 2,
          });
          lines.push({
            description: `Management Fee (${pctLabel}%) — ${periodLabel}`,
            quantity: 1,
            unitPrice: managementFee,
            lineTotal: managementFee,
            category: "management_fee",
          });
        } else if (feeType === "fixed_per_employee" && feeValue > 0n) {
          managementFee = feeValue * BigInt(empCount);
          lines.push({
            description: `Management Fee (${empCount} personil) — ${periodLabel}`,
            quantity: empCount,
            unitPrice: feeValue,
            lineTotal: managementFee,
            category: "management_fee",
          });
        }
      }
    } else {
      const cleanedManual = parsed.data.manualAmount
        ? String(parsed.data.manualAmount).replace(/[^\d]/g, "").trim()
        : "";
      if (!cleanedManual || BigInt(cleanedManual) <= 0n) {
        return NextResponse.json(
          {
            error:
              "Pilih Periode Payroll yang sudah dihitung, atau masukkan Nominal Tagihan manual.",
          },
          { status: 400 }
        );
      }
      const amt = BigInt(cleanedManual);
      lines.push({
        description:
          parsed.data.manualDescription ||
          `Tagihan Jasa Penyediaan Tenaga Kerja — ${client.name}`,
        quantity: 1,
        unitPrice: amt,
        lineTotal: amt,
        category: "other",
      });
    }

    const subtotal = lines.reduce((acc, l) => acc + l.lineTotal, 0n);
    const ppnRateBps = Math.round(parsed.data.ppnRatePercent * 100);
    // Fase 8: Mendukung PPN atas seluruh tagihan ('full') ATAU khusus Management Fee ('fee_only') sesuai PMK outsourcing
    const dppPpn =
      parsed.data.ppnBaseMode === "fee_only" && managementFee > 0n
        ? managementFee
        : subtotal;
    const ppnAmount = (dppPpn * BigInt(ppnRateBps) + 5000n) / 10000n;
    const pph23RateBps = Math.round(parsed.data.pph23RatePercent * 100);
    const dppPph23 = managementFee > 0n ? managementFee : subtotal;
    const pph23Amount = (dppPph23 * BigInt(pph23RateBps) + 5000n) / 10000n;
    const totalAmount = subtotal + ppnAmount;

    const issueDate = new Date(`${parsed.data.issueDate}T00:00:00.000Z`);
    const topDays = contract?.paymentTermsDays ?? 30;
    const dueDate = parsed.data.dueDate
      ? new Date(`${parsed.data.dueDate}T00:00:00.000Z`)
      : new Date(issueDate.getTime() + topDays * 24 * 60 * 60 * 1000);

    const ipAddress =
      req.headers.get("x-real-ip") ||
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      null;

    const created = await prisma.$transaction(async (tx) => {
      // Fase 6.1: Penomoran invoice atomik memakai pg_advisory_xact_lock (0% race condition)
      const invoiceNo = await generateNextNumber(
        tx,
        "invoice_format",
        issueDate,
        session.id
      );

      const inv = await tx.clientInvoice.create({
        data: {
          invoiceNo,
          clientId,
          contractId: contract?.id ?? null,
          payrollPeriodId: payrollPeriod?.id ?? null,
          poNumber: parsed.data.poNumber || null,
          bastRef: parsed.data.bastRef || null,
          issueDate,
          dueDate,
          subtotal,
          managementFee,
          ppnRateBps,
          ppnBaseMode: parsed.data.ppnBaseMode,
          ppnAmount,
          pph23RateBps,
          pph23Amount,
          fakturPajakNo: parsed.data.fakturPajakNo || null,
          totalAmount,
          paidAmount: 0n,
          status: "draft",
          notes: parsed.data.notes || null,
          createdBy: session.id,
          lines: {
            create: lines.map((l) => ({
              description: l.description,
              quantity: l.quantity,
              unitPrice: l.unitPrice,
              lineTotal: l.lineTotal,
              category: l.category,
            })),
          },
        },
      });

      await recordAuditLog(
        {
          userId: session.id,
          action: "CREATE",
          entity: "client_invoices",
          entityId: inv.id,
          after: inv,
          ipAddress,
        },
        tx
      );

      return inv;
    });

    return NextResponse.json(
      { data: { id: created.id.toString(), invoiceNo: created.invoiceNo } },
      { status: 201 }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal membuat invoice.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSession, hasAnyRole } from "@/lib/auth";
import { getCompanyProfile } from "@/lib/company";
import { decryptSensitive, maskSensitive } from "@/lib/crypto";
import { formatDateID, formatRupiah } from "@/lib/format";
import { PrintSlipButton } from "@/components/payroll/PrintSlipButton";

export const dynamic = "force-dynamic";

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

export default async function PayrollSlipPage(props: {
  params: Promise<{ slipId: string }>;
}) {
  const session = await requireSession();
  const { slipId: rawId } = await props.params;

  let slipId: bigint;
  try {
    slipId = BigInt(rawId);
  } catch {
    notFound();
  }

  const [slip, company] = await Promise.all([
    prisma.payrollSlip.findUnique({
      where: { id: slipId },
      include: {
        employee: true,
        placement: {
          include: {
            client: { select: { name: true, code: true } },
          },
        },
        run: {
          include: {
            period: {
              include: {
                client: { select: { name: true, code: true } },
              },
            },
          },
        },
        lines: {
          include: {
            component: true,
          },
          orderBy: { id: "asc" },
        },
      },
    }),
    getCompanyProfile(),
  ]);

  if (!slip) {
    notFound();
  }

  const isStaff = hasAnyRole(session, ["admin", "owner", "hr", "finance", "manajer"]);
  const isOwner =
    session.employeeId !== null && slip.employeeId === session.employeeId;

  if (!isStaff && (!isOwner || slip.run.period.status !== "locked")) {
    redirect("/portal");
  }

  const period = slip.run.period;
  const bankMasked = slip.employee.bankAccountNo
    ? maskSensitive(decryptSensitive(slip.employee.bankAccountNo), 4)
    : "-";

  const earnings = slip.lines.filter((l) => l.component.kind === "earning");
  const otherDeductions = slip.lines.filter(
    (l) => l.component.kind === "deduction"
  );

  const backHref = isStaff ? `/payroll/${period.id.toString()}` : "/portal";

  return (
    <div className="min-h-screen bg-zinc-100 px-4 py-6 print:bg-white print:p-0">
      <div className="mx-auto max-w-3xl">
        <PrintSlipButton backHref={backHref} />

        <div className="rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm print:rounded-none print:border-0 print:p-6 print:shadow-none">
          {/* Kop Perusahaan */}
          <div className="flex items-start justify-between gap-4 border-b-2 border-zinc-900 pb-5">
            <div className="flex items-center gap-3.5">
              {company.logoDataUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={company.logoDataUrl}
                  alt={company.name}
                  className="h-12 w-12 rounded-lg border border-zinc-200 object-contain p-1"
                />
              ) : (
                <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-zinc-900 text-sm font-bold text-white">
                  HP
                </div>
              )}
              <div>
                <h1 className="text-lg font-bold text-zinc-900">
                  {company.name || "PT Outsourcing Indonesia"}
                </h1>
                <p className="text-xs text-zinc-600">
                  {[company.address, company.city, company.province]
                    .filter(Boolean)
                    .join(", ")}
                </p>
                {company.email && (
                  <p className="text-[11px] text-zinc-500">
                    {company.email}
                    {company.phone ? ` • ${company.phone}` : ""}
                  </p>
                )}
              </div>
            </div>
            <div className="text-right">
              <div className="text-sm font-bold uppercase tracking-wide text-zinc-900">
                SLIP GAJI KARYAWAN
              </div>
              <div className="mt-0.5 text-xs font-medium text-zinc-700">
                Periode {MONTH_NAMES[period.month]} {period.year}
              </div>
              <div className="mt-0.5 text-[11px] text-zinc-500">
                Tanggal Gaji: {formatDateID(period.payDate)}
              </div>
            </div>
          </div>

          {/* Identitas Karyawan */}
          <div className="mt-5 grid grid-cols-2 gap-x-8 gap-y-2 rounded-xl bg-zinc-50 p-4 text-xs">
            <div className="flex justify-between gap-2">
              <span className="text-zinc-500">Nama Karyawan</span>
              <span className="font-semibold text-zinc-900">
                {slip.employee.fullName}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-zinc-500">Client Penempatan</span>
              <span className="font-semibold text-zinc-900">
                {slip.placement.client.name}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-zinc-500">NIK</span>
              <span className="font-mono font-medium text-zinc-900">
                {slip.employee.nik}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-zinc-500">Jabatan / Lokasi</span>
              <span className="font-medium text-zinc-900">
                {slip.placement.position} — {slip.placement.location}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-zinc-500">Status PTKP</span>
              <span className="font-mono font-medium text-zinc-900">
                {slip.employee.ptkpStatus}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-zinc-500">Rekening Transfer</span>
              <span className="font-mono font-medium text-zinc-900">
                {slip.employee.bankName || "-"} ({bankMasked})
              </span>
            </div>
          </div>

          {/* Rincian Penghasilan & Potongan */}
          <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2">
            {/* Penghasilan */}
            <div className="rounded-xl border border-zinc-200 p-4">
              <h2 className="border-b border-zinc-200 pb-2 text-xs font-bold uppercase tracking-wider text-zinc-700">
                Penghasilan
              </h2>
              <div className="mt-3 space-y-2 text-xs">
                {earnings.map((line) => {
                  const detail = line.calcDetail as {
                    items?: { title: string; amount: string }[];
                  } | null;
                  const reimbItems =
                    line.component.code === "REIMB" && Array.isArray(detail?.items)
                      ? detail.items
                      : null;
                  return (
                    <div key={line.id.toString()}>
                      <div className="flex justify-between gap-2">
                        <span className="text-zinc-700">
                          {line.component.name}
                          {!line.component.isTaxable && (
                            <span className="ml-1 text-[10px] text-emerald-700">
                              (Non-PPh 21)
                            </span>
                          )}
                        </span>
                        <span className="font-mono font-medium text-zinc-900">
                          {formatRupiah(line.amount)}
                        </span>
                      </div>
                      {reimbItems && reimbItems.length > 0 && (
                        <ul className="mt-1 space-y-0.5 pl-3 text-[11px] text-zinc-500">
                          {reimbItems.map((ri, idx) => (
                            <li key={idx}>
                              • {ri.title} ({formatRupiah(BigInt(ri.amount))})
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="mt-4 flex justify-between border-t border-zinc-200 pt-2.5 text-xs font-bold text-zinc-900">
                <span>Total Penghasilan Bruto</span>
                <span className="font-mono">{formatRupiah(slip.grossTotal)}</span>
              </div>
            </div>

            {/* Potongan */}
            <div className="rounded-xl border border-zinc-200 p-4">
              <h2 className="border-b border-zinc-200 pb-2 text-xs font-bold uppercase tracking-wider text-zinc-700">
                Potongan
              </h2>
              <div className="mt-3 space-y-2 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-zinc-700">
                    BPJS Kesehatan &amp; TK (Karyawan)
                  </span>
                  <span className="font-mono font-medium text-red-600">
                    {formatRupiah(slip.bpjsEmployeeTotal)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-zinc-700">
                    PPh 21 (TER — {slip.employee.ptkpStatus})
                  </span>
                  <span className="font-mono font-medium text-red-600">
                    {formatRupiah(slip.pph21Total)}
                  </span>
                </div>
                {otherDeductions.map((line) => (
                  <div key={line.id.toString()} className="flex justify-between gap-2">
                    <span className="text-zinc-700">{line.component.name}</span>
                    <span className="font-mono font-medium text-red-600">
                      {formatRupiah(line.amount)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="mt-4 flex justify-between border-t border-zinc-200 pt-2.5 text-xs font-bold text-red-700">
                <span>Total Potongan</span>
                <span className="font-mono">
                  {formatRupiah(
                    slip.bpjsEmployeeTotal +
                      slip.pph21Total +
                      slip.deductionTotal
                  )}
                </span>
              </div>
            </div>
          </div>

          {/* Take Home Pay */}
          <div className="mt-6 flex items-center justify-between rounded-xl bg-zinc-900 px-5 py-4 text-white print:border-2 print:border-zinc-900 print:bg-zinc-100 print:text-zinc-900">
            <div>
              <div className="text-xs font-medium uppercase tracking-wider opacity-80">
                Gaji Bersih Diterima (Take Home Pay)
              </div>
              <div className="mt-0.5 text-[11px] opacity-70">
                Iuran BPJS ditanggung perusahaan:{" "}
                {formatRupiah(slip.bpjsCompanyTotal)} (tidak memotong THP)
              </div>
            </div>
            <div className="font-mono text-2xl font-bold">
              {formatRupiah(slip.takeHomePay)}
            </div>
          </div>

          {/* Footer Dokumen */}
          <div className="mt-6 flex items-center justify-between border-t border-zinc-200 pt-4 text-[11px] text-zinc-500">
            <span>
              Dokumen ini diterbitkan secara elektronik oleh sistem HRIS &amp;
              Payroll ({period.status === "locked" ? "Final / Terkunci" : "Draft — Revisi #" + slip.run.revisionNo}).
            </span>
            <span className="font-mono">ID Slip #{slip.id.toString()}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

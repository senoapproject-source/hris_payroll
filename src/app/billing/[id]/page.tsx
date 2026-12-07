import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSession, hasAnyRole } from "@/lib/auth";
import { getCompanyProfile } from "@/lib/company";
import { formatDateID, formatRupiah } from "@/lib/format";
import { PrintSlipButton } from "@/components/payroll/PrintSlipButton";

export const dynamic = "force-dynamic";

export default async function InvoiceDetailPrintPage(props: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireSession();
  if (!hasAnyRole(session, ["admin", "owner", "finance", "manajer"])) {
    redirect("/");
  }

  const { id: rawId } = await props.params;
  let invoiceId: bigint;
  try {
    invoiceId = BigInt(rawId);
  } catch {
    notFound();
  }

  const [invoice, company] = await Promise.all([
    prisma.clientInvoice.findUnique({
      where: { id: invoiceId },
      include: {
        client: true,
        contract: { select: { contractNo: true } },
        lines: { orderBy: { id: "asc" } },
        payments: { orderBy: { paymentDate: "desc" } },
      },
    }),
    getCompanyProfile(),
  ]);

  if (!invoice) {
    notFound();
  }

  const ppnPct = (invoice.ppnRateBps / 100).toLocaleString("id-ID", {
    maximumFractionDigits: 2,
  });
  const remaining = invoice.totalAmount - invoice.paidAmount;

  return (
    <div className="min-h-screen bg-zinc-100 px-4 py-6 print:bg-white print:p-0">
      <div className="mx-auto max-w-3xl">
        <PrintSlipButton backHref="/billing" />

        <div className="rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm print:rounded-none print:border-0 print:p-6 print:shadow-none">
          {/* Header */}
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
                {company.npwp && (
                  <p className="font-mono text-[11px] text-zinc-500">
                    NPWP: {company.npwp}
                  </p>
                )}
              </div>
            </div>
            <div className="text-right">
              <div className="text-xl font-bold uppercase tracking-wider text-zinc-900">
                INVOICE
              </div>
              <div className="mt-0.5 font-mono text-xs font-semibold text-zinc-800">
                {invoice.invoiceNo}
              </div>
              <div className="mt-1 text-[11px] text-zinc-500">
                Terbit: {formatDateID(invoice.issueDate)} • Jatuh Tempo:{" "}
                {formatDateID(invoice.dueDate)}
              </div>
            </div>
          </div>

          {/* Client & PO/BAST */}
          <div className="mt-5 grid grid-cols-1 gap-4 rounded-xl bg-zinc-50 p-4 text-xs sm:grid-cols-2">
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                Ditagihkan Kepada
              </div>
              <div className="mt-1 text-sm font-bold text-zinc-900">
                {invoice.client.name}
              </div>
              {invoice.client.address && (
                <div className="mt-0.5 text-zinc-600">
                  {invoice.client.address}
                </div>
              )}
              {invoice.client.npwp && (
                <div className="mt-0.5 font-mono text-[11px] text-zinc-500">
                  NPWP: {invoice.client.npwp}
                </div>
              )}
            </div>
            <div className="space-y-1.5 sm:text-right">
              <div>
                <span className="text-zinc-500">Kontrak PKS: </span>
                <span className="font-mono font-medium text-zinc-900">
                  {invoice.contract?.contractNo || "-"}
                </span>
              </div>
              <div>
                <span className="text-zinc-500">No. PO: </span>
                <span className="font-mono font-medium text-zinc-900">
                  {invoice.poNumber || "-"}
                </span>
              </div>
              <div>
                <span className="text-zinc-500">Referensi BAST: </span>
                <span className="font-mono font-medium text-zinc-900">
                  {invoice.bastRef || "-"}
                </span>
              </div>
              <div>
                <span className="text-zinc-500">Status: </span>
                <span className="font-semibold uppercase text-zinc-900">
                  {invoice.status}
                </span>
              </div>
            </div>
          </div>

          {/* Lines */}
          <div className="mt-6 overflow-hidden rounded-xl border border-zinc-200">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-200 bg-zinc-50 font-semibold text-zinc-600">
                <tr>
                  <th className="px-4 py-3">Deskripsi Layanan</th>
                  <th className="px-3 py-3 text-right">Qty</th>
                  <th className="px-3 py-3 text-right">Harga Satuan</th>
                  <th className="px-4 py-3 text-right">Jumlah</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {invoice.lines.map((line) => (
                  <tr key={line.id.toString()}>
                    <td className="px-4 py-3 text-zinc-900">
                      {line.description}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-zinc-700">
                      {Number(line.quantity)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-zinc-700">
                      {formatRupiah(line.unitPrice)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-medium text-zinc-900">
                      {formatRupiah(line.lineTotal)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Totals */}
          <div className="mt-5 flex justify-end">
            <div className="w-full max-w-xs space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-zinc-600">Subtotal (DPP)</span>
                <span className="font-mono font-medium text-zinc-900">
                  {formatRupiah(invoice.subtotal)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-600">PPN ({ppnPct}%)</span>
                <span className="font-mono font-medium text-zinc-900">
                  {formatRupiah(invoice.ppnAmount)}
                </span>
              </div>
              <div className="flex justify-between border-t-2 border-zinc-900 pt-2 text-sm font-bold text-zinc-900">
                <span>Total Tagihan</span>
                <span className="font-mono">
                  {formatRupiah(invoice.totalAmount)}
                </span>
              </div>
              {invoice.paidAmount > 0n && (
                <>
                  <div className="flex justify-between text-emerald-700">
                    <span>Sudah Dibayar</span>
                    <span className="font-mono">
                      -{formatRupiah(invoice.paidAmount)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-zinc-200 pt-1.5 font-semibold text-zinc-900">
                    <span>Sisa Tagihan</span>
                    <span className="font-mono">{formatRupiah(remaining)}</span>
                  </div>
                </>
              )}
            </div>
          </div>

          {invoice.notes && (
            <div className="mt-6 rounded-lg bg-zinc-50 p-3 text-xs text-zinc-700">
              <strong>Catatan Pembayaran:</strong> {invoice.notes}
            </div>
          )}

          <div className="mt-8 flex items-end justify-between border-t border-zinc-200 pt-4 text-[11px] text-zinc-500">
            <div>
              Invoice diterbitkan secara elektronik oleh sistem HRIS &amp;
              Payroll {company.name}.
            </div>
            <div className="text-right">
              <div>Hormat kami,</div>
              <div className="mt-10 font-semibold text-zinc-900">
                Finance — {company.name}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

"use client";

import { useState, useMemo, FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Plus,
  Printer,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Wallet,
  X,
  Send,
  CreditCard,
} from "lucide-react";
import { formatDateID, formatRupiah, daysUntil } from "@/lib/format";
import { onlyDigits } from "@/lib/input-format";
import { PageHeader } from "@/components/PageHeader";
import { RpIcon } from "@/components/RpIcon";
import {
  SpreadsheetTable,
  SS_THEAD,
  SS_TH_NUM,
  SS_TH,
  SS_TH_LAST,
  SS_TR,
  SS_TD_NUM,
  SS_TD,
  SS_TD_LAST,
} from "@/components/SpreadsheetTable";

export interface InvoiceRow {
  id: string;
  invoiceNo: string;
  clientId: string;
  clientCode: string;
  clientName: string;
  contractNo: string | null;
  poNumber: string | null;
  bastRef: string | null;
  issueDate: string;
  dueDate: string;
  subtotal: string;
  ppnAmount: string;
  totalAmount: string;
  paidAmount: string;
  status: string;
}

export interface BillingClientOption {
  id: string;
  code: string;
  name: string;
  contracts: { id: string; contractNo: string; feeType: string }[];
  payrollPeriods: {
    id: string;
    year: number;
    month: number;
    status: string;
  }[];
}

export interface CashAccountOption {
  id: string;
  code: string;
  name: string;
}

interface Props {
  invoices: InvoiceRow[];
  clients: BillingClientOption[];
  cashAccounts: CashAccountOption[];
  canManage: boolean;
}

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

const STATUS_BADGE: Record<string, { label: string; className: string }> = {
  draft: { label: "Draft", className: "bg-zinc-100 text-zinc-700" },
  sent: { label: "Terkirim", className: "bg-blue-50 text-blue-700" },
  partial: { label: "Dibayar Sebagian", className: "bg-amber-50 text-amber-700" },
  paid: { label: "Lunas", className: "bg-emerald-50 text-emerald-700" },
  void: { label: "Dibatalkan", className: "bg-red-50 text-red-700" },
};

export function BillingManager({
  invoices,
  clients,
  cashAccounts,
  canManage,
}: Props) {
  const router = useRouter();
  const [filterClient, setFilterClient] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  // Create Invoice Modal
  const today = new Date().toISOString().slice(0, 10);
  const [createOpen, setCreateOpen] = useState(false);
  const [clientId, setClientId] = useState(clients[0]?.id || "");
  const [contractId, setContractId] = useState(
    clients[0]?.contracts[0]?.id || ""
  );
  const [payrollPeriodId, setPayrollPeriodId] = useState(
    clients[0]?.payrollPeriods[0]?.id || ""
  );
  const [poNumber, setPoNumber] = useState("");
  const [bastRef, setBastRef] = useState("");
  const [issueDate, setIssueDate] = useState(today);
  const [ppnRatePercent, setPpnRatePercent] = useState("11");
  const [manualAmount, setManualAmount] = useState("");
  const [manualDescription, setManualDescription] = useState("");
  const [notes, setNotes] = useState("");
  const [createErr, setCreateErr] = useState("");
  const [creating, setCreating] = useState(false);

  // Record Payment Modal
  const [payModalInv, setPayModalInv] = useState<InvoiceRow | null>(null);
  const [payDate, setPayDate] = useState(today);
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState<"transfer" | "giro" | "tunai">(
    "transfer"
  );
  const [payCashAccId, setPayCashAccId] = useState(cashAccounts[0]?.id || "");
  const [payRef, setPayRef] = useState("");
  const [payErr, setPayErr] = useState("");
  const [paying, setPaying] = useState(false);

  const selectedClient = clients.find((c) => c.id === clientId) || null;

  function handleSelectClient(newId: string) {
    setClientId(newId);
    const cl = clients.find((c) => c.id === newId);
    setContractId(cl?.contracts[0]?.id || "");
    setPayrollPeriodId(cl?.payrollPeriods[0]?.id || "");
  }

  const filtered = useMemo(() => {
    return invoices.filter((inv) => {
      if (filterClient && inv.clientId !== filterClient) return false;
      if (filterStatus && inv.status !== filterStatus) return false;
      return true;
    });
  }, [invoices, filterClient, filterStatus]);

  const kpi = useMemo(() => {
    let totalBilled = 0n;
    let totalPaid = 0n;
    let totalReceivable = 0n;
    let overdueCount = 0;

    for (const inv of invoices) {
      if (inv.status === "void") continue;
      const tot = BigInt(inv.totalAmount);
      const paid = BigInt(inv.paidAmount);
      totalBilled += tot;
      totalPaid += paid;
      const rem = tot - paid;
      if (rem > 0n) {
        totalReceivable += rem;
        const d = daysUntil(inv.dueDate);
        if (d !== null && d < 0) overdueCount += 1;
      }
    }
    return { totalBilled, totalPaid, totalReceivable, overdueCount };
  }, [invoices]);

  async function handleCreateInvoice(e: FormEvent) {
    e.preventDefault();
    setCreateErr("");
    setCreating(true);
    try {
      const res = await fetch("/api/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId,
          contractId: contractId || null,
          payrollPeriodId: payrollPeriodId || null,
          poNumber: poNumber || null,
          bastRef: bastRef || null,
          issueDate,
          ppnRatePercent: Number(ppnRatePercent || "0"),
          manualAmount: payrollPeriodId ? null : manualAmount,
          manualDescription: payrollPeriodId ? null : manualDescription,
          notes: notes || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setCreateErr(json.error || "Gagal membuat invoice.");
      } else {
        setCreateOpen(false);
        setPoNumber("");
        setBastRef("");
        setManualAmount("");
        setManualDescription("");
        setNotes("");
        setFeedback({
          type: "ok",
          text: `Invoice ${json.data.invoiceNo} berhasil dibuat.`,
        });
        router.refresh();
      }
    } catch {
      setCreateErr("Terjadi kesalahan jaringan.");
    } finally {
      setCreating(false);
    }
  }

  async function markSent(id: string) {
    const res = await fetch(`/api/invoices/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "sent" }),
    });
    if (res.ok) {
      setFeedback({ type: "ok", text: "Status invoice diperbarui menjadi Terkirim." });
      router.refresh();
    }
  }

  function openPaymentModal(inv: InvoiceRow) {
    const remaining = BigInt(inv.totalAmount) - BigInt(inv.paidAmount);
    setPayModalInv(inv);
    setPayDate(today);
    setPayAmount(remaining.toString());
    setPayMethod("transfer");
    setPayCashAccId(cashAccounts[0]?.id || "");
    setPayRef("");
    setPayErr("");
  }

  async function handleRecordPayment(e: FormEvent) {
    e.preventDefault();
    if (!payModalInv) return;
    setPayErr("");
    setPaying(true);
    try {
      const res = await fetch(`/api/invoices/${payModalInv.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paymentDate: payDate,
          amount: payAmount,
          method: payMethod,
          cashAccountId: payCashAccId || null,
          referenceNo: payRef || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setPayErr(json.error || "Gagal mencatat pembayaran.");
      } else {
        setPayModalInv(null);
        setFeedback({
          type: "ok",
          text: "Pembayaran berhasil dicatat dan mutasi kas/bank diperbarui.",
        });
        router.refresh();
      }
    } catch {
      setPayErr("Terjadi kesalahan jaringan.");
    } finally {
      setPaying(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-zinc-900">
            Billing &amp; Invoice Client
          </h1>
          <p className="mt-0.5 text-sm text-zinc-500">
            Terbitkan tagihan bulanan otomatis dari Payroll (Cost-Plus, Lump
            Sum, atau Rate Card), catat No. PO/BAST, dan pantau piutang client.
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => {
              setCreateErr("");
              setCreateOpen(true);
            }}
            disabled={clients.length === 0}
            className="inline-flex items-center gap-2 rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            Buat / Generate Invoice
          </button>
        )}
      </PageHeader>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-medium ${
            feedback.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* KPI */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-zinc-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
            <span>Total Ditagihkan</span>
            <RpIcon className="h-4 w-4 text-zinc-400" />
          </div>
          <div className="mt-2 font-mono text-lg font-semibold text-zinc-900">
            {formatRupiah(kpi.totalBilled)}
          </div>
          <div className="mt-1 text-xs text-zinc-500">
            {invoices.length} invoice diterbitkan
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
            <span>Sudah Dibayar</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 font-mono text-lg font-semibold text-emerald-700">
            {formatRupiah(kpi.totalPaid)}
          </div>
          <div className="mt-1 text-xs text-zinc-500">Masuk ke kas &amp; bank</div>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
            <span>Piutang Berjalan</span>
            <Wallet className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-2 font-mono text-lg font-semibold text-zinc-900">
            {formatRupiah(kpi.totalReceivable)}
          </div>
          <div className="mt-1 text-xs text-zinc-500">Belum dilunasi client</div>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
            <span>Lewat Jatuh Tempo</span>
            <AlertTriangle className="h-4 w-4 text-red-500" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-red-700">
            {kpi.overdueCount}
          </div>
          <div className="mt-1 text-xs text-zinc-500">
            Invoice perlu penagihan
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-zinc-200 bg-white p-4">
        <select
          value={filterClient}
          onChange={(e) => setFilterClient(e.target.value)}
          className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs text-zinc-700"
        >
          <option value="">Semua Client</option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.code} — {c.name}
            </option>
          ))}
        </select>
        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs text-zinc-700"
        >
          <option value="">Semua Status</option>
          <option value="draft">Draft</option>
          <option value="sent">Terkirim</option>
          <option value="partial">Dibayar Sebagian</option>
          <option value="paid">Lunas</option>
          <option value="void">Dibatalkan</option>
        </select>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
        {filtered.length === 0 ? (
          <div className="px-6 py-12 text-center text-xs text-zinc-500">
            Belum ada invoice client. Klik <strong>Buat / Generate Invoice</strong>{" "}
            untuk membuat tagihan pertama.
          </div>
        ) : (
          <SpreadsheetTable
            rowCount={filtered.length}
            totalCount={invoices.length}
          >
            <thead className={SS_THEAD}>
              <tr>
                <th className={SS_TH_NUM}>#</th>
                <th className={SS_TH}>No. Invoice</th>
                <th className={SS_TH}>PO / BAST</th>
                <th className={SS_TH}>Kode</th>
                <th className={SS_TH}>Client</th>
                <th className={SS_TH}>Tgl Terbit</th>
                <th className={SS_TH}>Jatuh Tempo</th>
                <th className={`${SS_TH} text-right`}>Total Tagihan</th>
                <th className={`${SS_TH} text-right`}>Sisa Piutang</th>
                <th className={SS_TH}>Status</th>
                <th className={`${SS_TH_LAST} text-center`}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((inv, idx) => {
                const remaining = BigInt(inv.totalAmount) - BigInt(inv.paidAmount);
                const dDue = daysUntil(inv.dueDate);
                const isOverdue =
                  remaining > 0n &&
                  inv.status !== "void" &&
                  dDue !== null &&
                  dDue < 0;
                const badge = isOverdue
                  ? { label: "Jatuh Tempo", className: "bg-red-50 text-red-700" }
                  : STATUS_BADGE[inv.status] || {
                      label: inv.status,
                      className: "bg-zinc-100 text-zinc-700",
                    };

                return (
                  <tr key={inv.id} className={SS_TR}>
                    <td className={SS_TD_NUM}>{idx + 1}</td>
                    <td className={`${SS_TD} font-mono font-semibold text-zinc-900`}>
                      {inv.invoiceNo}
                    </td>
                    <td className={`${SS_TD} text-zinc-500`}>
                      {inv.poNumber ? `PO: ${inv.poNumber}` : "Tanpa PO"}
                      {inv.bastRef ? ` • BAST: ${inv.bastRef}` : ""}
                    </td>
                    <td className={`${SS_TD} font-mono text-zinc-600`}>
                      {inv.contractNo || inv.clientCode}
                    </td>
                    <td className={`${SS_TD} font-medium text-zinc-900`}>
                      {inv.clientName}
                    </td>
                    <td className={`${SS_TD} text-zinc-700`}>
                      {formatDateID(inv.issueDate)}
                    </td>
                    <td className={`${SS_TD} text-zinc-700`}>
                      {formatDateID(inv.dueDate)}
                    </td>
                    <td className={`${SS_TD} text-right font-mono font-semibold text-zinc-900`}>
                      {formatRupiah(inv.totalAmount)}
                    </td>
                    <td className={`${SS_TD} text-right font-mono text-zinc-700`}>
                      {formatRupiah(remaining)}
                    </td>
                    <td className={SS_TD}>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${badge.className}`}
                      >
                        {isOverdue && <Clock className="h-3 w-3" />}
                        {badge.label}
                      </span>
                    </td>
                    <td className={`${SS_TD_LAST} text-center`}>
                      <div className="inline-flex items-center gap-1">
                        <Link
                          href={`/billing/${inv.id}`}
                          className="inline-flex items-center gap-1 rounded border border-zinc-200 bg-white px-2 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100"
                        >
                          <Printer className="h-3 w-3" />
                          PDF
                        </Link>
                        {canManage && inv.status === "draft" && (
                          <button
                            type="button"
                            onClick={() => markSent(inv.id)}
                            className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-100"
                          >
                            <Send className="h-3 w-3" />
                            Kirim
                          </button>
                        )}
                        {canManage &&
                          remaining > 0n &&
                          inv.status !== "void" && (
                            <button
                              type="button"
                              onClick={() => openPaymentModal(inv)}
                              className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-emerald-700"
                            >
                              <CreditCard className="h-3 w-3" />
                              Bayar
                            </button>
                          )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </SpreadsheetTable>
        )}
      </div>

      {/* Modal Generate Invoice */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-zinc-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4">
              <div>
                <h3 className="text-sm font-semibold text-zinc-900">
                  Buat / Generate Invoice Client
                </h3>
                <p className="text-xs text-zinc-500">
                  Otomatis menghitung tagihan sesuai skema PKS (Cost-Plus, Lump
                  Sum, atau Rate Card).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded p-1 text-zinc-400 hover:bg-zinc-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateInvoice} className="space-y-4 p-5">
              {createErr && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {createErr}
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700">
                  Client *
                </label>
                <select
                  value={clientId}
                  onChange={(e) => handleSelectClient(e.target.value)}
                  required
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs"
                >
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} — {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">
                    Kontrak PKS / PPJP
                  </label>
                  <select
                    value={contractId}
                    onChange={(e) => setContractId(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs"
                  >
                    <option value="">Otomatis kontrak terbaru</option>
                    {selectedClient?.contracts.map((ct) => (
                      <option key={ct.id} value={ct.id}>
                        {ct.contractNo} ({ct.feeType})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">
                    Sumber Periode Payroll
                  </label>
                  <select
                    value={payrollPeriodId}
                    onChange={(e) => setPayrollPeriodId(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs"
                  >
                    <option value="">Manual (tanpa link payroll)</option>
                    {selectedClient?.payrollPeriods.map((pp) => (
                      <option key={pp.id} value={pp.id}>
                        {MONTH_NAMES[pp.month]} {pp.year} ({pp.status})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {!payrollPeriodId && (
                <div className="grid grid-cols-1 gap-3 rounded-lg border border-zinc-200 bg-zinc-50 p-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-zinc-700">
                      Nominal Tagihan (Rp) *
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      required={!payrollPeriodId}
                      value={manualAmount}
                      onChange={(e) =>
                        setManualAmount(onlyDigits(e.target.value, 15))
                      }
                      placeholder="Contoh: 250000000"
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-zinc-700">
                      Deskripsi Item
                    </label>
                    <input
                      type="text"
                      value={manualDescription}
                      onChange={(e) => setManualDescription(e.target.value)}
                      placeholder="Jasa Tenaga Kerja Bulan ..."
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">
                    No. PO Client (Opsional)
                  </label>
                  <input
                    type="text"
                    value={poNumber}
                    onChange={(e) => setPoNumber(e.target.value)}
                    placeholder="PO-2026-0088"
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">
                    Referensi Berita Acara (BAST)
                  </label>
                  <input
                    type="text"
                    value={bastRef}
                    onChange={(e) => setBastRef(e.target.value)}
                    placeholder="BAST/XII/2026/01"
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">
                    Tanggal Terbit *
                  </label>
                  <input
                    type="date"
                    required
                    value={issueDate}
                    onChange={(e) => setIssueDate(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">
                    Tarif PPN (%)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max="20"
                    value={ppnRatePercent}
                    onChange={(e) => setPpnRatePercent(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700">
                  Catatan Invoice
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Contoh: Transfer ke rekening BCA PT..."
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-zinc-100 pt-3">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-lg border border-zinc-200 px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
                >
                  {creating ? "Membuat..." : "Generate Invoice"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Catat Pembayaran */}
      {payModalInv && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-zinc-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4">
              <div>
                <h3 className="text-sm font-semibold text-zinc-900">
                  Catat Pembayaran Client
                </h3>
                <p className="text-xs text-zinc-500">
                  {payModalInv.invoiceNo} — {payModalInv.clientName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayModalInv(null)}
                className="rounded p-1 text-zinc-400 hover:bg-zinc-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleRecordPayment} className="space-y-4 p-5">
              {payErr && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {payErr}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">
                    Tanggal Bayar *
                  </label>
                  <input
                    type="date"
                    required
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">
                    Metode *
                  </label>
                  <select
                    value={payMethod}
                    onChange={(e) =>
                      setPayMethod(
                        e.target.value as "transfer" | "giro" | "tunai"
                      )
                    }
                    className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs"
                  >
                    <option value="transfer">Transfer Bank</option>
                    <option value="giro">Giro / Cek</option>
                    <option value="tunai">Tunai</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700">
                  Nominal Diterima (Rp) *
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(onlyDigits(e.target.value, 15))}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700">
                  Masuk ke Rekening Kas / Bank (Otomatis Catat Mutasi)
                </label>
                <select
                  value={payCashAccId}
                  onChange={(e) => setPayCashAccId(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs"
                >
                  <option value="">Jangan catat mutasi kas otomatis</option>
                  {cashAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.code} — {acc.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700">
                  No. Referensi Transfer
                </label>
                <input
                  type="text"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="Bukti transfer / Ref bank"
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 border-t border-zinc-100 pt-3">
                <button
                  type="button"
                  onClick={() => setPayModalInv(null)}
                  className="rounded-lg border border-zinc-200 px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={paying}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {paying ? "Menyimpan..." : "Simpan Pembayaran"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

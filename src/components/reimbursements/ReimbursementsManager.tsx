"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  XCircle,
  Eye,
  X,
  ReceiptText,
  Clock,
  Wallet,
  AlertCircle,
} from "lucide-react";
import { formatDateID, formatRupiah } from "@/lib/format";
import { PageHeader } from "@/components/PageHeader";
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

export interface ReimbursementItem {
  id: string;
  employeeId: string;
  employeeNik: string;
  employeeName: string;
  expenseDate: string;
  category: string;
  title: string;
  description: string;
  amount: string;
  receiptDataUrl: string | null;
  status: string;
  approverName: string | null;
  approvedAt: string | null;
  rejectionReason: string | null;
  paidInPeriod: { id: string; year: number; month: number } | null;
  createdAt: string;
}

const CATEGORY_LABELS: Record<string, string> = {
  transport: "Transport / BBM / Tol",
  makan: "Uang Makan / Konsumsi",
  medis: "Kesehatan / Medis",
  perjalanan_dinas: "Perjalanan Dinas",
  operasional: "Operasional Kantor / Lapangan",
  lainnya: "Lainnya",
};

const MONTH_NAMES = [
  "",
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

export function ReimbursementsManager({
  initialItems,
  canApprove,
}: {
  initialItems: ReimbursementItem[];
  canApprove: boolean;
}) {
  const router = useRouter();
  const [filter, setFilter] = useState<string>("all");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [previewItem, setPreviewItem] = useState<ReimbursementItem | null>(null);
  const [rejectItem, setRejectItem] = useState<ReimbursementItem | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  const filtered = initialItems.filter((item) =>
    filter === "all" ? true : item.status === filter
  );

  const pendingItems = initialItems.filter((i) => i.status === "pending");
  const approvedItems = initialItems.filter((i) => i.status === "approved");
  const paidItems = initialItems.filter((i) => i.status === "paid");

  const pendingTotal = pendingItems.reduce(
    (s, i) => s + BigInt(i.amount),
    0n
  );
  const approvedTotal = approvedItems.reduce(
    (s, i) => s + BigInt(i.amount),
    0n
  );
  const paidTotal = paidItems.reduce((s, i) => s + BigInt(i.amount), 0n);

  async function handleApprove(item: ReimbursementItem) {
    if (
      !window.confirm(
        `Setujui reimbursement "${item.title}" sebesar ${formatRupiah(
          BigInt(item.amount)
        )} untuk ${item.employeeName}?\n\nDana akan otomatis masuk saat perhitungan payroll berikutnya (non-objek PPh 21).`
      )
    ) {
      return;
    }
    setBusyId(item.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/reimbursements/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "approve" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error || "Gagal menyetujui." });
      } else {
        setFeedback({ type: "ok", text: data.message });
        router.refresh();
      }
    } catch {
      setFeedback({ type: "err", text: "Tidak dapat terhubung ke server." });
    } finally {
      setBusyId(null);
    }
  }

  async function handleRejectSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!rejectItem) return;
    if (!rejectReason.trim()) return;
    setBusyId(rejectItem.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/reimbursements/${rejectItem.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reject",
          rejectionReason: rejectReason.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error || "Gagal menolak." });
      } else {
        setRejectItem(null);
        setRejectReason("");
        setFeedback({ type: "ok", text: data.message });
        router.refresh();
      }
    } catch {
      setFeedback({ type: "err", text: "Tidak dapat terhubung ke server." });
    } finally {
      setBusyId(null);
    }
  }

  function renderStatusBadge(item: ReimbursementItem) {
    switch (item.status) {
      case "pending":
        return (
          <span className="inline-flex rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700">
            Menunggu Finance
          </span>
        );
      case "approved":
        return (
          <span className="inline-flex rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700">
            Disetujui (Masuk Gaji)
          </span>
        );
      case "paid":
        return (
          <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
            Dibayar
            {item.paidInPeriod
              ? ` (${MONTH_NAMES[item.paidInPeriod.month]} ${item.paidInPeriod.year})`
              : ""}
          </span>
        );
      case "rejected":
        return (
          <span className="inline-flex rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-700">
            Ditolak
          </span>
        );
      default:
        return (
          <span className="inline-flex rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-medium text-zinc-600">
            {item.status}
          </span>
        );
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader>
        <h1 className="text-2xl font-semibold text-zinc-900">
          Reimbursement Karyawan
        </h1>
        <p className="mt-1 text-sm text-zinc-500">
          Verifikasi &amp; persetujuan penggantian biaya oleh Finance. Pengajuan
          yang disetujui otomatis masuk ke penggajian berikutnya{" "}
          <strong>tanpa dikenakan PPh 21 &amp; BPJS</strong>.
        </p>
      </PageHeader>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-zinc-200 bg-white p-5">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
            <span>Menunggu Persetujuan Finance</span>
            <Clock className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-zinc-900">
            {formatRupiah(pendingTotal)}
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            {pendingItems.length} pengajuan menunggu review
          </p>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-5">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
            <span>Disetujui — Siap Masuk Payroll</span>
            <Wallet className="h-4 w-4 text-blue-500" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-zinc-900">
            {formatRupiah(approvedTotal)}
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            {approvedItems.length} item otomatis ikut saat hitung gaji
          </p>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-5">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
            <span>Sudah Dibayarkan di Gaji</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-zinc-900">
            {formatRupiah(paidTotal)}
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            {paidItems.length} item telah selesai dicairkan
          </p>
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-medium ${
            feedback.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: "all", label: `Semua (${initialItems.length})` },
          { key: "pending", label: `Menunggu (${pendingItems.length})` },
          { key: "approved", label: `Disetujui (${approvedItems.length})` },
          { key: "paid", label: `Dibayar (${paidItems.length})` },
          {
            key: "rejected",
            label: `Ditolak (${
              initialItems.filter((i) => i.status === "rejected").length
            })`,
          },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setFilter(t.key)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              filter === t.key
                ? "bg-zinc-900 text-white"
                : "border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Table */}
      {filtered.length === 0 ? (
        <div className="overflow-hidden rounded-xl border border-zinc-300 bg-white">
          <div className="px-6 py-12 text-center">
            <ReceiptText className="mx-auto h-9 w-9 text-zinc-300" />
            <p className="mt-2 text-sm text-zinc-500">
              Belum ada pengajuan reimbursement pada kategori ini.
            </p>
          </div>
        </div>
      ) : (
        <SpreadsheetTable
          rowCount={filtered.length}
          totalCount={initialItems.length}
        >
          <thead className={SS_THEAD}>
            <tr>
              <th className={SS_TH_NUM}>#</th>
              <th className={SS_TH}>NIK</th>
              <th className={SS_TH}>Karyawan</th>
              <th className={SS_TH}>Tanggal</th>
              <th className={SS_TH}>Kategori</th>
              <th className={SS_TH}>Keperluan</th>
              <th className={`${SS_TH} text-right`}>Nominal</th>
              <th className={SS_TH}>Status</th>
              <th className={`${SS_TH_LAST} text-center`}>Aksi</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((item, idx) => (
              <tr key={item.id} className={SS_TR}>
                <td className={SS_TD_NUM}>{idx + 1}</td>
                <td className={`${SS_TD} font-mono font-semibold text-zinc-700`}>
                  {item.employeeNik}
                </td>
                <td className={`${SS_TD} font-medium text-zinc-900`}>
                  {item.employeeName}
                </td>
                <td className={`${SS_TD} text-zinc-700`}>
                  {formatDateID(item.expenseDate)}
                </td>
                <td className={SS_TD}>
                  <span className="inline-flex rounded bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-700">
                    {CATEGORY_LABELS[item.category] || item.category}
                  </span>
                </td>
                <td
                  className={`${SS_TD} max-w-xs truncate text-zinc-700`}
                  title={`${item.title} — ${item.description}`}
                >
                  <span className="font-medium text-zinc-900">{item.title}</span>
                  {item.description ? ` — ${item.description}` : ""}
                </td>
                <td className={`${SS_TD} text-right font-mono font-semibold text-zinc-900`}>
                  {formatRupiah(BigInt(item.amount))}
                </td>
                <td className={SS_TD}>{renderStatusBadge(item)}</td>
                <td className={`${SS_TD_LAST} text-center`}>
                  <div className="inline-flex items-center gap-1">
                    {item.receiptDataUrl && (
                      <button
                        type="button"
                        onClick={() => setPreviewItem(item)}
                        className="inline-flex items-center gap-1 rounded border border-zinc-200 bg-white px-2 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100"
                      >
                        <Eye className="h-3 w-3" />
                        <span>Bukti</span>
                      </button>
                    )}
                    {canApprove && item.status === "pending" && (
                      <>
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => handleApprove(item)}
                          className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          <span>Setujui</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => {
                            setRejectItem(item);
                            setRejectReason("");
                          }}
                          className="inline-flex items-center gap-1 rounded border border-red-200 bg-white px-2 py-1 text-[11px] font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                        >
                          <XCircle className="h-3 w-3" />
                          <span>Tolak</span>
                        </button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </SpreadsheetTable>
      )}

      {/* Receipt Preview Modal */}
      {previewItem && previewItem.receiptDataUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-zinc-200 pb-3">
              <div>
                <h3 className="text-sm font-semibold text-zinc-900">
                  Bukti / Struk — {previewItem.title}
                </h3>
                <p className="text-xs text-zinc-500">
                  {previewItem.employeeName} •{" "}
                  {formatRupiah(BigInt(previewItem.amount))}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 flex justify-center">
              {previewItem.receiptDataUrl.startsWith("data:application/pdf") ? (
                <iframe
                  src={previewItem.receiptDataUrl}
                  title="Bukti Reimbursement PDF"
                  className="h-[65vh] w-full rounded-lg border border-zinc-200"
                />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewItem.receiptDataUrl}
                  alt="Bukti Struk"
                  className="max-h-[65vh] rounded-lg border border-zinc-200 object-contain"
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Reject Reason Modal */}
      {rejectItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-zinc-900">
                Tolak Reimbursement
              </h3>
              <button
                type="button"
                onClick={() => setRejectItem(null)}
                className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-1 text-xs text-zinc-500">
              {rejectItem.employeeName} — {rejectItem.title} (
              {formatRupiah(BigInt(rejectItem.amount))})
            </p>
            <form onSubmit={handleRejectSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-700">
                  Alasan Penolakan *
                </label>
                <textarea
                  required
                  rows={3}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="Contoh: Struk tidak terbaca / di luar plafon perjalanan dinas"
                  className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRejectItem(null)}
                  className="rounded-lg border border-zinc-300 px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={busyId === rejectItem.id || !rejectReason.trim()}
                  className="rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
                >
                  {busyId === rejectItem.id ? "Memproses..." : "Tolak Pengajuan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

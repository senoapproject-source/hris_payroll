"use client";

import { useState, FormEvent, ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import {
  Plus,
  ReceiptText,
  X,
  AlertCircle,
  Upload,
  Trash2,
} from "lucide-react";
import { formatDateID, formatRupiah } from "@/lib/format";
import { onlyDigits } from "@/lib/input-format";

export interface PortalReimbursementItem {
  id: string;
  expenseDate: string;
  category: string;
  title: string;
  description: string;
  amount: string;
  hasReceipt: boolean;
  status: string;
  rejectionReason: string | null;
  paidInPeriod: { year: number; month: number } | null;
}

const CATEGORY_OPTIONS = [
  { value: "transport", label: "Transport / BBM / Tol / Parkir" },
  { value: "makan", label: "Uang Makan / Konsumsi" },
  { value: "medis", label: "Kesehatan / Medis" },
  { value: "perjalanan_dinas", label: "Perjalanan Dinas" },
  { value: "operasional", label: "Operasional Kantor / Lapangan" },
  { value: "lainnya", label: "Lainnya" },
] as const;

const CATEGORY_MAP: Record<string, string> = Object.fromEntries(
  CATEGORY_OPTIONS.map((c) => [c.value, c.label])
);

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

export function PortalReimbursementManager({
  items,
}: {
  items: PortalReimbursementItem[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const today = new Date().toISOString().slice(0, 10);
  const [expenseDate, setExpenseDate] = useState(today);
  const [category, setCategory] = useState("transport");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [receiptDataUrl, setReceiptDataUrl] = useState<string | null>(null);
  const [receiptName, setReceiptName] = useState<string>("");

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    setError(null);
    const file = e.target.files?.[0];
    if (!file) {
      setReceiptDataUrl(null);
      setReceiptName("");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError("Ukuran file bukti maksimal 2 MB.");
      e.target.value = "";
      return;
    }
    const allowed = [
      "image/png",
      "image/jpeg",
      "image/jpg",
      "image/webp",
      "application/pdf",
    ];
    if (!allowed.includes(file.type)) {
      setError("Format bukti harus gambar (JPG/PNG/WebP) atau PDF.");
      e.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setReceiptDataUrl(reader.result);
        setReceiptName(file.name);
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = await fetch("/api/reimbursements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expenseDate,
          category,
          title,
          description,
          amount,
          receiptDataUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal mengirim pengajuan reimbursement.");
        setSaving(false);
        return;
      }
      setOpen(false);
      setTitle("");
      setDescription("");
      setAmount("");
      setReceiptDataUrl(null);
      setReceiptName("");
      router.refresh();
    } catch {
      setError("Tidak dapat terhubung ke server.");
    } finally {
      setSaving(false);
    }
  }

  async function handleCancel(id: string) {
    if (!window.confirm("Batalkan pengajuan reimbursement ini?")) return;
    setDeletingId(id);
    try {
      const res = await fetch(`/api/reimbursements/${id}`, { method: "DELETE" });
      if (res.ok) router.refresh();
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="rounded-xl border border-zinc-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 px-5 py-4">
        <div className="flex items-center gap-2">
          <ReceiptText className="h-4 w-4 text-zinc-500" />
          <div>
            <h2 className="text-sm font-semibold text-zinc-900">
              Reimbursement Saya
            </h2>
            <p className="text-[11px] text-zinc-500">
              Disetujui oleh Finance &amp; dibayarkan bareng gaji berikutnya (bebas PPh 21).
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setError(null);
            setOpen(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Ajukan Reimbursement</span>
        </button>
      </div>

      {items.length === 0 ? (
        <div className="px-5 py-8 text-center text-xs text-zinc-500">
          Belum ada pengajuan reimbursement.
        </div>
      ) : (
        <div className="divide-y divide-zinc-200">
          {items.map((item) => (
            <div
              key={item.id}
              className="flex flex-wrap items-start justify-between gap-3 px-5 py-3.5"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-zinc-900">
                    {item.title}
                  </span>
                  <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-600">
                    {CATEGORY_MAP[item.category] || item.category}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-zinc-600">{item.description}</p>
                <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-zinc-500">
                  <span>Tanggal: {formatDateID(item.expenseDate)}</span>
                  <span className="font-mono font-semibold text-zinc-800">
                    {formatRupiah(BigInt(item.amount))}
                  </span>
                  {item.hasReceipt && <span>• Lampiran struk terunggah</span>}
                </div>
                {item.rejectionReason && (
                  <p className="mt-1 text-xs font-medium text-red-600">
                    Ditolak Finance: {item.rejectionReason}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                    item.status === "pending"
                      ? "bg-amber-50 text-amber-700"
                      : item.status === "approved"
                      ? "bg-blue-50 text-blue-700"
                      : item.status === "paid"
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-red-50 text-red-700"
                  }`}
                >
                  {item.status === "pending"
                    ? "Menunggu Finance"
                    : item.status === "approved"
                    ? "Disetujui — Masuk Gaji"
                    : item.status === "paid"
                    ? `Dibayar${
                        item.paidInPeriod
                          ? ` (${MONTH_NAMES[item.paidInPeriod.month]} ${item.paidInPeriod.year})`
                          : ""
                      }`
                    : "Ditolak"}
                </span>
                {item.status === "pending" && (
                  <button
                    type="button"
                    disabled={deletingId === item.id}
                    onClick={() => handleCancel(item.id)}
                    title="Batalkan pengajuan"
                    className="rounded-md p-1 text-zinc-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-zinc-900">
                  Ajukan Reimbursement
                </h3>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Menunggu persetujuan Finance. Setelah disetujui, otomatis dibayarkan
                  bersamaan dengan gaji berikutnya (bebas PPh 21).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {error && (
              <div className="mt-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    Tanggal Pengeluaran *
                  </label>
                  <input
                    type="date"
                    required
                    value={expenseDate}
                    onChange={(e) => setExpenseDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    Kategori *
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                  >
                    {CATEGORY_OPTIONS.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700">
                  Judul / Keperluan Singkat *
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={160}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Contoh: BBM & Tol Kunjungan Client Cikarang"
                  className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700">
                  Detail Keperluan *
                </label>
                <textarea
                  required
                  minLength={5}
                  maxLength={2000}
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Jelaskan rincian pengeluaran, tujuan kegiatan/kunjungan, atau rincian item pada struk..."
                  className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700">
                  Nominal (Rp) *
                </label>
                <input
                  type="text"
                  required
                  value={amount}
                  onChange={(e) => setAmount(onlyDigits(e.target.value, 12))}
                  placeholder="150000"
                  className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm focus:border-zinc-900 focus:outline-none"
                />
                {amount && Number(amount) > 0 && (
                  <p className="mt-1 text-[11px] text-zinc-500">
                    {formatRupiah(BigInt(amount))}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700">
                  Upload Bukti / Struk (JPG/PNG/PDF, maks 2 MB)
                </label>
                <label className="mt-1 flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-zinc-300 bg-zinc-50 px-3 py-3 text-xs text-zinc-600 hover:bg-zinc-100">
                  <Upload className="h-4 w-4 text-zinc-400" />
                  <span>
                    {receiptName || "Pilih foto struk atau dokumen PDF"}
                  </span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,application/pdf"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-lg border border-zinc-300 px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-60"
                >
                  {saving ? "Mengirim..." : "Kirim ke Finance"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

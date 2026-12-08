"use client";

import { useState, FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Download, Landmark, X } from "lucide-react";
import { formatDateID, formatRupiah } from "@/lib/format";

export interface DisburseCashAccount {
  id: string;
  code: string;
  name: string;
}

export function PayrollDisbursementControls({
  periodId,
  status,
  disbursedAt,
  totalThp,
  cashAccounts,
  isFinance,
}: {
  periodId: string;
  status: string;
  disbursedAt: string | null;
  totalThp: string;
  cashAccounts: DisburseCashAccount[];
  isFinance: boolean;
}) {
  const router = useRouter();
  const [bankFormat, setBankFormat] = useState<"generic" | "bca" | "mandiri">("generic");
  const [modalOpen, setModalOpen] = useState(false);
  const [cashAccountId, setCashAccountId] = useState(cashAccounts[0]?.id || "");
  const [disburseDate, setDisburseDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [referenceNo, setReferenceNo] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (!isFinance || (status !== "finance_approved" && status !== "locked")) {
    return null;
  }

  async function handleDisburse(e: FormEvent) {
    e.preventDefault();
    setErr(null);
    setSaving(true);
    try {
      const res = await fetch(`/api/payroll/periods/${periodId}/bank-export`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cashAccountId,
          disburseDate,
          referenceNo: referenceNo.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErr(json.error || "Gagal mengonfirmasi pencairan gaji.");
      } else {
        setModalOpen(false);
        router.refresh();
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className="inline-flex items-center overflow-hidden rounded-lg border border-zinc-300 bg-white">
        <select
          value={bankFormat}
          onChange={(e) =>
            setBankFormat(e.target.value as "generic" | "bca" | "mandiri")
          }
          className="border-r border-zinc-200 bg-zinc-50 px-2.5 py-2 text-xs font-medium text-zinc-700 focus:outline-none"
          aria-label="Format CSV Bank"
        >
          <option value="generic">CSV Universal</option>
          <option value="bca">KlikBCA Bisnis</option>
          <option value="mandiri">Mandiri Kopra MCM</option>
        </select>
        <a
          href={`/api/payroll/periods/${periodId}/bank-export?format=${bankFormat}`}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50"
        >
          <Download className="h-3.5 w-3.5" />
          Ekspor Bank
        </a>
      </div>

      {status === "locked" && (
        disbursedAt ? (
          <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Sudah Cair ({formatDateID(disbursedAt)})
          </span>
        ) : (
          <button
            type="button"
            onClick={() => {
              setErr(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
          >
            <Landmark className="h-3.5 w-3.5" />
            Konfirmasi Pencairan Gaji
          </button>
        )
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
              <h3 className="text-sm font-bold text-zinc-900">
                Konfirmasi Pencairan Transfer Gaji
              </h3>
              <button type="button" onClick={() => setModalOpen(false)}>
                <X className="h-4 w-4 text-zinc-400" />
              </button>
            </div>
            <p className="mt-2 text-xs text-zinc-500">
              Total Take Home Pay <strong>{formatRupiah(totalThp)}</strong> akan otomatis dicatat keluar di Kas &amp; Bank, menandai Reimbursement lunas, dan menjurnal pelunasan Utang Gaji (2102).
            </p>
            <form onSubmit={handleDisburse} className="mt-4 space-y-3 text-xs">
              {err && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-700">
                  {err}
                </div>
              )}
              <div>
                <label className="mb-1 block font-medium text-zinc-700">
                  Rekening Kas / Bank Sumber Transfer *
                </label>
                <select
                  required
                  value={cashAccountId}
                  onChange={(e) => setCashAccountId(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2"
                >
                  <option value="">-- Pilih Rekening --</option>
                  {cashAccounts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} — {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium text-zinc-700">
                  Tanggal Eksekusi Transfer *
                </label>
                <input
                  type="date"
                  required
                  value={disburseDate}
                  onChange={(e) => setDisburseDate(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-zinc-700">
                  No. Referensi Batch Bank (Opsional)
                </label>
                <input
                  type="text"
                  value={referenceNo}
                  onChange={(e) => setReferenceNo(e.target.value)}
                  placeholder="Mis. BATCH-BCA-202612"
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-zinc-200 px-3.5 py-2 font-medium text-zinc-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {saving ? "Menyimpan..." : "Konfirmasi Cair & Jurnal"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

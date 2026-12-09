"use client";

import { useState, FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Plus, ShieldCheck, Trash2, X } from "lucide-react";
import { daysUntil, formatDateID, formatRupiah } from "@/lib/format";
import { onlyDigits } from "@/lib/input-format";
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

export interface VendorAgreementItem {
  id: string;
  agreementNo: string;
  category: string;
  vendorName: string;
  title: string;
  startDate: string;
  endDate: string | null;
  contractValue: string | null;
  status: string;
  notes: string | null;
}

interface Props {
  agreements: VendorAgreementItem[];
  canEdit: boolean;
  canDelete: boolean;
}

const CATEGORY_LABELS: Record<string, string> = {
  pengadaan: "Pengadaan Barang/Jasa",
  sewa_aset: "Sewa Kantor / Aset",
  subkontrak: "Subkontrak",
  pelatihan: "Pelatihan & Sertifikasi",
  asuransi: "Perjanjian Asuransi",
  lainnya: "Lainnya",
};

export function VendorAgreementsSection({
  agreements,
  canEdit,
  canDelete,
}: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [agreementNo, setAgreementNo] = useState("");
  const [category, setCategory] = useState("pengadaan");
  const [vendorName, setVendorName] = useState("");
  const [title, setTitle] = useState("");
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState("");
  const [contractValue, setContractValue] = useState("");
  const [notes, setNotes] = useState("");
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErr("");
    setSaving(true);
    try {
      const res = await fetch("/api/vendor-agreements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agreementNo,
          category,
          vendorName,
          title,
          startDate,
          endDate: endDate || null,
          contractValue: contractValue || null,
          notes: notes || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErr(json.error || "Gagal menyimpan perjanjian.");
      } else {
        setOpen(false);
        setAgreementNo("");
        setVendorName("");
        setTitle("");
        setEndDate("");
        setContractValue("");
        setNotes("");
        router.refresh();
      }
    } catch {
      setErr("Terjadi kesalahan jaringan.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    if (!window.confirm("Hapus arsip perjanjian vendor ini?")) return;
    const res = await fetch(`/api/vendor-agreements?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) router.refresh();
  }

  return (
    <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 px-6 py-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-zinc-500" />
          <div>
            <h2 className="text-base font-semibold text-zinc-900">
              Perjanjian Vendor &amp; Pendukung ({agreements.length})
            </h2>
            <p className="text-xs text-zinc-500">
              Arsip &amp; pengingat masa berlaku: Pengadaan seragam/alat, Sewa kantor/aset, Subkontrak, Pelatihan, dan Asuransi.
            </p>
          </div>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => {
              setErr("");
              setOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50"
          >
            <Plus className="h-3.5 w-3.5" />
            Tambah Perjanjian Vendor
          </button>
        )}
      </div>

      {agreements.length === 0 ? (
        <div className="px-6 py-10 text-center text-xs text-zinc-500">
          Belum ada arsip perjanjian vendor atau asuransi yang dicatat.
        </div>
      ) : (
        <SpreadsheetTable rowCount={agreements.length}>
          <thead className={SS_THEAD}>
            <tr>
              <th className={SS_TH_NUM}>#</th>
              <th className={SS_TH}>No. Perjanjian</th>
              <th className={SS_TH}>Vendor</th>
              <th className={SS_TH}>Judul</th>
              <th className={SS_TH}>Kategori</th>
              <th className={`${SS_TH} text-right`}>Nilai</th>
              <th className={SS_TH}>Masa Berlaku</th>
              <th className={canDelete ? SS_TH : SS_TH_LAST}>Status</th>
              {canDelete && (
                <th className={`${SS_TH_LAST} text-center`}>Aksi</th>
              )}
            </tr>
          </thead>
          <tbody>
            {agreements.map((ag, idx) => {
              const rem = daysUntil(ag.endDate);
              return (
                <tr key={ag.id} className={SS_TR}>
                  <td className={SS_TD_NUM}>{idx + 1}</td>
                  <td className={`${SS_TD} font-mono font-semibold text-zinc-700`}>
                    {ag.agreementNo}
                  </td>
                  <td className={`${SS_TD} font-medium text-zinc-900`}>
                    {ag.vendorName}
                  </td>
                  <td className={`${SS_TD} text-zinc-700`}>{ag.title}</td>
                  <td className={SS_TD}>
                    <span className="rounded bg-zinc-100 px-2 py-0.5 text-[10px] font-medium text-zinc-700">
                      {CATEGORY_LABELS[ag.category] || ag.category}
                    </span>
                  </td>
                  <td className={`${SS_TD} text-right font-mono font-medium text-zinc-900`}>
                    {ag.contractValue ? formatRupiah(ag.contractValue) : "-"}
                  </td>
                  <td className={`${SS_TD} text-zinc-700`}>
                    {formatDateID(ag.startDate)} —{" "}
                    {ag.endDate ? formatDateID(ag.endDate) : "Tidak terbatas"}
                  </td>
                  <td className={canDelete ? SS_TD : SS_TD_LAST}>
                    {rem !== null && rem < 0 ? (
                      <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-700">
                        Berakhir
                      </span>
                    ) : rem !== null && rem <= 30 ? (
                      <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">
                        {rem} hari lagi
                      </span>
                    ) : (
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                        Aktif
                      </span>
                    )}
                  </td>
                  {canDelete && (
                    <td className={`${SS_TD_LAST} text-center`}>
                      <button
                        type="button"
                        onClick={() => handleDelete(ag.id)}
                        className="rounded p-1 text-zinc-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </SpreadsheetTable>
      )}

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-zinc-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4">
              <h3 className="text-sm font-semibold text-zinc-900">
                Tambah Perjanjian Vendor / Pendukung
              </h3>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded p-1 text-zinc-400 hover:bg-zinc-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-3 p-5">
              {err && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {err}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">
                    No. Perjanjian *
                  </label>
                  <input
                    type="text"
                    required
                    value={agreementNo}
                    onChange={(e) => setAgreementNo(e.target.value)}
                    placeholder="VND/2026/001"
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">
                    Kategori *
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs"
                  >
                    <option value="pengadaan">Pengadaan Barang/Jasa</option>
                    <option value="sewa_aset">Sewa Kantor / Aset</option>
                    <option value="subkontrak">Subkontrak</option>
                    <option value="pelatihan">Pelatihan &amp; Sertifikasi</option>
                    <option value="asuransi">Perjanjian Asuransi</option>
                    <option value="lainnya">Lainnya</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700">
                  Nama Vendor / Pihak Kedua *
                </label>
                <input
                  type="text"
                  required
                  value={vendorName}
                  onChange={(e) => setVendorName(e.target.value)}
                  placeholder="Contoh: PT Konveksi Seragam Nusantara"
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700">
                  Judul Perjanjian *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Contoh: Pengadaan 200 Stel Seragam Security"
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">
                    Mulai *
                  </label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">
                    Berakhir (Opsional)
                  </label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700">
                  Nilai Kontrak (Rp, Opsional)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={contractValue}
                  onChange={(e) =>
                    setContractValue(onlyDigits(e.target.value, 15))
                  }
                  placeholder="Contoh: 75000000"
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 border-t border-zinc-100 pt-3">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-lg border border-zinc-200 px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
                >
                  {saving ? "Menyimpan..." : "Simpan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

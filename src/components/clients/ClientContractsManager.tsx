"use client";

import { useState, FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  Plus,
  FileText,
  Pencil,
  Trash2,
  X,
  AlertCircle,
} from "lucide-react";
import {
  daysUntil,
  formatDateID,
  formatManagementFee,
  formatRupiah,
} from "@/lib/format";
import { onlyDigits } from "@/lib/input-format";

export interface RateCardItem {
  id?: string;
  position: string;
  monthlyRate: string;
  quota: number | null;
}

export interface ClientContractItem {
  id: string;
  contractNo: string;
  docType: string;
  parentContractId: string | null;
  parentContractNo: string | null;
  startDate: string;
  endDate: string;
  contractValue: string | null;
  headcountQuota: number | null;
  paymentTermsDays: number;
  feeType: "percent" | "fixed_per_employee" | "fixed_monthly" | "rate_card";
  feeValue: string;
  notes: string | null;
  rateCards: RateCardItem[];
  placementsCount: number;
}

interface ClientContractsManagerProps {
  clientId: string;
  contracts: ClientContractItem[];
  canEdit: boolean;
}

interface ContractFormState {
  docType: "PKS_PAYUNG" | "PPJP" | "ADDENDUM" | "LOI_MOU" | "PERFORMANCE_BOND";
  parentContractId: string;
  startDate: string;
  endDate: string;
  contractValue: string;
  headcountQuota: string;
  paymentTermsDays: string;
  feeType: "percent" | "fixed_per_employee" | "fixed_monthly" | "rate_card";
  feeInput: string;
  notes: string;
  rateCards: { position: string; monthlyRate: string; quota: string }[];
}

const DOC_TYPE_LABELS: Record<string, string> = {
  PKS_PAYUNG: "PKS Payung",
  PPJP: "PPJP (Proyek)",
  ADDENDUM: "Addendum",
  LOI_MOU: "LoI / MoU",
  PERFORMANCE_BOND: "Jaminan Pelaksanaan",
};

function toInputDate(iso: string): string {
  return iso.slice(0, 10);
}

const EMPTY_FORM: ContractFormState = {
  docType: "PKS_PAYUNG",
  parentContractId: "",
  startDate: "",
  endDate: "",
  contractValue: "",
  headcountQuota: "",
  paymentTermsDays: "30",
  feeType: "percent",
  feeInput: "",
  notes: "",
  rateCards: [{ position: "Leader", monthlyRate: "", quota: "" }],
};

export function ClientContractsManager({
  clientId,
  contracts,
  canEdit,
}: ClientContractsManagerProps) {
  const router = useRouter();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingContractNo, setEditingContractNo] = useState<string | null>(null);
  const [form, setForm] = useState<ContractFormState>(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const parentCandidates = contracts.filter(
    (c) => c.id !== editingId && (c.docType === "PKS_PAYUNG" || c.docType === "PPJP")
  );

  function openCreate() {
    setEditingId(null);
    setEditingContractNo(null);
    setForm(EMPTY_FORM);
    setError(null);
    setModalOpen(true);
  }

  function openEdit(ct: ClientContractItem) {
    setEditingId(ct.id);
    setEditingContractNo(ct.contractNo);
    const feeInput =
      ct.feeType === "percent"
        ? (Number(ct.feeValue) / 100).toString()
        : ct.feeType === "rate_card"
        ? "0"
        : ct.feeValue;
    setForm({
      docType: (ct.docType as ContractFormState["docType"]) || "PKS_PAYUNG",
      parentContractId: ct.parentContractId || "",
      startDate: toInputDate(ct.startDate),
      endDate: toInputDate(ct.endDate),
      contractValue: ct.contractValue || "",
      headcountQuota: ct.headcountQuota ? String(ct.headcountQuota) : "",
      paymentTermsDays: String(ct.paymentTermsDays ?? 30),
      feeType: ct.feeType,
      feeInput,
      notes: ct.notes || "",
      rateCards:
        ct.rateCards.length > 0
          ? ct.rateCards.map((rc) => ({
              position: rc.position,
              monthlyRate: rc.monthlyRate,
              quota: rc.quota ? String(rc.quota) : "",
            }))
          : [{ position: "Leader", monthlyRate: "", quota: "" }],
    });
    setError(null);
    setModalOpen(true);
  }

  function addRateCardRow() {
    setForm((prev) => ({
      ...prev,
      rateCards: [...prev.rateCards, { position: "", monthlyRate: "", quota: "" }],
    }));
  }

  function removeRateCardRow(idx: number) {
    setForm((prev) => ({
      ...prev,
      rateCards: prev.rateCards.filter((_, i) => i !== idx),
    }));
  }

  function updateRateCardRow(
    idx: number,
    field: "position" | "monthlyRate" | "quota",
    value: string
  ) {
    setForm((prev) => ({
      ...prev,
      rateCards: prev.rateCards.map((r, i) =>
        i === idx ? { ...r, [field]: value } : r
      ),
    }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    let feeValue = 0;
    if (form.feeType !== "rate_card") {
      const parsedNum = Number((form.feeInput || "0").replace(",", "."));
      if (Number.isNaN(parsedNum) || parsedNum < 0) {
        setError("Nilai penagihan / fee harus berupa angka valid (>= 0).");
        return;
      }
      feeValue =
        form.feeType === "percent"
          ? Math.round(parsedNum * 100)
          : Math.round(parsedNum);
    }

    const cleanedRateCards =
      form.feeType === "rate_card"
        ? form.rateCards
            .filter((r) => r.position.trim() && r.monthlyRate.trim())
            .map((r) => ({
              position: r.position.trim(),
              monthlyRate: r.monthlyRate.trim(),
              quota: r.quota.trim() ? Number(r.quota) : null,
            }))
        : [];

    if (form.feeType === "rate_card" && cleanedRateCards.length === 0) {
      setError("Isi minimal 1 baris jabatan & tarif pada Rate Card.");
      return;
    }

    setSaving(true);
    try {
      const url = editingId
        ? `/api/clients/${clientId}/contracts/${editingId}`
        : `/api/clients/${clientId}/contracts`;
      const method = editingId ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          docType: form.docType,
          parentContractId: form.parentContractId || null,
          startDate: form.startDate,
          endDate: form.endDate,
          contractValue: form.contractValue.trim() || null,
          headcountQuota: form.headcountQuota.trim()
            ? Number(form.headcountQuota)
            : null,
          paymentTermsDays: Number(form.paymentTermsDays || "30"),
          feeType: form.feeType,
          feeValue,
          notes: form.notes.trim() || null,
          rateCards: cleanedRateCards,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal menyimpan kontrak.");
        setSaving(false);
        return;
      }

      setModalOpen(false);
      setSaving(false);
      router.refresh();
    } catch {
      setError("Tidak dapat terhubung ke server.");
      setSaving(false);
    }
  }

  async function handleDelete(ct: ClientContractItem) {
    if (!window.confirm(`Hapus kontrak "${ct.contractNo}"?`)) return;
    setDeletingId(ct.id);
    try {
      const res = await fetch(`/api/clients/${clientId}/contracts/${ct.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        window.alert(data.error || "Gagal menghapus kontrak.");
      } else {
        router.refresh();
      }
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="rounded-xl border border-zinc-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 px-6 py-4">
        <div>
          <h2 className="text-base font-semibold text-zinc-900">
            Kontrak Kerja Sama (PKS / PPJP / Addendum)
          </h2>
          <p className="text-xs text-zinc-500">
            Kelola PKS Payung, PPJP turunan, Addendum, Nilai Kontrak, Kuota Personil, dan Skema Penagihan / Rate Card.
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-zinc-800"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Tambah Kontrak</span>
          </button>
        )}
      </div>

      {contracts.length === 0 ? (
        <div className="px-6 py-10 text-center">
          <FileText className="mx-auto h-8 w-8 text-zinc-300" />
          <p className="mt-2 text-sm font-medium text-zinc-700">
            Belum ada kontrak kerja sama
          </p>
          <p className="mt-0.5 text-xs text-zinc-500">
            Tambahkan minimal satu kontrak PKS/PPJP agar karyawan dapat ditempatkan di client ini.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-200 bg-zinc-50 font-semibold text-zinc-600">
              <tr>
                <th className="px-5 py-3">No. Kontrak &amp; Jenis</th>
                <th className="px-4 py-3">Periode</th>
                <th className="px-4 py-3 text-right">Nilai Kontrak &amp; Kuota</th>
                <th className="px-4 py-3">Skema Penagihan / Fee</th>
                <th className="px-4 py-3">Status</th>
                {canEdit && <th className="px-5 py-3 text-right">Aksi</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {contracts.map((ct) => {
                const rem = daysUntil(ct.endDate);
                return (
                  <tr key={ct.id} className="hover:bg-zinc-50/70">
                    <td className="px-5 py-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-semibold text-zinc-900">
                          {ct.contractNo}
                        </span>
                        <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-700">
                          {DOC_TYPE_LABELS[ct.docType] || ct.docType}
                        </span>
                      </div>
                      {ct.parentContractNo && (
                        <div className="mt-0.5 text-[11px] text-zinc-500">
                          Induk: <span className="font-mono">{ct.parentContractNo}</span>
                        </div>
                      )}
                      {ct.notes && (
                        <div className="mt-0.5 text-[11px] text-zinc-500">
                          {ct.notes}
                        </div>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-zinc-700">
                      <div>
                        {formatDateID(ct.startDate)} — {formatDateID(ct.endDate)}
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        TOP {ct.paymentTermsDays} hari • {ct.placementsCount} penempatan
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right">
                      <div className="font-mono font-semibold text-zinc-900">
                        {ct.contractValue ? formatRupiah(ct.contractValue) : "-"}
                      </div>
                      <div className="text-[11px] text-zinc-500">
                        {ct.headcountQuota
                          ? `Kuota ${ct.headcountQuota} personil`
                          : "Kuota fleksibel"}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-medium text-zinc-900">
                        {formatManagementFee(ct.feeType, ct.feeValue)}
                      </div>
                      {ct.feeType === "rate_card" && ct.rateCards.length > 0 && (
                        <div className="mt-1 space-y-0.5 text-[11px] text-zinc-600">
                          {ct.rateCards.map((rc, i) => (
                            <div key={rc.id || i}>
                              • {rc.position}:{" "}
                              <span className="font-mono font-medium">
                                {formatRupiah(rc.monthlyRate)}/bln
                              </span>
                              {rc.quota ? ` (${rc.quota} org)` : ""}
                            </div>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      {rem !== null && rem < 0 ? (
                        <span className="inline-flex rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-700">
                          Berakhir
                        </span>
                      ) : rem !== null && rem <= 30 ? (
                        <span className="inline-flex rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">
                          {rem} hari lagi
                        </span>
                      ) : (
                        <span className="inline-flex rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                          Aktif
                        </span>
                      )}
                    </td>
                    {canEdit && (
                      <td className="whitespace-nowrap px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(ct)}
                            className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
                            title="Edit kontrak"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(ct)}
                            disabled={deletingId === ct.id}
                            className="rounded-md p-1.5 text-zinc-500 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                            title="Hapus kontrak"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-semibold text-zinc-900">
                    {editingId ? "Edit Kontrak Client" : "Tambah Kontrak Client"}
                  </h3>
                  {editingContractNo && (
                    <span className="rounded bg-zinc-100 px-2 py-0.5 font-mono text-xs font-semibold text-zinc-700">
                      {editingContractNo}
                    </span>
                  )}
                </div>
                {!editingId && (
                  <p className="mt-0.5 text-xs text-zinc-500">
                    Nomor kontrak otomatis dibuat sesuai format di menu Pengaturan.
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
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

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    Jenis Dokumen *
                  </label>
                  <select
                    value={form.docType}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        docType: e.target.value as ContractFormState["docType"],
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs focus:border-zinc-900 focus:outline-none"
                  >
                    <option value="PKS_PAYUNG">PKS Payung (Induk)</option>
                    <option value="PPJP">PPJP (Turunan Proyek / Site)</option>
                    <option value="ADDENDUM">Addendum (Perubahan Tarif/Kuota)</option>
                    <option value="LOI_MOU">LoI / MoU</option>
                    <option value="PERFORMANCE_BOND">Jaminan Pelaksanaan</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    Kontrak Induk (Opsional)
                  </label>
                  <select
                    value={form.parentContractId}
                    onChange={(e) =>
                      setForm({ ...form, parentContractId: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs focus:border-zinc-900 focus:outline-none"
                  >
                    <option value="">Tidak ada (Kontrak Mandiri / Payung)</option>
                    {parentCandidates.map((pc) => (
                      <option key={pc.id} value={pc.id}>
                        {pc.contractNo} ({DOC_TYPE_LABELS[pc.docType] || pc.docType})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    Tanggal Mulai *
                  </label>
                  <input
                    type="date"
                    required
                    value={form.startDate}
                    onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs focus:border-zinc-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    Tanggal Berakhir *
                  </label>
                  <input
                    type="date"
                    required
                    value={form.endDate}
                    onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs focus:border-zinc-900 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    Nilai Kontrak Total (Rp)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={form.contractValue}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        contractValue: onlyDigits(e.target.value, 15),
                      })
                    }
                    placeholder="Contoh: 1000000000"
                    className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs focus:border-zinc-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    Kuota Personil
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={form.headcountQuota}
                    onChange={(e) =>
                      setForm({ ...form, headcountQuota: e.target.value })
                    }
                    placeholder="Contoh: 50"
                    className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs focus:border-zinc-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    Termin Bayar (TOP Hari)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={365}
                    value={form.paymentTermsDays}
                    onChange={(e) =>
                      setForm({ ...form, paymentTermsDays: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs focus:border-zinc-900 focus:outline-none"
                  />
                </div>
              </div>

              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-zinc-800">
                    Skema Penagihan / Billing ke Client *
                  </label>
                  <select
                    value={form.feeType}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        feeType: e.target.value as ContractFormState["feeType"],
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs focus:border-zinc-900 focus:outline-none"
                  >
                    <option value="percent">
                      Cost-Plus — Management Fee Persentase (%)
                    </option>
                    <option value="fixed_per_employee">
                      Cost-Plus — Management Fee Tetap per Karyawan (Rp/org/bln)
                    </option>
                    <option value="fixed_monthly">
                      Lump Sum — Nilai Tagihan Tetap Bulanan (Rp/bln)
                    </option>
                    <option value="rate_card">
                      Rate Card per Jabatan (mis. Leader 12 jt, Karyawan 8 jt)
                    </option>
                  </select>
                </div>

                {form.feeType !== "rate_card" ? (
                  <div>
                    <label className="block text-xs font-medium text-zinc-700">
                      {form.feeType === "percent"
                        ? "Persentase Management Fee (%)"
                        : form.feeType === "fixed_monthly"
                        ? "Nilai Tagihan Tetap per Bulan (Rp)"
                        : "Nominal Management Fee per Karyawan (Rp)"}{" "}
                      *
                    </label>
                    <input
                      type="text"
                      required
                      value={form.feeInput}
                      onChange={(e) =>
                        setForm({ ...form, feeInput: e.target.value })
                      }
                      placeholder={
                        form.feeType === "percent"
                          ? "Contoh: 8.5"
                          : form.feeType === "fixed_monthly"
                          ? "Contoh: 500000000"
                          : "Contoh: 450000"
                      }
                      className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs focus:border-zinc-900 focus:outline-none"
                    />
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-zinc-700">
                        Daftar Rate Card per Jabatan
                      </span>
                      <button
                        type="button"
                        onClick={addRateCardRow}
                        className="inline-flex items-center gap-1 rounded bg-zinc-900 px-2 py-1 text-[11px] font-medium text-white hover:bg-zinc-800"
                      >
                        <Plus className="h-3 w-3" />
                        Tambah Jabatan
                      </button>
                    </div>
                    {form.rateCards.map((rc, idx) => (
                      <div key={idx} className="grid grid-cols-12 gap-2">
                        <input
                          type="text"
                          value={rc.position}
                          onChange={(e) =>
                            updateRateCardRow(idx, "position", e.target.value)
                          }
                          placeholder="Jabatan (mis. Leader)"
                          className="col-span-5 rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                        <input
                          type="text"
                          inputMode="numeric"
                          value={rc.monthlyRate}
                          onChange={(e) =>
                            updateRateCardRow(
                              idx,
                              "monthlyRate",
                              onlyDigits(e.target.value, 12)
                            )
                          }
                          placeholder="Tarif/bln (mis. 12000000)"
                          className="col-span-4 rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 font-mono text-xs"
                        />
                        <input
                          type="number"
                          min={1}
                          value={rc.quota}
                          onChange={(e) =>
                            updateRateCardRow(idx, "quota", e.target.value)
                          }
                          placeholder="Kuota"
                          className="col-span-2 rounded-lg border border-zinc-300 bg-white px-2 py-1.5 font-mono text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => removeRateCardRow(idx)}
                          disabled={form.rateCards.length <= 1}
                          className="col-span-1 flex items-center justify-center rounded-lg text-zinc-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700">
                  Catatan / Lingkup Kerja (Opsional)
                </label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Contoh: Klausul penyesuaian tarif tahunan mengikuti UMK."
                  className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs focus:border-zinc-900 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-zinc-300 px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-60"
                >
                  {saving ? "Menyimpan..." : "Simpan Kontrak"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

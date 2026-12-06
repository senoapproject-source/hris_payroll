"use client";

import { useState, FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2, Wallet, X, AlertCircle } from "lucide-react";
import { formatDateID, formatRupiah } from "@/lib/format";

export interface PayStructureItem {
  id: string;
  componentCode: string;
  componentName: string;
  kind: string;
  amount: string;
  effectiveFrom: string;
}

export interface PayComponentOption {
  id: number;
  code: string;
  name: string;
  kind: string;
}

interface ClientPayStructuresManagerProps {
  clientId: string;
  structures: PayStructureItem[];
  components: PayComponentOption[];
  canEdit: boolean;
}

export function ClientPayStructuresManager({
  clientId,
  structures,
  components,
  canEdit,
}: ClientPayStructuresManagerProps) {
  const router = useRouter();
  const [modalOpen, setModalOpen] = useState(false);
  const [componentId, setComponentId] = useState(
    String(components[0]?.id || "")
  );
  const [amount, setAmount] = useState("");
  const [effectiveFrom, setEffectiveFrom] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = await fetch(`/api/clients/${clientId}/pay-structures`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          componentId: Number(componentId),
          amount: Number(amount.replace(/\D/g, "")),
          effectiveFrom,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal menyimpan komponen gaji.");
        setSaving(false);
        return;
      }
      setModalOpen(false);
      setSaving(false);
      setAmount("");
      router.refresh();
    } catch {
      setError("Tidak dapat terhubung ke server.");
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    if (!window.confirm("Hapus komponen gaji ini dari struktur client?")) return;
    const res = await fetch(
      `/api/clients/${clientId}/pay-structures?structureId=${id}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      router.refresh();
    } else {
      const data = await res.json();
      window.alert(data.error || "Gagal menghapus komponen.");
    }
  }

  return (
    <div className="rounded-xl border border-zinc-200 bg-white">
      <div className="flex items-center justify-between border-b border-zinc-200 px-6 py-4">
        <div className="flex items-center gap-2">
          <Wallet className="h-4 w-4 text-zinc-500" />
          <div>
            <h2 className="text-base font-semibold text-zinc-900">
              Struktur Gaji Standar Client
            </h2>
            <p className="text-xs text-zinc-500">
              Gaji pokok dan tunjangan standar bagi karyawan yang ditempatkan di client ini (dipakai otomatis saat hitung payroll).
            </p>
          </div>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => {
              setError(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-zinc-800"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Tambah Komponen</span>
          </button>
        )}
      </div>

      {structures.length === 0 ? (
        <div className="px-6 py-10 text-center text-xs text-zinc-500">
          Belum ada komponen gaji diatur untuk client ini. Tambahkan minimal{" "}
          <strong>Gaji Pokok</strong> agar payroll bisa dihitung.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-xs font-medium text-zinc-500">
              <tr>
                <th className="px-6 py-3">Komponen</th>
                <th className="px-4 py-3">Jenis</th>
                <th className="px-4 py-3">Nominal</th>
                <th className="px-4 py-3">Berlaku Mulai</th>
                {canEdit && <th className="px-6 py-3 text-right">Aksi</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {structures.map((s) => (
                <tr key={s.id} className="hover:bg-zinc-50/70">
                  <td className="px-6 py-3">
                    <div className="font-medium text-zinc-900">
                      {s.componentName}
                    </div>
                    <div className="font-mono text-[11px] text-zinc-500">
                      {s.componentCode}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${
                        s.kind === "earning"
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-red-50 text-red-700"
                      }`}
                    >
                      {s.kind === "earning" ? "Pendapatan" : "Potongan"}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 font-mono font-semibold text-zinc-900">
                    {formatRupiah(s.amount)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-zinc-600">
                    {formatDateID(s.effectiveFrom)}
                  </td>
                  {canEdit && (
                    <td className="whitespace-nowrap px-6 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleDelete(s.id)}
                        className="rounded-md p-1.5 text-zinc-400 hover:bg-red-50 hover:text-red-600"
                        title="Hapus"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-zinc-900">
                Tambah Komponen Gaji Client
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {error && (
              <div className="mt-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-700">
                  Komponen Gaji *
                </label>
                <select
                  required
                  value={componentId}
                  onChange={(e) => setComponentId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                >
                  {components.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700">
                  Nominal (Rp utuh) *
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={amount}
                  onChange={(e) =>
                    setAmount(e.target.value.replace(/\D/g, ""))
                  }
                  placeholder="Contoh: 5200000"
                  className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm focus:border-zinc-900 focus:outline-none"
                />
                {amount && (
                  <p className="mt-1 text-xs font-medium text-zinc-600">
                    = {formatRupiah(amount)}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700">
                  Berlaku Mulai *
                </label>
                <input
                  type="date"
                  required
                  value={effectiveFrom}
                  onChange={(e) => setEffectiveFrom(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-60"
                >
                  {saving ? "Menyimpan..." : "Simpan Komponen"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

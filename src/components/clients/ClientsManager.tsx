"use client";

import { useState, FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Plus,
  Search,
  Building2,
  Pencil,
  Trash2,
  ChevronRight,
  X,
  AlertCircle,
} from "lucide-react";
import { daysUntil, formatDateID, formatManagementFee } from "@/lib/format";
import { formatNpwpInput, formatOfficePhoneInput } from "@/lib/input-format";

export interface ClientListItem {
  id: string;
  code: string;
  name: string;
  npwp: string | null;
  address: string | null;
  picName: string | null;
  picPhone: string | null;
  picEmail: string | null;
  status: string;
  activePlacements: number;
  totalContracts: number;
  latestContract: {
    id: string;
    contractNo: string;
    startDate: string;
    endDate: string;
    feeType: string;
    feeValue: string;
  } | null;
}

interface ClientsManagerProps {
  initialClients: ClientListItem[];
  canEdit: boolean;
}

interface ClientFormState {
  name: string;
  npwp: string;
  address: string;
  picName: string;
  picPhone: string;
  picEmail: string;
  status: "aktif" | "nonaktif";
  createInitialContract: boolean;
  contractStartDate: string;
  contractEndDate: string;
  feeType: "percent" | "fixed_per_employee";
  feeInput: string;
}

const EMPTY_FORM: ClientFormState = {
  name: "",
  npwp: "",
  address: "",
  picName: "",
  picPhone: "",
  picEmail: "",
  status: "aktif",
  createInitialContract: false,
  contractStartDate: new Date().toISOString().slice(0, 10),
  contractEndDate: "",
  feeType: "percent",
  feeInput: "",
};

export function ClientsManager({
  initialClients,
  canEdit,
}: ClientsManagerProps) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "aktif" | "nonaktif">("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingCode, setEditingCode] = useState<string | null>(null);
  const [form, setForm] = useState<ClientFormState>(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const filtered = initialClients.filter((c) => {
    if (statusFilter !== "all" && c.status !== statusFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      c.code.toLowerCase().includes(q) ||
      c.name.toLowerCase().includes(q) ||
      (c.picName || "").toLowerCase().includes(q)
    );
  });

  function openCreate() {
    setEditingId(null);
    setEditingCode(null);
    setForm(EMPTY_FORM);
    setError(null);
    setModalOpen(true);
  }

  function openEdit(client: ClientListItem) {
    setEditingId(client.id);
    setEditingCode(client.code);
    setForm({
      name: client.name,
      npwp: client.npwp || "",
      address: client.address || "",
      picName: client.picName || "",
      picPhone: client.picPhone || "",
      picEmail: client.picEmail || "",
      status: client.status === "nonaktif" ? "nonaktif" : "aktif",
      createInitialContract: false,
      contractStartDate: new Date().toISOString().slice(0, 10),
      contractEndDate: "",
      feeType: "percent",
      feeInput: "",
    });
    setError(null);
    setModalOpen(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);

    try {
      const payload: Record<string, unknown> = {
        name: form.name,
        npwp: form.npwp || null,
        address: form.address || null,
        picName: form.picName || null,
        picPhone: form.picPhone || null,
        picEmail: form.picEmail || null,
        status: form.status,
      };

      if (!editingId && form.createInitialContract) {
        const parsedNum = Number(form.feeInput.replace(",", "."));
        if (Number.isNaN(parsedNum) || parsedNum < 0) {
          setError("Nilai management fee harus angka valid (>= 0).");
          setSaving(false);
          return;
        }
        payload.initialContract = {
          startDate: form.contractStartDate,
          endDate: form.contractEndDate,
          feeType: form.feeType,
          feeValue:
            form.feeType === "percent"
              ? Math.round(parsedNum * 100)
              : Math.round(parsedNum),
        };
      }

      const url = editingId ? `/api/clients/${editingId}` : "/api/clients";
      const method = editingId ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal menyimpan data client.");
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

  async function handleDelete(client: ClientListItem) {
    if (
      !window.confirm(
        `Nonaktifkan dan hapus client "${client.name}" (${client.code})?`
      )
    ) {
      return;
    }
    setDeletingId(client.id);
    try {
      const res = await fetch(`/api/clients/${client.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        window.alert(data.error || "Gagal menghapus client.");
      } else {
        router.refresh();
      }
    } finally {
      setDeletingId(null);
    }
  }

  const activeCount = initialClients.filter((c) => c.status === "aktif").length;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold text-zinc-900">Database Client</h1>
          <p className="mt-1 text-sm text-zinc-500">
            {activeCount} client aktif dari total {initialClients.length} perusahaan pengguna jasa.
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-zinc-800"
          >
            <Plus className="h-4 w-4" />
            <span>Tambah Client</span>
          </button>
        )}
      </div>

      <div className="flex flex-col justify-between gap-3 rounded-xl border border-zinc-200 bg-white p-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-1 rounded-lg bg-zinc-100 p-1">
          {(["all", "aktif", "nonaktif"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition ${
                statusFilter === tab
                  ? "bg-white text-zinc-900 shadow-xs"
                  : "text-zinc-600 hover:text-zinc-900"
              }`}
            >
              {tab === "all" ? "Semua" : tab}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari kode, nama client, atau PIC..."
            className="w-full rounded-lg border border-zinc-300 bg-white py-2 pl-9 pr-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none"
          />
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <Building2 className="h-10 w-10 text-zinc-300" />
            <p className="mt-3 text-sm font-medium text-zinc-900">
              Belum ada data client
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              Tambahkan perusahaan pengguna jasa pertama Anda beserta kontrak kerja samanya.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-zinc-200 bg-zinc-50 text-xs font-medium text-zinc-500">
                <tr>
                  <th className="px-4 py-3">Kode</th>
                  <th className="px-4 py-3">Nama Client</th>
                  <th className="px-4 py-3">PIC</th>
                  <th className="px-4 py-3">Penempatan</th>
                  <th className="px-4 py-3">Kontrak Terakhir</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200">
                {filtered.map((client) => {
                  const remDays = client.latestContract
                    ? daysUntil(client.latestContract.endDate)
                    : null;

                  return (
                    <tr key={client.id} className="hover:bg-zinc-50/70">
                      <td className="whitespace-nowrap px-4 py-3.5 font-mono text-xs font-semibold text-zinc-700">
                        {client.code}
                      </td>
                      <td className="px-4 py-3.5">
                        <Link
                          href={`/clients/${client.id}`}
                          className="font-medium text-zinc-900 hover:underline"
                        >
                          {client.name}
                        </Link>
                        {client.npwp && (
                          <div className="text-xs text-zinc-500">
                            NPWP: {client.npwp}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="text-zinc-900">{client.picName || "-"}</div>
                        <div className="text-xs text-zinc-500">
                          {client.picPhone || client.picEmail || ""}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-zinc-700">
                        {client.activePlacements} karyawan
                      </td>
                      <td className="px-4 py-3.5">
                        {client.latestContract ? (
                          <div>
                            <div className="text-xs font-medium text-zinc-900">
                              {client.latestContract.contractNo}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-zinc-500">
                              <span>
                                s/d {formatDateID(client.latestContract.endDate)}
                              </span>
                              <span>•</span>
                              <span>
                                Fee{" "}
                                {formatManagementFee(
                                  client.latestContract.feeType,
                                  client.latestContract.feeValue
                                )}
                              </span>
                              {remDays !== null && remDays < 0 && (
                                <span className="rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-medium text-red-700">
                                  Berakhir
                                </span>
                              )}
                              {remDays !== null && remDays >= 0 && remDays <= 30 && (
                                <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">
                                  {remDays} hari lagi
                                </span>
                              )}
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-zinc-400">
                            Belum ada kontrak
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            client.status === "aktif"
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-zinc-100 text-zinc-600"
                          }`}
                        >
                          {client.status === "aktif" ? "Aktif" : "Nonaktif"}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Link
                            href={`/clients/${client.id}`}
                            className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
                          >
                            <span>Kontrak</span>
                            <ChevronRight className="h-3.5 w-3.5" />
                          </Link>
                          {canEdit && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEdit(client)}
                                title="Edit client"
                                className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(client)}
                                disabled={deletingId === client.id}
                                title="Hapus client"
                                className="rounded-md p-1.5 text-zinc-500 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-semibold text-zinc-900">
                    {editingId ? "Edit Client" : "Tambah Client Baru"}
                  </h2>
                  {editingCode && (
                    <span className="rounded bg-zinc-100 px-2 py-0.5 font-mono text-xs font-semibold text-zinc-700">
                      {editingCode}
                    </span>
                  )}
                </div>
                {!editingId && (
                  <p className="mt-0.5 text-xs text-zinc-500">
                    Kode client akan dibuat otomatis sesuai pengaturan penomoran.
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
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
                  Nama Perusahaan *
                </label>
                <input
                  type="text"
                  required
                  maxLength={160}
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="PT Mitra Logistik Nusantara"
                  className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    NPWP (15/16 digit)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={20}
                    value={form.npwp}
                    onChange={(e) =>
                      setForm({ ...form, npwp: formatNpwpInput(e.target.value) })
                    }
                    placeholder="01.234.567.8-901.000"
                    className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm focus:border-zinc-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    Status
                  </label>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        status: e.target.value as "aktif" | "nonaktif",
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                  >
                    <option value="aktif">Aktif</option>
                    <option value="nonaktif">Nonaktif</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700">
                  Alamat
                </label>
                <textarea
                  rows={2}
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  placeholder="Alamat lengkap kantor/lokasi utama client"
                  className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    Nama PIC
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={form.picName}
                    onChange={(e) => setForm({ ...form, picName: e.target.value })}
                    placeholder="Budi Santoso"
                    className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    Telepon PIC
                  </label>
                  <input
                    type="tel"
                    inputMode="tel"
                    maxLength={20}
                    value={form.picPhone}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        picPhone: formatOfficePhoneInput(e.target.value),
                      })
                    }
                    placeholder="081234567890"
                    className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm focus:border-zinc-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    Email PIC
                  </label>
                  <input
                    type="email"
                    maxLength={160}
                    value={form.picEmail}
                    onChange={(e) => setForm({ ...form, picEmail: e.target.value })}
                    placeholder="pic@client.co.id"
                    className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                  />
                </div>
              </div>

              {!editingId && (
                <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4">
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-zinc-800">
                    <input
                      type="checkbox"
                      checked={form.createInitialContract}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          createInitialContract: e.target.checked,
                        })
                      }
                      className="rounded border-zinc-300"
                    />
                    <span>Sekalian buat kontrak kerja sama awal (PKS otomatis)</span>
                  </label>

                  {form.createInitialContract && (
                    <div className="mt-3 space-y-3">
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-zinc-700">
                            Tanggal Mulai *
                          </label>
                          <input
                            type="date"
                            required={form.createInitialContract}
                            value={form.contractStartDate}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                contractStartDate: e.target.value,
                              })
                            }
                            className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-zinc-700">
                            Tanggal Berakhir *
                          </label>
                          <input
                            type="date"
                            required={form.createInitialContract}
                            value={form.contractEndDate}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                contractEndDate: e.target.value,
                              })
                            }
                            className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-zinc-700">
                            Skema Management Fee *
                          </label>
                          <select
                            value={form.feeType}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                feeType: e.target.value as
                                  | "percent"
                                  | "fixed_per_employee",
                                feeInput: "",
                              })
                            }
                            className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                          >
                            <option value="percent">Persentase (%)</option>
                            <option value="fixed_per_employee">
                              Rupiah / karyawan
                            </option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-zinc-700">
                            {form.feeType === "percent"
                              ? "Nilai (%) *"
                              : "Nominal (Rp) *"}
                          </label>
                          <input
                            type="text"
                            inputMode="decimal"
                            required={form.createInitialContract}
                            value={form.feeInput}
                            onChange={(e) => {
                              const cleaned =
                                form.feeType === "percent"
                                  ? e.target.value.replace(/[^0-9.,]/g, "")
                                  : e.target.value.replace(/\D/g, "");
                              setForm({ ...form, feeInput: cleaned });
                            }}
                            placeholder={
                              form.feeType === "percent"
                                ? "Contoh: 8.5"
                                : "Contoh: 250000"
                            }
                            className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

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
                  {saving ? "Menyimpan..." : editingId ? "Simpan Perubahan" : "Simpan Client"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

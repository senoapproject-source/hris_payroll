"use client";

import { useState, FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Plus, X, AlertCircle } from "lucide-react";

interface OptionItem {
  id: string;
  code: string;
  name: string;
}

interface QuickContractActionsProps {
  employees: OptionItem[];
  clients: OptionItem[];
  canEdit: boolean;
}

export function QuickContractActions({
  employees,
  clients,
  canEdit,
}: QuickContractActionsProps) {
  const router = useRouter();
  const [empModal, setEmpModal] = useState(false);
  const [clientModal, setClientModal] = useState(false);

  // Form Kontrak Karyawan
  const [empId, setEmpId] = useState(employees[0]?.id || "");
  const [cType, setCType] = useState<"PKWT" | "PKWTT">("PKWT");
  const [cStart, setCStart] = useState(new Date().toISOString().slice(0, 10));
  const [cEnd, setCEnd] = useState("");
  const [empError, setEmpError] = useState<string | null>(null);
  const [empSaving, setEmpSaving] = useState(false);

  // Form Kontrak Client
  const [clientId, setClientId] = useState(clients[0]?.id || "");
  const [clStart, setClStart] = useState(new Date().toISOString().slice(0, 10));
  const [clEnd, setClEnd] = useState("");
  const [feeType, setFeeType] = useState<"percent" | "fixed_per_employee">(
    "percent"
  );
  const [feeInput, setFeeInput] = useState("");
  const [clError, setClError] = useState<string | null>(null);
  const [clSaving, setClSaving] = useState(false);

  if (!canEdit) return null;

  async function submitEmployeeContract(e: FormEvent) {
    e.preventDefault();
    setEmpError(null);
    setEmpSaving(true);
    try {
      const res = await fetch(`/api/employees/${empId}/contracts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contractType: cType,
          startDate: cStart,
          endDate: cType === "PKWTT" ? null : cEnd,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setEmpError(data.error || "Gagal menyimpan kontrak karyawan.");
        setEmpSaving(false);
        return;
      }
      setEmpModal(false);
      setEmpSaving(false);
      setCEnd("");
      router.refresh();
    } catch {
      setEmpError("Tidak dapat terhubung ke server.");
      setEmpSaving(false);
    }
  }

  async function submitClientContract(e: FormEvent) {
    e.preventDefault();
    setClError(null);
    const parsedNum = Number(feeInput.replace(",", "."));
    if (Number.isNaN(parsedNum) || parsedNum < 0) {
      setClError("Nilai management fee harus angka valid (>= 0).");
      return;
    }
    const feeValue =
      feeType === "percent"
        ? Math.round(parsedNum * 100)
        : Math.round(parsedNum);

    setClSaving(true);
    try {
      const res = await fetch(`/api/clients/${clientId}/contracts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          startDate: clStart,
          endDate: clEnd,
          feeType,
          feeValue,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setClError(data.error || "Gagal menyimpan kontrak client.");
        setClSaving(false);
        return;
      }
      setClientModal(false);
      setClSaving(false);
      setClEnd("");
      setFeeInput("");
      router.refresh();
    } catch {
      setClError("Tidak dapat terhubung ke server.");
      setClSaving(false);
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setClError(null);
            setClientModal(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-50"
        >
          <Plus className="h-4 w-4" />
          <span>Kontrak Client</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setEmpError(null);
            setEmpModal(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-2 text-sm font-medium text-white transition hover:bg-zinc-800"
        >
          <Plus className="h-4 w-4" />
          <span>Kontrak Karyawan</span>
        </button>
      </div>

      {/* Modal Kontrak Karyawan */}
      {empModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-semibold text-zinc-900">
                  Buat Kontrak Kerja Karyawan
                </h3>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Nomor kontrak akan dibuat otomatis sesuai pengaturan.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEmpModal(false)}
                className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {empError && (
              <div className="mt-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{empError}</span>
              </div>
            )}

            {employees.length === 0 ? (
              <p className="mt-4 text-sm text-zinc-600">
                Belum ada karyawan aktif. Tambahkan karyawan terlebih dahulu di menu Karyawan.
              </p>
            ) : (
              <form onSubmit={submitEmployeeContract} className="mt-4 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    Pilih Karyawan *
                  </label>
                  <select
                    required
                    value={empId}
                    onChange={(e) => setEmpId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                  >
                    {employees.map((em) => (
                      <option key={em.id} value={em.id}>
                        {em.code} — {em.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    Jenis Kontrak *
                  </label>
                  <select
                    value={cType}
                    onChange={(e) =>
                      setCType(e.target.value as "PKWT" | "PKWTT")
                    }
                    className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                  >
                    <option value="PKWT">PKWT (Kontrak Waktu Tertentu)</option>
                    <option value="PKWTT">PKWTT (Karyawan Tetap)</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-zinc-700">
                      Tanggal Mulai *
                    </label>
                    <input
                      type="date"
                      required
                      value={cStart}
                      onChange={(e) => setCStart(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                    />
                  </div>
                  {cType === "PKWT" && (
                    <div>
                      <label className="block text-xs font-medium text-zinc-700">
                        Tanggal Berakhir *
                      </label>
                      <input
                        type="date"
                        required
                        value={cEnd}
                        onChange={(e) => setCEnd(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                      />
                    </div>
                  )}
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEmpModal(false)}
                    className="rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={empSaving}
                    className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-60"
                  >
                    {empSaving ? "Menyimpan..." : "Simpan Kontrak"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Modal Kontrak Client */}
      {clientModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-semibold text-zinc-900">
                  Buat Kontrak Kerja Sama Client
                </h3>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Nomor kontrak (PKS) akan dibuat otomatis sesuai pengaturan.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setClientModal(false)}
                className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {clError && (
              <div className="mt-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{clError}</span>
              </div>
            )}

            {clients.length === 0 ? (
              <p className="mt-4 text-sm text-zinc-600">
                Belum ada client aktif. Tambahkan client terlebih dahulu di menu Client.
              </p>
            ) : (
              <form onSubmit={submitClientContract} className="mt-4 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    Pilih Client *
                  </label>
                  <select
                    required
                    value={clientId}
                    onChange={(e) => setClientId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                  >
                    {clients.map((cl) => (
                      <option key={cl.id} value={cl.id}>
                        {cl.code} — {cl.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-zinc-700">
                      Tanggal Mulai *
                    </label>
                    <input
                      type="date"
                      required
                      value={clStart}
                      onChange={(e) => setClStart(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-700">
                      Tanggal Berakhir *
                    </label>
                    <input
                      type="date"
                      required
                      value={clEnd}
                      onChange={(e) => setClEnd(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    Skema Management Fee *
                  </label>
                  <select
                    value={feeType}
                    onChange={(e) => {
                      setFeeType(
                        e.target.value as "percent" | "fixed_per_employee"
                      );
                      setFeeInput("");
                    }}
                    className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                  >
                    <option value="percent">Persentase (%)</option>
                    <option value="fixed_per_employee">
                      Nominal tetap per karyawan (Rp)
                    </option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    {feeType === "percent"
                      ? "Nilai Persentase (%) *"
                      : "Nominal per Karyawan (Rp) *"}
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    value={feeInput}
                    onChange={(e) => {
                      const cleaned =
                        feeType === "percent"
                          ? e.target.value.replace(/[^0-9.,]/g, "")
                          : e.target.value.replace(/\D/g, "");
                      setFeeInput(cleaned);
                    }}
                    placeholder={
                      feeType === "percent" ? "Contoh: 8.5" : "Contoh: 250000"
                    }
                    className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setClientModal(false)}
                    className="rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={clSaving}
                    className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-60"
                  >
                    {clSaving ? "Menyimpan..." : "Simpan Kontrak"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}

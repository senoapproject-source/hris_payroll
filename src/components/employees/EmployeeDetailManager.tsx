"use client";

import { useState, FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  Plus,
  Eye,
  EyeOff,
  MapPin,
  FileText,
  Briefcase,
  CheckCircle2,
  X,
  AlertCircle,
  Wallet,
  Pencil,
} from "lucide-react";
import { daysUntil, formatDateID, formatRupiah } from "@/lib/format";
import { onlyDigits } from "@/lib/input-format";

export interface PlacementItem {
  id: string;
  clientName: string;
  clientCode: string;
  contractNo: string;
  location: string;
  position: string;
  startDate: string;
  endDate: string | null;
  status: string;
}

export interface EmpContractItem {
  id: string;
  contractNo: string;
  contractType: string;
  startDate: string;
  endDate: string | null;
}

export interface PositionHistoryItem {
  id: string;
  position: string;
  effectiveDate: string;
}

export interface ClientWithContracts {
  id: string;
  code: string;
  name: string;
  contracts: { id: string; contractNo: string; endDate: string }[];
}

interface EmployeeDetailManagerProps {
  employeeId: string;
  sensitive: {
    ktpMasked: string;
    ktpPlain: string | null;
    npwpMasked: string | null;
    npwpPlain: string | null;
    bankName: string | null;
    bankAccountMasked: string | null;
    bankAccountPlain: string | null;
    bpjsKesMasked: string | null;
    bpjsKesPlain: string | null;
    bpjsTkMasked: string | null;
    bpjsTkPlain: string | null;
  };
  compensation: {
    baseSalary: string | null;
    allowancePosition: string | null;
    allowanceTransport: string | null;
    allowanceMeal: string | null;
  };
  placements: PlacementItem[];
  contracts: EmpContractItem[];
  positionHistory: PositionHistoryItem[];
  clients: ClientWithContracts[];
  canEdit: boolean;
}

export function EmployeeDetailManager({
  employeeId,
  sensitive,
  compensation,
  placements,
  contracts,
  positionHistory,
  clients,
  canEdit,
}: EmployeeDetailManagerProps) {
  const router = useRouter();
  const [reveal, setReveal] = useState(false);

  // Edit Paket Gaji
  const [editingSalary, setEditingSalary] = useState(false);
  const [salBase, setSalBase] = useState(compensation.baseSalary || "");
  const [salPos, setSalPos] = useState(compensation.allowancePosition || "");
  const [salTrans, setSalTrans] = useState(compensation.allowanceTransport || "");
  const [salMeal, setSalMeal] = useState(compensation.allowanceMeal || "");
  const [salSaving, setSalSaving] = useState(false);
  const [salMsg, setSalMsg] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  async function saveSalary(e: FormEvent) {
    e.preventDefault();
    setSalMsg(null);
    setSalSaving(true);
    try {
      const res = await fetch(`/api/employees/${employeeId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          baseSalary: salBase.trim() || null,
          allowancePosition: salPos.trim() || null,
          allowanceTransport: salTrans.trim() || null,
          allowanceMeal: salMeal.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setSalMsg({
          type: "err",
          text: json.error || "Gagal menyimpan paket gaji.",
        });
      } else {
        setEditingSalary(false);
        setSalMsg({ type: "ok", text: "Paket gaji karyawan berhasil diperbarui." });
        router.refresh();
      }
    } catch {
      setSalMsg({ type: "err", text: "Gagal terhubung ke server." });
    } finally {
      setSalSaving(false);
    }
  }

  // Modal Penempatan
  const [placementModal, setPlacementModal] = useState(false);
  const [pClientId, setPClientId] = useState(clients[0]?.id || "");
  const [pContractId, setPContractId] = useState(
    clients[0]?.contracts[0]?.id || ""
  );
  const [pLocation, setPLocation] = useState("");
  const [pPosition, setPPosition] = useState("");
  const [pStartDate, setPStartDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [pEndDate, setPEndDate] = useState("");
  const [pError, setPError] = useState<string | null>(null);
  const [pSaving, setPSaving] = useState(false);

  // Modal Kontrak Kerja
  const [contractModal, setContractModal] = useState(false);
  const [cType, setCType] = useState<"PKWT" | "PKWTT">("PKWT");
  const [cStartDate, setCStartDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [cEndDate, setCEndDate] = useState("");
  const [cError, setCError] = useState<string | null>(null);
  const [cSaving, setCSaving] = useState(false);

  const selectedClient = clients.find((c) => c.id === pClientId) || null;

  function handleClientChange(newClientId: string) {
    setPClientId(newClientId);
    const cl = clients.find((c) => c.id === newClientId);
    setPContractId(cl?.contracts[0]?.id || "");
  }

  async function submitPlacement(e: FormEvent) {
    e.preventDefault();
    setPError(null);
    setPSaving(true);
    try {
      const res = await fetch(`/api/employees/${employeeId}/placements`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId: pClientId,
          contractId: pContractId,
          location: pLocation,
          position: pPosition,
          startDate: pStartDate,
          endDate: pEndDate || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPError(data.error || "Gagal menambah penempatan.");
        setPSaving(false);
        return;
      }
      setPlacementModal(false);
      setPSaving(false);
      setPLocation("");
      setPPosition("");
      setPEndDate("");
      router.refresh();
    } catch {
      setPError("Tidak dapat terhubung ke server.");
      setPSaving(false);
    }
  }

  async function completePlacement(placementId: string) {
    if (
      !window.confirm(
        "Tandai penempatan ini selesai per hari ini? Setelah selesai, karyawan dapat ditempatkan di client lain."
      )
    ) {
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    const res = await fetch(
      `/api/employees/${employeeId}/placements/${placementId}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "selesai", endDate: today }),
      }
    );
    const data = await res.json();
    if (!res.ok) {
      window.alert(data.error || "Gagal menyelesaikan penempatan.");
    } else {
      router.refresh();
    }
  }

  async function submitContract(e: FormEvent) {
    e.preventDefault();
    setCError(null);
    setCSaving(true);
    try {
      const res = await fetch(`/api/employees/${employeeId}/contracts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contractType: cType,
          startDate: cStartDate,
          endDate: cType === "PKWTT" ? null : cEndDate,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCError(data.error || "Gagal menambah kontrak kerja.");
        setCSaving(false);
        return;
      }
      setContractModal(false);
      setCSaving(false);
      setCEndDate("");
      router.refresh();
    } catch {
      setCError("Tidak dapat terhubung ke server.");
      setCSaving(false);
    }
  }

  const canReveal = Boolean(sensitive.ktpPlain);

  return (
    <div className="space-y-6">
      {/* Paket Gaji Karyawan */}
      <div className="rounded-xl border border-zinc-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-900">
              <Wallet className="h-4 w-4 text-zinc-500" />
              Paket Gaji Karyawan
            </h2>
            <p className="text-xs text-zinc-500">
              Dipakai otomatis saat hitung payroll. Komponen yang kosong akan mengikuti Struktur Gaji default Client.
            </p>
          </div>
          {canEdit && !editingSalary && (
            <button
              type="button"
              onClick={() => {
                setSalBase(compensation.baseSalary || "");
                setSalPos(compensation.allowancePosition || "");
                setSalTrans(compensation.allowanceTransport || "");
                setSalMeal(compensation.allowanceMeal || "");
                setSalMsg(null);
                setEditingSalary(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
            >
              <Pencil className="h-3.5 w-3.5" />
              Ubah Paket Gaji
            </button>
          )}
        </div>

        {salMsg && (
          <div
            className={`mt-3 rounded-lg border px-3 py-2 text-xs ${
              salMsg.type === "ok"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-red-200 bg-red-50 text-red-700"
            }`}
          >
            {salMsg.text}
          </div>
        )}

        {editingSalary ? (
          <form onSubmit={saveSalary} className="mt-4 space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="block text-xs font-medium text-zinc-700">
                  Gaji Pokok (Rp)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={salBase}
                  onChange={(e) => setSalBase(onlyDigits(e.target.value, 12))}
                  placeholder="Ikut default client"
                  className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm focus:border-zinc-900 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700">
                  Tunjangan Jabatan (Rp)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={salPos}
                  onChange={(e) => setSalPos(onlyDigits(e.target.value, 12))}
                  placeholder="Kosong / khusus Lead"
                  className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm focus:border-zinc-900 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700">
                  Tunjangan Transport (Rp)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={salTrans}
                  onChange={(e) => setSalTrans(onlyDigits(e.target.value, 12))}
                  placeholder="Ikut default client"
                  className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm focus:border-zinc-900 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700">
                  Tunjangan Makan (Rp)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={salMeal}
                  onChange={(e) => setSalMeal(onlyDigits(e.target.value, 12))}
                  placeholder="Ikut default client"
                  className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm focus:border-zinc-900 focus:outline-none"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingSalary(false)}
                className="rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={salSaving}
                className="rounded-lg bg-zinc-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
              >
                {salSaving ? "Menyimpan..." : "Simpan Paket Gaji"}
              </button>
            </div>
          </form>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg bg-zinc-50 p-3">
              <div className="text-xs text-zinc-500">Gaji Pokok</div>
              <div className="mt-1 font-mono text-sm font-semibold text-zinc-900">
                {compensation.baseSalary
                  ? formatRupiah(compensation.baseSalary)
                  : "Ikut default Client"}
              </div>
            </div>
            <div className="rounded-lg bg-zinc-50 p-3">
              <div className="text-xs text-zinc-500">Tunjangan Jabatan</div>
              <div className="mt-1 font-mono text-sm font-semibold text-zinc-900">
                {compensation.allowancePosition
                  ? formatRupiah(compensation.allowancePosition)
                  : "-"}
              </div>
            </div>
            <div className="rounded-lg bg-zinc-50 p-3">
              <div className="text-xs text-zinc-500">Tunjangan Transport</div>
              <div className="mt-1 font-mono text-sm font-semibold text-zinc-900">
                {compensation.allowanceTransport
                  ? formatRupiah(compensation.allowanceTransport)
                  : "Ikut default Client"}
              </div>
            </div>
            <div className="rounded-lg bg-zinc-50 p-3">
              <div className="text-xs text-zinc-500">Tunjangan Makan</div>
              <div className="mt-1 font-mono text-sm font-semibold text-zinc-900">
                {compensation.allowanceMeal
                  ? formatRupiah(compensation.allowanceMeal)
                  : "Ikut default Client"}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Data Sensitif Terenkripsi */}
      <div className="rounded-xl border border-zinc-200 bg-white p-5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-zinc-900">
              Data Identitas, BPJS &amp; Rekening
            </h2>
            <p className="text-xs text-zinc-500">
              Data pribadi sensitif disamarkan secara default untuk menjaga privasi.
            </p>
          </div>
          {canReveal && (
            <button
              type="button"
              onClick={() => setReveal((r) => !r)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
            >
              {reveal ? (
                <>
                  <EyeOff className="h-3.5 w-3.5" />
                  <span>Sembunyikan</span>
                </>
              ) : (
                <>
                  <Eye className="h-3.5 w-3.5" />
                  <span>Tampilkan</span>
                </>
              )}
            </button>
          )}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="rounded-lg bg-zinc-50 p-3">
            <div className="text-xs text-zinc-500">Nomor KTP</div>
            <div className="mt-1 font-mono text-sm font-medium text-zinc-900">
              {reveal && sensitive.ktpPlain
                ? sensitive.ktpPlain
                : sensitive.ktpMasked}
            </div>
          </div>
          <div className="rounded-lg bg-zinc-50 p-3">
            <div className="text-xs text-zinc-500">NPWP</div>
            <div className="mt-1 font-mono text-sm font-medium text-zinc-900">
              {reveal && sensitive.npwpPlain
                ? sensitive.npwpPlain
                : sensitive.npwpMasked || "-"}
            </div>
          </div>
          <div className="rounded-lg bg-zinc-50 p-3">
            <div className="text-xs text-zinc-500">
              Rekening ({sensitive.bankName || "Bank belum diisi"})
            </div>
            <div className="mt-1 font-mono text-sm font-medium text-zinc-900">
              {reveal && sensitive.bankAccountPlain
                ? sensitive.bankAccountPlain
                : sensitive.bankAccountMasked || "-"}
            </div>
          </div>
          <div className="rounded-lg bg-zinc-50 p-3">
            <div className="text-xs text-zinc-500">BPJS Kesehatan</div>
            <div className="mt-1 font-mono text-sm font-medium text-zinc-900">
              {reveal && sensitive.bpjsKesPlain
                ? sensitive.bpjsKesPlain
                : sensitive.bpjsKesMasked || "-"}
            </div>
          </div>
          <div className="rounded-lg bg-zinc-50 p-3">
            <div className="text-xs text-zinc-500">BPJS Ketenagakerjaan</div>
            <div className="mt-1 font-mono text-sm font-medium text-zinc-900">
              {reveal && sensitive.bpjsTkPlain
                ? sensitive.bpjsTkPlain
                : sensitive.bpjsTkMasked || "-"}
            </div>
          </div>
        </div>
      </div>

      {/* Penempatan di Client */}
      <div className="rounded-xl border border-zinc-200 bg-white">
        <div className="flex items-center justify-between border-b border-zinc-200 px-6 py-4">
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 text-zinc-500" />
            <div>
              <h2 className="text-base font-semibold text-zinc-900">
                Penempatan di Client
              </h2>
              <p className="text-xs text-zinc-500">
                Anti-overlap aktif: 1 karyawan hanya boleh memiliki 1 penempatan aktif pada periode yang sama.
              </p>
            </div>
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={() => {
                setPError(null);
                setPlacementModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-zinc-800"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Tambah Penempatan</span>
            </button>
          )}
        </div>

        {placements.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-zinc-500">
            Karyawan belum memiliki riwayat penempatan di client.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-zinc-200 bg-zinc-50 text-xs font-medium text-zinc-500">
                <tr>
                  <th className="px-6 py-3">Client &amp; Kontrak</th>
                  <th className="px-4 py-3">Lokasi</th>
                  <th className="px-4 py-3">Jabatan</th>
                  <th className="px-4 py-3">Periode</th>
                  <th className="px-4 py-3">Status</th>
                  {canEdit && <th className="px-6 py-3 text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200">
                {placements.map((p) => (
                  <tr key={p.id}>
                    <td className="px-6 py-3.5">
                      <div className="font-medium text-zinc-900">
                        {p.clientName}
                      </div>
                      <div className="font-mono text-xs text-zinc-500">
                        {p.clientCode} • {p.contractNo}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-zinc-700">{p.location}</td>
                    <td className="px-4 py-3.5 text-zinc-700">{p.position}</td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-xs text-zinc-700">
                      {formatDateID(p.startDate)} —{" "}
                      {p.endDate ? formatDateID(p.endDate) : "Sekarang"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${
                          p.status === "aktif"
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-zinc-100 text-zinc-600"
                        }`}
                      >
                        {p.status}
                      </span>
                    </td>
                    {canEdit && (
                      <td className="whitespace-nowrap px-6 py-3.5 text-right">
                        {p.status === "aktif" && (
                          <button
                            type="button"
                            onClick={() => completePlacement(p.id)}
                            className="inline-flex items-center gap-1 rounded-md border border-zinc-200 px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Selesaikan</span>
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Grid Kontrak Kerja & Riwayat Jabatan */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-zinc-200 bg-white">
          <div className="flex items-center justify-between border-b border-zinc-200 px-6 py-4">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-zinc-500" />
              <h2 className="text-base font-semibold text-zinc-900">
                Kontrak Kerja (PKWT / PKWTT)
              </h2>
            </div>
            {canEdit &&
              (contracts.some(
                (c) => c.contractType === "PKWTT" || !c.endDate
              ) ? (
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700">
                  Karyawan Tetap (PKWTT)
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setCError(null);
                    setContractModal(true);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Tambah</span>
                </button>
              ))}
          </div>
          {contracts.length === 0 ? (
            <div className="px-6 py-8 text-center text-xs text-zinc-500">
              Belum ada kontrak kerja yang dicatat.
            </div>
          ) : (
            <div className="divide-y divide-zinc-200">
              {contracts.map((c) => {
                const rem = daysUntil(c.endDate);
                return (
                  <div
                    key={c.id}
                    className="flex items-center justify-between px-6 py-3.5"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-zinc-900">
                          {c.contractNo}
                        </span>
                        <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-700">
                          {c.contractType}
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs text-zinc-500">
                        {formatDateID(c.startDate)} —{" "}
                        {c.contractType === "PKWTT"
                          ? "Tetap"
                          : formatDateID(c.endDate)}
                      </div>
                    </div>
                    {c.contractType === "PKWT" && rem !== null && (
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          rem < 0
                            ? "bg-red-50 text-red-700"
                            : rem <= 30
                            ? "bg-amber-50 text-amber-700"
                            : "bg-emerald-50 text-emerald-700"
                        }`}
                      >
                        {rem < 0
                          ? "Berakhir"
                          : rem <= 30
                          ? `${rem} hari lagi`
                          : "Aktif"}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white">
          <div className="flex items-center gap-2 border-b border-zinc-200 px-6 py-4">
            <Briefcase className="h-4 w-4 text-zinc-500" />
            <h2 className="text-base font-semibold text-zinc-900">
              Riwayat Jabatan
            </h2>
          </div>
          {positionHistory.length === 0 ? (
            <div className="px-6 py-8 text-center text-xs text-zinc-500">
              Riwayat jabatan akan tercatat otomatis saat penempatan dibuat.
            </div>
          ) : (
            <div className="divide-y divide-zinc-200">
              {positionHistory.map((h) => (
                <div
                  key={h.id}
                  className="flex items-center justify-between px-6 py-3.5"
                >
                  <div className="text-sm font-medium text-zinc-900">
                    {h.position}
                  </div>
                  <div className="text-xs text-zinc-500">
                    Mulai {formatDateID(h.effectiveDate)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Modal Tambah Penempatan */}
      {placementModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-zinc-900">
                Tambah Penempatan Client
              </h3>
              <button
                type="button"
                onClick={() => setPlacementModal(false)}
                className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {pError && (
              <div className="mt-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{pError}</span>
              </div>
            )}

            {clients.length === 0 ? (
              <p className="mt-4 text-sm text-zinc-600">
                Belum ada client aktif dengan kontrak kerja sama. Buat Client &amp;
                Kontrak Client terlebih dahulu di menu Client.
              </p>
            ) : (
              <form onSubmit={submitPlacement} className="mt-4 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    Client *
                  </label>
                  <select
                    required
                    value={pClientId}
                    onChange={(e) => handleClientChange(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                  >
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code} — {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    Kontrak Kerja Sama Client *
                  </label>
                  <select
                    required
                    value={pContractId}
                    onChange={(e) => setPContractId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                  >
                    {(selectedClient?.contracts || []).map((ct) => (
                      <option key={ct.id} value={ct.id}>
                        {ct.contractNo} (s/d {formatDateID(ct.endDate)})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    Lokasi Penempatan *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={pLocation}
                    onChange={(e) => setPLocation(e.target.value)}
                    placeholder="Gudang Cikarang"
                    className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    Jabatan di Client *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={pPosition}
                    onChange={(e) => setPPosition(e.target.value)}
                    placeholder="Supervisor Gudang"
                    className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-zinc-700">
                      Tanggal Mulai *
                    </label>
                    <input
                      type="date"
                      required
                      value={pStartDate}
                      onChange={(e) => setPStartDate(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-700">
                      Tanggal Selesai (opsional)
                    </label>
                    <input
                      type="date"
                      value={pEndDate}
                      onChange={(e) => setPEndDate(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setPlacementModal(false)}
                    className="rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={pSaving || !pContractId}
                    className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-60"
                  >
                    {pSaving ? "Menyimpan..." : "Simpan Penempatan"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Modal Tambah Kontrak Kerja */}
      {contractModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-semibold text-zinc-900">
                  Tambah Kontrak Kerja Karyawan
                </h3>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Nomor kontrak akan dibuat otomatis sesuai pengaturan penomoran.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setContractModal(false)}
                className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {cError && (
              <div className="mt-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{cError}</span>
              </div>
            )}

            <form onSubmit={submitContract} className="mt-4 space-y-4">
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
                    value={cStartDate}
                    onChange={(e) => setCStartDate(e.target.value)}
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
                      value={cEndDate}
                      onChange={(e) => setCEndDate(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                    />
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setContractModal(false)}
                  className="rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={cSaving}
                  className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-60"
                >
                  {cSaving ? "Menyimpan..." : "Simpan Kontrak"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

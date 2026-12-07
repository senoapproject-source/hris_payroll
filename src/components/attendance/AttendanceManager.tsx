"use client";

import { useState, FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  Clock,
  CheckCircle2,
  AlertCircle,
  UserX,
  CalendarDays,
  Pencil,
  X,
} from "lucide-react";
import { formatDateID } from "@/lib/format";
import { formatTimeWib } from "@/lib/wib";

export interface AttendanceRow {
  employeeId: string;
  nik: string;
  fullName: string;
  placementLabel: string;
  status: string | null; // hadir | alpha | sakit | izin | cuti | null (belum absen)
  checkIn: string | null;
  checkOut: string | null;
}

const STATUS_BADGES: Record<string, { label: string; cls: string }> = {
  hadir: { label: "Hadir", cls: "bg-emerald-50 text-emerald-700" },
  sakit: { label: "Sakit", cls: "bg-blue-50 text-blue-700" },
  izin: { label: "Izin", cls: "bg-amber-50 text-amber-700" },
  cuti: { label: "Cuti", cls: "bg-indigo-50 text-indigo-700" },
  alpha: { label: "Alpha", cls: "bg-red-50 text-red-700" },
};

export function AttendanceManager({
  selectedDate,
  rows,
  canEdit,
}: {
  selectedDate: string;
  rows: AttendanceRow[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [editingRow, setEditingRow] = useState<AttendanceRow | null>(null);
  const [status, setStatus] = useState<
    "hadir" | "alpha" | "sakit" | "izin" | "cuti"
  >("hadir");
  const [checkInTime, setCheckInTime] = useState("08:00");
  const [checkOutTime, setCheckOutTime] = useState("17:00");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hadirCount = rows.filter((r) => r.status === "hadir").length;
  const belumCount = rows.filter((r) => !r.status).length;
  const izinSakitCutiCount = rows.filter(
    (r) => r.status === "izin" || r.status === "sakit" || r.status === "cuti"
  ).length;
  const alphaCount = rows.filter((r) => r.status === "alpha").length;

  const filtered = rows.filter((r) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      r.fullName.toLowerCase().includes(q) ||
      r.nik.toLowerCase().includes(q) ||
      r.placementLabel.toLowerCase().includes(q)
    );
  });

  function openManualModal(row: AttendanceRow) {
    setEditingRow(row);
    setStatus(
      (row.status as "hadir" | "alpha" | "sakit" | "izin" | "cuti") || "hadir"
    );
    const inStr = formatTimeWib(row.checkIn);
    const outStr = formatTimeWib(row.checkOut);
    setCheckInTime(inStr !== "-" ? inStr.replace(".", ":") : "08:00");
    setCheckOutTime(outStr !== "-" ? outStr.replace(".", ":") : "");
    setError(null);
  }

  async function handleSaveManual(e: FormEvent) {
    e.preventDefault();
    if (!editingRow) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "manual",
          employeeId: editingRow.employeeId,
          workDate: selectedDate,
          status,
          checkInTime: status === "hadir" ? checkInTime : "",
          checkOutTime: status === "hadir" ? checkOutTime : "",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal menyimpan absensi.");
        setSaving(false);
        return;
      }
      setEditingRow(null);
      router.refresh();
    } catch {
      setError("Tidak dapat terhubung ke server.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold text-zinc-900">
            Absensi Karyawan
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            Pantau kehadiran harian ({formatDateID(`${selectedDate}T00:00:00.000Z`)}) dari Portal Saya maupun pencatatan manual HR.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <CalendarDays className="h-4 w-4 text-zinc-400" />
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => {
              if (e.target.value) {
                router.push(`/absensi?date=${e.target.value}`);
              }
            }}
            className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
          />
        </div>
      </div>

      {/* KPI */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-zinc-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
            <span>Hadir</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-zinc-900">
            {hadirCount}
          </div>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
            <span>Belum Absen</span>
            <Clock className="h-4 w-4 text-zinc-400" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-zinc-900">
            {belumCount}
          </div>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
            <span>Izin / Sakit / Cuti</span>
            <AlertCircle className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-zinc-900">
            {izinSakitCutiCount}
          </div>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
            <span>Alpha</span>
            <UserX className="h-4 w-4 text-red-500" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-zinc-900">
            {alphaCount}
          </div>
        </div>
      </div>

      {/* Search */}
      <div className="flex justify-end">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari nama, NIK, atau penempatan..."
          className="w-full max-w-xs rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
        />
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
        {filtered.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-zinc-500">
            Tidak ada karyawan aktif yang cocok.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-zinc-200 bg-zinc-50 text-xs font-medium text-zinc-500">
                <tr>
                  <th className="px-4 py-3">Karyawan</th>
                  <th className="px-4 py-3">Penempatan</th>
                  <th className="px-4 py-3">Jam Masuk (WIB)</th>
                  <th className="px-4 py-3">Jam Pulang (WIB)</th>
                  <th className="px-4 py-3">Status</th>
                  {canEdit && <th className="px-4 py-3 text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200">
                {filtered.map((row) => {
                  const badge = row.status
                    ? STATUS_BADGES[row.status] || {
                        label: row.status,
                        cls: "bg-zinc-100 text-zinc-700",
                      }
                    : { label: "Belum Absen", cls: "bg-zinc-100 text-zinc-500" };
                  return (
                    <tr key={row.employeeId} className="hover:bg-zinc-50/70">
                      <td className="px-4 py-3.5">
                        <div className="font-medium text-zinc-900">
                          {row.fullName}
                        </div>
                        <div className="font-mono text-xs text-zinc-500">
                          {row.nik}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-zinc-700">
                        {row.placementLabel}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 font-mono text-xs text-zinc-900">
                        {formatTimeWib(row.checkIn)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 font-mono text-xs text-zinc-900">
                        {formatTimeWib(row.checkOut)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      {canEdit && (
                        <td className="whitespace-nowrap px-4 py-3.5 text-right">
                          <button
                            type="button"
                            onClick={() => openManualModal(row)}
                            className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            <span>Catat / Ubah</span>
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Manual Entry */}
      {editingRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-zinc-900">
                  Catat Absensi Manual
                </h3>
                <p className="text-xs text-zinc-500">
                  {editingRow.fullName} ({editingRow.nik}) •{" "}
                  {formatDateID(`${selectedDate}T00:00:00.000Z`)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingRow(null)}
                className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {error && (
              <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSaveManual} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-700">
                  Status Kehadiran *
                </label>
                <select
                  value={status}
                  onChange={(e) =>
                    setStatus(
                      e.target.value as
                        | "hadir"
                        | "alpha"
                        | "sakit"
                        | "izin"
                        | "cuti"
                    )
                  }
                  className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                >
                  <option value="hadir">Hadir</option>
                  <option value="izin">Izin</option>
                  <option value="sakit">Sakit</option>
                  <option value="cuti">Cuti</option>
                  <option value="alpha">Alpha (Tanpa Keterangan)</option>
                </select>
              </div>

              {status === "hadir" && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-zinc-700">
                      Jam Masuk (WIB)
                    </label>
                    <input
                      type="time"
                      value={checkInTime}
                      onChange={(e) => setCheckInTime(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-700">
                      Jam Pulang (WIB)
                    </label>
                    <input
                      type="time"
                      value={checkOutTime}
                      onChange={(e) => setCheckOutTime(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingRow(null)}
                  className="rounded-lg border border-zinc-300 px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-60"
                >
                  {saving ? "Menyimpan..." : "Simpan Absensi"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

"use client";

import { useState, FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CalendarOff, Clock, Plus, Trash2, X } from "lucide-react";
import { formatDateID } from "@/lib/format";

export interface PortalLeaveItem {
  id: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  totalDays: number;
  reason: string;
  status: string;
  decisionNote: string | null;
}

export interface PortalOvertimeItem {
  id: string;
  workDate: string;
  dayType?: string;
  hours: string;
  reason: string | null;
  status: string;
}

interface Props {
  leaves: PortalLeaveItem[];
  overtimes: PortalOvertimeItem[];
  remainingAnnualLeave?: number;
}

const LEAVE_TYPE_LABELS: Record<string, string> = {
  cuti_tahunan: "Cuti Tahunan",
  sakit: "Sakit",
  izin: "Izin",
  cuti_khusus: "Cuti Khusus",
  cuti_tanpa_gaji: "Cuti Tanpa Gaji (Unpaid)",
};

const STATUS_BADGE: Record<string, { label: string; className: string }> = {
  pending: { label: "Menunggu", className: "bg-amber-50 text-amber-700" },
  approved: { label: "Disetujui", className: "bg-emerald-50 text-emerald-700" },
  rejected: { label: "Ditolak", className: "bg-red-50 text-red-700" },
  cancelled: { label: "Dibatalkan", className: "bg-zinc-100 text-zinc-500" },
};

export function PortalLeavesOvertimeManager({
  leaves,
  overtimes,
  remainingAnnualLeave,
}: Props) {
  const router = useRouter();
  const today = new Date().toISOString().slice(0, 10);

  // Leave modal
  const [leaveModal, setLeaveModal] = useState(false);
  const [leaveType, setLeaveType] = useState("cuti_tahunan");
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [leaveReason, setLeaveReason] = useState("");
  const [leaveErr, setLeaveErr] = useState("");
  const [leaveSaving, setLeaveSaving] = useState(false);

  // Overtime modal
  const [otModal, setOtModal] = useState(false);
  const [workDate, setWorkDate] = useState(today);
  const [dayType, setDayType] = useState<"workday" | "holiday_5day" | "holiday_6day">("workday");
  const [hours, setHours] = useState("2");
  const [otReason, setOtReason] = useState("");
  const [otErr, setOtErr] = useState("");
  const [otSaving, setOtSaving] = useState(false);

  async function submitLeave(e: FormEvent) {
    e.preventDefault();
    setLeaveErr("");
    setLeaveSaving(true);
    try {
      const res = await fetch("/api/leaves", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leaveType,
          startDate,
          endDate,
          reason: leaveReason,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setLeaveErr(json.error || "Gagal mengajukan cuti/izin.");
      } else {
        setLeaveModal(false);
        setLeaveReason("");
        router.refresh();
      }
    } catch {
      setLeaveErr("Gagal terhubung ke server.");
    } finally {
      setLeaveSaving(false);
    }
  }

  async function cancelLeave(id: string) {
    if (!window.confirm("Batalkan pengajuan cuti/izin ini?")) return;
    const res = await fetch(`/api/leaves/${id}`, { method: "DELETE" });
    if (res.ok) router.refresh();
  }

  async function submitOvertime(e: FormEvent) {
    e.preventDefault();
    setOtErr("");
    setOtSaving(true);
    try {
      const res = await fetch("/api/overtime", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workDate,
          dayType,
          hours: Number(hours),
          reason: otReason,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setOtErr(json.error || "Gagal mengajukan lembur.");
      } else {
        setOtModal(false);
        setOtReason("");
        router.refresh();
      }
    } catch {
      setOtErr("Gagal terhubung ke server.");
    } finally {
      setOtSaving(false);
    }
  }

  async function cancelOvertime(id: string) {
    if (!window.confirm("Batalkan pengajuan lembur ini?")) return;
    const res = await fetch(`/api/overtime/${id}`, { method: "DELETE" });
    if (res.ok) router.refresh();
  }

  return (
    <>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Cuti & Izin Saya */}
        <div className="rounded-xl border border-zinc-200 bg-white">
          <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4">
            <div className="flex items-center gap-2">
              <CalendarOff className="h-4 w-4 text-zinc-500" />
              <h2 className="text-sm font-semibold text-zinc-900">
                Cuti &amp; Izin Saya
              </h2>
              {typeof remainingAnnualLeave === "number" && (
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                  Sisa Cuti: {remainingAnnualLeave} hr
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setLeaveErr("");
                setLeaveModal(true);
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-zinc-800"
            >
              <Plus className="h-3.5 w-3.5" />
              Ajukan Cuti
            </button>
          </div>

          {leaves.length === 0 ? (
            <div className="px-5 py-8 text-center text-xs text-zinc-500">
              Belum ada riwayat pengajuan cuti atau izin.
            </div>
          ) : (
            <div className="divide-y divide-zinc-100">
              {leaves.map((lv) => {
                const badge = STATUS_BADGE[lv.status] || {
                  label: lv.status,
                  className: "bg-zinc-100 text-zinc-700",
                };
                return (
                  <div
                    key={lv.id}
                    className="flex items-start justify-between gap-3 px-5 py-3.5"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-zinc-900">
                          {LEAVE_TYPE_LABELS[lv.leaveType] || lv.leaveType}
                        </span>
                        <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-600">
                          {lv.totalDays} hari
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs text-zinc-600">
                        {formatDateID(lv.startDate)}
                        {lv.endDate !== lv.startDate
                          ? ` — ${formatDateID(lv.endDate)}`
                          : ""}
                      </div>
                      <div className="mt-1 text-[11px] text-zinc-500">
                        {lv.reason}
                      </div>
                      {lv.decisionNote && (
                        <div className="mt-1 text-[11px] italic text-zinc-600">
                          Catatan HR: &ldquo;{lv.decisionNote}&rdquo;
                        </div>
                      )}
                    </div>
                    {lv.status === "pending" && (
                      <button
                        type="button"
                        onClick={() => cancelLeave(lv.id)}
                        title="Batalkan pengajuan"
                        className="rounded p-1 text-zinc-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Lembur Saya */}
        <div className="rounded-xl border border-zinc-200 bg-white">
          <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-zinc-500" />
              <h2 className="text-sm font-semibold text-zinc-900">
                Lembur Saya
              </h2>
            </div>
            <button
              type="button"
              onClick={() => {
                setOtErr("");
                setOtModal(true);
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-zinc-800"
            >
              <Plus className="h-3.5 w-3.5" />
              Ajukan Lembur
            </button>
          </div>

          {overtimes.length === 0 ? (
            <div className="px-5 py-8 text-center text-xs text-zinc-500">
              Belum ada riwayat pengajuan lembur.
            </div>
          ) : (
            <div className="divide-y divide-zinc-100">
              {overtimes.map((ot) => {
                const badge = STATUS_BADGE[ot.status] || {
                  label: ot.status,
                  className: "bg-zinc-100 text-zinc-700",
                };
                return (
                  <div
                    key={ot.id}
                    className="flex items-start justify-between gap-3 px-5 py-3.5"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-zinc-900">
                          {formatDateID(ot.workDate)}
                        </span>
                        <span className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-zinc-700">
                          {Number(ot.hours)} jam
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </div>
                      <div className="mt-1 text-[11px] text-zinc-500">
                        {ot.reason || "-"}
                      </div>
                    </div>
                    {ot.status === "pending" && (
                      <button
                        type="button"
                        onClick={() => cancelOvertime(ot.id)}
                        title="Batalkan pengajuan"
                        className="rounded p-1 text-zinc-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Modal Ajukan Cuti */}
      {leaveModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-zinc-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4">
              <h3 className="text-sm font-semibold text-zinc-900">
                Ajukan Cuti / Izin
              </h3>
              <button
                type="button"
                onClick={() => setLeaveModal(false)}
                className="rounded p-1 text-zinc-400 hover:bg-zinc-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={submitLeave} className="space-y-4 p-5">
              {leaveErr && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {leaveErr}
                </div>
              )}
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700">
                  Jenis Pengajuan *
                </label>
                <select
                  value={leaveType}
                  onChange={(e) => setLeaveType(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none"
                >
                  <option value="cuti_tahunan">Cuti Tahunan</option>
                  <option value="sakit">Sakit</option>
                  <option value="izin">Izin</option>
                  <option value="cuti_khusus">Cuti Khusus</option>
                  <option value="cuti_tanpa_gaji">Cuti Tanpa Gaji (Unpaid Leave)</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">
                    Tanggal Mulai *
                  </label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => {
                      setStartDate(e.target.value);
                      if (e.target.value > endDate) setEndDate(e.target.value);
                    }}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">
                    Tanggal Selesai *
                  </label>
                  <input
                    type="date"
                    required
                    min={startDate}
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700">
                  Alasan *
                </label>
                <textarea
                  rows={3}
                  required
                  value={leaveReason}
                  onChange={(e) => setLeaveReason(e.target.value)}
                  placeholder="Jelaskan keperluan cuti/izin Anda..."
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2 border-t border-zinc-100 pt-3">
                <button
                  type="button"
                  onClick={() => setLeaveModal(false)}
                  className="rounded-lg border border-zinc-200 px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={leaveSaving}
                  className="rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
                >
                  {leaveSaving ? "Mengirim..." : "Kirim Pengajuan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Ajukan Lembur */}
      {otModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-zinc-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4">
              <h3 className="text-sm font-semibold text-zinc-900">
                Ajukan Lembur
              </h3>
              <button
                type="button"
                onClick={() => setOtModal(false)}
                className="rounded p-1 text-zinc-400 hover:bg-zinc-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={submitOvertime} className="space-y-4 p-5">
              {otErr && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {otErr}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">
                    Tanggal Lembur *
                  </label>
                  <input
                    type="date"
                    required
                    value={workDate}
                    onChange={(e) => setWorkDate(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">
                    Durasi (Jam) *
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0.5"
                    max="12"
                    required
                    value={hours}
                    onChange={(e) => setHours(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700">
                  Jenis Hari Lembur (PP 35/2021) *
                </label>
                <select
                  value={dayType}
                  onChange={(e) =>
                    setDayType(
                      e.target.value as "workday" | "holiday_5day" | "holiday_6day"
                    )
                  }
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none"
                >
                  <option value="workday">Hari Kerja Biasa (1.5x jam ke-1, 2x jam berikutnya)</option>
                  <option value="holiday_5day">Hari Libur / Akhir Pekan (5 Hari Kerja: 2x/3x/4x)</option>
                  <option value="holiday_6day">Hari Libur Resmi (6 Hari Kerja: 2x/3x/4x)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700">
                  Keterangan Pekerjaan *
                </label>
                <textarea
                  rows={3}
                  required
                  value={otReason}
                  onChange={(e) => setOtReason(e.target.value)}
                  placeholder="Contoh: Stock opname akhir bulan di Gudang Cikarang..."
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2 border-t border-zinc-100 pt-3">
                <button
                  type="button"
                  onClick={() => setOtModal(false)}
                  className="rounded-lg border border-zinc-200 px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={otSaving}
                  className="rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
                >
                  {otSaving ? "Mengirim..." : "Kirim Pengajuan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

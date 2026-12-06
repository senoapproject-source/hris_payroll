"use client";

import { useState, useMemo, FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarOff,
  Clock,
  CheckCircle2,
  XCircle,
  Plus,
  X,
  Search,
} from "lucide-react";
import { formatDateID } from "@/lib/format";

export interface HrLeaveRow {
  id: string;
  employeeId: string;
  employeeNik: string;
  employeeName: string;
  clientName: string | null;
  leaveType: string;
  startDate: string;
  endDate: string;
  totalDays: number;
  reason: string;
  status: string;
  deciderName: string | null;
  decisionNote: string | null;
}

export interface HrOvertimeRow {
  id: string;
  employeeId: string;
  employeeNik: string;
  employeeName: string;
  clientName: string | null;
  workDate: string;
  hours: string;
  reason: string | null;
  status: string;
  approverName: string | null;
}

interface Props {
  leaves: HrLeaveRow[];
  overtimes: HrOvertimeRow[];
  employees: { id: string; nik: string; fullName: string }[];
  canDecide: boolean;
  canCreateForEmployee: boolean;
}

const LEAVE_LABELS: Record<string, string> = {
  cuti_tahunan: "Cuti Tahunan",
  sakit: "Sakit",
  izin: "Izin",
  cuti_khusus: "Cuti Khusus",
};

const STATUS_BADGE: Record<string, { label: string; className: string }> = {
  pending: { label: "Menunggu", className: "bg-amber-50 text-amber-700" },
  approved: { label: "Disetujui", className: "bg-emerald-50 text-emerald-700" },
  rejected: { label: "Ditolak", className: "bg-red-50 text-red-700" },
};

export function LeavesOvertimeManager({
  leaves,
  overtimes,
  employees,
  canDecide,
  canCreateForEmployee,
}: Props) {
  const router = useRouter();
  const [tab, setTab] = useState<"leaves" | "overtime">("leaves");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  // Modal input cepat oleh HR
  const today = new Date().toISOString().slice(0, 10);
  const [createModal, setCreateModal] = useState<null | "leave" | "overtime">(
    null
  );
  const [empId, setEmpId] = useState(employees[0]?.id || "");
  const [leaveType, setLeaveType] = useState("cuti_tahunan");
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [workDate, setWorkDate] = useState(today);
  const [hours, setHours] = useState("2");
  const [reason, setReason] = useState("");
  const [modalErr, setModalErr] = useState("");
  const [saving, setSaving] = useState(false);

  const pendingLeaves = leaves.filter((l) => l.status === "pending").length;
  const pendingOt = overtimes.filter((o) => o.status === "pending").length;

  const filteredLeaves = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leaves.filter((l) => {
      if (statusFilter !== "all" && l.status !== statusFilter) return false;
      if (
        q &&
        !l.employeeName.toLowerCase().includes(q) &&
        !l.employeeNik.toLowerCase().includes(q) &&
        !(l.clientName || "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [leaves, statusFilter, search]);

  const filteredOvertimes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return overtimes.filter((o) => {
      if (statusFilter !== "all" && o.status !== statusFilter) return false;
      if (
        q &&
        !o.employeeName.toLowerCase().includes(q) &&
        !o.employeeNik.toLowerCase().includes(q) &&
        !(o.clientName || "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [overtimes, statusFilter, search]);

  async function decideLeave(id: string, decision: "approved" | "rejected") {
    let decisionNote: string | undefined;
    if (decision === "rejected") {
      const note = window.prompt("Alasan penolakan (opsional):");
      if (note === null) return;
      decisionNote = note.trim() || undefined;
    }
    setBusyId(`lv_${id}`);
    setFeedback(null);
    try {
      const res = await fetch(`/api/leaves/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, decisionNote }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: json.error || "Gagal memproses." });
      } else {
        setFeedback({
          type: "ok",
          text:
            decision === "approved"
              ? "Pengajuan cuti disetujui."
              : "Pengajuan cuti ditolak.",
        });
        router.refresh();
      }
    } finally {
      setBusyId(null);
    }
  }

  async function decideOvertime(id: string, decision: "approved" | "rejected") {
    setBusyId(`ot_${id}`);
    setFeedback(null);
    try {
      const res = await fetch(`/api/overtime/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: json.error || "Gagal memproses." });
      } else {
        setFeedback({
          type: "ok",
          text:
            decision === "approved"
              ? "Pengajuan lembur disetujui dan akan otomatis dihitung saat Hitung Payroll periode bulan terkait."
              : "Pengajuan lembur ditolak.",
        });
        router.refresh();
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreateSubmit(e: FormEvent) {
    e.preventDefault();
    setModalErr("");
    setSaving(true);
    try {
      const endpoint = createModal === "leave" ? "/api/leaves" : "/api/overtime";
      const payload =
        createModal === "leave"
          ? { employeeId: empId, leaveType, startDate, endDate, reason }
          : { employeeId: empId, workDate, hours: Number(hours), reason };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setModalErr(json.error || "Gagal menyimpan pengajuan.");
      } else {
        setCreateModal(null);
        setReason("");
        setFeedback({ type: "ok", text: "Pengajuan berhasil ditambahkan." });
        router.refresh();
      }
    } catch {
      setModalErr("Terjadi kesalahan jaringan.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-zinc-900">
            Cuti &amp; Lembur
          </h1>
          <p className="mt-0.5 text-sm text-zinc-500">
            Kelola persetujuan cuti/izin dan lembur karyawan. Lembur yang
            disetujui otomatis dihitung sesuai rumus PP 35/2021 saat hitung
            payroll.
          </p>
        </div>
        {canCreateForEmployee && employees.length > 0 && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setModalErr("");
                setCreateModal("leave");
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Catat Cuti
            </button>
            <button
              type="button"
              onClick={() => {
                setModalErr("");
                setCreateModal("overtime");
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-2 text-xs font-medium text-white hover:bg-zinc-800"
            >
              <Plus className="h-3.5 w-3.5" />
              Catat Lembur
            </button>
          </div>
        )}
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-medium ${
            feedback.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Tabs + Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white p-4">
        <div className="flex items-center gap-1 rounded-lg bg-zinc-100 p-1">
          <button
            type="button"
            onClick={() => setTab("leaves")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
              tab === "leaves"
                ? "bg-white text-zinc-900 shadow-sm"
                : "text-zinc-600 hover:text-zinc-900"
            }`}
          >
            <CalendarOff className="h-3.5 w-3.5" />
            Cuti &amp; Izin
            {pendingLeaves > 0 && (
              <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                {pendingLeaves}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setTab("overtime")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
              tab === "overtime"
                ? "bg-white text-zinc-900 shadow-sm"
                : "text-zinc-600 hover:text-zinc-900"
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            Lembur
            {pendingOt > 0 && (
              <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                {pendingOt}
              </span>
            )}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari karyawan / client..."
              className="rounded-lg border border-zinc-200 py-1.5 pl-8 pr-3 text-xs focus:border-zinc-900 focus:outline-none"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs text-zinc-700 focus:border-zinc-900 focus:outline-none"
          >
            <option value="all">Semua Status</option>
            <option value="pending">Menunggu</option>
            <option value="approved">Disetujui</option>
            <option value="rejected">Ditolak</option>
          </select>
        </div>
      </div>

      {/* Content Table */}
      <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
        {tab === "leaves" ? (
          filteredLeaves.length === 0 ? (
            <div className="px-6 py-12 text-center text-xs text-zinc-500">
              Belum ada pengajuan cuti atau izin yang sesuai filter.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-200 bg-zinc-50 font-semibold text-zinc-600">
                  <tr>
                    <th className="px-4 py-3">Karyawan</th>
                    <th className="px-4 py-3">Jenis</th>
                    <th className="px-4 py-3">Tanggal</th>
                    <th className="px-4 py-3">Alasan</th>
                    <th className="px-4 py-3">Status</th>
                    {canDecide && <th className="px-4 py-3 text-right">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {filteredLeaves.map((lv) => {
                    const badge = STATUS_BADGE[lv.status] || {
                      label: lv.status,
                      className: "bg-zinc-100 text-zinc-700",
                    };
                    return (
                      <tr key={lv.id} className="hover:bg-zinc-50/70">
                        <td className="px-4 py-3">
                          <div className="font-medium text-zinc-900">
                            {lv.employeeName}
                          </div>
                          <div className="font-mono text-[11px] text-zinc-500">
                            {lv.employeeNik}
                            {lv.clientName ? ` • ${lv.clientName}` : ""}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-zinc-800">
                            {LEAVE_LABELS[lv.leaveType] || lv.leaveType}
                          </div>
                          <div className="text-[11px] text-zinc-500">
                            {lv.totalDays} hari
                          </div>
                        </td>
                        <td className="px-4 py-3 text-zinc-700">
                          {formatDateID(lv.startDate)}
                          {lv.endDate !== lv.startDate
                            ? ` — ${formatDateID(lv.endDate)}`
                            : ""}
                        </td>
                        <td className="max-w-xs px-4 py-3 text-zinc-600">
                          <div>{lv.reason}</div>
                          {lv.decisionNote && (
                            <div className="mt-0.5 text-[11px] italic text-zinc-500">
                              Catatan: {lv.decisionNote}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                          {lv.deciderName && (
                            <div className="mt-0.5 text-[10px] text-zinc-400">
                              oleh {lv.deciderName}
                            </div>
                          )}
                        </td>
                        {canDecide && (
                          <td className="px-4 py-3 text-right">
                            {lv.status === "pending" ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={busyId !== null}
                                  onClick={() => decideLeave(lv.id, "approved")}
                                  className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                                >
                                  <CheckCircle2 className="h-3 w-3" />
                                  Setujui
                                </button>
                                <button
                                  type="button"
                                  disabled={busyId !== null}
                                  onClick={() => decideLeave(lv.id, "rejected")}
                                  className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2.5 py-1 text-[11px] font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                                >
                                  <XCircle className="h-3 w-3" />
                                  Tolak
                                </button>
                              </div>
                            ) : (
                              <span className="text-[11px] text-zinc-400">
                                Selesai
                              </span>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : filteredOvertimes.length === 0 ? (
          <div className="px-6 py-12 text-center text-xs text-zinc-500">
            Belum ada pengajuan lembur yang sesuai filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-200 bg-zinc-50 font-semibold text-zinc-600">
                <tr>
                  <th className="px-4 py-3">Karyawan</th>
                  <th className="px-4 py-3">Tanggal Lembur</th>
                  <th className="px-4 py-3 text-right">Durasi</th>
                  <th className="px-4 py-3">Keterangan</th>
                  <th className="px-4 py-3">Status</th>
                  {canDecide && <th className="px-4 py-3 text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {filteredOvertimes.map((ot) => {
                  const badge = STATUS_BADGE[ot.status] || {
                    label: ot.status,
                    className: "bg-zinc-100 text-zinc-700",
                  };
                  return (
                    <tr key={ot.id} className="hover:bg-zinc-50/70">
                      <td className="px-4 py-3">
                        <div className="font-medium text-zinc-900">
                          {ot.employeeName}
                        </div>
                        <div className="font-mono text-[11px] text-zinc-500">
                          {ot.employeeNik}
                          {ot.clientName ? ` • ${ot.clientName}` : ""}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-zinc-700">
                        {formatDateID(ot.workDate)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-zinc-900">
                        {Number(ot.hours)} jam
                      </td>
                      <td className="max-w-xs px-4 py-3 text-zinc-600">
                        {ot.reason || "-"}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                        {ot.approverName && (
                          <div className="mt-0.5 text-[10px] text-zinc-400">
                            oleh {ot.approverName}
                          </div>
                        )}
                      </td>
                      {canDecide && (
                        <td className="px-4 py-3 text-right">
                          {ot.status === "pending" ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={busyId !== null}
                                onClick={() => decideOvertime(ot.id, "approved")}
                                className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                              >
                                <CheckCircle2 className="h-3 w-3" />
                                Setujui
                              </button>
                              <button
                                type="button"
                                disabled={busyId !== null}
                                onClick={() => decideOvertime(ot.id, "rejected")}
                                className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2.5 py-1 text-[11px] font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                              >
                                <XCircle className="h-3 w-3" />
                                Tolak
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-zinc-400">
                              Selesai
                            </span>
                          )}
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

      {/* Modal Catat Cuti / Lembur oleh HR */}
      {createModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-zinc-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4">
              <h3 className="text-sm font-semibold text-zinc-900">
                {createModal === "leave"
                  ? "Catat Pengajuan Cuti / Izin"
                  : "Catat Pengajuan Lembur"}
              </h3>
              <button
                type="button"
                onClick={() => setCreateModal(null)}
                className="rounded p-1 text-zinc-400 hover:bg-zinc-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateSubmit} className="space-y-4 p-5">
              {modalErr && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {modalErr}
                </div>
              )}
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700">
                  Karyawan *
                </label>
                <select
                  value={empId}
                  onChange={(e) => setEmpId(e.target.value)}
                  required
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none"
                >
                  {employees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.fullName} ({e.nik})
                    </option>
                  ))}
                </select>
              </div>

              {createModal === "leave" ? (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-zinc-700">
                      Jenis *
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
                    </select>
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
                        onChange={(e) => {
                          setStartDate(e.target.value);
                          if (e.target.value > endDate) setEndDate(e.target.value);
                        }}
                        className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-zinc-700">
                        Selesai *
                      </label>
                      <input
                        type="date"
                        required
                        min={startDate}
                        value={endDate}
                        onChange={(e) => setEndDate(e.target.value)}
                        className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs"
                      />
                    </div>
                  </div>
                </>
              ) : (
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
                      className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs"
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
                      className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700">
                  Keterangan / Alasan *
                </label>
                <textarea
                  rows={3}
                  required
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-zinc-100 pt-3">
                <button
                  type="button"
                  onClick={() => setCreateModal(null)}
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

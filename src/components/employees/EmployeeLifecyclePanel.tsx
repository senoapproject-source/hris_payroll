"use client";

import { useState, FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  ExternalLink,
  FileUp,
  FolderOpen,
  GitBranch,
  LogOut,
  Plus,
  Trash2,
  TrendingUp,
  X,
  XCircle,
} from "lucide-react";
import { formatDateID, formatRupiah } from "@/lib/format";
import { onlyDigits } from "@/lib/input-format";

export interface CompensationHistoryRow {
  id: string;
  effectiveFrom: string;
  baseSalary: string;
  allowancePosition: string;
  allowanceTransport: string;
  allowanceMeal: string;
  allowanceOther: string;
  reason: string;
  skNumber: string | null;
  status: string;
  creatorName: string;
  approverName: string | null;
  rejectionNote: string | null;
}

export interface EmployeeDocRow {
  id: string;
  docType: string;
  title: string;
  filePath: string;
  fileDataUrl: string | null;
  expiresAt: string | null;
  createdAt: string;
}

export interface ManagerOption {
  id: string;
  nik: string;
  fullName: string;
}

interface Props {
  employeeId: string;
  employeeStatus: string;
  resignDate: string | null;
  resignReason: string | null;
  orgInfo: {
    managerId: string | null;
    department: string | null;
    emergencyContactName: string | null;
    emergencyContactPhone: string | null;
  };
  currentComp: {
    baseSalary: string | null;
    allowancePosition: string | null;
    allowanceTransport: string | null;
    allowanceMeal: string | null;
  };
  compensations: CompensationHistoryRow[];
  documents: EmployeeDocRow[];
  managerOptions: ManagerOption[];
  canEditHr: boolean;
  canApproveComp: boolean;
}

const DOC_LABELS: Record<string, string> = {
  ktp: "KTP",
  npwp: "NPWP",
  kontrak: "Kontrak / PKWT",
  ijazah: "Ijazah",
  kk: "Kartu Keluarga",
  sertifikat: "Sertifikat / Lisensi",
  lainnya: "Dokumen Lainnya",
};

export function EmployeeLifecyclePanel({
  employeeId,
  employeeStatus,
  resignDate,
  resignReason,
  orgInfo,
  currentComp,
  compensations,
  documents,
  managerOptions,
  canEditHr,
  canApproveComp,
}: Props) {
  const router = useRouter();
  const today = new Date().toISOString().slice(0, 10);

  // 1. Organisasi & Kontak Darurat
  const [managerId, setManagerId] = useState(orgInfo.managerId || "");
  const [department, setDepartment] = useState(orgInfo.department || "");
  const [emgName, setEmgName] = useState(orgInfo.emergencyContactName || "");
  const [emgPhone, setEmgPhone] = useState(orgInfo.emergencyContactPhone || "");
  const [orgSaving, setOrgSaving] = useState(false);
  const [orgMsg, setOrgMsg] = useState<string | null>(null);

  // 2. Pengajuan Kompensasi Baru
  const [compModal, setCompModal] = useState(false);
  const [effFrom, setEffFrom] = useState(today);
  const [cBase, setCBase] = useState(currentComp.baseSalary || "");
  const [cPos, setCPos] = useState(currentComp.allowancePosition || "0");
  const [cTrans, setCTrans] = useState(currentComp.allowanceTransport || "0");
  const [cMeal, setCMeal] = useState(currentComp.allowanceMeal || "0");
  const [cOther, setCOther] = useState("0");
  const [cSk, setCSk] = useState("");
  const [cReason, setCReason] = useState("");
  const [compErr, setCompErr] = useState<string | null>(null);
  const [compWarn, setCompWarn] = useState<string | null>(null);
  const [compSaving, setCompSaving] = useState(false);

  // 3. Upload Dokumen
  const [docModal, setDocModal] = useState(false);
  const [docType, setDocType] = useState("ktp");
  const [docTitle, setDocTitle] = useState("");
  const [docFileName, setDocFileName] = useState("");
  const [docDataUrl, setDocDataUrl] = useState("");
  const [docExpires, setDocExpires] = useState("");
  const [docErr, setDocErr] = useState<string | null>(null);
  const [docSaving, setDocSaving] = useState(false);

  // 4. Offboarding
  const [offModal, setOffModal] = useState(false);
  const [offDate, setOffDate] = useState(today);
  const [offReason, setOffReason] = useState("");
  const [offErr, setOffErr] = useState<string | null>(null);
  const [offSaving, setOffSaving] = useState(false);

  async function saveOrgInfo(e: FormEvent) {
    e.preventDefault();
    setOrgSaving(true);
    setOrgMsg(null);
    try {
      const res = await fetch(`/api/employees/${employeeId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          managerId: managerId || null,
          department: department.trim() || null,
          emergencyContactName: emgName.trim() || null,
          emergencyContactPhone: emgPhone.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setOrgMsg(json.error || "Gagal menyimpan data organisasi.");
      } else {
        setOrgMsg("Data atasan, departemen & kontak darurat tersimpan.");
        router.refresh();
      }
    } finally {
      setOrgSaving(false);
    }
  }

  async function submitComp(e: FormEvent) {
    e.preventDefault();
    setCompErr(null);
    setCompSaving(true);
    try {
      const res = await fetch(`/api/employees/${employeeId}/compensations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          effectiveFrom: effFrom,
          baseSalary: cBase,
          allowancePosition: cPos || "0",
          allowanceTransport: cTrans || "0",
          allowanceMeal: cMeal || "0",
          allowanceOther: cOther || "0",
          skNumber: cSk.trim() || null,
          reason: cReason,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setCompErr(json.error || "Gagal mengajukan perubahan gaji.");
      } else {
        setCompModal(false);
        setCReason("");
        setCSk("");
        if (json.umkWarning) setCompWarn(json.umkWarning);
        router.refresh();
      }
    } finally {
      setCompSaving(false);
    }
  }

  async function decideComp(compId: string, decision: "approved" | "rejected") {
    let rejectionNote: string | undefined;
    if (decision === "rejected") {
      const note = window.prompt("Alasan penolakan perubahan gaji:");
      if (note === null) return;
      rejectionNote = note;
    }
    const res = await fetch(`/api/employees/${employeeId}/compensations`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        compensationId: compId,
        decision,
        rejectionNote,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      window.alert(json.error || "Gagal memproses persetujuan kompensasi.");
    } else {
      router.refresh();
    }
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setDocErr("Ukuran file maksimal 2 MB.");
      return;
    }
    setDocErr(null);
    setDocFileName(file.name);
    if (!docTitle) setDocTitle(file.name.replace(/\.[^.]+$/, ""));
    const reader = new FileReader();
    reader.onload = () => {
      setDocDataUrl(typeof reader.result === "string" ? reader.result : "");
    };
    reader.readAsDataURL(file);
  }

  async function submitDocument(e: FormEvent) {
    e.preventDefault();
    if (!docDataUrl) {
      setDocErr("Pilih file PDF atau Gambar terlebih dahulu.");
      return;
    }
    setDocSaving(true);
    setDocErr(null);
    try {
      const res = await fetch(`/api/employees/${employeeId}/documents`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          docType,
          title: docTitle,
          fileName: docFileName || "dokumen",
          fileDataUrl: docDataUrl,
          expiresAt: docExpires || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setDocErr(json.error || "Gagal mengunggah dokumen.");
      } else {
        setDocModal(false);
        setDocTitle("");
        setDocDataUrl("");
        setDocExpires("");
        router.refresh();
      }
    } finally {
      setDocSaving(false);
    }
  }

  async function deleteDocument(docId: string) {
    if (!window.confirm("Hapus dokumen ini dari arsip karyawan?")) return;
    const res = await fetch(
      `/api/employees/${employeeId}/documents?docId=${encodeURIComponent(docId)}`,
      { method: "DELETE" }
    );
    if (res.ok) router.refresh();
  }

  async function submitOffboard(e: FormEvent) {
    e.preventDefault();
    setOffErr(null);
    setOffSaving(true);
    try {
      const res = await fetch(`/api/employees/${employeeId}/offboard`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          resignDate: offDate,
          resignReason: offReason,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setOffErr(json.error || "Gagal memproses offboarding.");
      } else {
        setOffModal(false);
        if (json.loanWarning) window.alert(json.loanWarning);
        router.refresh();
      }
    } finally {
      setOffSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Banner Resign / Offboarded */}
      {employeeStatus === "resign" ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
          <div className="font-bold">Karyawan Telah Offboarding / Resign</div>
          <div className="mt-1">
            Tanggal Efektif Keluar:{" "}
            <strong>{resignDate ? formatDateID(resignDate) : "-"}</strong> • Alasan:{" "}
            <span>{resignReason || "-"}</span>
          </div>
          <div className="mt-1 text-[11px] text-amber-700">
            Payroll pada bulan keluar otomatis dihitung pro-rata sesuai hari aktif &amp; rekonsiliasi pajak final Pasal 17 (1721-A1).
          </div>
        </div>
      ) : (
        canEditHr && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white p-4">
            <div>
              <div className="text-sm font-semibold text-zinc-900">
                Offboarding Terstruktur (Resign / PHK / Habis Kontrak)
              </div>
              <div className="text-xs text-zinc-500">
                Menutup penempatan aktif, menonaktifkan login &amp; mencabut sesi, serta mengaktifkan hitung gaji pro-rata &amp; Pasal 17 final.
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setOffErr(null);
                setOffModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
            >
              <LogOut className="h-3.5 w-3.5" />
              Proses Offboarding
            </button>
          </div>
        )
      )}

      {/* Riwayat Kompensasi & Approval Perubahan Gaji */}
      <div className="rounded-xl border border-zinc-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-zinc-500" />
            <div>
              <h2 className="text-sm font-semibold text-zinc-900">
                Riwayat Kompensasi &amp; Persetujuan Gaji (Effective-Dated)
              </h2>
              <p className="text-[11px] text-zinc-500">
                Perubahan gaji oleh HR memerlukan persetujuan Finance/Owner (SoD) dan berlaku sesuai Tanggal Efektif SK.
              </p>
            </div>
          </div>
          {canEditHr && (
            <button
              type="button"
              onClick={() => {
                setCompErr(null);
                setCompModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800"
            >
              <Plus className="h-3.5 w-3.5" />
              Ajukan Perubahan Gaji / SK
            </button>
          )}
        </div>

        {compWarn && (
          <div className="mx-5 mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            {compWarn}
          </div>
        )}

        {compensations.length === 0 ? (
          <div className="px-5 py-6 text-center text-xs text-zinc-500">
            Belum ada riwayat SK perubahan kompensasi. Mesin payroll menggunakan paket gaji awal profil karyawan.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-200 bg-zinc-50 text-zinc-500">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Berlaku Mulai</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Gaji Pokok</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Total Tunjangan</th>
                  <th className="px-4 py-2.5 font-semibold">No. SK &amp; Alasan</th>
                  <th className="px-4 py-2.5 font-semibold">Status</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Keputusan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {compensations.map((c) => {
                  const tunj =
                    BigInt(c.allowancePosition) +
                    BigInt(c.allowanceTransport) +
                    BigInt(c.allowanceMeal) +
                    BigInt(c.allowanceOther);
                  return (
                    <tr key={c.id} className="hover:bg-zinc-50/60">
                      <td className="px-4 py-3 font-medium text-zinc-900">
                        {formatDateID(c.effectiveFrom)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-zinc-900">
                        {formatRupiah(c.baseSalary)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-zinc-700">
                        {formatRupiah(tunj)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-zinc-800">{c.reason}</div>
                        <div className="text-[11px] text-zinc-400">
                          {c.skNumber ? `SK: ${c.skNumber} • ` : ""}Diajukan: {c.creatorName}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            c.status === "approved"
                              ? "bg-emerald-50 text-emerald-700"
                              : c.status === "rejected"
                                ? "bg-red-50 text-red-700"
                                : "bg-amber-50 text-amber-700"
                          }`}
                        >
                          {c.status === "approved"
                            ? `Disetujui (${c.approverName || "Finance"})`
                            : c.status === "rejected"
                              ? "Ditolak"
                              : "Menunggu Finance/Owner"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {c.status === "pending" && canApproveComp && (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => decideComp(c.id, "approved")}
                              className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                            >
                              <CheckCircle2 className="h-3 w-3" /> Setujui
                            </button>
                            <button
                              type="button"
                              onClick={() => decideComp(c.id, "rejected")}
                              className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                            >
                              <XCircle className="h-3 w-3" /> Tolak
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Hierarki Atasan, Departemen & Kontak Darurat */}
        <div className="rounded-xl border border-zinc-200 bg-white p-5">
          <div className="flex items-center gap-2">
            <GitBranch className="h-4 w-4 text-zinc-500" />
            <h2 className="text-sm font-semibold text-zinc-900">
              Hierarki Atasan, Departemen &amp; Kontak Darurat
            </h2>
          </div>
          <p className="mt-0.5 text-[11px] text-zinc-500">
            Atasan langsung digunakan untuk membatasi persetujuan Cuti &amp; Lembur bagi role Manajer.
          </p>

          {orgMsg && (
            <div className="mt-3 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-700">
              {orgMsg}
            </div>
          )}

          <form onSubmit={saveOrgInfo} className="mt-4 space-y-3 text-xs">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-medium text-zinc-700">
                  Atasan Langsung (Supervisor/Manajer)
                </label>
                <select
                  disabled={!canEditHr}
                  value={managerId}
                  onChange={(e) => setManagerId(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs disabled:bg-zinc-50"
                >
                  <option value="">-- Tidak Ditentukan --</option>
                  {managerOptions.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.fullName} ({m.nik})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium text-zinc-700">
                  Departemen / Divisi
                </label>
                <input
                  type="text"
                  disabled={!canEditHr}
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  placeholder="Mis. Operasional / Finance / Security"
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs disabled:bg-zinc-50"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-zinc-700">
                  Nama Kontak Darurat
                </label>
                <input
                  type="text"
                  disabled={!canEditHr}
                  value={emgName}
                  onChange={(e) => setEmgName(e.target.value)}
                  placeholder="Nama keluarga terdekat"
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs disabled:bg-zinc-50"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-zinc-700">
                  No. Telepon Kontak Darurat
                </label>
                <input
                  type="text"
                  disabled={!canEditHr}
                  value={emgPhone}
                  onChange={(e) => setEmgPhone(onlyDigits(e.target.value))}
                  placeholder="08xxxxxxxxxx"
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs disabled:bg-zinc-50"
                />
              </div>
            </div>
            {canEditHr && (
              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  disabled={orgSaving}
                  className="rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
                >
                  {orgSaving ? "Menyimpan..." : "Simpan Data Organisasi"}
                </button>
              </div>
            )}
          </form>
        </div>

        {/* Arsip Dokumen Karyawan */}
        <div className="rounded-xl border border-zinc-200 bg-white">
          <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4">
            <div className="flex items-center gap-2">
              <FolderOpen className="h-4 w-4 text-zinc-500" />
              <h2 className="text-sm font-semibold text-zinc-900">
                Arsip Dokumen Karyawan ({documents.length})
              </h2>
            </div>
            {canEditHr && (
              <button
                type="button"
                onClick={() => {
                  setDocErr(null);
                  setDocModal(true);
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-zinc-800"
              >
                <FileUp className="h-3.5 w-3.5" />
                Unggah Dokumen
              </button>
            )}
          </div>

          {documents.length === 0 ? (
            <div className="px-5 py-8 text-center text-xs text-zinc-500">
              Belum ada dokumen KTP, NPWP, PKWT, atau sertifikat yang diunggah.
            </div>
          ) : (
            <div className="divide-y divide-zinc-100">
              {documents.map((doc) => (
                <div
                  key={doc.id}
                  className="flex items-center justify-between gap-3 px-5 py-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-zinc-700">
                        {DOC_LABELS[doc.docType] || doc.docType}
                      </span>
                      <span className="truncate font-semibold text-zinc-900">
                        {doc.title}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-zinc-500">
                      {doc.expiresAt
                        ? `Berlaku s/d ${formatDateID(doc.expiresAt)}`
                        : "Tanpa batas kedaluwarsa"}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {doc.fileDataUrl && (
                      <a
                        href={doc.fileDataUrl}
                        download={doc.filePath || doc.title}
                        className="inline-flex items-center gap-1 rounded-md border border-zinc-200 px-2 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50"
                      >
                        <ExternalLink className="h-3 w-3" /> Unduh
                      </a>
                    )}
                    {canEditHr && (
                      <button
                        type="button"
                        onClick={() => deleteDocument(doc.id)}
                        className="rounded p-1 text-zinc-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Modal Ajukan Perubahan Gaji */}
      {compModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
              <h3 className="text-sm font-bold text-zinc-900">
                Ajukan Perubahan Kompensasi / SK Gaji
              </h3>
              <button type="button" onClick={() => setCompModal(false)}>
                <X className="h-4 w-4 text-zinc-400" />
              </button>
            </div>
            <form onSubmit={submitComp} className="mt-4 space-y-3 text-xs">
              {compErr && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-700">
                  {compErr}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium text-zinc-700">
                    Tanggal Efektif Berlaku *
                  </label>
                  <input
                    type="date"
                    required
                    value={effFrom}
                    onChange={(e) => setEffFrom(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-zinc-700">
                    Nomor SK (Opsional)
                  </label>
                  <input
                    type="text"
                    value={cSk}
                    onChange={(e) => setCSk(e.target.value)}
                    placeholder="SK/HRD/2026/001"
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium text-zinc-700">
                    Gaji Pokok Baru (Rp) *
                  </label>
                  <input
                    type="text"
                    required
                    value={cBase}
                    onChange={(e) => setCBase(onlyDigits(e.target.value))}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-zinc-700">
                    Tunjangan Jabatan (Rp)
                  </label>
                  <input
                    type="text"
                    value={cPos}
                    onChange={(e) => setCPos(onlyDigits(e.target.value))}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-zinc-700">
                    Tunjangan Transport (Rp)
                  </label>
                  <input
                    type="text"
                    value={cTrans}
                    onChange={(e) => setCTrans(onlyDigits(e.target.value))}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-zinc-700">
                    Tunjangan Makan (Rp)
                  </label>
                  <input
                    type="text"
                    value={cMeal}
                    onChange={(e) => setCMeal(onlyDigits(e.target.value))}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-medium text-zinc-700">
                  Tunjangan Tetap Lainnya (Rp)
                </label>
                <input
                  type="text"
                  value={cOther}
                  onChange={(e) => setCOther(onlyDigits(e.target.value))}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-zinc-700">
                  Alasan Penyesuaian Gaji *
                </label>
                <input
                  type="text"
                  required
                  value={cReason}
                  onChange={(e) => setCReason(e.target.value)}
                  placeholder="Mis. Penyesuaian UMK 2026 / Promosi Supervisor"
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCompModal(false)}
                  className="rounded-lg border border-zinc-200 px-3.5 py-2 font-medium text-zinc-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={compSaving}
                  className="rounded-lg bg-zinc-900 px-4 py-2 font-semibold text-white disabled:opacity-50"
                >
                  {compSaving ? "Mengirim..." : "Kirim ke Finance/Owner"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Unggah Dokumen */}
      {docModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
              <h3 className="text-sm font-bold text-zinc-900">
                Unggah Dokumen Karyawan
              </h3>
              <button type="button" onClick={() => setDocModal(false)}>
                <X className="h-4 w-4 text-zinc-400" />
              </button>
            </div>
            <form onSubmit={submitDocument} className="mt-4 space-y-3 text-xs">
              {docErr && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-700">
                  {docErr}
                </div>
              )}
              <div>
                <label className="mb-1 block font-medium text-zinc-700">
                  Kategori Dokumen *
                </label>
                <select
                  value={docType}
                  onChange={(e) => setDocType(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2"
                >
                  {Object.entries(DOC_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium text-zinc-700">
                  Judul Dokumen *
                </label>
                <input
                  type="text"
                  required
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  placeholder="Mis. KTP & KK Asli / Sertifikat Gada Pratama"
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-zinc-700">
                  File PDF / Gambar (Maks. 2 MB) *
                </label>
                <input
                  type="file"
                  accept="application/pdf,image/png,image/jpeg,image/webp"
                  onChange={handleFileChange}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-zinc-700">
                  Tanggal Kedaluwarsa / Masa Berlaku (Opsional)
                </label>
                <input
                  type="date"
                  value={docExpires}
                  onChange={(e) => setDocExpires(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDocModal(false)}
                  className="rounded-lg border border-zinc-200 px-3.5 py-2 font-medium text-zinc-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={docSaving}
                  className="rounded-lg bg-zinc-900 px-4 py-2 font-semibold text-white disabled:opacity-50"
                >
                  {docSaving ? "Mengunggah..." : "Simpan Dokumen"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Offboarding */}
      {offModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
              <h3 className="text-sm font-bold text-red-700">
                Konfirmasi Offboarding / Resign Karyawan
              </h3>
              <button type="button" onClick={() => setOffModal(false)}>
                <X className="h-4 w-4 text-zinc-400" />
              </button>
            </div>
            <form onSubmit={submitOffboard} className="mt-4 space-y-3 text-xs">
              {offErr && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-700">
                  {offErr}
                </div>
              )}
              <div>
                <label className="mb-1 block font-medium text-zinc-700">
                  Tanggal Efektif Terakhir Bekerja *
                </label>
                <input
                  type="date"
                  required
                  value={offDate}
                  onChange={(e) => setOffDate(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-zinc-700">
                  Alasan Berhenti (Resign / Habis PKWT / PHK) *
                </label>
                <textarea
                  rows={3}
                  required
                  value={offReason}
                  onChange={(e) => setOffReason(e.target.value)}
                  placeholder="Jelaskan alasan pengakhiran hubungan kerja..."
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setOffModal(false)}
                  className="rounded-lg border border-zinc-200 px-3.5 py-2 font-medium text-zinc-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={offSaving}
                  className="rounded-lg bg-red-600 px-4 py-2 font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                >
                  {offSaving ? "Memproses..." : "Proses Offboarding"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

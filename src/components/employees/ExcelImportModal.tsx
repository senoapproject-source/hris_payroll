"use client";

import { useState, FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Upload, Download, X, AlertCircle, CheckCircle2 } from "lucide-react";

interface ExcelImportModalProps {
  onClose: () => void;
}

interface RowError {
  row: number;
  nik?: string;
  message: string;
}

export function ExcelImportModal({ onClose }: ExcelImportModalProps) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<RowError[]>([]);
  const [successInfo, setSuccessInfo] = useState<{
    employees: number;
    contracts: number;
  } | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!file) {
      setError("Pilih file .xlsx terlebih dahulu.");
      return;
    }

    setUploading(true);
    setError(null);
    setRowErrors([]);
    setSuccessInfo(null);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/employees/import", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Gagal mengimpor file Excel.");
        if (Array.isArray(data.details)) {
          setRowErrors(data.details);
        }
        setUploading(false);
        return;
      }

      setSuccessInfo({
        employees: data.importedCount ?? 0,
        contracts: data.contractsCreated ?? 0,
      });
      setUploading(false);
      router.refresh();
    } catch {
      setError("Tidak dapat terhubung ke server.");
      setUploading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-lg rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-zinc-900">
            Impor Karyawan dari Excel
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mt-1 text-xs text-zinc-500">
          Unduh template resmi (sudah termasuk tab{" "}
          <strong>Panduan &amp; Ketentuan</strong> dan kolom kontrak kerja), isi
          data pada tab <strong>Karyawan</strong>, lalu unggah file{" "}
          <span className="font-mono">.xlsx</span>.
        </p>

        <div className="mt-4">
          <a
            href="/api/employees/import/template"
            className="inline-flex items-center gap-2 rounded-lg border border-zinc-300 bg-zinc-50 px-3.5 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-100"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Unduh Template Excel (.xlsx)</span>
          </a>
        </div>

        {successInfo !== null && (
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>
              Berhasil mengimpor <strong>{successInfo.employees}</strong>{" "}
              karyawan baru
              {successInfo.contracts > 0
                ? ` beserta ${successInfo.contracts} kontrak kerja.`
                : "."}
            </span>
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            <div className="flex items-center gap-2 font-medium">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
            {rowErrors.length > 0 && (
              <ul className="mt-2 max-h-40 list-disc space-y-1 overflow-y-auto pl-5 text-xs">
                {rowErrors.map((re, idx) => (
                  <li key={idx}>
                    {re.row > 0 ? `Baris ${re.row}` : "Duplikat DB"}
                    {re.nik ? ` (${re.nik})` : ""}: {re.message}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label className="block text-xs font-medium text-zinc-700">
              Pilih File Excel (.xlsx)
            </label>
            <input
              type="file"
              accept=".xlsx"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="mt-1.5 block w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-700 file:mr-3 file:rounded-md file:border-0 file:bg-zinc-900 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-white hover:file:bg-zinc-800"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
            >
              Tutup
            </button>
            <button
              type="submit"
              disabled={uploading || !file}
              className="inline-flex items-center gap-2 rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-60"
            >
              <Upload className="h-4 w-4" />
              <span>{uploading ? "Memproses..." : "Mulai Impor"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

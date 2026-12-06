"use client";

import { useState, FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Scale, CheckCircle2, Plus, X, AlertTriangle } from "lucide-react";
import { formatDateID, formatRupiah } from "@/lib/format";

export interface RuleVersionItem {
  id: string;
  ruleType: string;
  ruleCode: string;
  valueNumeric: string | null;
  bracketCount: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  sourceRef: string;
  verifierName: string | null;
}

interface Props {
  rules: RuleVersionItem[];
  isAdmin: boolean;
}

const RULE_LABELS: Record<string, { name: string; isCap?: boolean }> = {
  BPJS_KES_EMP: { name: "BPJS Kesehatan — Potongan Karyawan" },
  BPJS_KES_COMP: { name: "BPJS Kesehatan — Beban Perusahaan" },
  BPJS_KES_CAP: { name: "BPJS Kesehatan — Batas Atas Upah", isCap: true },
  BPJS_JHT_EMP: { name: "BPJS TK JHT — Potongan Karyawan" },
  BPJS_JHT_COMP: { name: "BPJS TK JHT — Beban Perusahaan" },
  BPJS_JP_EMP: { name: "BPJS TK JP — Potongan Karyawan" },
  BPJS_JP_COMP: { name: "BPJS TK JP — Beban Perusahaan" },
  BPJS_JP_CAP: { name: "BPJS TK JP — Batas Atas Upah", isCap: true },
  BPJS_JKK_COMP: { name: "BPJS TK JKK — Beban Perusahaan" },
  BPJS_JKM_COMP: { name: "BPJS TK JKM — Beban Perusahaan" },
  TER_A: { name: "PPh 21 TER Kategori A (TK/0, TK/1, K/0)" },
  TER_B: { name: "PPh 21 TER Kategori B (TK/2, TK/3, K/1, K/2)" },
  TER_C: { name: "PPh 21 TER Kategori C (K/3)" },
};

function formatRuleValue(rule: RuleVersionItem): string {
  if (rule.ruleType === "PPH21_TER") {
    return `${rule.bracketCount} lapisan tarif`;
  }
  if (!rule.valueNumeric) return "-";
  const num = Number(rule.valueNumeric);
  const meta = RULE_LABELS[rule.ruleCode];
  if (meta?.isCap || rule.ruleCode.endsWith("_CAP") || num > 100) {
    return formatRupiah(num);
  }
  return `${(num * 100).toLocaleString("id-ID", { maximumFractionDigits: 3 })}%`;
}

export function PayrollRulesPanel({ rules, isAdmin }: Props) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [ruleCode, setRuleCode] = useState("BPJS_JP_CAP");
  const [valueNumeric, setValueNumeric] = useState("");
  const [effectiveFrom, setEffectiveFrom] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [sourceRef, setSourceRef] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const bpjsRules = rules.filter((r) => r.ruleType !== "PPH21_TER");
  const terRules = rules.filter((r) => r.ruleType === "PPH21_TER");
  const unverifiedCount = rules.filter((r) => !r.verifierName).length;

  async function handleVerify(ruleId: string) {
    setBusyId(ruleId);
    try {
      const res = await fetch("/api/settings/rules", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ruleId }),
      });
      if (res.ok) router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      const res = await fetch("/api/settings/rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ruleType: "BPJS_RATE",
          ruleCode,
          valueNumeric: Number(valueNumeric),
          effectiveFrom,
          sourceRef,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Gagal menambah versi tarif.");
      } else {
        setModalOpen(false);
        setValueNumeric("");
        setSourceRef("");
        router.refresh();
      }
    } catch {
      setError("Gagal terhubung ke server.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-zinc-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 px-6 py-4">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-zinc-900">
              <Scale className="h-4 w-4 text-zinc-500" />
              Tarif BPJS &amp; PPh 21 (Berversi Tanggal)
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500">
              Setiap perubahan regulasi disimpan sebagai versi baru berdasarkan tanggal berlaku agar riwayat payroll lama tetap akurat.
            </p>
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setError("");
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800"
            >
              <Plus className="h-3.5 w-3.5" />
              Tambah Versi Tarif
            </button>
          )}
        </div>

        {unverifiedCount > 0 && (
          <div className="mx-6 mt-4 flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div>
              Ada <strong>{unverifiedCount} aturan tarif</strong> yang belum ditandai terverifikasi. Pastikan konsultan pajak/HR telah memverifikasi tarif BPJS &amp; tabel TER sebelum digunakan untuk payroll produksi.
            </div>
          </div>
        )}

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-y border-zinc-200 bg-zinc-50 font-semibold text-zinc-600">
              <tr>
                <th className="px-6 py-3">Aturan / Kode</th>
                <th className="px-4 py-3 text-right">Nilai / Batas Atas</th>
                <th className="px-4 py-3">Berlaku Mulai</th>
                <th className="px-4 py-3">Referensi Regulasi</th>
                <th className="px-6 py-3 text-right">Verifikasi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {bpjsRules.map((r) => (
                <tr key={r.id} className="hover:bg-zinc-50/70">
                  <td className="px-6 py-3">
                    <div className="font-medium text-zinc-900">
                      {RULE_LABELS[r.ruleCode]?.name || r.ruleCode}
                    </div>
                    <div className="font-mono text-[10px] text-zinc-500">
                      {r.ruleCode}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-semibold text-zinc-900">
                    {formatRuleValue(r)}
                  </td>
                  <td className="px-4 py-3 text-zinc-700">
                    {formatDateID(r.effectiveFrom)}
                  </td>
                  <td className="px-4 py-3 text-zinc-600">{r.sourceRef}</td>
                  <td className="px-6 py-3 text-right">
                    {r.verifierName ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                        <CheckCircle2 className="h-3 w-3" />
                        {r.verifierName}
                      </span>
                    ) : isAdmin ? (
                      <button
                        type="button"
                        disabled={busyId !== null}
                        onClick={() => handleVerify(r.id)}
                        className="rounded-md border border-zinc-200 px-2.5 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-50"
                      >
                        {busyId === r.id ? "..." : "Tandai Terverifikasi"}
                      </button>
                    ) : (
                      <span className="text-[11px] text-amber-700">
                        Belum diverifikasi
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Tabel PPh 21 TER */}
      <div className="rounded-xl border border-zinc-200 bg-white p-6">
        <h3 className="text-sm font-semibold text-zinc-900">
          Tabel PPh 21 TER (PP 58/2023 &amp; PMK 168/2023)
        </h3>
        <p className="mt-0.5 text-xs text-zinc-500">
          Digunakan otomatis oleh engine payroll sesuai status PTKP masing-masing karyawan.
        </p>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {terRules.map((r) => (
            <div
              key={r.id}
              className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 text-xs"
            >
              <div className="font-semibold text-zinc-900">
                {RULE_LABELS[r.ruleCode]?.name || r.ruleCode}
              </div>
              <div className="mt-1 font-mono text-zinc-700">
                {r.bracketCount} lapisan penghasilan bruto
              </div>
              <div className="mt-1 text-[11px] text-zinc-500">
                Berlaku sejak {formatDateID(r.effectiveFrom)} • {r.sourceRef}
              </div>
              <div className="mt-3">
                {r.verifierName ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-medium text-emerald-800">
                    <CheckCircle2 className="h-3 w-3" />
                    Terverifikasi ({r.verifierName})
                  </span>
                ) : isAdmin ? (
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() => handleVerify(r.id)}
                    className="rounded-md border border-zinc-300 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-50"
                  >
                    {busyId === r.id ? "..." : "Tandai Terverifikasi"}
                  </button>
                ) : (
                  <span className="text-[11px] text-amber-700">
                    Belum diverifikasi
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Modal Tambah Versi Tarif */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-zinc-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4">
              <h3 className="text-sm font-semibold text-zinc-900">
                Tambah Versi Tarif BPJS Baru
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded p-1 text-zinc-400 hover:bg-zinc-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-4 p-5">
              {error && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {error}
                </div>
              )}
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700">
                  Kode Tarif / Batas Atas *
                </label>
                <select
                  value={ruleCode}
                  onChange={(e) => setRuleCode(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs"
                >
                  <option value="BPJS_JP_CAP">BPJS_JP_CAP (Batas Atas Upah JP — Rupiah)</option>
                  <option value="BPJS_KES_CAP">BPJS_KES_CAP (Batas Atas Upah BPJS Kes — Rupiah)</option>
                  <option value="BPJS_KES_EMP">BPJS_KES_EMP (Tarif Kes Karyawan — Desimal, mis 0.01)</option>
                  <option value="BPJS_KES_COMP">BPJS_KES_COMP (Tarif Kes Perusahaan — Desimal, mis 0.04)</option>
                  <option value="BPJS_JHT_EMP">BPJS_JHT_EMP (Tarif JHT Karyawan — Desimal, mis 0.02)</option>
                  <option value="BPJS_JHT_COMP">BPJS_JHT_COMP (Tarif JHT Perusahaan — Desimal, mis 0.037)</option>
                  <option value="BPJS_JP_EMP">BPJS_JP_EMP (Tarif JP Karyawan — Desimal, mis 0.01)</option>
                  <option value="BPJS_JP_COMP">BPJS_JP_COMP (Tarif JP Perusahaan — Desimal, mis 0.02)</option>
                  <option value="BPJS_JKK_COMP">BPJS_JKK_COMP (Tarif JKK Perusahaan — Desimal, mis 0.0024)</option>
                  <option value="BPJS_JKM_COMP">BPJS_JKM_COMP (Tarif JKM Perusahaan — Desimal, mis 0.003)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700">
                  Nilai Baru *
                </label>
                <input
                  type="number"
                  step="any"
                  required
                  value={valueNumeric}
                  onChange={(e) => setValueNumeric(e.target.value)}
                  placeholder={
                    ruleCode.endsWith("_CAP")
                      ? "Contoh: 10547400 (Rupiah)"
                      : "Contoh: 0.01 (untuk 1%)"
                  }
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700">
                  Berlaku Mulai *
                </label>
                <input
                  type="date"
                  required
                  value={effectiveFrom}
                  onChange={(e) => setEffectiveFrom(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700">
                  Referensi Regulasi *
                </label>
                <input
                  type="text"
                  required
                  value={sourceRef}
                  onChange={(e) => setSourceRef(e.target.value)}
                  placeholder="Contoh: Surat Edaran BPJS TK 2026"
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 border-t border-zinc-100 pt-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-zinc-200 px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
                >
                  {saving ? "Menyimpan..." : "Simpan Versi Baru"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

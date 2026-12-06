"use client";

import { useState, FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  CheckCircle2,
  AlertCircle,
  LogOut,
  ArrowLeft,
  ArrowRight,
  Check,
  Mail,
  Pencil,
} from "lucide-react";
import type { NumberingConfig, NumberingKey } from "@/lib/numbering";
import type { CompanyProfile } from "@/lib/company";
import { WilayahSelector } from "@/components/common/WilayahSelector";
import { LogoUploader } from "@/components/common/LogoUploader";
import {
  formatNpwpInput,
  formatOfficePhoneInput,
  formatWhatsAppInput,
  isValidNpwp,
  isValidOfficePhone,
  isValidWebsite,
  isValidWhatsApp,
} from "@/lib/input-format";

interface InitialSetupFormProps {
  initialCompany: CompanyProfile;
  initialConfigs: Record<NumberingKey, NumberingConfig>;
  userName: string;
  canConfigure: boolean;
}

type StepDef =
  | {
      kind: "company";
      shortLabel: string;
      title: string;
      desc: string;
    }
  | {
      kind: "numbering";
      key: NumberingKey;
      shortLabel: string;
      title: string;
      desc: string;
      maxLength: number;
      placeholder: string;
    }
  | {
      kind: "confirm";
      shortLabel: string;
      title: string;
      desc: string;
    };

const STEPS: StepDef[] = [
  {
    kind: "company",
    shortLabel: "Profil Usaha",
    title: "Informasi Perusahaan / Usaha",
    desc: "Lengkapi identitas resmi perusahaan Anda. Email perusahaan akan digunakan untuk verifikasi akun & notifikasi sistem.",
  },
  {
    kind: "numbering",
    key: "nik_format",
    shortLabel: "NIK Karyawan",
    title: "Format NIK Karyawan",
    desc: "Digunakan otomatis setiap kali HR menambah atau mengimpor karyawan baru.",
    maxLength: 20,
    placeholder: "EMP / OS / kosong",
  },
  {
    kind: "numbering",
    key: "client_code_format",
    shortLabel: "Kode Client",
    title: "Format Kode Client",
    desc: "Digunakan otomatis saat mendaftarkan perusahaan pengguna jasa (client).",
    maxLength: 20,
    placeholder: "CLN / CLI / kosong",
  },
  {
    kind: "numbering",
    key: "client_contract_format",
    shortLabel: "Kontrak Client",
    title: "Format Nomor Kontrak Client (PKS)",
    desc: "Digunakan otomatis saat membuat kontrak kerja sama dengan client.",
    maxLength: 60,
    placeholder: "PKS / MOU / kosong",
  },
  {
    kind: "numbering",
    key: "employee_contract_format",
    shortLabel: "Kontrak Karyawan",
    title: "Format Nomor Kontrak Kerja Karyawan",
    desc: "Digunakan otomatis saat membuat kontrak kerja PKWT / PKWTT karyawan.",
    maxLength: 60,
    placeholder: "CTR / PKW / kosong",
  },
  {
    kind: "confirm",
    shortLabel: "Konfirmasi",
    title: "Konfirmasi Pengaturan Awal",
    desc: "Periksa kembali seluruh data perusahaan dan format penomoran sebelum mulai menggunakan aplikasi.",
  },
];

function previewNumber(cfg: NumberingConfig, maxLen: number): string {
  const parts: string[] = [];
  if (cfg.prefix.trim()) parts.push(cfg.prefix.trim().toUpperCase());
  if (cfg.includeYear) parts.push(String(new Date().getFullYear()));
  parts.push(String(Math.max(1, cfg.nextSeq)).padStart(cfg.seqDigits, "0"));
  return parts.join(cfg.separator).slice(0, maxLen);
}

export function InitialSetupForm({
  initialCompany,
  initialConfigs,
  userName,
  canConfigure,
}: InitialSetupFormProps) {
  const router = useRouter();
  const [stepIndex, setStepIndex] = useState(0);
  const [maxReachedStep, setMaxReachedStep] = useState(0);
  const [company, setCompany] = useState<CompanyProfile>(initialCompany);
  const [configs, setConfigs] =
    useState<Record<NumberingKey, NumberingConfig>>(initialConfigs);
  const [confirmed, setConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const currentStep = STEPS[stepIndex];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === STEPS.length - 1;

  function validateCompanyStep(): string | null {
    if (company.name.trim().length < 2) return "Nama perusahaan wajib diisi.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(company.email.trim())) {
      return "Format email resmi perusahaan tidak valid.";
    }
    if (!isValidNpwp(company.npwp)) {
      return "NPWP perusahaan harus 15 digit (XX.XXX.XXX.X-XXX.XXX) atau 16 digit.";
    }
    if (!isValidOfficePhone(company.phone)) {
      return "No. telepon kantor harus 7-15 digit angka (boleh pakai tanda -).";
    }
    if (!isValidWhatsApp(company.whatsapp)) {
      return "No. WhatsApp harus diawali 08 atau 628 (10-15 digit angka).";
    }
    if (!company.province) return "Provinsi wajib dipilih.";
    if (!company.city) return "Kota / Kabupaten wajib dipilih.";
    if (!company.district) return "Kecamatan wajib dipilih.";
    if (!company.village) return "Kelurahan / Desa wajib dipilih.";
    if (!/^\d{5}$/.test(company.postalCode.trim())) {
      return "Kode pos harus tepat 5 digit angka.";
    }
    if (company.address.trim().length < 5) {
      return "Alamat lengkap jalan/gedung wajib diisi.";
    }
    if (!isValidWebsite(company.website)) {
      return "Format website harus diawali http:// atau https:// (contoh: https://perusahaan.co.id).";
    }
    return null;
  }

  function validateNumberingStep(
    step: Extract<StepDef, { kind: "numbering" }>
  ): string | null {
    const cfg = configs[step.key];
    if (!Number.isInteger(cfg.nextSeq) || cfg.nextSeq < 1) {
      return `Nomor awal untuk ${step.shortLabel} minimal 1.`;
    }
    const parts: string[] = [];
    if (cfg.prefix.trim()) parts.push(cfg.prefix.trim().toUpperCase());
    if (cfg.includeYear) parts.push(String(new Date().getFullYear()));
    parts.push(String(cfg.nextSeq).padStart(cfg.seqDigits, "0"));
    const rawPreview = parts.join(cfg.separator);
    if (rawPreview.length > step.maxLength) {
      return `Hasil format ${step.shortLabel} (${rawPreview.length} karakter) melebihi batas maksimal ${step.maxLength} karakter.`;
    }
    return null;
  }

  function updateNumbering(key: NumberingKey, patch: Partial<NumberingConfig>) {
    setConfigs((prev) => ({
      ...prev,
      [key]: { ...prev[key], ...patch },
    }));
  }

  function goToStep(targetIdx: number) {
    if (targetIdx > maxReachedStep) {
      return;
    }
    if (targetIdx > 0) {
      const err = validateCompanyStep();
      if (err) {
        setError(err);
        setStepIndex(0);
        return;
      }
    }
    setError(null);
    setStepIndex(targetIdx);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (currentStep.kind === "company") {
      const err = validateCompanyStep();
      if (err) {
        setError(err);
        return;
      }
      setMaxReachedStep((m) => Math.max(m, 1));
      setStepIndex(1);
      return;
    }

    if (currentStep.kind === "numbering") {
      const numErr = validateNumberingStep(currentStep);
      if (numErr) {
        setError(numErr);
        return;
      }
    }

    if (!isLast) {
      const nextIdx = Math.min(STEPS.length - 1, stepIndex + 1);
      setMaxReachedStep((m) => Math.max(m, nextIdx));
      setStepIndex(nextIdx);
      return;
    }

    if (!confirmed) {
      setError("Centang kotak konfirmasi terlebih dahulu sebelum menyimpan.");
      return;
    }

    const companyErr = validateCompanyStep();
    if (companyErr) {
      setError(companyErr);
      setStepIndex(0);
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/setup/numbering", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          company_profile: {
            name: company.name,
            email: company.email,
            phone: company.phone,
            whatsapp: company.whatsapp,
            npwp: company.npwp,
            address: company.address,
            provinceCode: company.provinceCode,
            province: company.province,
            cityCode: company.cityCode,
            city: company.city,
            districtCode: company.districtCode,
            district: company.district,
            villageCode: company.villageCode,
            village: company.village,
            postalCode: company.postalCode,
            website: company.website,
            logoDataUrl: company.logoDataUrl,
          },
          ...configs,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal menyimpan pengaturan awal.");
        setSaving(false);
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      setError("Tidak dapat terhubung ke server.");
      setSaving(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const numberingSteps = STEPS.filter(
    (s): s is Extract<StepDef, { kind: "numbering" }> => s.kind === "numbering"
  );

  return (
    <div className="min-h-screen bg-zinc-50 px-4 py-10">
      <div className="mx-auto max-w-5xl space-y-8">
        {/* Header */}
        <div className="flex flex-col justify-between gap-4 border-b border-zinc-200 pb-5 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-900 text-xs font-bold text-white">
              HP
            </div>
            <div>
              <h1 className="text-base font-semibold text-zinc-900">
                Pengaturan Awal Aplikasi
              </h1>
              <p className="text-xs text-zinc-500">
                HRIS &amp; Payroll Outsourcing
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 self-start rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900 sm:self-auto"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Keluar ({userName})</span>
          </button>
        </div>

        {!canConfigure ? (
          <div className="mx-auto max-w-xl rounded-2xl border border-zinc-200 bg-white p-8 text-center">
            <Building2 className="mx-auto h-10 w-10 text-zinc-300" />
            <h2 className="mt-3 text-base font-semibold text-zinc-900">
              Menunggu Konfigurasi Administrator / HR
            </h2>
            <p className="mt-1 text-sm text-zinc-500">
              Pengaturan awal profil usaha &amp; penomoran hanya dapat
              diselesaikan oleh akun dengan role <strong>Admin</strong> atau{" "}
              <strong>HR</strong>. Silakan hubungi administrator kantor Anda.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[280px_1fr] lg:items-start">
            {/* Left Stepper Rail */}
            <aside className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs lg:sticky lg:top-6">
              <div>
                <div className="flex items-center justify-between text-xs text-zinc-500">
                  <span className="font-medium text-zinc-700">Progres setup</span>
                  <span className="font-mono font-semibold text-zinc-900">
                    {stepIndex + 1} / {STEPS.length}
                  </span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-100">
                  <div
                    className="h-full rounded-full bg-zinc-900 transition-all duration-300"
                    style={{
                      width: `${((stepIndex + 1) / STEPS.length) * 100}%`,
                    }}
                  />
                </div>
              </div>

              <ol className="mt-5 space-y-1.5">
                {STEPS.map((s, idx) => {
                  const done = idx < stepIndex;
                  const active = idx === stepIndex;
                  const locked = idx > maxReachedStep;
                  let subtext = "Tinjau & simpan";
                  if (s.kind === "company") {
                    subtext = company.name.trim() || "Belum diisi";
                  } else if (s.kind === "numbering") {
                    subtext = previewNumber(configs[s.key], s.maxLength);
                  }

                  return (
                    <li key={s.shortLabel}>
                      <button
                        type="button"
                        disabled={locked}
                        onClick={() => goToStep(idx)}
                        className={`flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                          active
                            ? "bg-zinc-900 text-white"
                            : locked
                            ? "cursor-not-allowed opacity-50 text-zinc-400"
                            : done
                            ? "bg-zinc-50 text-zinc-800 hover:bg-zinc-100"
                            : "text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900"
                        }`}
                      >
                        <span
                          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${
                            active
                              ? "bg-white text-zinc-900"
                              : done
                              ? "bg-zinc-800 text-white"
                              : "border border-zinc-300 text-zinc-400"
                          }`}
                        >
                          {done ? <Check className="h-3 w-3" /> : idx + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold">
                            {s.shortLabel}
                          </div>
                          <div
                            className={`mt-0.5 truncate text-[11px] ${
                              s.kind === "numbering" ? "font-mono" : ""
                            } ${active ? "text-zinc-300" : "text-zinc-500"}`}
                          >
                            {subtext}
                          </div>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ol>

              <div className="mt-5 border-t border-zinc-100 pt-4 text-[11px] leading-relaxed text-zinc-500">
                Pengaturan ini hanya perlu diisi <strong>1 kali</strong> saat
                awal penggunaan. Format penomoran untuk data berikutnya tetap
                dapat disesuaikan di menu <strong>Pengaturan</strong>.
              </div>
            </aside>

            <form onSubmit={handleSubmit} className="space-y-5">
              {error && (
                <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {/* STEP 1: PROFIL USAHA */}
              {currentStep.kind === "company" && (
                <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs">
                  <div className="border-b border-zinc-100 pb-4">
                    <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                      Langkah 1 dari {STEPS.length}
                    </div>
                    <h2 className="mt-1 text-lg font-semibold text-zinc-900">
                      {currentStep.title}
                    </h2>
                    <p className="mt-0.5 text-xs text-zinc-500">
                      {currentStep.desc}
                    </p>
                  </div>

                  <div className="mt-5 space-y-4">
                    <LogoUploader
                      value={company.logoDataUrl}
                      onChange={(logoDataUrl) =>
                        setCompany((prev) => ({ ...prev, logoDataUrl }))
                      }
                    />

                    <div>
                      <label className="block text-xs font-medium text-zinc-700">
                        Nama Perusahaan / Badan Usaha *
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={160}
                        value={company.name}
                        onChange={(e) =>
                          setCompany({ ...company, name: e.target.value })
                        }
                        placeholder="PT Mitra Daya Outsourcing"
                        className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-medium text-zinc-700">
                          Email Resmi Perusahaan (untuk verifikasi) *
                        </label>
                        <div className="relative mt-1">
                          <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                          <input
                            type="email"
                            required
                            maxLength={160}
                            value={company.email}
                            onChange={(e) =>
                              setCompany({ ...company, email: e.target.value })
                            }
                            placeholder="hrd@perusahaan.co.id"
                            className="w-full rounded-lg border border-zinc-300 py-2 pl-9 pr-3 text-sm focus:border-zinc-900 focus:outline-none"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-zinc-700">
                          NPWP Perusahaan (15 atau 16 digit) *
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          required
                          maxLength={20}
                          value={company.npwp}
                          onChange={(e) =>
                            setCompany({
                              ...company,
                              npwp: formatNpwpInput(e.target.value),
                            })
                          }
                          placeholder="01.234.567.8-901.000"
                          className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm focus:border-zinc-900 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-medium text-zinc-700">
                          No. Telepon Kantor *
                        </label>
                        <input
                          type="tel"
                          inputMode="tel"
                          required
                          maxLength={20}
                          value={company.phone}
                          onChange={(e) =>
                            setCompany({
                              ...company,
                              phone: formatOfficePhoneInput(e.target.value),
                            })
                          }
                          placeholder="021-5551234"
                          className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm focus:border-zinc-900 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-zinc-700">
                          No. WhatsApp Kantor (08... / 628...) *
                        </label>
                        <input
                          type="tel"
                          inputMode="numeric"
                          required
                          maxLength={16}
                          value={company.whatsapp}
                          onChange={(e) =>
                            setCompany({
                              ...company,
                              whatsapp: formatWhatsAppInput(e.target.value),
                            })
                          }
                          placeholder="081234567890"
                          className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm focus:border-zinc-900 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="border-t border-zinc-100 pt-4">
                      <WilayahSelector
                        value={company}
                        onChange={(patch) =>
                          setCompany((prev) => ({ ...prev, ...patch }))
                        }
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-zinc-700">
                        Alamat Lengkap (Jalan / Gedung / RT-RW) *
                      </label>
                      <textarea
                        rows={2}
                        required
                        maxLength={400}
                        value={company.address}
                        onChange={(e) =>
                          setCompany({ ...company, address: e.target.value })
                        }
                        placeholder="Jl. Jend. Sudirman Kav. XX, Gedung X Lt. 5..."
                        className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-zinc-700">
                        Website (opsional)
                      </label>
                      <input
                        type="text"
                        maxLength={160}
                        value={company.website}
                        onChange={(e) =>
                          setCompany({ ...company, website: e.target.value })
                        }
                        placeholder="https://perusahaan.co.id"
                        className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* STEPS 2-5: FORMAT PENOMORAN */}
              {currentStep.kind === "numbering" && (() => {
                const currentConfig = configs[currentStep.key];
                return (
                  <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs">
                    <div className="flex flex-col justify-between gap-4 border-b border-zinc-100 pb-5 sm:flex-row sm:items-center">
                      <div>
                        <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                          Langkah {stepIndex + 1} dari {STEPS.length}
                        </div>
                        <h2 className="mt-1 text-lg font-semibold text-zinc-900">
                          {currentStep.title}
                        </h2>
                        <p className="mt-0.5 text-xs text-zinc-500">
                          {currentStep.desc}
                        </p>
                      </div>

                      <div className="shrink-0 rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-2.5 text-right">
                        <div className="text-[11px] text-zinc-500">
                          Pratinjau nomor
                        </div>
                        <div className="mt-0.5 font-mono text-base font-bold text-zinc-900">
                          {previewNumber(currentConfig, currentStep.maxLength)}
                        </div>
                      </div>
                    </div>

                    <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-medium text-zinc-700">
                          Prefix (opsional)
                        </label>
                        <input
                          type="text"
                          maxLength={10}
                          value={currentConfig.prefix}
                          onChange={(e) =>
                            updateNumbering(currentStep.key, {
                              prefix: e.target.value
                                .replace(/[^A-Za-z0-9]/g, "")
                                .toUpperCase(),
                            })
                          }
                          placeholder={currentStep.placeholder}
                          className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm uppercase focus:border-zinc-900 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-zinc-700">
                          Pemisah
                        </label>
                        <select
                          value={currentConfig.separator}
                          onChange={(e) =>
                            updateNumbering(currentStep.key, {
                              separator: e.target.value as "" | "-" | "/",
                            })
                          }
                          className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                        >
                          <option value="-">Tanda hubung (-)</option>
                          <option value="/">Garis miring (/)</option>
                          <option value="">Tanpa pemisah</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-zinc-700">
                          Digit Nomor Urut
                        </label>
                        <select
                          value={currentConfig.seqDigits}
                          onChange={(e) =>
                            updateNumbering(currentStep.key, {
                              seqDigits: Number(e.target.value),
                            })
                          }
                          className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                        >
                          <option value={3}>3 digit (001)</option>
                          <option value={4}>4 digit (0001)</option>
                          <option value={5}>5 digit (00001)</option>
                          <option value={6}>6 digit (000001)</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-zinc-700">
                          Mulai dari Nomor
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={999999}
                          value={currentConfig.nextSeq}
                          onChange={(e) =>
                            updateNumbering(currentStep.key, {
                              nextSeq: Math.max(1, Number(e.target.value) || 1),
                            })
                          }
                          className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm focus:border-zinc-900 focus:outline-none"
                        />
                      </div>
                    </div>

                    <label className="mt-4 inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-zinc-700">
                      <input
                        type="checkbox"
                        checked={currentConfig.includeYear}
                        onChange={(e) =>
                          updateNumbering(currentStep.key, {
                            includeYear: e.target.checked,
                          })
                        }
                        className="rounded border-zinc-300"
                      />
                      <span>Sertakan tahun (YYYY)</span>
                    </label>
                  </div>
                );
              })()}

              {/* STEP 6: LAYAR KONFIRMASI MENYELURUH */}
              {currentStep.kind === "confirm" && (
                <div className="space-y-5 rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs">
                  <div className="border-b border-zinc-100 pb-4">
                    <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                      Langkah {STEPS.length} dari {STEPS.length}
                    </div>
                    <h2 className="mt-1 text-lg font-semibold text-zinc-900">
                      {currentStep.title}
                    </h2>
                    <p className="mt-0.5 text-xs text-zinc-500">
                      {currentStep.desc}
                    </p>
                  </div>

                  {/* Ringkasan Profil Perusahaan */}
                  <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4">
                    <div className="flex items-center justify-between border-b border-zinc-200 pb-2.5">
                      <span className="text-xs font-semibold uppercase tracking-wider text-zinc-600">
                        1. Profil Perusahaan
                      </span>
                      <button
                        type="button"
                        onClick={() => goToStep(0)}
                        className="inline-flex items-center gap-1 rounded-md border border-zinc-300 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
                      >
                        <Pencil className="h-3 w-3" />
                        <span>Ubah</span>
                      </button>
                    </div>
                    <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2.5 text-xs sm:grid-cols-2">
                      {company.logoDataUrl && (
                        <div className="sm:col-span-2">
                          <dt className="text-zinc-500">Logo Perusahaan</dt>
                          <dd className="mt-1">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={company.logoDataUrl}
                              alt="Logo Perusahaan"
                              className="h-12 w-12 rounded-lg border border-zinc-200 bg-white object-contain p-1"
                            />
                          </dd>
                        </div>
                      )}
                      <div>
                        <dt className="text-zinc-500">Nama Perusahaan</dt>
                        <dd className="mt-0.5 font-semibold text-zinc-900">
                          {company.name}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-zinc-500">NPWP Perusahaan</dt>
                        <dd className="mt-0.5 font-mono font-semibold text-zinc-900">
                          {company.npwp}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-zinc-500">Email Resmi (Verifikasi)</dt>
                        <dd className="mt-0.5 font-medium text-zinc-900">
                          {company.email}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-zinc-500">Website</dt>
                        <dd className="mt-0.5 font-medium text-zinc-900">
                          {company.website || "-"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-zinc-500">No. Telepon Kantor</dt>
                        <dd className="mt-0.5 font-mono font-medium text-zinc-900">
                          {company.phone}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-zinc-500">No. WhatsApp Kantor</dt>
                        <dd className="mt-0.5 font-mono font-medium text-zinc-900">
                          {company.whatsapp}
                        </dd>
                      </div>
                      <div className="sm:col-span-2">
                        <dt className="text-zinc-500">Alamat Lengkap &amp; Wilayah</dt>
                        <dd className="mt-0.5 font-medium text-zinc-900">
                          {company.address}
                          <br />
                          <span className="text-zinc-600">
                            Kel. {company.village}, Kec. {company.district},{" "}
                            {company.city}, {company.province} {company.postalCode}
                          </span>
                        </dd>
                      </div>
                    </dl>
                  </div>

                  {/* Ringkasan 4 Format Penomoran */}
                  <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4">
                    <div className="border-b border-zinc-200 pb-2.5 text-xs font-semibold uppercase tracking-wider text-zinc-600">
                      2. Format Penomoran Otomatis
                    </div>
                    <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {numberingSteps.map((s, idx) => {
                        const cfg = configs[s.key];
                        return (
                          <div
                            key={s.key}
                            className="flex items-start justify-between gap-2 rounded-lg border border-zinc-200 bg-white p-3"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-zinc-500">
                                {s.shortLabel}
                              </div>
                              <div className="mt-0.5 truncate font-mono text-sm font-bold text-zinc-900">
                                {previewNumber(cfg, s.maxLength)}
                              </div>
                              <div className="mt-1 text-[11px] text-zinc-500">
                                Prefix: {cfg.prefix || "(kosong)"} •{" "}
                                {cfg.includeYear ? "Dengan tahun" : "Tanpa tahun"} •{" "}
                                {cfg.seqDigits} digit • Mulai #{cfg.nextSeq}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => goToStep(idx + 1)}
                              className="shrink-0 rounded-md border border-zinc-200 px-2 py-1 text-[11px] font-medium text-zinc-600 hover:bg-zinc-100"
                            >
                              Ubah
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Checkbox Konfirmasi */}
                  <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
                    <input
                      type="checkbox"
                      checked={confirmed}
                      onChange={(e) => setConfirmed(e.target.checked)}
                      className="mt-0.5 rounded border-amber-400"
                    />
                    <span>
                      Saya sudah memeriksa seluruh informasi usaha dan format
                      penomoran di atas. Saya memahami bahwa NIK, Kode Client,
                      dan Nomor Kontrak yang sudah dibuat tidak dapat diubah.
                    </span>
                  </label>
                </div>
              )}

              {/* Tombol Navigasi */}
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  disabled={isFirst}
                  onClick={() => {
                    setError(null);
                    setStepIndex((i) => Math.max(0, i - 1));
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-4 py-2.5 text-sm font-medium text-zinc-700 transition hover:bg-zinc-50 disabled:invisible"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>Sebelumnya</span>
                </button>

                {!isLast ? (
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-zinc-800"
                  >
                    <span>Lanjut ke {STEPS[stepIndex + 1].shortLabel}</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={saving || !confirmed}
                    className="inline-flex items-center gap-2 rounded-xl bg-zinc-900 px-6 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>
                      {saving
                        ? "Menyimpan..."
                        : "Simpan & Mulai Gunakan Aplikasi"}
                    </span>
                  </button>
                )}
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}

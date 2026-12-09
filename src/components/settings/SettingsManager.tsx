"use client";

import { useState, FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Plus,
  Shield,
  History,
  X,
  AlertCircle,
  Hash,
  CheckCircle2,
  Scale,
  KeyRound,
  Building2,
  Copy,
  Check,
  Pencil,
  Lock,
  Mail,
  AlertTriangle,
} from "lucide-react";
import { formatDateID } from "@/lib/format";
import type { NumberingConfig, NumberingKey } from "@/lib/numbering";
import type { CompanyProfile } from "@/lib/company";
import { WilayahSelector } from "@/components/common/WilayahSelector";
import { LogoUploader } from "@/components/common/LogoUploader";
import {
  formatNpwpInput,
  formatOfficePhoneInput,
  formatWhatsAppInput,
} from "@/lib/input-format";
import {
  PayrollRulesPanel,
  type RuleVersionItem,
} from "@/components/settings/PayrollRulesPanel";
import { canAccessSettingsTab } from "@/lib/rbac";

export interface UserItem {
  id: string;
  name: string;
  email: string;
  employeeNik: string | null;
  isActive: boolean;
  lastLoginAt: string | null;
  roles: string[];
}

export interface UnlinkedEmployeeItem {
  id: string;
  nik: string;
  fullName: string;
  email: string | null;
}

export interface AuditLogItem {
  id: string;
  occurredAt: string;
  userName: string;
  action: string;
  entity: string;
  entityId: string;
  ipAddress: string | null;
}

interface SettingsManagerProps {
  users: UserItem[];
  unlinkedEmployees: UnlinkedEmployeeItem[];
  currentUserId: string;
  auditLogs: AuditLogItem[];
  ruleVersions: RuleVersionItem[];
  initialCompanyProfile: CompanyProfile;
  initialNumberingConfigs: Record<NumberingKey, NumberingConfig>;
  isAdmin: boolean;
  userRoles?: string[];
}

type SettingsTab = "company" | "numbering" | "rules" | "users" | "audit";

const NUMBERING_TABS: {
  key: NumberingKey;
  label: string;
  desc: string;
  maxLength: number;
}[] = [
  {
    key: "nik_format",
    label: "NIK Karyawan",
    desc: "Nomor induk internal otomatis saat menambah karyawan baru.",
    maxLength: 20,
  },
  {
    key: "client_code_format",
    label: "Kode Client",
    desc: "Kode unik otomatis untuk perusahaan pengguna jasa.",
    maxLength: 20,
  },
  {
    key: "client_contract_format",
    label: "Kontrak Client (PKS)",
    desc: "Nomor otomatis untuk kontrak kerja sama dengan client.",
    maxLength: 60,
  },
  {
    key: "employee_contract_format",
    label: "Kontrak Karyawan",
    desc: "Nomor otomatis untuk kontrak PKWT / PKWTT karyawan.",
    maxLength: 60,
  },
];

const ROLE_OPTIONS = [
  { code: "admin", label: "Administrator" },
  { code: "owner", label: "Owner / Pemilik" },
  { code: "hr", label: "HRD / Personalia" },
  { code: "finance", label: "Finance & Payroll" },
  { code: "marketing", label: "Marketing" },
  { code: "manajer", label: "Manajer" },
  { code: "karyawan", label: "Karyawan" },
] as const;

const EXECUTIVE_ROLE_OPTIONS = [
  {
    code: "owner" as const,
    label: "Owner / Pemilik",
    desc: "Khusus pantau penuh (read-only) + terima laporan bulanan otomatis ke email.",
  },
  {
    code: "admin" as const,
    label: "Administrator",
    desc: "Akses penuh ke seluruh modul operasional & pengaturan sistem.",
  },
];

export function SettingsManager({
  users,
  unlinkedEmployees,
  currentUserId,
  auditLogs,
  ruleVersions,
  initialCompanyProfile,
  initialNumberingConfigs,
  isAdmin,
  userRoles = [],
}: SettingsManagerProps) {
  const router = useRouter();
  const effectiveRoles =
    userRoles.length > 0 ? userRoles : isAdmin ? ["admin"] : [];
  const defaultTab: SettingsTab = canAccessSettingsTab(effectiveRoles, "company")
    ? "company"
    : canAccessSettingsTab(effectiveRoles, "rules")
      ? "rules"
      : canAccessSettingsTab(effectiveRoles, "numbering")
        ? "numbering"
        : "company";
  const [activeTab, setActiveTab] = useState<SettingsTab>(defaultTab);

  const [savedCompany, setSavedCompany] = useState<CompanyProfile>(
    initialCompanyProfile
  );
  const [company, setCompany] = useState<CompanyProfile>(initialCompanyProfile);
  const [editingCompany, setEditingCompany] = useState(false);
  const [companySaving, setCompanySaving] = useState(false);
  const [sendingVerify, setSendingVerify] = useState(false);
  const [companyMessage, setCompanyMessage] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  async function handleSendCompanyVerify() {
    setCompanyMessage(null);
    setSendingVerify(true);
    try {
      const res = await fetch("/api/settings/company/verify", {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok) {
        setCompanyMessage({
          type: "err",
          text: json.error || "Gagal mengirim email verifikasi.",
        });
      } else {
        setCompanyMessage({
          type: "ok",
          text: json.message || "Email verifikasi terkirim.",
        });
      }
    } catch {
      setCompanyMessage({
        type: "err",
        text: "Tidak dapat terhubung ke server.",
      });
    } finally {
      setSendingVerify(false);
    }
  }

  const [selectedNumKey, setSelectedNumKey] =
    useState<NumberingKey>("nik_format");

  const [savedNumConfigs, setSavedNumConfigs] = useState<
    Record<NumberingKey, NumberingConfig>
  >(initialNumberingConfigs);
  const [numConfigs, setNumConfigs] = useState<
    Record<NumberingKey, NumberingConfig>
  >(initialNumberingConfigs);
  const [editingNum, setEditingNum] = useState(false);
  const [numSaving, setNumSaving] = useState(false);
  const [numMessage, setNumMessage] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [execName, setExecName] = useState("");
  const [email, setEmail] = useState("");
  const [execRole, setExecRole] = useState<"owner" | "admin">("owner");
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);
  const [deactivateTarget, setDeactivateTarget] = useState<UserItem | null>(
    null
  );
  const [userActionError, setUserActionError] = useState<string | null>(null);

  const normalizedExecEmail = email.trim().toLowerCase();
  const duplicateExecUser = normalizedExecEmail
    ? users.find((u) => u.email.toLowerCase() === normalizedExecEmail)
    : undefined;
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [resetLinkInfo, setResetLinkInfo] = useState<{
    userName: string;
    url: string;
  } | null>(null);
  const [resetLoadingId, setResetLoadingId] = useState<string | null>(null);
  const [copiedReset, setCopiedReset] = useState(false);

  async function handleSaveCompany(e: FormEvent) {
    e.preventDefault();
    setCompanyMessage(null);
    setCompanySaving(true);
    try {
      const res = await fetch("/api/settings/company", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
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
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCompanyMessage({
          type: "err",
          text: data.error || "Gagal menyimpan profil perusahaan.",
        });
      } else {
        setSavedCompany(data.data);
        setCompany(data.data);
        setEditingCompany(false);
        setCompanyMessage({
          type: "ok",
          text: "Profil perusahaan berhasil diperbarui.",
        });
        router.refresh();
      }
    } catch {
      setCompanyMessage({
        type: "err",
        text: "Tidak dapat terhubung ke server.",
      });
    } finally {
      setCompanySaving(false);
    }
  }

  const currentNumMeta = NUMBERING_TABS.find((t) => t.key === selectedNumKey)!;
  const currentNumConfig = numConfigs[selectedNumKey];

  function updateCurrentNumConfig(patch: Partial<NumberingConfig>) {
    setNumConfigs((prev) => ({
      ...prev,
      [selectedNumKey]: { ...prev[selectedNumKey], ...patch },
    }));
  }

  function computeNumberPreview(cfg: NumberingConfig, maxLen: number): string {
    const parts: string[] = [];
    if (cfg.prefix.trim()) parts.push(cfg.prefix.trim().toUpperCase());
    if (cfg.includeYear) parts.push(String(new Date().getFullYear()));
    parts.push(String(Math.max(1, cfg.nextSeq)).padStart(cfg.seqDigits, "0"));
    return parts.join(cfg.separator).slice(0, maxLen);
  }

  async function handleSaveNumbering(e: FormEvent) {
    e.preventDefault();
    setNumMessage(null);
    setNumSaving(true);
    try {
      const res = await fetch("/api/settings/numbering", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key: selectedNumKey,
          ...currentNumConfig,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNumMessage({
          type: "err",
          text: data.error || "Gagal menyimpan format penomoran.",
        });
      } else {
        setSavedNumConfigs((prev) => ({ ...prev, [selectedNumKey]: data.data }));
        setNumConfigs((prev) => ({ ...prev, [selectedNumKey]: data.data }));
        setEditingNum(false);
        setNumMessage({
          type: "ok",
          text: `Format ${currentNumMeta.label} tersimpan. Nomor berikutnya: ${data.preview}`,
        });
        router.refresh();
      }
    } catch {
      setNumMessage({ type: "err", text: "Tidak dapat terhubung ke server." });
    } finally {
      setNumSaving(false);
    }
  }

  async function handleGenerateResetLink(user: UserItem) {
    setResetLoadingId(user.id);
    setResetLinkInfo(null);
    setUserActionError(null);
    setCopiedReset(false);
    try {
      const res = await fetch(`/api/users/${user.id}/reset-link`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        setUserActionError(data.error || "Gagal membuat link reset kata sandi.");
      } else {
        setResetLinkInfo({
          userName: data.userName || user.name,
          url: data.resetUrl,
        });
      }
    } catch {
      setUserActionError("Tidak dapat terhubung ke server. Silakan coba lagi.");
    } finally {
      setResetLoadingId(null);
    }
  }

  async function copyResetUrl() {
    if (!resetLinkInfo) return;
    await navigator.clipboard.writeText(resetLinkInfo.url);
    setCopiedReset(true);
    setTimeout(() => setCopiedReset(false), 2000);
  }

  async function handleUpdateUserAccess(
    userId: string,
    payload: { roleCode?: string; isActive?: boolean }
  ): Promise<boolean> {
    setUpdatingUserId(userId);
    setUserActionError(null);
    try {
      const res = await fetch(`/api/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setUserActionError(json.error || "Gagal memperbarui hak akses pengguna.");
        return false;
      }
      router.refresh();
      return true;
    } catch {
      setUserActionError("Tidak dapat terhubung ke server. Silakan coba lagi.");
      return false;
    } finally {
      setUpdatingUserId(null);
    }
  }

  async function handleConfirmDeactivate() {
    if (!deactivateTarget) return;
    const ok = await handleUpdateUserAccess(deactivateTarget.id, {
      isActive: false,
    });
    if (ok) {
      setDeactivateTarget(null);
    }
  }

  async function handleCreateUser(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: execName,
          email: email.trim(),
          roleCode: execRole,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal membuat akun.");
        setSaving(false);
        return;
      }
      setModalOpen(false);
      setSaving(false);
      if (data.data?.activationUrl) {
        setResetLinkInfo({
          userName: data.data.emailSent
            ? `${data.data.name} (undangan terkirim ke ${data.data.email})`
            : data.data.name,
          url: data.data.activationUrl,
        });
        setCopiedReset(false);
      }
      setExecName("");
      setEmail("");
      setExecRole("owner");
      router.refresh();
    } catch {
      setError("Tidak dapat terhubung ke server.");
      setSaving(false);
    }
  }

  const allSubMenus: {
    key: SettingsTab;
    label: string;
    desc: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    {
      key: "company",
      label: "Profil Perusahaan",
      desc: "Identitas usaha & email resmi",
      icon: Building2,
    },
    {
      key: "numbering",
      label: "Penomoran Otomatis",
      desc: "NIK, Kode Client & Kontrak",
      icon: Hash,
    },
    {
      key: "rules",
      label: "Tarif BPJS & PPh 21",
      desc: `${ruleVersions.length} versi aturan aktif`,
      icon: Scale,
    },
    {
      key: "users",
      label: "Pengguna & Hak Akses",
      desc: `${users.length} akun terdaftar`,
      icon: Shield,
    },
    {
      key: "audit",
      label: "Audit Log",
      desc: "Riwayat aktivitas sistem",
      icon: History,
    },
  ];
  const subMenus = allSubMenus.filter((item) =>
    canAccessSettingsTab(effectiveRoles, item.key)
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-zinc-900">Pengaturan</h1>
        <p className="mt-1 text-sm text-zinc-500">
          Pilih kategori pengaturan di sebelah kiri untuk mengelola konfigurasi sistem.
        </p>
      </div>

      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        {/* Sub-menu Pengaturan */}
        <aside className="w-full shrink-0 rounded-xl border border-zinc-200 bg-white p-2 lg:w-64">
          <nav className="space-y-1">
            {subMenus.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveTab(item.key)}
                  className={`flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left transition ${
                    isActive
                      ? "bg-zinc-900 text-white"
                      : "text-zinc-700 hover:bg-zinc-100"
                  }`}
                >
                  <Icon
                    className={`mt-0.5 h-4 w-4 shrink-0 ${
                      isActive ? "text-white" : "text-zinc-400"
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-medium">{item.label}</div>
                    <div
                      className={`text-xs ${
                        isActive ? "text-zinc-300" : "text-zinc-500"
                      }`}
                    >
                      {item.desc}
                    </div>
                  </div>
                </button>
              );
            })}
          </nav>

          {isAdmin && (
            <div className="mt-3 border-t border-zinc-200 pt-3">
              <div className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                Akan Datang
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between rounded-lg px-3 py-2 text-xs text-zinc-400">
                  <span className="flex items-center gap-2">
                    <KeyRound className="h-3.5 w-3.5" />
                    <span>Lisensi Aplikasi</span>
                  </span>
                  <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px]">
                    Fase 4
                  </span>
                </div>
              </div>
            </div>
          )}
        </aside>

        {/* Konten Sub-menu Aktif */}
        <div className="min-w-0 flex-1">
          {activeTab === "company" && (
            <div className="rounded-xl border border-zinc-200 bg-white">
              <div className="flex flex-col justify-between gap-2 border-b border-zinc-200 px-6 py-4 sm:flex-row sm:items-center">
                <div className="flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-zinc-500" />
                  <div>
                    <h2 className="text-base font-semibold text-zinc-900">
                      Profil Perusahaan
                    </h2>
                    <p className="text-xs text-zinc-500">
                      Dipakai pada kop slip gaji, invoice client, dan verifikasi email.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
                      company.emailVerified
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-amber-50 text-amber-700"
                    }`}
                  >
                    {company.emailVerified
                      ? "Email Terverifikasi"
                      : "Email Belum Diverifikasi"}
                  </span>
                  {isAdmin && !company.emailVerified && !editingCompany && (
                    <button
                      type="button"
                      disabled={sendingVerify}
                      onClick={handleSendCompanyVerify}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
                    >
                      <Mail className="h-3.5 w-3.5" />
                      <span>
                        {sendingVerify ? "Mengirim..." : "Kirim Verifikasi"}
                      </span>
                    </button>
                  )}
                  {isAdmin && !editingCompany && (
                    <button
                      type="button"
                      onClick={() => {
                        setCompanyMessage(null);
                        setEditingCompany(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>Edit Profil</span>
                    </button>
                  )}
                </div>
              </div>

              <form onSubmit={handleSaveCompany} className="space-y-4 p-6">
                {companyMessage && (
                  <div
                    className={`flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-sm ${
                      companyMessage.type === "ok"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                        : "border-red-200 bg-red-50 text-red-700"
                    }`}
                  >
                    {companyMessage.type === "ok" ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                    ) : (
                      <AlertCircle className="h-4 w-4 shrink-0" />
                    )}
                    <span>{companyMessage.text}</span>
                  </div>
                )}

                <LogoUploader
                  value={company.logoDataUrl}
                  disabled={!editingCompany}
                  onChange={(logoDataUrl) =>
                    setCompany((prev) => ({ ...prev, logoDataUrl }))
                  }
                />

                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    Nama Perusahaan *
                  </label>
                  <input
                    type="text"
                    required
                    disabled={!editingCompany}
                    value={company.name}
                    onChange={(e) =>
                      setCompany({ ...company, name: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none disabled:bg-zinc-50 disabled:text-zinc-600"
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-zinc-700">
                      Email Resmi Perusahaan *
                    </label>
                    <input
                      type="email"
                      required
                      disabled={!editingCompany}
                      value={company.email}
                      onChange={(e) =>
                        setCompany({ ...company, email: e.target.value })
                      }
                      className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none disabled:bg-zinc-50 disabled:text-zinc-600"
                    />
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
                      disabled={!editingCompany}
                      value={company.npwp}
                      onChange={(e) =>
                        setCompany({
                          ...company,
                          npwp: formatNpwpInput(e.target.value),
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm focus:border-zinc-900 focus:outline-none disabled:bg-zinc-50 disabled:text-zinc-600"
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
                      disabled={!editingCompany}
                      value={company.phone}
                      onChange={(e) =>
                        setCompany({
                          ...company,
                          phone: formatOfficePhoneInput(e.target.value),
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm focus:border-zinc-900 focus:outline-none disabled:bg-zinc-50 disabled:text-zinc-600"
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
                      disabled={!editingCompany}
                      value={company.whatsapp}
                      onChange={(e) =>
                        setCompany({
                          ...company,
                          whatsapp: formatWhatsAppInput(e.target.value),
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm focus:border-zinc-900 focus:outline-none disabled:bg-zinc-50 disabled:text-zinc-600"
                    />
                  </div>
                </div>

                <div className="border-t border-zinc-100 pt-4">
                  <WilayahSelector
                    value={company}
                    disabled={!editingCompany}
                    onChange={(patch) =>
                      setCompany((prev) => ({ ...prev, ...patch }))
                    }
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    Alamat Lengkap *
                  </label>
                  <textarea
                    rows={2}
                    required
                    disabled={!editingCompany}
                    value={company.address}
                    onChange={(e) =>
                      setCompany({ ...company, address: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none disabled:bg-zinc-50 disabled:text-zinc-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    Website (opsional)
                  </label>
                  <input
                    type="text"
                    disabled={!editingCompany}
                    value={company.website}
                    onChange={(e) =>
                      setCompany({ ...company, website: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none disabled:bg-zinc-50 disabled:text-zinc-600"
                  />
                </div>

                {editingCompany && (
                  <div className="flex justify-end gap-2 border-t border-zinc-100 pt-4">
                    <button
                      type="button"
                      onClick={() => {
                        setCompany(savedCompany);
                        setEditingCompany(false);
                        setCompanyMessage(null);
                      }}
                      className="rounded-lg border border-zinc-300 px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={companySaving}
                      className="rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-60"
                    >
                      {companySaving
                        ? "Menyimpan..."
                        : "Simpan Profil Perusahaan"}
                    </button>
                  </div>
                )}
              </form>
            </div>
          )}

          {activeTab === "numbering" && (
            <div className="rounded-xl border border-zinc-200 bg-white">
              <div className="border-b border-zinc-200 px-6 py-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <Hash className="h-4 w-4 text-zinc-500" />
                      <h2 className="text-base font-semibold text-zinc-900">
                        Penomoran Otomatis
                      </h2>
                    </div>
                    <p className="mt-0.5 text-xs text-zinc-500">
                      Terkunci secara default untuk menjaga konsistensi nomor. Hanya Administrator yang dapat mengubah.
                    </p>
                  </div>
                  {isAdmin && !editingNum && (
                    <button
                      type="button"
                      onClick={() => {
                        setNumMessage(null);
                        setEditingNum(true);
                      }}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>Ubah Format</span>
                    </button>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap gap-1.5 rounded-lg bg-zinc-100 p-1">
                  {NUMBERING_TABS.map((t) => (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => {
                        setSelectedNumKey(t.key);
                        setNumConfigs(savedNumConfigs);
                        setEditingNum(false);
                        setNumMessage(null);
                      }}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                        selectedNumKey === t.key
                          ? "bg-white text-zinc-900 shadow-xs"
                          : "text-zinc-600 hover:text-zinc-900"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <form onSubmit={handleSaveNumbering} className="space-y-4 p-6">
                {editingNum && (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                    <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      Perubahan format hanya berlaku untuk data baru dan tidak
                      mengubah nomor yang sudah tercatat. Nomor urut berikutnya
                      tidak dapat diturunkan di bawah{" "}
                      <strong>{savedNumConfigs[selectedNumKey].nextSeq}</strong>.
                    </span>
                  </div>
                )}

                <div className="flex flex-col justify-between gap-3 rounded-lg border border-zinc-200 bg-zinc-50 px-4 py-3 sm:flex-row sm:items-center">
                  <div>
                    <div className="text-sm font-semibold text-zinc-900">
                      {currentNumMeta.label}
                    </div>
                    <div className="text-xs text-zinc-500">
                      {currentNumMeta.desc}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[11px] text-zinc-500">
                      Pratinjau nomor berikutnya
                    </div>
                    <div className="font-mono text-sm font-bold text-zinc-900">
                      {computeNumberPreview(
                        currentNumConfig,
                        currentNumMeta.maxLength
                      )}
                    </div>
                  </div>
                </div>

                {numMessage && (
                  <div
                    className={`flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-sm ${
                      numMessage.type === "ok"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                        : "border-red-200 bg-red-50 text-red-700"
                    }`}
                  >
                    {numMessage.type === "ok" ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                    ) : (
                      <AlertCircle className="h-4 w-4 shrink-0" />
                    )}
                    <span>{numMessage.text}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-zinc-700">
                      Prefix (opsional)
                    </label>
                    <input
                      type="text"
                      maxLength={10}
                      disabled={!editingNum}
                      value={currentNumConfig.prefix}
                      onChange={(e) =>
                        updateCurrentNumConfig({
                          prefix: e.target.value
                            .replace(/[^A-Za-z0-9]/g, "")
                            .toUpperCase(),
                        })
                      }
                      placeholder="EMP / CLN / PKS / CTR"
                      className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm uppercase focus:border-zinc-900 focus:outline-none disabled:bg-zinc-50 disabled:text-zinc-600"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-zinc-700">
                      Pemisah
                    </label>
                    <select
                      disabled={!editingNum}
                      value={currentNumConfig.separator}
                      onChange={(e) =>
                        updateCurrentNumConfig({
                          separator: e.target.value as "" | "-" | "/",
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none disabled:bg-zinc-50 disabled:text-zinc-600"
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
                      disabled={!editingNum}
                      value={currentNumConfig.seqDigits}
                      onChange={(e) =>
                        updateCurrentNumConfig({
                          seqDigits: Number(e.target.value),
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none disabled:bg-zinc-50 disabled:text-zinc-600"
                    >
                      <option value={3}>3 digit (001)</option>
                      <option value={4}>4 digit (0001)</option>
                      <option value={5}>5 digit (00001)</option>
                      <option value={6}>6 digit (000001)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-zinc-700">
                      Nomor Urut Berikutnya (min.{" "}
                      {savedNumConfigs[selectedNumKey].nextSeq})
                    </label>
                    <input
                      type="number"
                      min={savedNumConfigs[selectedNumKey].nextSeq}
                      max={999999}
                      disabled={!editingNum}
                      value={currentNumConfig.nextSeq}
                      onChange={(e) =>
                        updateCurrentNumConfig({
                          nextSeq: Math.max(
                            savedNumConfigs[selectedNumKey].nextSeq,
                            Number(e.target.value) ||
                              savedNumConfigs[selectedNumKey].nextSeq
                          ),
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm focus:border-zinc-900 focus:outline-none disabled:bg-zinc-50 disabled:text-zinc-600"
                    />
                  </div>
                </div>

                <div className="flex flex-col justify-between gap-3 border-t border-zinc-100 pt-4 sm:flex-row sm:items-center">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-zinc-700">
                    <input
                      type="checkbox"
                      disabled={!editingNum}
                      checked={currentNumConfig.includeYear}
                      onChange={(e) =>
                        updateCurrentNumConfig({
                          includeYear: e.target.checked,
                        })
                      }
                      className="rounded border-zinc-300"
                    />
                    <span>Sertakan tahun (YYYY)</span>
                  </label>

                  {editingNum && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setNumConfigs(savedNumConfigs);
                          setEditingNum(false);
                          setNumMessage(null);
                        }}
                        className="rounded-lg border border-zinc-300 px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                      >
                        Batal
                      </button>
                      <button
                        type="submit"
                        disabled={numSaving}
                        className="rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-60"
                      >
                        {numSaving
                          ? "Menyimpan..."
                          : `Simpan Format ${currentNumMeta.label}`}
                      </button>
                    </div>
                  )}
                </div>
              </form>
            </div>
          )}

          {activeTab === "rules" && (
            <PayrollRulesPanel rules={ruleVersions} isAdmin={isAdmin} />
          )}

          {canAccessSettingsTab(effectiveRoles, "users") && activeTab === "users" && (
            <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
              <div className="flex items-center justify-between border-b border-zinc-200 px-6 py-4">
                <div className="flex items-center gap-2">
                  <Shield className="h-4 w-4 text-zinc-500" />
                  <div>
                    <h2 className="text-base font-semibold text-zinc-900">
                      Pengguna &amp; Hak Akses ({users.length})
                    </h2>
                    <p className="text-xs text-zinc-500">
                      Tambah akun khusus Owner &amp; Administrator, serta kelola role, status aktif, dan reset password seluruh akun.
                    </p>
                  </div>
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setExecName("");
                      setEmail("");
                      setExecRole("owner");
                      setModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-zinc-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Tambah Owner / Admin</span>
                  </button>
                )}
              </div>

              {userActionError && !deactivateTarget && (
                <div className="flex items-center justify-between gap-2 border-b border-red-200 bg-red-50 px-6 py-3 text-xs text-red-700">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{userActionError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setUserActionError(null)}
                    className="rounded-md p-1 text-red-600 hover:bg-red-100"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}

              {resetLinkInfo && (
                <div className="border-b border-emerald-200 bg-emerald-50 px-6 py-3.5 text-xs text-emerald-900">
                  <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                    <div className="min-w-0">
                      <div className="font-semibold">
                        Tautan reset kata sandi untuk {resetLinkInfo.userName}{" "}
                        (berlaku 1 jam, sekali pakai):
                      </div>
                      <div className="mt-1 truncate font-mono text-[11px] text-emerald-800">
                        {resetLinkInfo.url}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={copyResetUrl}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800"
                      >
                        {copiedReset ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            <span>Tersalin</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>Salin Link</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setResetLinkInfo(null)}
                        className="rounded-md p-1 text-emerald-700 hover:bg-emerald-100"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-zinc-200 bg-zinc-50 text-xs font-medium text-zinc-500">
                    <tr>
                      <th className="px-6 py-3">Nama</th>
                      <th className="px-4 py-3">Email</th>
                      <th className="px-4 py-3">Role</th>
                      <th className="px-4 py-3">Login Terakhir</th>
                      <th className="px-4 py-3">Status</th>
                      {isAdmin && <th className="px-6 py-3 text-right">Aksi</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200">
                    {users.map((u) => {
                      const isSelf = u.id === currentUserId;
                      return (
                        <tr key={u.id}>
                          <td className="px-6 py-3.5">
                            <div className="font-medium text-zinc-900">
                              {u.name}
                            </div>
                            {u.employeeNik ? (
                              <div className="font-mono text-[11px] text-zinc-500">
                                {u.employeeNik}
                              </div>
                            ) : (
                              <div className="text-[11px] text-zinc-400">
                                Akun Sistem
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-zinc-700">{u.email}</td>
                          <td className="px-4 py-3.5">
                            {isAdmin && !isSelf ? (
                              <select
                                value={u.roles[0] || "karyawan"}
                                disabled={updatingUserId === u.id}
                                onChange={(e) =>
                                  handleUpdateUserAccess(u.id, {
                                    roleCode: e.target.value,
                                  })
                                }
                                className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-800 focus:border-zinc-900 focus:outline-none disabled:opacity-50"
                              >
                                {ROLE_OPTIONS.map((ro) => (
                                  <option key={ro.code} value={ro.code}>
                                    {ro.label}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <div className="flex flex-wrap gap-1">
                                {u.roles.map((r) => (
                                  <span
                                    key={r}
                                    className="rounded bg-zinc-100 px-2 py-0.5 text-[11px] font-semibold uppercase text-zinc-700"
                                  >
                                    {r}
                                  </span>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3.5 text-xs text-zinc-500">
                            {u.lastLoginAt
                              ? formatDateID(u.lastLoginAt)
                              : "Belum pernah"}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3.5">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                                u.isActive
                                  ? "bg-emerald-50 text-emerald-700"
                                  : "bg-zinc-100 text-zinc-600"
                              }`}
                            >
                              {u.isActive ? "Aktif" : "Nonaktif"}
                            </span>
                          </td>
                          {isAdmin && (
                            <td className="whitespace-nowrap px-6 py-3.5 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                {!isSelf && (
                                  <button
                                    type="button"
                                    disabled={updatingUserId === u.id}
                                    onClick={() => {
                                      if (u.isActive) {
                                        setUserActionError(null);
                                        setDeactivateTarget(u);
                                      } else {
                                        handleUpdateUserAccess(u.id, {
                                          isActive: true,
                                        });
                                      }
                                    }}
                                    className={`rounded-md border px-2.5 py-1 text-xs font-medium transition disabled:opacity-50 ${
                                      u.isActive
                                        ? "border-red-200 text-red-700 hover:bg-red-50"
                                        : "border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                                    }`}
                                  >
                                    {u.isActive ? "Nonaktifkan" : "Aktifkan"}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={!u.isActive || resetLoadingId === u.id}
                                  onClick={() => handleGenerateResetLink(u)}
                                  className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-50"
                                >
                                  <KeyRound className="h-3.5 w-3.5" />
                                  <span>
                                    {resetLoadingId === u.id
                                      ? "Membuat..."
                                      : "Link Reset"}
                                  </span>
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {canAccessSettingsTab(effectiveRoles, "audit") && activeTab === "audit" && (
            <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
              <div className="flex items-center gap-2 border-b border-zinc-200 px-6 py-4">
                <History className="h-4 w-4 text-zinc-500" />
                <div>
                  <h2 className="text-base font-semibold text-zinc-900">
                    Audit Log Terbaru (50 aktivitas terakhir)
                  </h2>
                  <p className="text-xs text-zinc-500">
                    Append-only: mencatat siapa mengubah apa dan kapan.
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-zinc-200 bg-zinc-50 text-xs font-medium text-zinc-500">
                    <tr>
                      <th className="px-6 py-3">Waktu</th>
                      <th className="px-4 py-3">Pengguna</th>
                      <th className="px-4 py-3">Aksi</th>
                      <th className="px-4 py-3">Entitas</th>
                      <th className="px-6 py-3">IP</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200">
                    {auditLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="whitespace-nowrap px-6 py-3 text-xs text-zinc-600">
                          {new Date(log.occurredAt).toLocaleString("id-ID")}
                        </td>
                        <td className="px-4 py-3 text-xs font-medium text-zinc-900">
                          {log.userName}
                        </td>
                        <td className="px-4 py-3">
                          <span className="rounded bg-zinc-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-zinc-800">
                            {log.action}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-zinc-700">
                          {log.entity} #{log.entityId}
                        </td>
                        <td className="px-6 py-3 font-mono text-xs text-zinc-500">
                          {log.ipAddress || "-"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {deactivateTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-600">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-zinc-900">
                    Nonaktifkan Akun Pengguna?
                  </h3>
                  <p className="mt-1 text-xs text-zinc-500">
                    Konfirmasi perubahan status akses untuk akun berikut.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={updatingUserId === deactivateTarget.id}
                onClick={() => {
                  setUserActionError(null);
                  setDeactivateTarget(null);
                }}
                className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100 disabled:opacity-50"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3 text-sm">
              <div className="font-semibold text-zinc-900">
                {deactivateTarget.name}
              </div>
              <div className="text-xs text-zinc-600">
                {deactivateTarget.email}
              </div>
            </div>

            <div className="mt-4 space-y-2 text-xs leading-relaxed text-zinc-600">
              <p>Jika akun ini dinonaktifkan:</p>
              <ul className="list-disc space-y-1 pl-5">
                <li>
                  Pengguna tidak lagi dapat masuk (login) ke sistem.
                </li>
                <li>
                  Data karyawan dan riwayat aktivitas (audit log) tetap tersimpan
                  aman dan tidak dihapus.
                </li>
                <li>
                  Akun dapat diaktifkan kembali kapan saja melalui tombol{" "}
                  <span className="font-semibold text-zinc-800">Aktifkan</span>.
                </li>
              </ul>
            </div>

            {userActionError && (
              <div className="mt-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{userActionError}</span>
              </div>
            )}

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                disabled={updatingUserId === deactivateTarget.id}
                onClick={() => {
                  setUserActionError(null);
                  setDeactivateTarget(null);
                }}
                className="rounded-lg border border-zinc-300 px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={updatingUserId === deactivateTarget.id}
                onClick={handleConfirmDeactivate}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-60"
              >
                {updatingUserId === deactivateTarget.id
                  ? "Menonaktifkan..."
                  : "Ya, Nonaktifkan"}
              </button>
            </div>
          </div>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-zinc-900">
                Tambah Akun Owner / Administrator
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100"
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

            <form
              onSubmit={handleCreateUser}
              autoComplete="off"
              className="mt-4 space-y-4"
            >
              <div>
                <label className="block text-xs font-medium text-zinc-700">
                  Nama Lengkap *
                </label>
                <input
                  type="text"
                  name="exec_fullname"
                  autoComplete="off"
                  required
                  value={execName}
                  onChange={(e) => setExecName(e.target.value)}
                  placeholder="Contoh: Budi Santoso"
                  className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700">
                  Email Login &amp; Pengiriman Undangan *
                </label>
                <input
                  type="email"
                  name="exec_email"
                  autoComplete="off"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="owner@perusahaan.com"
                  className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm focus:outline-none ${
                    duplicateExecUser
                      ? "border-red-400 bg-red-50/40 focus:border-red-600"
                      : "border-zinc-300 focus:border-zinc-900"
                  }`}
                />
                {duplicateExecUser ? (
                  <p className="mt-1 text-xs font-medium text-red-600">
                    Email ini sudah terdaftar pada akun {duplicateExecUser.name}. Gunakan email lain.
                  </p>
                ) : (
                  <p className="mt-1 text-[11px] text-zinc-500">
                    Tautan aktivasi &amp; buat kata sandi (berlaku 24 jam) otomatis dikirim ke email ini via Brevo.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700">
                  Role Akses *
                </label>
                <div className="mt-2 space-y-2">
                  {EXECUTIVE_ROLE_OPTIONS.map((role) => {
                    const checked = execRole === role.code;
                    return (
                      <label
                        key={role.code}
                        className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 transition ${
                          checked
                            ? "border-zinc-900 bg-zinc-900 text-white"
                            : "border-zinc-200 text-zinc-700 hover:bg-zinc-50"
                        }`}
                      >
                        <input
                          type="radio"
                          name="exec_role"
                          checked={checked}
                          onChange={() => setExecRole(role.code)}
                          className="mt-0.5 accent-zinc-900"
                        />
                        <div>
                          <div className="text-xs font-semibold">
                            {role.label}
                          </div>
                          <div
                            className={`text-[11px] ${
                              checked ? "text-zinc-300" : "text-zinc-500"
                            }`}
                          >
                            {role.desc}
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
                <p className="mt-2 text-[11px] text-zinc-500">
                  Untuk staf operasional (HR, Finance, Marketing, Manajer, Karyawan), daftarkan lewat menu{" "}
                  <Link href="/karyawan" className="font-semibold underline">
                    Karyawan
                  </Link>{" "}
                  agar otomatis mendapatkan NIK.
                </p>
              </div>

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
                  disabled={saving || Boolean(duplicateExecUser)}
                  className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-60"
                >
                  {saving ? "Mengirim Undangan..." : "Simpan & Kirim Undangan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

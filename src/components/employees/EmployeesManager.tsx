"use client";

import { useState, FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Plus,
  Search,
  Users,
  Pencil,
  Trash2,
  ChevronRight,
  X,
  AlertCircle,
  Upload,
  Copy,
  Check,
} from "lucide-react";
import { daysUntil, formatDateID } from "@/lib/format";
import { ExcelImportModal } from "./ExcelImportModal";
import {
  formatNpwpInput,
  formatOfficePhoneInput,
  onlyDigits,
} from "@/lib/input-format";

export interface EmployeeListItem {
  id: string;
  nik: string;
  fullName: string;
  phone: string | null;
  email: string | null;
  birthDate: string | null;
  birthPlace: string | null;
  address: string | null;
  bankName: string | null;
  ptkpStatus: string;
  hasBpjsKes: boolean;
  hasBpjsTk: boolean;
  baseSalary: string | null;
  allowancePosition: string | null;
  allowanceTransport: string | null;
  allowanceMeal: string | null;
  hireDate: string;
  status: string;
  payrollCheckStatus: string;
  payrollCheckNote?: string | null;
  activePlacement: {
    clientId: string;
    clientCode: string;
    clientName: string;
    location: string;
    position: string;
    startDate: string;
  } | null;
  latestContract: {
    contractNo: string;
    contractType: string;
    endDate: string | null;
  } | null;
}

interface ClientOption {
  id: string;
  code: string;
  name: string;
}

interface EmployeesManagerProps {
  initialEmployees: EmployeeListItem[];
  clients: ClientOption[];
  canEdit: boolean;
  companyEmail?: string;
}

interface EmployeeFormState {
  fullName: string;
  ktpNumber: string;
  npwp: string;
  birthDate: string;
  birthPlace: string;
  address: string;
  phone: string;
  email: string;
  bankName: string;
  bankAccountNo: string;
  ptkpStatus: string;
  bpjsKesNo: string;
  bpjsTkNo: string;
  baseSalary: string;
  allowancePosition: string;
  allowanceTransport: string;
  allowanceMeal: string;
  hireDate: string;
  status: "aktif" | "nonaktif" | "resign";
  createLoginAccount: boolean;
  accountRole: "karyawan" | "hr" | "finance" | "marketing" | "manajer";
  createInitialContract: boolean;
  contractType: "PKWT" | "PKWTT";
  contractEndDate: string;
}

const PTKP_LIST = [
  "TK0",
  "TK1",
  "TK2",
  "TK3",
  "K0",
  "K1",
  "K2",
  "K3",
  "K/I/0",
  "K/I/1",
  "K/I/2",
  "K/I/3",
];

const EMPTY_FORM: EmployeeFormState = {
  fullName: "",
  ktpNumber: "",
  npwp: "",
  birthDate: "",
  birthPlace: "",
  address: "",
  phone: "",
  email: "",
  bankName: "",
  bankAccountNo: "",
  ptkpStatus: "TK0",
  bpjsKesNo: "",
  bpjsTkNo: "",
  baseSalary: "",
  allowancePosition: "",
  allowanceTransport: "",
  allowanceMeal: "",
  hireDate: new Date().toISOString().slice(0, 10),
  status: "aktif",
  createLoginAccount: true,
  accountRole: "karyawan",
  createInitialContract: false,
  contractType: "PKWT",
  contractEndDate: "",
};

type TabKey = "all" | "aktif" | "expiring" | "incomplete" | "nonaktif";

export function EmployeesManager({
  initialEmployees,
  clients,
  canEdit,
  companyEmail = "",
}: EmployeesManagerProps) {
  const router = useRouter();
  const [tab, setTab] = useState<TabKey>("all");
  const [clientFilter, setClientFilter] = useState<string>("all");
  const [bpjsFilter, setBpjsFilter] = useState<"all" | "lengkap" | "belum">("all");
  const [payrollFilter, setPayrollFilter] = useState<
    "all" | "pending" | "revision" | "verified"
  >("all");
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingNik, setEditingNik] = useState<string | null>(null);
  const [form, setForm] = useState<EmployeeFormState>(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [activationBanner, setActivationBanner] = useState<{
    fullName: string;
    email: string;
    role: string;
    url: string;
  } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const normalizedFormEmail = form.email.trim().toLowerCase();
  const normalizedCompanyEmail = companyEmail.trim().toLowerCase();
  const isCompanyOfficialEmail = Boolean(
    normalizedFormEmail &&
      normalizedCompanyEmail &&
      normalizedFormEmail === normalizedCompanyEmail
  );
  const duplicateEmployeeEmail = normalizedFormEmail
    ? initialEmployees.find(
        (e) =>
          e.id !== editingId &&
          e.email &&
          e.email.toLowerCase() === normalizedFormEmail
      )
    : undefined;
  const hasEmailConflict = Boolean(duplicateEmployeeEmail) || isCompanyOfficialEmail;

  const isBpjsComplete = (e: EmployeeListItem) =>
    e.hasBpjsKes && e.hasBpjsTk;

  const isContractExpiring = (e: EmployeeListItem) => {
    const d = daysUntil(e.latestContract?.endDate);
    return d !== null && d >= 0 && d <= 30;
  };

  const activeCount = initialEmployees.filter((e) => e.status === "aktif").length;
  const expiringCount = initialEmployees.filter(isContractExpiring).length;

  const filtered = initialEmployees.filter((e) => {
    if (tab === "aktif" && e.status !== "aktif") return false;
    if (tab === "nonaktif" && e.status === "aktif") return false;
    if (tab === "expiring" && !isContractExpiring(e)) return false;
    if (tab === "incomplete" && isBpjsComplete(e)) return false;

    if (clientFilter !== "all") {
      if (clientFilter === "unplaced" && e.activePlacement) return false;
      if (
        clientFilter !== "unplaced" &&
        e.activePlacement?.clientId !== clientFilter
      ) {
        return false;
      }
    }

    if (bpjsFilter === "lengkap" && !isBpjsComplete(e)) return false;
    if (bpjsFilter === "belum" && isBpjsComplete(e)) return false;
    if (payrollFilter !== "all" && e.payrollCheckStatus !== payrollFilter) {
      return false;
    }

    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      e.nik.toLowerCase().includes(q) ||
      e.fullName.toLowerCase().includes(q) ||
      (e.activePlacement?.clientName || "").toLowerCase().includes(q) ||
      (e.activePlacement?.position || "").toLowerCase().includes(q)
    );
  });

  function openCreate() {
    setEditingId(null);
    setEditingNik(null);
    setForm(EMPTY_FORM);
    setError(null);
    setModalOpen(true);
  }

  function openEdit(emp: EmployeeListItem) {
    setEditingId(emp.id);
    setEditingNik(emp.nik);
    setForm({
      fullName: emp.fullName,
      ktpNumber: "", // kosongkan; hanya diisi jika ingin mengganti KTP terenkripsi
      npwp: "",
      birthDate: emp.birthDate ? emp.birthDate.slice(0, 10) : "",
      birthPlace: emp.birthPlace || "",
      address: emp.address || "",
      phone: emp.phone || "",
      email: emp.email || "",
      bankName: emp.bankName || "",
      bankAccountNo: "",
      ptkpStatus: emp.ptkpStatus,
      bpjsKesNo: "",
      bpjsTkNo: "",
      baseSalary: emp.baseSalary || "",
      allowancePosition: emp.allowancePosition || "",
      allowanceTransport: emp.allowanceTransport || "",
      allowanceMeal: emp.allowanceMeal || "",
      hireDate: emp.hireDate.slice(0, 10),
      status:
        emp.status === "resign"
          ? "resign"
          : emp.status === "nonaktif"
          ? "nonaktif"
          : "aktif",
      createLoginAccount: false,
      accountRole: "karyawan",
      createInitialContract: false,
      contractType: "PKWT",
      contractEndDate: "",
    });
    setError(null);
    setModalOpen(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);

    try {
      const payload: Record<string, unknown> = {
        fullName: form.fullName,
        birthDate: form.birthDate || null,
        birthPlace: form.birthPlace || null,
        address: form.address || null,
        phone: form.phone || null,
        email: form.email || null,
        bankName: form.bankName || null,
        ptkpStatus: form.ptkpStatus,
        hireDate: form.hireDate,
        status: form.status,
      };

      if (!editingId) {
        payload.baseSalary = form.baseSalary.trim() || null;
        payload.allowancePosition = form.allowancePosition.trim() || null;
        payload.allowanceTransport = form.allowanceTransport.trim() || null;
        payload.allowanceMeal = form.allowanceMeal.trim() || null;
        payload.ktpNumber = form.ktpNumber;
        payload.npwp = form.npwp || null;
        payload.bankAccountNo = form.bankAccountNo || null;
        payload.bpjsKesNo = form.bpjsKesNo || null;
        payload.bpjsTkNo = form.bpjsTkNo || null;
        payload.createLoginAccount = form.createLoginAccount;
        payload.accountRole = form.accountRole;
        if (form.createInitialContract) {
          payload.initialContract = {
            contractType: form.contractType,
            startDate: form.hireDate,
            endDate: form.contractType === "PKWTT" ? null : form.contractEndDate,
          };
        }
      } else {
        if (form.ktpNumber.trim()) payload.ktpNumber = form.ktpNumber;
        if (form.npwp.trim()) payload.npwp = form.npwp;
        if (form.bankAccountNo.trim()) payload.bankAccountNo = form.bankAccountNo;
        if (form.bpjsKesNo.trim()) payload.bpjsKesNo = form.bpjsKesNo;
        if (form.bpjsTkNo.trim()) payload.bpjsTkNo = form.bpjsTkNo;
      }

      const url = editingId ? `/api/employees/${editingId}` : "/api/employees";
      const method = editingId ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal menyimpan data karyawan.");
        setSaving(false);
        return;
      }

      setModalOpen(false);
      setSaving(false);
      if (data.data?.activationUrl) {
        setActivationBanner({
          fullName: data.data.fullName,
          email: data.data.email,
          role: data.data.accountRole,
          url: data.data.activationUrl,
        });
        setCopiedLink(false);
      }
      router.refresh();
    } catch {
      setError("Tidak dapat terhubung ke server.");
      setSaving(false);
    }
  }

  async function handleDelete(emp: EmployeeListItem) {
    if (
      !window.confirm(
        `Nonaktifkan dan hapus karyawan "${emp.fullName}" (NIK ${emp.nik})?`
      )
    ) {
      return;
    }
    setDeletingId(emp.id);
    try {
      const res = await fetch(`/api/employees/${emp.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        window.alert(data.error || "Gagal menghapus karyawan.");
      } else {
        router.refresh();
      }
    } finally {
      setDeletingId(null);
    }
  }

  const tabs: { key: TabKey; label: string }[] = [
    { key: "all", label: "Semua" },
    { key: "aktif", label: "Aktif" },
    { key: "expiring", label: "Kontrak akan berakhir" },
    { key: "incomplete", label: "Data belum lengkap" },
    { key: "nonaktif", label: "Nonaktif" },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold text-zinc-900">
            Database Karyawan
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            {activeCount} karyawan aktif •{" "}
            {clients.filter((c) => c.code !== "INTERNAL-HO").length} client
            eksternal • {expiringCount} kontrak berakhir dalam 30 hari.
          </p>
        </div>
        {canEdit && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-50"
            >
              <Upload className="h-4 w-4" />
              <span>Impor dari Excel</span>
            </button>
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-2 rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-zinc-800"
            >
              <Plus className="h-4 w-4" />
              <span>Tambah Karyawan</span>
            </button>
          </div>
        )}
      </div>

      {activationBanner && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="min-w-0">
              <div className="font-semibold">
                Akun login otomatis dibuat untuk {activationBanner.fullName} (
                {activationBanner.email} • Role:{" "}
                <span className="uppercase">{activationBanner.role}</span>)
              </div>
              <p className="mt-0.5 text-emerald-800">
                Kirimkan tautan aktivasi ini (berlaku 24 jam) agar karyawan
                membuat kata sandi sendiri:
              </p>
              <div className="mt-1 truncate font-mono text-[11px] text-emerald-900">
                {activationBanner.url}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(activationBanner.url);
                  setCopiedLink(true);
                  setTimeout(() => setCopiedLink(false), 2000);
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800"
              >
                {copiedLink ? (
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
                onClick={() => setActivationBanner(null)}
                className="rounded-md p-1 text-emerald-700 hover:bg-emerald-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="space-y-3 rounded-xl border border-zinc-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-zinc-100 p-1">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                tab === t.key
                  ? "bg-white text-zinc-900 shadow-xs"
                  : "text-zinc-600 hover:text-zinc-900"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={clientFilter}
              onChange={(e) => setClientFilter(e.target.value)}
              className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 focus:border-zinc-900 focus:outline-none"
            >
              <option value="all">Client: Semua</option>
              <option value="unplaced">Belum ditempatkan</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.name}
                </option>
              ))}
            </select>

            <select
              value={bpjsFilter}
              onChange={(e) =>
                setBpjsFilter(e.target.value as "all" | "lengkap" | "belum")
              }
              className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 focus:border-zinc-900 focus:outline-none"
            >
              <option value="all">Status BPJS: Semua</option>
              <option value="lengkap">BPJS Lengkap</option>
              <option value="belum">BPJS Belum Lengkap</option>
            </select>

            <select
              value={payrollFilter}
              onChange={(e) =>
                setPayrollFilter(
                  e.target.value as "all" | "pending" | "revision" | "verified"
                )
              }
              className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 focus:border-zinc-900 focus:outline-none"
            >
              <option value="all">Verifikasi Payroll: Semua</option>
              <option value="pending">Menunggu Cek Finance</option>
              <option value="revision">Perlu Perbaikan HR</option>
              <option value="verified">Siap Payroll</option>
            </select>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama, NIK, client, jabatan..."
              className="w-full rounded-lg border border-zinc-300 bg-white py-1.5 pl-9 pr-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none"
            />
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <Users className="h-10 w-10 text-zinc-300" />
            <p className="mt-3 text-sm font-medium text-zinc-900">
              Belum ada data karyawan yang cocok
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              Klik &ldquo;Tambah Karyawan&rdquo; untuk mulai mengisi database karyawan.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-zinc-200 bg-zinc-50 text-xs font-medium text-zinc-500">
                <tr>
                  <th className="px-4 py-3">NIK</th>
                  <th className="px-4 py-3">Nama</th>
                  <th className="px-4 py-3">Client dan Lokasi</th>
                  <th className="px-4 py-3">Jabatan</th>
                  <th className="px-4 py-3">Kontrak Berakhir</th>
                  <th className="px-4 py-3">BPJS</th>
                  <th className="px-4 py-3">Cek Payroll</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200">
                {filtered.map((emp) => {
                  const bpjsOk = isBpjsComplete(emp);
                  const rem = daysUntil(emp.latestContract?.endDate);
                  return (
                    <tr key={emp.id} className="hover:bg-zinc-50/70">
                      <td className="whitespace-nowrap px-4 py-3.5 font-mono text-xs font-semibold text-zinc-700">
                        {emp.nik}
                      </td>
                      <td className="px-4 py-3.5">
                        <Link
                          href={`/karyawan/${emp.id}`}
                          className="font-medium text-zinc-900 hover:underline"
                        >
                          {emp.fullName}
                        </Link>
                        <div className="text-xs text-zinc-500">
                          PTKP: {emp.ptkpStatus}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        {emp.activePlacement ? (
                          <div>
                            <div className="font-medium text-zinc-900">
                              {emp.activePlacement.clientName}
                            </div>
                            <div className="text-xs text-zinc-500">
                              {emp.activePlacement.location}
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-zinc-400">
                            Belum ditempatkan
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-zinc-700">
                        {emp.activePlacement?.position || "-"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5">
                        {emp.latestContract ? (
                          emp.latestContract.contractType === "PKWTT" ? (
                            <span className="text-xs font-medium text-zinc-700">
                              PKWTT (Tetap)
                            </span>
                          ) : (
                            <div>
                              <div className="text-xs text-zinc-900">
                                {formatDateID(emp.latestContract.endDate)}
                              </div>
                              {rem !== null && rem <= 30 && rem >= 0 && (
                                <span className="text-[11px] font-medium text-amber-700">
                                  {rem} hari lagi
                                </span>
                              )}
                              {rem !== null && rem < 0 && (
                                <span className="text-[11px] font-medium text-red-700">
                                  Berakhir
                                </span>
                              )}
                            </div>
                          )
                        ) : (
                          <span className="text-xs text-zinc-400">-</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5">
                        {bpjsOk ? (
                          <span className="inline-flex rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                            Lengkap
                          </span>
                        ) : (
                          <span className="inline-flex rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">
                            Belum lengkap
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5">
                        {emp.payrollCheckStatus === "verified" ? (
                          <span className="inline-flex rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                            Siap Payroll
                          </span>
                        ) : emp.payrollCheckStatus === "revision" ? (
                          <span
                            title={emp.payrollCheckNote || "Perlu perbaikan HR"}
                            className="inline-flex rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700"
                          >
                            Perlu Perbaikan HR
                          </span>
                        ) : (
                          <span className="inline-flex rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
                            Menunggu Cek Finance
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${
                            emp.status === "aktif"
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-zinc-100 text-zinc-600"
                          }`}
                        >
                          {emp.status}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Link
                            href={`/karyawan/${emp.id}`}
                            className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
                          >
                            <span>Detail</span>
                            <ChevronRight className="h-3.5 w-3.5" />
                          </Link>
                          {canEdit && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEdit(emp)}
                                title="Edit karyawan"
                                className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(emp)}
                                disabled={deletingId === emp.id}
                                title="Hapus karyawan"
                                className="rounded-md p-1.5 text-zinc-500 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-semibold text-zinc-900">
                    {editingId ? "Edit Data Karyawan" : "Tambah Karyawan Baru"}
                  </h2>
                  {editingNik && (
                    <span className="rounded bg-zinc-100 px-2 py-0.5 font-mono text-xs font-semibold text-zinc-700">
                      {editingNik}
                    </span>
                  )}
                </div>
                {!editingId && (
                  <p className="mt-0.5 text-xs text-zinc-500">
                    NIK internal akan dibuat otomatis sesuai format di menu Pengaturan.
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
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

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-700">
                  Nama Lengkap *
                </label>
                <input
                  type="text"
                  required
                  maxLength={160}
                  value={form.fullName}
                  onChange={(e) =>
                    setForm({ ...form, fullName: e.target.value })
                  }
                  placeholder="Siti Rahayu"
                  className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    No. KTP (16 digit) {editingId ? "(isi jika ganti)" : "*"}
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required={!editingId}
                    maxLength={16}
                    value={form.ktpNumber}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        ktpNumber: onlyDigits(e.target.value, 16),
                      })
                    }
                    placeholder={
                      editingId ? "Kosongkan jika tetap" : "3174015203950001"
                    }
                    className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm focus:border-zinc-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    NPWP (15/16 digit) {editingId ? "(isi jika ganti)" : ""}
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={20}
                    value={form.npwp}
                    onChange={(e) =>
                      setForm({ ...form, npwp: formatNpwpInput(e.target.value) })
                    }
                    placeholder={
                      editingId ? "Kosongkan jika tetap" : "01.234.567.8-901.000"
                    }
                    className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm focus:border-zinc-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    Status PTKP *
                  </label>
                  <select
                    value={form.ptkpStatus}
                    onChange={(e) =>
                      setForm({ ...form, ptkpStatus: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                  >
                    {PTKP_LIST.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    Tanggal Masuk *
                  </label>
                  <input
                    type="date"
                    required
                    value={form.hireDate}
                    onChange={(e) =>
                      setForm({ ...form, hireDate: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    Telepon / WA
                  </label>
                  <input
                    type="tel"
                    inputMode="tel"
                    maxLength={20}
                    value={form.phone}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        phone: formatOfficePhoneInput(e.target.value),
                      })
                    }
                    placeholder="081234567890"
                    className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm focus:border-zinc-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    Status Karyawan
                  </label>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        status: e.target.value as
                          | "aktif"
                          | "nonaktif"
                          | "resign",
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                  >
                    <option value="aktif">Aktif</option>
                    <option value="nonaktif">Nonaktif</option>
                    <option value="resign">Resign</option>
                  </select>
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    Email (Opsional)
                  </label>
                  <input
                    type="email"
                    maxLength={160}
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="nama@perusahaan.com"
                    className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm focus:outline-none ${
                      hasEmailConflict
                        ? "border-red-400 bg-red-50/40 focus:border-red-600"
                        : "border-zinc-300 focus:border-zinc-900"
                    }`}
                  />
                  {isCompanyOfficialEmail && (
                    <p className="mt-1 text-xs font-medium text-red-600">
                      Email ini adalah email resmi perusahaan (Profil Perusahaan) dan tidak boleh digunakan untuk data karyawan. Gunakan email pribadi atau email kerja karyawan tersebut.
                    </p>
                  )}
                  {!isCompanyOfficialEmail && duplicateEmployeeEmail && (
                    <p className="mt-1 text-xs font-medium text-red-600">
                      Email ini sudah dipakai oleh {duplicateEmployeeEmail.fullName} ({duplicateEmployeeEmail.nik}). Gunakan email lain.
                    </p>
                  )}
                </div>
                {!editingId && (
                  <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3.5">
                    <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-zinc-800">
                      <input
                        type="checkbox"
                        checked={form.createLoginAccount}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            createLoginAccount: e.target.checked,
                          })
                        }
                        className="rounded border-zinc-300"
                      />
                      <span>
                        Sekalian buatkan akun login &amp; kirim email aktivasi (opsional)
                      </span>
                    </label>
                    {form.createLoginAccount && (
                      <div className="mt-3">
                        <label className="block text-xs font-medium text-zinc-700">
                          Role Akun Login
                        </label>
                        <select
                          value={form.accountRole}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              accountRole: e.target.value as
                                | "karyawan"
                                | "hr"
                                | "finance"
                                | "marketing"
                                | "manajer",
                            })
                          }
                          className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                        >
                          <option value="karyawan">Karyawan (Portal Mandiri)</option>
                          <option value="marketing">Marketing</option>
                          <option value="hr">HRD / Personalia</option>
                          <option value="finance">Finance &amp; Payroll</option>
                          <option value="manajer">Manajer</option>
                        </select>
                        {form.accountRole !== "karyawan" && (
                          <p className="mt-1 text-[11px] text-zinc-500">
                            Staf HRD, Finance, Marketing, dan Manajer otomatis ditempatkan di <strong>Head Office (HO)</strong>.
                          </p>
                        )}
                        {!form.email.trim() && (
                          <p className="mt-1 text-[11px] text-amber-700">
                            Isi kolom Email di atas agar akun login &amp; tautan aktivasi dapat dibuat.
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    Nama Bank
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={form.bankName}
                    onChange={(e) =>
                      setForm({ ...form, bankName: e.target.value })
                    }
                    placeholder="BCA / Mandiri / BRI"
                    className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    No. Rekening (8-20 digit) {editingId ? "(isi jika ganti)" : ""}
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={20}
                    value={form.bankAccountNo}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        bankAccountNo: onlyDigits(e.target.value, 20),
                      })
                    }
                    placeholder={
                      editingId ? "Kosongkan jika tetap" : "1234567890"
                    }
                    className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm focus:border-zinc-900 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    No. BPJS Kesehatan (13 digit) {editingId ? "(isi jika ganti)" : ""}
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={13}
                    value={form.bpjsKesNo}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        bpjsKesNo: onlyDigits(e.target.value, 13),
                      })
                    }
                    placeholder={
                      editingId ? "Kosongkan jika tetap" : "0001234567890"
                    }
                    className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm focus:border-zinc-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    No. BPJS TK (11/16 digit) {editingId ? "(isi jika ganti)" : ""}
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={16}
                    value={form.bpjsTkNo}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        bpjsTkNo: onlyDigits(e.target.value, 16),
                      })
                    }
                    placeholder={
                      editingId ? "Kosongkan jika tetap" : "18012345678"
                    }
                    className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm focus:border-zinc-900 focus:outline-none"
                  />
                </div>
              </div>

              {editingId ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4">
                  <div className="text-xs font-semibold text-amber-900">
                    Perubahan Gaji Pokok &amp; Tunjangan
                  </div>
                  <p className="mt-1 text-xs text-amber-800">
                    Untuk menjaga pemisahan tugas (SoD), perubahan gaji tidak dapat
                    dilakukan langsung di form edit profil. Buka halaman{" "}
                    <Link
                      href={`/karyawan/${editingId}`}
                      className="font-semibold underline"
                    >
                      Detail Karyawan → Ajukan Perubahan Gaji
                    </Link>{" "}
                    agar melalui persetujuan Finance.
                  </p>
                </div>
              ) : (
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4">
                <div className="mb-3">
                  <div className="text-xs font-semibold text-zinc-900">
                    Paket Gaji Karyawan (Opsional)
                  </div>
                  <p className="mt-0.5 text-[11px] text-zinc-500">
                    Isi jika karyawan memiliki nominal gaji/tunjangan sendiri. Kosongkan agar otomatis mengikuti Struktur Gaji default Client saat payroll dihitung.
                  </p>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-zinc-700">
                      Gaji Pokok (Rp / bulan)
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={form.baseSalary}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          baseSalary: onlyDigits(e.target.value, 12),
                        })
                      }
                      placeholder="Contoh: 5500000"
                      className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-sm focus:border-zinc-900 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-700">
                      Tunjangan Jabatan (Rp / bulan)
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={form.allowancePosition}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          allowancePosition: onlyDigits(e.target.value, 12),
                        })
                      }
                      placeholder="Khusus Lead / Koordinator"
                      className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-sm focus:border-zinc-900 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-700">
                      Tunjangan Transport (Rp / bulan)
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={form.allowanceTransport}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          allowanceTransport: onlyDigits(e.target.value, 12),
                        })
                      }
                      placeholder="Contoh: 600000"
                      className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-sm focus:border-zinc-900 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-700">
                      Tunjangan Makan (Rp / bulan)
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={form.allowanceMeal}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          allowanceMeal: onlyDigits(e.target.value, 12),
                        })
                      }
                      placeholder="Contoh: 500000"
                      className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-sm focus:border-zinc-900 focus:outline-none"
                    />
                  </div>
                </div>
              </div>
              )}

              {!editingId && (
                <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4">
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-zinc-800">
                    <input
                      type="checkbox"
                      checked={form.createInitialContract}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          createInitialContract: e.target.checked,
                        })
                      }
                      className="rounded border-zinc-300"
                    />
                    <span>Sekalian buat kontrak kerja awal (nomor kontrak otomatis)</span>
                  </label>

                  {form.createInitialContract && (
                    <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-medium text-zinc-700">
                          Jenis Kontrak *
                        </label>
                        <select
                          value={form.contractType}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              contractType: e.target.value as "PKWT" | "PKWTT",
                            })
                          }
                          className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                        >
                          <option value="PKWT">PKWT (Kontrak Waktu Tertentu)</option>
                          <option value="PKWTT">PKWTT (Karyawan Tetap)</option>
                        </select>
                      </div>
                      {form.contractType === "PKWT" && (
                        <div>
                          <label className="block text-xs font-medium text-zinc-700">
                            Tanggal Berakhir Kontrak *
                          </label>
                          <input
                            type="date"
                            required={form.createInitialContract}
                            value={form.contractEndDate}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                contractEndDate: e.target.value,
                              })
                            }
                            className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                          />
                        </div>
                      )}
                      <p className="text-[11px] text-zinc-500 sm:col-span-2">
                        Tanggal mulai kontrak otomatis mengikuti Tanggal Masuk karyawan.
                      </p>
                    </div>
                  )}
                </div>
              )}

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
                  disabled={saving || hasEmailConflict}
                  className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-60"
                >
                  {saving
                    ? "Menyimpan..."
                    : editingId
                    ? "Simpan Perubahan"
                    : "Simpan Karyawan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {importOpen && (
        <ExcelImportModal onClose={() => setImportOpen(false)} />
      )}
    </div>
  );
}

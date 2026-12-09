import Link from "next/link";
import { FileText } from "lucide-react";
import { prisma } from "@/lib/db";
import { hasAnyRole, requireSession } from "@/lib/auth";
import { MODULE_ROLES } from "@/lib/rbac";
import { INTERNAL_HO_CLIENT_CODE } from "@/lib/ho-placement";
import { daysUntil, formatDateID, formatManagementFee, formatRupiah } from "@/lib/format";
import { AppShell } from "@/components/AppShell";
import { PageHeader } from "@/components/PageHeader";
import { QuickContractActions } from "@/components/contracts/QuickContractActions";
import { VendorAgreementsSection } from "@/components/contracts/VendorAgreementsSection";

export const dynamic = "force-dynamic";

export default async function ContractsMonitorPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  const activeTab =
    tab === "client" || tab === "vendor" ? tab : "karyawan";

  const session = await requireSession([...MODULE_ROLES.kontrak]);
  const canEdit = hasAnyRole(session, ["admin", "hr", "marketing", "finance"]);
  const canDeleteVendor = hasAnyRole(session, ["admin", "finance"]);

  const [
    employeeContracts,
    clientContracts,
    vendorAgreements,
    activeEmployees,
    activeClients,
  ] = await Promise.all([
    prisma.employmentContract.findMany({
      where: { employee: { deletedAt: null } },
      orderBy: [{ endDate: "asc" }],
      include: {
        employee: { select: { id: true, nik: true, fullName: true } },
      },
      take: 100,
    }),
    prisma.clientContract.findMany({
      where: {
        client: { deletedAt: null, code: { not: INTERNAL_HO_CLIENT_CODE } },
      },
      orderBy: [{ endDate: "asc" }],
      include: {
        client: { select: { id: true, code: true, name: true } },
      },
      take: 100,
    }),
    prisma.vendorAgreement.findMany({
      orderBy: [{ endDate: "asc" }],
      take: 100,
    }),
    prisma.employee.findMany({
      where: { deletedAt: null, status: "aktif" },
      orderBy: { fullName: "asc" },
      select: { id: true, nik: true, fullName: true },
    }),
    prisma.client.findMany({
      where: {
        deletedAt: null,
        status: "aktif",
        code: { not: INTERNAL_HO_CLIENT_CODE },
      },
      orderBy: { name: "asc" },
      select: { id: true, code: true, name: true },
    }),
  ]);

  function renderStatusBadge(endDate: Date | null, isPermanent = false) {
    if (isPermanent || !endDate) {
      return (
        <span className="inline-flex rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-medium text-zinc-700">
          Tetap
        </span>
      );
    }
    const rem = daysUntil(endDate);
    if (rem !== null && rem < 0) {
      return (
        <span className="inline-flex rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-700">
          Berakhir ({Math.abs(rem)} hari lalu)
        </span>
      );
    }
    if (rem !== null && rem <= 30) {
      return (
        <span className="inline-flex rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700">
          {rem} hari lagi
        </span>
      );
    }
    return (
      <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
        Aktif
      </span>
    );
  }

  const tabBreadcrumb =
    activeTab === "client"
      ? "Beranda / Kontrak / Kontrak Client"
      : activeTab === "vendor"
        ? "Beranda / Kontrak / Kontrak Vendor"
        : "Beranda / Kontrak / Kontrak Karyawan";

  return (
    <AppShell session={session} breadcrumb={tabBreadcrumb}>
      <div className="mx-auto max-w-6xl space-y-6">
        <PageHeader className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-semibold text-zinc-900">
              {activeTab === "client"
                ? "Kontrak Kerja Sama Client"
                : activeTab === "vendor"
                  ? "Kontrak & Perjanjian Vendor"
                  : "Kontrak Kerja Karyawan"}
            </h1>
            <p className="mt-1 text-sm text-zinc-500">
              {activeTab === "client"
                ? "Daftar kontrak kerja sama client diurutkan dari tanggal berakhir terdekat."
                : activeTab === "vendor"
                  ? "Daftar perjanjian vendor dan mitra pendukung perusahaan."
                  : "Daftar kontrak kerja karyawan (PKWT/PKWTT) diurutkan dari tanggal berakhir terdekat."}
            </p>
          </div>
          <QuickContractActions
            canEdit={canEdit}
            employees={activeEmployees.map((e) => ({
              id: e.id.toString(),
              code: e.nik,
              name: e.fullName,
            }))}
            clients={activeClients.map((c) => ({
              id: c.id.toString(),
              code: c.code,
              name: c.name,
            }))}
          />
        </PageHeader>

        {/* Kontrak Karyawan */}
        {activeTab === "karyawan" && (
          <div className="overflow-hidden rounded-xl border border-zinc-300 bg-white shadow-2xs">
            <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-zinc-500" />
                <h2 className="text-sm font-semibold text-zinc-900">
                  Kontrak Kerja Karyawan ({employeeContracts.length})
                </h2>
              </div>
            </div>
            {employeeContracts.length === 0 ? (
              <div className="px-6 py-10 text-center text-xs text-zinc-500">
                Belum ada kontrak kerja karyawan.
              </div>
            ) : (
              <>
                <div className="max-h-[70vh] overflow-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="sticky top-0 z-10 bg-zinc-100 text-[11px] font-semibold uppercase tracking-wide text-zinc-600">
                      <tr>
                        <th className="sticky left-0 z-20 w-10 border-b border-r border-zinc-300 bg-zinc-100 px-2 py-2.5 text-center font-mono text-zinc-400">
                          #
                        </th>
                        <th className="whitespace-nowrap border-b border-r border-zinc-300 px-3 py-2.5">
                          NIK
                        </th>
                        <th className="whitespace-nowrap border-b border-r border-zinc-300 px-3 py-2.5">
                          Karyawan
                        </th>
                        <th className="whitespace-nowrap border-b border-r border-zinc-300 px-3 py-2.5">
                          No. Kontrak
                        </th>
                        <th className="whitespace-nowrap border-b border-r border-zinc-300 px-3 py-2.5">
                          Jenis
                        </th>
                        <th className="whitespace-nowrap border-b border-r border-zinc-300 px-3 py-2.5">
                          Periode
                        </th>
                        <th className="whitespace-nowrap border-b border-zinc-300 px-3 py-2.5">
                          Status
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {employeeContracts.map((ct, idx) => (
                        <tr
                          key={ct.id.toString()}
                          className="group odd:bg-white even:bg-zinc-50/50 hover:bg-sky-50/60"
                        >
                          <td className="sticky left-0 z-10 border-b border-r border-zinc-200 bg-zinc-50 px-2 py-2 text-center font-mono text-[11px] text-zinc-400 select-none group-hover:bg-sky-50">
                            {idx + 1}
                          </td>
                          <td className="whitespace-nowrap border-b border-r border-zinc-200 px-3 py-2 font-mono font-semibold text-zinc-700">
                            {ct.employee.nik}
                          </td>
                          <td className="whitespace-nowrap border-b border-r border-zinc-200 px-3 py-2">
                            <Link
                              href={`/karyawan/${ct.employee.id.toString()}`}
                              className="font-medium text-zinc-900 hover:text-sky-700 hover:underline"
                            >
                              {ct.employee.fullName}
                            </Link>
                          </td>
                          <td className="whitespace-nowrap border-b border-r border-zinc-200 px-3 py-2 font-mono text-zinc-700">
                            {ct.contractNo}
                          </td>
                          <td className="whitespace-nowrap border-b border-r border-zinc-200 px-3 py-2 font-semibold text-zinc-700">
                            {ct.contractType}
                          </td>
                          <td className="whitespace-nowrap border-b border-r border-zinc-200 px-3 py-2 text-zinc-700">
                            {formatDateID(ct.startDate)} —{" "}
                            {ct.contractType === "PKWTT"
                              ? "Tetap"
                              : formatDateID(ct.endDate)}
                          </td>
                          <td className="whitespace-nowrap border-b border-zinc-200 px-3 py-2">
                            {renderStatusBadge(
                              ct.endDate,
                              ct.contractType === "PKWTT"
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="flex items-center justify-between border-t border-zinc-200 bg-zinc-50 px-4 py-2 text-[11px] text-zinc-500">
                  <span>Menampilkan {employeeContracts.length} baris</span>
                  <span>Geser horizontal untuk melihat seluruh kolom</span>
                </div>
              </>
            )}
          </div>
        )}

        {/* Kontrak Client */}
        {activeTab === "client" && (
          <div className="overflow-hidden rounded-xl border border-zinc-300 bg-white shadow-2xs">
            <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-zinc-500" />
                <h2 className="text-sm font-semibold text-zinc-900">
                  Kontrak Kerja Sama Client ({clientContracts.length})
                </h2>
              </div>
            </div>
            {clientContracts.length === 0 ? (
              <div className="px-6 py-10 text-center text-xs text-zinc-500">
                Belum ada kontrak kerja sama client.
              </div>
            ) : (
              <>
                <div className="max-h-[70vh] overflow-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="sticky top-0 z-10 bg-zinc-100 text-[11px] font-semibold uppercase tracking-wide text-zinc-600">
                      <tr>
                        <th className="sticky left-0 z-20 w-10 border-b border-r border-zinc-300 bg-zinc-100 px-2 py-2.5 text-center font-mono text-zinc-400">
                          #
                        </th>
                        <th className="whitespace-nowrap border-b border-r border-zinc-300 px-3 py-2.5">
                          Kode
                        </th>
                        <th className="whitespace-nowrap border-b border-r border-zinc-300 px-3 py-2.5">
                          Client
                        </th>
                        <th className="whitespace-nowrap border-b border-r border-zinc-300 px-3 py-2.5">
                          No. Kontrak
                        </th>
                        <th className="whitespace-nowrap border-b border-r border-zinc-300 px-3 py-2.5">
                          Jenis
                        </th>
                        <th className="whitespace-nowrap border-b border-r border-zinc-300 px-3 py-2.5 text-right">
                          Nilai Kontrak
                        </th>
                        <th className="whitespace-nowrap border-b border-r border-zinc-300 px-3 py-2.5 text-right">
                          Kuota
                        </th>
                        <th className="whitespace-nowrap border-b border-r border-zinc-300 px-3 py-2.5">
                          Skema Penagihan
                        </th>
                        <th className="whitespace-nowrap border-b border-r border-zinc-300 px-3 py-2.5">
                          Periode
                        </th>
                        <th className="whitespace-nowrap border-b border-zinc-300 px-3 py-2.5">
                          Status
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {clientContracts.map((ct, idx) => (
                        <tr
                          key={ct.id.toString()}
                          className="group odd:bg-white even:bg-zinc-50/50 hover:bg-sky-50/60"
                        >
                          <td className="sticky left-0 z-10 border-b border-r border-zinc-200 bg-zinc-50 px-2 py-2 text-center font-mono text-[11px] text-zinc-400 select-none group-hover:bg-sky-50">
                            {idx + 1}
                          </td>
                          <td className="whitespace-nowrap border-b border-r border-zinc-200 px-3 py-2 font-mono font-semibold text-zinc-700">
                            {ct.client.code}
                          </td>
                          <td className="whitespace-nowrap border-b border-r border-zinc-200 px-3 py-2">
                            <Link
                              href={`/clients/${ct.client.id.toString()}`}
                              className="font-medium text-zinc-900 hover:text-sky-700 hover:underline"
                            >
                              {ct.client.name}
                            </Link>
                          </td>
                          <td className="whitespace-nowrap border-b border-r border-zinc-200 px-3 py-2 font-mono text-zinc-800">
                            {ct.contractNo}
                          </td>
                          <td className="whitespace-nowrap border-b border-r border-zinc-200 px-3 py-2 text-zinc-600">
                            {ct.docType.replaceAll("_", " ")}
                          </td>
                          <td className="whitespace-nowrap border-b border-r border-zinc-200 px-3 py-2 text-right font-mono font-medium text-zinc-900">
                            {ct.contractValue ? formatRupiah(ct.contractValue) : "-"}
                          </td>
                          <td className="whitespace-nowrap border-b border-r border-zinc-200 px-3 py-2 text-right text-zinc-600">
                            {ct.headcountQuota ? `${ct.headcountQuota} personil` : "-"}
                          </td>
                          <td className="whitespace-nowrap border-b border-r border-zinc-200 px-3 py-2 font-medium text-zinc-900">
                            {formatManagementFee(ct.feeType, ct.feeValue)}
                          </td>
                          <td className="whitespace-nowrap border-b border-r border-zinc-200 px-3 py-2 text-zinc-700">
                            {formatDateID(ct.startDate)} —{" "}
                            {formatDateID(ct.endDate)}
                          </td>
                          <td className="whitespace-nowrap border-b border-zinc-200 px-3 py-2">
                            {renderStatusBadge(ct.endDate)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="flex items-center justify-between border-t border-zinc-200 bg-zinc-50 px-4 py-2 text-[11px] text-zinc-500">
                  <span>Menampilkan {clientContracts.length} baris</span>
                  <span>Geser horizontal untuk melihat seluruh kolom</span>
                </div>
              </>
            )}
          </div>
        )}

        {/* Perjanjian Vendor & Pendukung */}
        {activeTab === "vendor" && (
          <VendorAgreementsSection
            agreements={vendorAgreements.map((v) => ({
              id: v.id.toString(),
              agreementNo: v.agreementNo,
              category: v.category,
              vendorName: v.vendorName,
              title: v.title,
              startDate: v.startDate.toISOString(),
              endDate: v.endDate ? v.endDate.toISOString() : null,
              contractValue: v.contractValue !== null ? v.contractValue.toString() : null,
              status: v.status,
              notes: v.notes,
            }))}
            canEdit={canEdit}
            canDelete={canDeleteVendor}
          />
        )}
      </div>
    </AppShell>
  );
}

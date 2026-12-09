import Link from "next/link";
import { FileText } from "lucide-react";
import { prisma } from "@/lib/db";
import { hasAnyRole, requireSession } from "@/lib/auth";
import { MODULE_ROLES } from "@/lib/rbac";
import { INTERNAL_HO_CLIENT_CODE } from "@/lib/ho-placement";
import { daysUntil, formatDateID, formatManagementFee, formatRupiah } from "@/lib/format";
import { AppShell } from "@/components/AppShell";
import { QuickContractActions } from "@/components/contracts/QuickContractActions";
import { VendorAgreementsSection } from "@/components/contracts/VendorAgreementsSection";

export const dynamic = "force-dynamic";

export default async function ContractsMonitorPage() {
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

  return (
    <AppShell session={session} breadcrumb="Beranda / Kontrak">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-semibold text-zinc-900">
              Monitor Kontrak
            </h1>
            <p className="mt-1 text-sm text-zinc-500">
              Daftar kontrak kerja karyawan (PKWT/PKWTT) dan kontrak kerja sama
              client diurutkan dari tanggal berakhir terdekat.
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
        </div>

        {/* Kontrak Karyawan */}
        <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
          <div className="flex items-center justify-between border-b border-zinc-200 px-6 py-4">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-zinc-500" />
              <h2 className="text-base font-semibold text-zinc-900">
                Kontrak Kerja Karyawan ({employeeContracts.length})
              </h2>
            </div>
          </div>
          {employeeContracts.length === 0 ? (
            <div className="px-6 py-10 text-center text-xs text-zinc-500">
              Belum ada kontrak kerja karyawan.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-zinc-200 bg-zinc-50 text-xs font-medium text-zinc-500">
                  <tr>
                    <th className="px-6 py-3">Karyawan</th>
                    <th className="px-4 py-3">No. Kontrak</th>
                    <th className="px-4 py-3">Jenis</th>
                    <th className="px-4 py-3">Periode</th>
                    <th className="px-6 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200">
                  {employeeContracts.map((ct) => (
                    <tr key={ct.id.toString()} className="hover:bg-zinc-50/70">
                      <td className="px-6 py-3.5">
                        <Link
                          href={`/karyawan/${ct.employee.id.toString()}`}
                          className="font-medium text-zinc-900 hover:underline"
                        >
                          {ct.employee.fullName}
                        </Link>
                        <div className="font-mono text-xs text-zinc-500">
                          {ct.employee.nik}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-zinc-700">
                        {ct.contractNo}
                      </td>
                      <td className="px-4 py-3.5 text-xs font-semibold text-zinc-700">
                        {ct.contractType}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-xs text-zinc-700">
                        {formatDateID(ct.startDate)} —{" "}
                        {ct.contractType === "PKWTT"
                          ? "Tetap"
                          : formatDateID(ct.endDate)}
                      </td>
                      <td className="whitespace-nowrap px-6 py-3.5">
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
          )}
        </div>

        {/* Kontrak Client */}
        <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
          <div className="flex items-center justify-between border-b border-zinc-200 px-6 py-4">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-zinc-500" />
              <h2 className="text-base font-semibold text-zinc-900">
                Kontrak Kerja Sama Client ({clientContracts.length})
              </h2>
            </div>
          </div>
          {clientContracts.length === 0 ? (
            <div className="px-6 py-10 text-center text-xs text-zinc-500">
              Belum ada kontrak kerja sama client.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-zinc-200 bg-zinc-50 text-xs font-medium text-zinc-500">
                  <tr>
                    <th className="px-6 py-3">Client</th>
                    <th className="px-4 py-3">No. Kontrak &amp; Jenis</th>
                    <th className="px-4 py-3 text-right">Nilai &amp; Kuota</th>
                    <th className="px-4 py-3">Skema Penagihan</th>
                    <th className="px-4 py-3">Periode</th>
                    <th className="px-6 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200">
                  {clientContracts.map((ct) => (
                    <tr key={ct.id.toString()} className="hover:bg-zinc-50/70">
                      <td className="px-6 py-3.5">
                        <Link
                          href={`/clients/${ct.client.id.toString()}`}
                          className="font-medium text-zinc-900 hover:underline"
                        >
                          {ct.client.name}
                        </Link>
                        <div className="font-mono text-xs text-zinc-500">
                          {ct.client.code}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-mono text-xs text-zinc-800">
                          {ct.contractNo}
                        </div>
                        <div className="text-[11px] text-zinc-500">
                          {ct.docType.replaceAll("_", " ")}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right">
                        <div className="font-mono text-xs font-medium text-zinc-900">
                          {ct.contractValue ? formatRupiah(ct.contractValue) : "-"}
                        </div>
                        <div className="text-[11px] text-zinc-500">
                          {ct.headcountQuota ? `${ct.headcountQuota} personil` : "-"}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-xs font-medium text-zinc-900">
                        {formatManagementFee(ct.feeType, ct.feeValue)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-xs text-zinc-700">
                        {formatDateID(ct.startDate)} —{" "}
                        {formatDateID(ct.endDate)}
                      </td>
                      <td className="whitespace-nowrap px-6 py-3.5">
                        {renderStatusBadge(ct.endDate)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Perjanjian Vendor & Pendukung */}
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
      </div>
    </AppShell>
  );
}

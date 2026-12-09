import Link from "next/link";
import { MapPin } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/auth";
import { MODULE_ROLES } from "@/lib/rbac";
import { INTERNAL_HO_CLIENT_CODE } from "@/lib/ho-placement";
import { formatDateID } from "@/lib/format";
import { AppShell } from "@/components/AppShell";
import { PageHeader } from "@/components/PageHeader";
import {
  SpreadsheetTable,
  SS_THEAD,
  SS_TH_NUM,
  SS_TH,
  SS_TH_LAST,
  SS_TR,
  SS_TD_NUM,
  SS_TD,
  SS_TD_LAST,
} from "@/components/SpreadsheetTable";

export const dynamic = "force-dynamic";

export default async function PlacementsPage() {
  const session = await requireSession([...MODULE_ROLES.penempatan]);

  const placements = await prisma.placement.findMany({
    orderBy: [{ status: "asc" }, { startDate: "desc" }],
    include: {
      employee: { select: { id: true, nik: true, fullName: true } },
      client: { select: { id: true, code: true, name: true } },
      contract: { select: { contractNo: true } },
    },
    take: 200,
  });

  const activeCount = placements.filter((p) => p.status === "aktif").length;

  return (
    <AppShell session={session} breadcrumb="Beranda / Penempatan">
      <div className="mx-auto max-w-6xl space-y-6">
        <PageHeader className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-semibold text-zinc-900">
              Penempatan Karyawan
            </h1>
            <p className="mt-1 text-sm text-zinc-500">
              {activeCount} penempatan aktif dari total {placements.length} riwayat
              penempatan. Untuk menambah penempatan baru, buka detail karyawan.
            </p>
          </div>
          <Link
            href="/karyawan"
            className="inline-flex items-center justify-center rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800"
          >
            Pilih Karyawan
          </Link>
        </PageHeader>

        {placements.length === 0 ? (
          <div className="overflow-hidden rounded-xl border border-zinc-300 bg-white">
            <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
              <MapPin className="h-10 w-10 text-zinc-300" />
              <p className="mt-3 text-sm font-medium text-zinc-900">
                Belum ada data penempatan
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                Buka detail karyawan di menu Karyawan untuk menempatkan ke client.
              </p>
            </div>
          </div>
        ) : (
          <SpreadsheetTable rowCount={placements.length}>
            <thead className={SS_THEAD}>
              <tr>
                <th className={SS_TH_NUM}>#</th>
                <th className={SS_TH}>NIK</th>
                <th className={SS_TH}>Karyawan</th>
                <th className={SS_TH}>Penempatan / Client</th>
                <th className={SS_TH}>No. Kontrak</th>
                <th className={SS_TH}>Lokasi</th>
                <th className={SS_TH}>Jabatan</th>
                <th className={SS_TH}>Periode</th>
                <th className={SS_TH_LAST}>Status</th>
              </tr>
            </thead>
            <tbody>
              {placements.map((p, idx) => (
                <tr key={p.id.toString()} className={SS_TR}>
                  <td className={SS_TD_NUM}>{idx + 1}</td>
                  <td className={`${SS_TD} font-mono font-semibold text-zinc-700`}>
                    {p.employee.nik}
                  </td>
                  <td className={SS_TD}>
                    <Link
                      href={`/karyawan/${p.employee.id.toString()}`}
                      className="font-medium text-zinc-900 hover:text-sky-700 hover:underline"
                    >
                      {p.employee.fullName}
                    </Link>
                  </td>
                  <td className={SS_TD}>
                    {p.client.code === INTERNAL_HO_CLIENT_CODE ? (
                      <span className="inline-flex items-center gap-1.5 font-medium text-zinc-900">
                        <span>{p.client.name}</span>
                        <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-600">
                          Internal HO
                        </span>
                      </span>
                    ) : (
                      <Link
                        href={`/clients/${p.client.id.toString()}`}
                        className="font-medium text-zinc-900 hover:text-sky-700 hover:underline"
                      >
                        {p.client.name}
                      </Link>
                    )}
                  </td>
                  <td className={`${SS_TD} font-mono text-zinc-600`}>
                    {p.client.code === INTERNAL_HO_CLIENT_CODE
                      ? "Internal"
                      : p.contract.contractNo}
                  </td>
                  <td className={`${SS_TD} text-zinc-700`}>{p.location}</td>
                  <td className={`${SS_TD} text-zinc-700`}>{p.position}</td>
                  <td className={`${SS_TD} text-zinc-700`}>
                    {formatDateID(p.startDate)} —{" "}
                    {p.endDate ? formatDateID(p.endDate) : "Sekarang"}
                  </td>
                  <td className={SS_TD_LAST}>
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium capitalize ${
                        p.status === "aktif"
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-zinc-100 text-zinc-600"
                      }`}
                    >
                      {p.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </SpreadsheetTable>
        )}
      </div>
    </AppShell>
  );
}

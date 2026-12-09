import Link from "next/link";
import { MapPin } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/auth";
import { MODULE_ROLES } from "@/lib/rbac";
import { INTERNAL_HO_CLIENT_CODE } from "@/lib/ho-placement";
import { formatDateID } from "@/lib/format";
import { AppShell } from "@/components/AppShell";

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
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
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
        </div>

        <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
          {placements.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
              <MapPin className="h-10 w-10 text-zinc-300" />
              <p className="mt-3 text-sm font-medium text-zinc-900">
                Belum ada data penempatan
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                Buka detail karyawan di menu Karyawan untuk menempatkan ke client.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-zinc-200 bg-zinc-50 text-xs font-medium text-zinc-500">
                  <tr>
                    <th className="px-4 py-3">Karyawan</th>
                    <th className="px-4 py-3">Penempatan / Client</th>
                    <th className="px-4 py-3">Lokasi</th>
                    <th className="px-4 py-3">Jabatan</th>
                    <th className="px-4 py-3">Periode</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200">
                  {placements.map((p) => (
                    <tr key={p.id.toString()} className="hover:bg-zinc-50/70">
                      <td className="px-4 py-3.5">
                        <Link
                          href={`/karyawan/${p.employee.id.toString()}`}
                          className="font-medium text-zinc-900 hover:underline"
                        >
                          {p.employee.fullName}
                        </Link>
                        <div className="font-mono text-xs text-zinc-500">
                          {p.employee.nik}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        {p.client.code === INTERNAL_HO_CLIENT_CODE ? (
                          <div>
                            <div className="flex items-center gap-1.5 font-medium text-zinc-900">
                              <span>{p.client.name}</span>
                              <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-600">
                                Internal HO
                              </span>
                            </div>
                            <div className="text-xs text-zinc-500">
                              Karyawan Internal Perusahaan
                            </div>
                          </div>
                        ) : (
                          <>
                            <Link
                              href={`/clients/${p.client.id.toString()}`}
                              className="font-medium text-zinc-900 hover:underline"
                            >
                              {p.client.name}
                            </Link>
                            <div className="font-mono text-xs text-zinc-500">
                              {p.client.code} • {p.contract.contractNo}
                            </div>
                          </>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-zinc-700">{p.location}</td>
                      <td className="px-4 py-3.5 text-zinc-700">{p.position}</td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-xs text-zinc-700">
                        {formatDateID(p.startDate)} —{" "}
                        {p.endDate ? formatDateID(p.endDate) : "Sekarang"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${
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
              </table>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}

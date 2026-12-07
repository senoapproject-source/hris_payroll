import Link from "next/link";
import { redirect } from "next/navigation";
import { Users, Building2, FileWarning, UserCheck } from "lucide-react";
import { prisma } from "@/lib/db";
import { isEmployeeOnly, requireSession } from "@/lib/auth";
import { INTERNAL_HO_CLIENT_CODE } from "@/lib/ho-placement";
import { AppShell } from "@/components/AppShell";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const session = await requireSession();
  if (isEmployeeOnly(session)) {
    redirect("/portal");
  }

  const today = new Date();
  const in30Days = new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000);

  const [
    activeEmployees,
    activeClients,
    expiringContracts,
    activePlacements,
    incompleteBpjs,
  ] = await Promise.all([
    prisma.employee.count({ where: { status: "aktif", deletedAt: null } }),
    prisma.client.count({
      where: {
        status: "aktif",
        deletedAt: null,
        code: { not: INTERNAL_HO_CLIENT_CODE },
      },
    }),
    prisma.employmentContract.count({
      where: {
        endDate: { gte: today, lte: in30Days },
      },
    }),
    prisma.placement.count({ where: { status: "aktif" } }),
    prisma.employee.count({
      where: {
        status: "aktif",
        deletedAt: null,
        OR: [{ bpjsKesNo: null }, { bpjsTkNo: null }],
      },
    }),
  ]);

  return (
    <AppShell session={session} breadcrumb="Beranda / Ringkasan">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-semibold text-zinc-900">Ringkasan</h1>
            <p className="mt-1 text-sm text-zinc-500">
              Pantau karyawan aktif, client, penempatan, dan kontrak yang segera berakhir.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/clients"
              className="rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-50"
            >
              Kelola Client
            </Link>
            <Link
              href="/karyawan"
              className="rounded-lg bg-zinc-900 px-3.5 py-2 text-sm font-medium text-white transition hover:bg-zinc-800"
            >
              Database Karyawan
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-zinc-200 bg-white p-5">
            <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
              <span>Karyawan aktif</span>
              <Users className="h-4 w-4 text-zinc-400" />
            </div>
            <div className="mt-2 text-3xl font-semibold text-zinc-900">
              {activeEmployees}
            </div>
            <p className="mt-1 text-xs text-zinc-500">
              {incompleteBpjs > 0
                ? `${incompleteBpjs} belum lengkap nomor BPJS`
                : "Data BPJS lengkap"}
            </p>
          </div>

          <div className="rounded-xl border border-zinc-200 bg-white p-5">
            <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
              <span>Client aktif</span>
              <Building2 className="h-4 w-4 text-zinc-400" />
            </div>
            <div className="mt-2 text-3xl font-semibold text-zinc-900">
              {activeClients}
            </div>
            <p className="mt-1 text-xs text-zinc-500">
              Perusahaan pengguna jasa
            </p>
          </div>

          <div className="rounded-xl border border-zinc-200 bg-white p-5">
            <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
              <span>Penempatan aktif</span>
              <UserCheck className="h-4 w-4 text-zinc-400" />
            </div>
            <div className="mt-2 text-3xl font-semibold text-zinc-900">
              {activePlacements}
            </div>
            <p className="mt-1 text-xs text-zinc-500">
              Karyawan ditempatkan di client
            </p>
          </div>

          <div className="rounded-xl border border-zinc-200 bg-white p-5">
            <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
              <span>Kontrak berakhir ≤ 30 hari</span>
              <FileWarning className="h-4 w-4 text-amber-500" />
            </div>
            <div className="mt-2 text-3xl font-semibold text-zinc-900">
              {expiringContracts}
            </div>
            <p className="mt-1 text-xs text-zinc-500">
              Perlu review perpanjangan PKWT
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-6">
          <h2 className="text-sm font-semibold text-zinc-900">
            Status Pembangunan Modul (Fase 1)
          </h2>
          <p className="mt-1 text-sm text-zinc-500">
            Autentikasi, RBAC, Audit Log, dan skema 11 tabel PostgreSQL sudah aktif.
            Langkah berikutnya adalah membangun CRUD Master Client &amp; Kontrak Client,
            Database Karyawan, Penempatan, dan Impor Excel.
          </p>
        </div>
      </div>
    </AppShell>
  );
}

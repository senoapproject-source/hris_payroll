import Link from "next/link";
import { redirect } from "next/navigation";
import {
  Users,
  Building2,
  FileWarning,
  UserCheck,
  CalendarClock,
  Receipt,
  Wallet,
  ArrowRight,
} from "lucide-react";
import { prisma } from "@/lib/db";
import { isEmployeeOnly, requireSession } from "@/lib/auth";
import {
  canSeeDashboardFinance,
  canSeeDashboardPayroll,
  isManagerOnlyScope,
} from "@/lib/rbac";
import { INTERNAL_HO_CLIENT_CODE } from "@/lib/ho-placement";
import { formatRupiah } from "@/lib/format";
import { AppShell } from "@/components/AppShell";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const session = await requireSession();
  if (isEmployeeOnly(session)) {
    redirect("/portal");
  }

  const today = new Date();
  const in30Days = new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000);

  const canSeeFinance = canSeeDashboardFinance(session.roles);
  const canSeePayroll = canSeeDashboardPayroll(session.roles);
  const managerScoped = isManagerOnlyScope(session.roles);
  const subWhere = managerScoped ? { managerId: session.employeeId ?? -1n } : {};

  const [
    activeEmployees,
    activeClients,
    expiringContracts,
    activePlacements,
    incompleteBpjs,
    pendingLeaves,
    pendingOvertimes,
    openPayrollPeriods,
    unpaidInvoices,
  ] = await Promise.all([
    prisma.employee.count({ where: { status: "aktif", deletedAt: null, ...subWhere } }),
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
    prisma.leaveRequest.count({
      where: {
        status: "pending",
        ...(managerScoped ? { employee: subWhere } : {}),
      },
    }),
    prisma.overtimeRecord.count({
      where: {
        status: "pending",
        ...(managerScoped ? { employee: subWhere } : {}),
      },
    }),
    canSeePayroll
      ? prisma.payrollPeriod.count({
          where: { status: { in: ["draft", "calculated", "hr_reviewed", "finance_approved"] } },
        })
      : Promise.resolve(0),
    canSeeFinance
      ? prisma.clientInvoice.findMany({
          where: { status: { in: ["issued", "partial", "overdue"] } },
          select: { totalAmount: true, paidAmount: true },
        })
      : Promise.resolve([]),
  ]);

  const totalOutstandingReceivables = unpaidInvoices.reduce(
    (acc, inv) => acc + (inv.totalAmount - inv.paidAmount),
    BigInt(0)
  );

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
          <div className="flex flex-wrap items-center gap-2">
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
              Karyawan ditempatkan (Client &amp; HO)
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

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Link
            href="/cuti-lembur"
            className="group rounded-xl border border-zinc-200 bg-white p-5 transition hover:border-zinc-300"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-medium text-zinc-500">
                <CalendarClock className="h-4 w-4 text-zinc-400" />
                <span>Pengajuan Menunggu Persetujuan</span>
              </div>
              <ArrowRight className="h-4 w-4 text-zinc-300 transition group-hover:translate-x-0.5 group-hover:text-zinc-600" />
            </div>
            <div className="mt-3 flex items-baseline gap-4">
              <div>
                <div className="text-2xl font-semibold text-zinc-900">
                  {pendingLeaves}
                </div>
                <div className="text-xs text-zinc-500">Cuti / Izin</div>
              </div>
              <div className="h-8 w-px bg-zinc-200" />
              <div>
                <div className="text-2xl font-semibold text-zinc-900">
                  {pendingOvertimes}
                </div>
                <div className="text-xs text-zinc-500">Lembur</div>
              </div>
            </div>
          </Link>

          {canSeePayroll && (
            <Link
              href="/payroll"
              className="group rounded-xl border border-zinc-200 bg-white p-5 transition hover:border-zinc-300"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-medium text-zinc-500">
                  <Wallet className="h-4 w-4 text-zinc-400" />
                  <span>Periode Payroll Berjalan</span>
                </div>
                <ArrowRight className="h-4 w-4 text-zinc-300 transition group-hover:translate-x-0.5 group-hover:text-zinc-600" />
              </div>
              <div className="mt-3 text-2xl font-semibold text-zinc-900">
                {openPayrollPeriods}
              </div>
              <p className="mt-1 text-xs text-zinc-500">
                {openPayrollPeriods > 0
                  ? "Periode belum dikunci (draft / review)"
                  : "Semua periode payroll sudah selesai"}
              </p>
            </Link>
          )}

          {canSeeFinance && (
            <Link
              href="/billing"
              className="group rounded-xl border border-zinc-200 bg-white p-5 transition hover:border-zinc-300"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-medium text-zinc-500">
                  <Receipt className="h-4 w-4 text-zinc-400" />
                  <span>Piutang Client Belum Lunas</span>
                </div>
                <ArrowRight className="h-4 w-4 text-zinc-300 transition group-hover:translate-x-0.5 group-hover:text-zinc-600" />
              </div>
              <div className="mt-3 text-2xl font-semibold text-zinc-900">
                {formatRupiah(totalOutstandingReceivables)}
              </div>
              <p className="mt-1 text-xs text-zinc-500">
                {unpaidInvoices.length > 0
                  ? `Dari ${unpaidInvoices.length} invoice belum lunas`
                  : "Tidak ada tagihan tertunggak"}
              </p>
            </Link>
          )}
        </div>
      </div>
    </AppShell>
  );
}

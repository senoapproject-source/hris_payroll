import Link from "next/link";
import { redirect } from "next/navigation";
import {
  Users,
  Building2,
  FileWarning,
  UserCheck,
  CalendarClock,
  Wallet,
  ArrowRight,
} from "lucide-react";
import { RpIcon } from "@/components/RpIcon";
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
import { PageHeader } from "@/components/PageHeader";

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
      <div className="w-full space-y-5">
        <PageHeader className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h1 className="theme-page-title">Ringkasan</h1>
            <p className="mt-0.5 text-body text-[color:var(--text-secondary)]">
              Pantau karyawan aktif, client, penempatan, dan kontrak yang segera berakhir.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/clients"
              className="inline-flex min-h-[var(--control-min-height)] items-center rounded-[var(--control-radius)] border border-[var(--border-strong)] bg-[var(--surface-raised)] px-3 text-body font-medium text-[color:var(--text-primary)] transition-colors duration-[var(--theme-transition)] hover:bg-[var(--surface-hover)]"
            >
              Kelola Client
            </Link>
            <Link
              href="/karyawan"
              className="inline-flex min-h-[var(--control-min-height)] items-center rounded-[var(--control-radius)] border border-[var(--action-primary)] bg-[var(--action-primary)] px-3 text-body font-medium text-on-action-primary transition-colors duration-[var(--theme-transition)] hover:opacity-90"
            >
              Database Karyawan
            </Link>
          </div>
        </PageHeader>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-[var(--card-radius)] border border-[var(--border-default)] bg-[var(--surface-raised)] p-[var(--card-padding)]">
            <div className="flex items-center justify-between text-[length:0.75rem] font-medium text-[color:var(--text-secondary)]">
              <span>Karyawan aktif</span>
              <Users className="theme-icon text-[color:var(--text-secondary)]" aria-hidden="true" />
            </div>
            <div className="mt-2 text-[length:1.75rem] font-medium tabular-nums text-[color:var(--text-primary)]">
              {activeEmployees}
            </div>
            <p className="mt-1 text-[length:0.75rem] text-[color:var(--text-secondary)]">
              {incompleteBpjs > 0
                ? `${incompleteBpjs} belum lengkap nomor BPJS`
                : "Data BPJS lengkap"}
            </p>
          </div>

          <div className="rounded-[var(--card-radius)] border border-[var(--border-default)] bg-[var(--surface-raised)] p-[var(--card-padding)]">
            <div className="flex items-center justify-between text-[length:0.75rem] font-medium text-[color:var(--text-secondary)]">
              <span>Client aktif</span>
              <Building2 className="theme-icon text-[color:var(--text-secondary)]" aria-hidden="true" />
            </div>
            <div className="mt-2 text-[length:1.75rem] font-medium tabular-nums text-[color:var(--text-primary)]">
              {activeClients}
            </div>
            <p className="mt-1 text-[length:0.75rem] text-[color:var(--text-secondary)]">
              Perusahaan pengguna jasa
            </p>
          </div>

          <div className="rounded-[var(--card-radius)] border border-[var(--border-default)] bg-[var(--surface-raised)] p-[var(--card-padding)]">
            <div className="flex items-center justify-between text-[length:0.75rem] font-medium text-[color:var(--text-secondary)]">
              <span>Penempatan aktif</span>
              <UserCheck className="theme-icon text-[color:var(--text-secondary)]" aria-hidden="true" />
            </div>
            <div className="mt-2 text-[length:1.75rem] font-medium tabular-nums text-[color:var(--text-primary)]">
              {activePlacements}
            </div>
            <p className="mt-1 text-[length:0.75rem] text-[color:var(--text-secondary)]">
              Karyawan ditempatkan (Client &amp; HO)
            </p>
          </div>

          <div className="rounded-[var(--card-radius)] border border-[var(--border-default)] bg-[var(--surface-raised)] p-[var(--card-padding)]">
            <div className="flex items-center justify-between text-[length:0.75rem] font-medium text-[color:var(--text-secondary)]">
              <span>Kontrak berakhir ≤ 30 hari</span>
              <FileWarning className="theme-icon text-[color:var(--text-secondary)]" aria-hidden="true" />
            </div>
            <div className="mt-2 text-[length:1.75rem] font-medium tabular-nums text-[color:var(--text-primary)]">
              {expiringContracts}
            </div>
            <p className="mt-1 text-[length:0.75rem] text-[color:var(--text-secondary)]">
              Perlu review perpanjangan PKWT
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          <Link
            href="/cuti-lembur"
            className="group rounded-[var(--card-radius)] border border-[var(--border-default)] bg-[var(--surface-raised)] p-[var(--card-padding)] transition-colors duration-[var(--theme-transition)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)]"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[length:0.75rem] font-medium text-[color:var(--text-secondary)]">
                <CalendarClock className="theme-icon" aria-hidden="true" />
                <span>Pengajuan Menunggu Persetujuan</span>
              </div>
              <ArrowRight className="h-4 w-4 text-[color:var(--text-secondary)]" aria-hidden="true" />
            </div>
            <div className="mt-3 flex items-baseline gap-4">
              <div>
                <div className="text-[length:1.5rem] font-medium tabular-nums text-[color:var(--text-primary)]">
                  {pendingLeaves}
                </div>
                <div className="text-[length:0.75rem] text-[color:var(--text-secondary)]">
                  Cuti / Izin
                </div>
              </div>
              <div className="h-8 w-px bg-[var(--border-default)]" />
              <div>
                <div className="text-[length:1.5rem] font-medium tabular-nums text-[color:var(--text-primary)]">
                  {pendingOvertimes}
                </div>
                <div className="text-[length:0.75rem] text-[color:var(--text-secondary)]">
                  Lembur
                </div>
              </div>
            </div>
          </Link>

          {canSeePayroll && (
            <Link
              href="/payroll"
              className="group rounded-[var(--card-radius)] border border-[var(--border-default)] bg-[var(--surface-raised)] p-[var(--card-padding)] transition-colors duration-[var(--theme-transition)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)]"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-[length:0.75rem] font-medium text-[color:var(--text-secondary)]">
                  <Wallet className="theme-icon" aria-hidden="true" />
                  <span>Periode Payroll Berjalan</span>
                </div>
                <ArrowRight className="h-4 w-4 text-[color:var(--text-secondary)]" aria-hidden="true" />
              </div>
              <div className="mt-3 text-[length:1.5rem] font-medium tabular-nums text-[color:var(--text-primary)]">
                {openPayrollPeriods}
              </div>
              <p className="mt-1 text-[length:0.75rem] text-[color:var(--text-secondary)]">
                {openPayrollPeriods > 0
                  ? "Periode belum dikunci (draft / review)"
                  : "Semua periode payroll sudah selesai"}
              </p>
            </Link>
          )}

          {canSeeFinance && (
            <Link
              href="/billing"
              className="group rounded-[var(--card-radius)] border border-[var(--border-default)] bg-[var(--surface-raised)] p-[var(--card-padding)] transition-colors duration-[var(--theme-transition)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)]"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-[length:0.75rem] font-medium text-[color:var(--text-secondary)]">
                  <RpIcon className="theme-icon" aria-hidden="true" />
                  <span>Piutang Client Belum Lunas</span>
                </div>
                <ArrowRight className="h-4 w-4 text-[color:var(--text-secondary)]" aria-hidden="true" />
              </div>
              <div className="mt-3 text-[length:1.5rem] font-medium tabular-nums text-[color:var(--text-primary)]">
                {formatRupiah(totalOutstandingReceivables)}
              </div>
              <p className="mt-1 text-[length:0.75rem] text-[color:var(--text-secondary)]">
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

import Link from "next/link";
import { User, MapPin, FileText, Wallet, Calendar, Printer } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/auth";
import { decryptSensitive } from "@/lib/crypto";
import { ensureInternalHoPlacement, isHoRole } from "@/lib/ho-placement";
import { getTodayWibString } from "@/lib/wib";
import { daysUntil, formatDateID, formatRupiah } from "@/lib/format";
import { AppShell } from "@/components/AppShell";
import { PortalLeavesOvertimeManager } from "@/components/portal/PortalLeavesOvertimeManager";
import { PortalProfileEditModal } from "@/components/portal/PortalProfileEditModal";
import { PortalReimbursementManager } from "@/components/portal/PortalReimbursementManager";
import { PortalAttendanceCard } from "@/components/portal/PortalAttendanceCard";
import { PortalLoansSecurityPanel } from "@/components/portal/PortalLoansSecurityPanel";

export const dynamic = "force-dynamic";

export default async function EmployeePortalPage() {
  const session = await requireSession();

  const employee = session.employeeId
    ? await prisma.employee.findFirst({
        where: { id: session.employeeId, deletedAt: null },
        include: {
          placements: {
            orderBy: { startDate: "desc" },
            include: {
              client: { select: { name: true, code: true } },
            },
          },
          employmentContracts: {
            orderBy: { startDate: "desc" },
          },
          leaveRequests: {
            orderBy: { createdAt: "desc" },
            take: 20,
          },
          overtimeRecords: {
            orderBy: { workDate: "desc" },
            take: 20,
          },
          attendanceRecords: {
            orderBy: { workDate: "desc" },
            take: 7,
          },
          leaveBalances: {
            where: { year: new Date().getUTCFullYear() },
            take: 1,
          },
          loans: {
            orderBy: { createdAt: "desc" },
            take: 10,
          },
          reimbursementRequests: {
            orderBy: { createdAt: "desc" },
            take: 20,
            include: {
              paidInPeriod: { select: { year: true, month: true } },
            },
          },
          payrollSlips: {
            where: {
              run: {
                period: { status: "locked" },
              },
            },
            orderBy: [{ run: { period: { year: "desc" } } }, { run: { period: { month: "desc" } } }, { run: { revisionNo: "desc" } }],
            take: 24,
            include: {
              run: {
                include: {
                  period: {
                    include: {
                      client: { select: { name: true } },
                    },
                  },
                },
              },
            },
          },
        },
      })
    : null;

  if (!employee) {
    return (
      <AppShell session={session} breadcrumb="Portal Karyawan">
        <div className="mx-auto max-w-3xl rounded-2xl border border-zinc-200 bg-white p-8 text-center">
          <User className="mx-auto h-10 w-10 text-zinc-300" />
          <h1 className="mt-3 text-lg font-semibold text-zinc-900">
            Akun Belum Tertaut ke Data Karyawan
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            Akun Anda ({session.email}) belum terhubung dengan profil karyawan.
            Hubungi tim HRD jika Anda memerlukan akses portal karyawan.
          </p>
        </div>
      </AppShell>
    );
  }

  // Otomatis tempatkan staf internal (HR, Finance, Marketing, Manajer) di Head Office (HO) jika belum ada penempatan
  let placements = employee.placements;
  if (placements.length === 0) {
    const hoRole = session.roles.find((r) => isHoRole(r));
    if (hoRole) {
      const createdHo = await ensureInternalHoPlacement(prisma, {
        employeeId: employee.id,
        roleCode: hoRole,
        startDate: employee.hireDate,
      });
      if (createdHo) {
        placements = [createdHo];
      }
    }
  }

  const ktpPlain = decryptSensitive(employee.ktpNumber);
  const npwpPlain = employee.npwp ? decryptSensitive(employee.npwp) : "-";
  const bankPlain = employee.bankAccountNo
    ? decryptSensitive(employee.bankAccountNo)
    : "-";
  const bpjsKesPlain = employee.bpjsKesNo
    ? decryptSensitive(employee.bpjsKesNo)
    : "-";
  const bpjsTkPlain = employee.bpjsTkNo
    ? decryptSensitive(employee.bpjsTkNo)
    : "-";

  const todayWibStr = getTodayWibString();
  const serializedAttendance = employee.attendanceRecords.map((a) => ({
    id: a.id.toString(),
    workDate: a.workDate.toISOString(),
    status: a.status,
    checkIn: a.checkIn?.toISOString() ?? null,
    checkOut: a.checkOut?.toISOString() ?? null,
  }));
  const todayAttendance =
    serializedAttendance.find((a) => a.workDate.slice(0, 10) === todayWibStr) ??
    null;

  return (
    <AppShell session={session} breadcrumb="Portal Saya">
      <div className="mx-auto max-w-5xl space-y-6">
        {/* Header Profil */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-center gap-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-zinc-900 text-white">
                <User className="h-5 w-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl font-semibold text-zinc-900">
                    {employee.fullName}
                  </h1>
                  <span className="rounded bg-zinc-100 px-2 py-0.5 font-mono text-xs font-semibold text-zinc-700">
                    {employee.nik}
                  </span>
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium capitalize text-emerald-700">
                    {employee.status}
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-4 text-xs text-zinc-500">
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5" />
                    Masuk {formatDateID(employee.hireDate)}
                  </span>
                  <span>PTKP: {employee.ptkpStatus}</span>
                  <span>{employee.email}</span>
                </div>
              </div>
            </div>
            <PortalProfileEditModal
              missing={{
                npwp: !employee.npwp,
                bankName: !employee.bankName,
                bankAccountNo: !employee.bankAccountNo,
                bpjsKesNo: !employee.bpjsKesNo,
                bpjsTkNo: !employee.bpjsTkNo,
                phone: !employee.phone,
                birthPlace: !employee.birthPlace,
                birthDate: !employee.birthDate,
                address: !employee.address,
              }}
            />
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 border-t border-zinc-100 pt-5 sm:grid-cols-5">
            <div className="rounded-lg bg-zinc-50 p-3">
              <div className="text-[11px] text-zinc-500">No. KTP</div>
              <div className="mt-0.5 break-all font-mono text-xs font-semibold text-zinc-900">
                {ktpPlain}
              </div>
            </div>
            <div className="rounded-lg bg-zinc-50 p-3">
              <div className="text-[11px] text-zinc-500">NPWP</div>
              <div className="mt-0.5 break-all font-mono text-xs font-semibold text-zinc-900">
                {npwpPlain}
              </div>
            </div>
            <div className="rounded-lg bg-zinc-50 p-3">
              <div className="text-[11px] text-zinc-500">
                Rekening ({employee.bankName || "-"})
              </div>
              <div className="mt-0.5 break-all font-mono text-xs font-semibold text-zinc-900">
                {bankPlain}
              </div>
            </div>
            <div className="rounded-lg bg-zinc-50 p-3">
              <div className="text-[11px] text-zinc-500">BPJS Kesehatan</div>
              <div className="mt-0.5 break-all font-mono text-xs font-semibold text-zinc-900">
                {bpjsKesPlain}
              </div>
            </div>
            <div className="rounded-lg bg-zinc-50 p-3">
              <div className="text-[11px] text-zinc-500">BPJS TK</div>
              <div className="mt-0.5 break-all font-mono text-xs font-semibold text-zinc-900">
                {bpjsTkPlain}
              </div>
            </div>
          </div>
        </div>

        {/* Absensi Harian Mandiri */}
        <PortalAttendanceCard
          todayDateStr={todayWibStr}
          todayRecord={todayAttendance}
          recentRecords={serializedAttendance}
        />

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Penempatan Saya */}
          <div className="rounded-xl border border-zinc-200 bg-white">
            <div className="flex items-center gap-2 border-b border-zinc-200 px-5 py-4">
              <MapPin className="h-4 w-4 text-zinc-500" />
              <h2 className="text-sm font-semibold text-zinc-900">
                Penempatan Saya
              </h2>
            </div>
            {placements.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-zinc-500">
                Belum ada riwayat penempatan.
              </div>
            ) : (
              <div className="divide-y divide-zinc-200">
                {placements.map((p) => (
                  <div key={p.id.toString()} className="px-5 py-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-sm font-medium text-zinc-900">
                        {p.client.name}
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium capitalize ${
                          p.status === "aktif"
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-zinc-100 text-zinc-600"
                        }`}
                      >
                        {p.status}
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs text-zinc-600">
                      {p.position} • {p.location}
                    </div>
                    <div className="mt-1 text-[11px] text-zinc-500">
                      {formatDateID(p.startDate)} —{" "}
                      {p.endDate ? formatDateID(p.endDate) : "Sekarang"}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Kontrak Kerja Saya */}
          <div className="rounded-xl border border-zinc-200 bg-white">
            <div className="flex items-center gap-2 border-b border-zinc-200 px-5 py-4">
              <FileText className="h-4 w-4 text-zinc-500" />
              <h2 className="text-sm font-semibold text-zinc-900">
                Kontrak Kerja Saya
              </h2>
            </div>
            {employee.employmentContracts.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-zinc-500">
                Belum ada kontrak kerja yang tercatat.
              </div>
            ) : (
              <div className="divide-y divide-zinc-200">
                {employee.employmentContracts.map((ct) => {
                  const rem = daysUntil(ct.endDate);
                  return (
                    <div
                      key={ct.id.toString()}
                      className="flex items-center justify-between px-5 py-3.5"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-zinc-900">
                            {ct.contractNo}
                          </span>
                          <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-700">
                            {ct.contractType}
                          </span>
                        </div>
                        <div className="mt-0.5 text-xs text-zinc-500">
                          {formatDateID(ct.startDate)} —{" "}
                          {ct.contractType === "PKWTT"
                            ? "Tetap"
                            : formatDateID(ct.endDate)}
                        </div>
                      </div>
                      {ct.contractType === "PKWT" && rem !== null && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                            rem < 0
                              ? "bg-red-50 text-red-700"
                              : rem <= 30
                              ? "bg-amber-50 text-amber-700"
                              : "bg-emerald-50 text-emerald-700"
                          }`}
                        >
                          {rem < 0 ? "Berakhir" : `${rem} hari lagi`}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Cuti & Lembur Saya */}
        <PortalLeavesOvertimeManager
          remainingAnnualLeave={
            employee.leaveBalances[0]
              ? Math.max(
                  0,
                  employee.leaveBalances[0].quotaDays +
                    employee.leaveBalances[0].carriedOverDays -
                    employee.leaveBalances[0].usedDays
                )
              : 12
          }
          leaves={employee.leaveRequests.map((l) => ({
            id: l.id.toString(),
            leaveType: l.leaveType,
            startDate: l.startDate.toISOString(),
            endDate: l.endDate.toISOString(),
            totalDays: l.totalDays,
            reason: l.reason,
            status: l.status,
            decisionNote: l.decisionNote,
          }))}
          overtimes={employee.overtimeRecords.map((o) => ({
            id: o.id.toString(),
            workDate: o.workDate.toISOString(),
            dayType: o.dayType,
            hours: o.hours.toString(),
            reason: o.reason,
            status: o.status,
          }))}
        />

        {/* Kasbon, 1721-A1 & Keamanan 2FA */}
        <PortalLoansSecurityPanel
          employeeId={employee.id.toString()}
          currentYear={new Date().getUTCFullYear()}
          hasTotp={Boolean(session.hasTotp)}
          loans={employee.loans.map((ln) => ({
            id: ln.id.toString(),
            principal: ln.principal.toString(),
            monthlyInstallment: ln.monthlyInstallment.toString(),
            remaining: ln.remaining.toString(),
            startPeriod: ln.startPeriod.toISOString(),
            status: ln.status,
            approvalStatus: ln.approvalStatus,
            note: ln.note,
          }))}
        />

        {/* Reimbursement Saya */}
        <PortalReimbursementManager
          items={employee.reimbursementRequests.map((r) => ({
            id: r.id.toString(),
            expenseDate: r.expenseDate.toISOString(),
            category: r.category,
            title: r.title,
            description: r.description,
            amount: r.amount.toString(),
            hasReceipt: Boolean(r.receiptDataUrl),
            status: r.status,
            rejectionReason: r.rejectionReason,
            paidInPeriod: r.paidInPeriod
              ? { year: r.paidInPeriod.year, month: r.paidInPeriod.month }
              : null,
          }))}
        />

        {/* Slip Gaji Saya */}
        <div className="rounded-xl border border-zinc-200 bg-white">
          <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4">
            <div className="flex items-center gap-2">
              <Wallet className="h-4 w-4 text-zinc-500" />
              <h2 className="text-sm font-semibold text-zinc-900">
                Slip Gaji Saya
              </h2>
            </div>
            <span className="text-[11px] text-zinc-500">
              Menampilkan slip dari periode payroll yang sudah final
            </span>
          </div>
          {(() => {
            // Ambil hanya revisi terbaru untuk setiap periode yang terkunci
            const seenPeriods = new Set<string>();
            const latestSlips = employee.payrollSlips.filter((s) => {
              const pKey = s.run.period.id.toString();
              if (seenPeriods.has(pKey)) return false;
              seenPeriods.add(pKey);
              return true;
            });
            const months = [
              "",
              "Januari",
              "Februari",
              "Maret",
              "April",
              "Mei",
              "Juni",
              "Juli",
              "Agustus",
              "September",
              "Oktober",
              "November",
              "Desember",
            ];
            if (latestSlips.length === 0) {
              return (
                <div className="px-5 py-8 text-center text-xs text-zinc-500">
                  Belum ada slip gaji yang diterbitkan. Slip gaji akan muncul
                  otomatis setelah periode payroll dikunci oleh Finance.
                </div>
              );
            }
            return (
              <div className="divide-y divide-zinc-100">
                {latestSlips.map((s) => (
                  <div
                    key={s.id.toString()}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
                  >
                    <div>
                      <div className="text-sm font-semibold text-zinc-900">
                        {months[s.run.period.month]} {s.run.period.year}
                      </div>
                      <div className="text-xs text-zinc-500">
                        {s.run.period.client.name} • Tanggal Gaji{" "}
                        {formatDateID(s.run.period.payDate)}
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="text-right">
                        <div className="text-[11px] text-zinc-500">
                          Take Home Pay
                        </div>
                        <div className="font-mono text-sm font-semibold text-zinc-900">
                          {formatRupiah(s.takeHomePay)}
                        </div>
                      </div>
                      <Link
                        href={`/payroll/slips/${s.id.toString()}`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        Slip / PDF
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            );
          })()}
        </div>
      </div>
    </AppShell>
  );
}

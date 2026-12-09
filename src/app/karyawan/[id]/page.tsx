import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  ArrowLeft,
  User,
  Phone,
  Mail,
  Calendar,
  AlertTriangle,
  ClipboardCheck,
} from "lucide-react";
import { prisma } from "@/lib/db";
import { hasAnyRole, requireSession } from "@/lib/auth";
import { canSeeSalaryAmounts, isManagerOnlyScope } from "@/lib/rbac";
import { decryptSensitive, maskSensitive } from "@/lib/crypto";
import { formatDateID } from "@/lib/format";
import { AppShell } from "@/components/AppShell";
import { PageHeader } from "@/components/PageHeader";
import {
  EmployeeDetailManager,
  type ClientWithContracts,
} from "@/components/employees/EmployeeDetailManager";
import { EmployeeLifecyclePanel } from "@/components/employees/EmployeeLifecyclePanel";

export const dynamic = "force-dynamic";

export default async function EmployeeDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireSession(["admin", "owner", "hr", "finance", "manajer"]);
  const canEdit = hasAnyRole(session, ["admin", "hr"]);
  const canApproveComp = hasAnyRole(session, ["admin", "finance", "owner"]);
  const canRevealPayroll = hasAnyRole(session, ["admin", "hr", "finance", "owner"]);
  const managerScoped = isManagerOnlyScope(session.roles);
  const showSalary = canSeeSalaryAmounts(session.roles);

  const { id: rawId } = await params;
  let employeeId: bigint;
  try {
    employeeId = BigInt(rawId);
  } catch {
    notFound();
  }

  const [emp, rawClients, managerCandidates] = await Promise.all([
    prisma.employee.findFirst({
      where: { id: employeeId, deletedAt: null },
      include: {
        placements: {
          orderBy: { startDate: "desc" },
          include: {
            client: { select: { code: true, name: true } },
            contract: { select: { contractNo: true } },
          },
        },
        employmentContracts: { orderBy: { startDate: "desc" } },
        positionHistory: { orderBy: { effectiveDate: "desc" } },
        compensations: {
          orderBy: [{ effectiveFrom: "desc" }, { id: "desc" }],
          include: {
            creator: { select: { name: true } },
            approver: { select: { name: true } },
          },
        },
        documents: { orderBy: { createdAt: "desc" } },
        payrollChecker: { select: { name: true } },
      },
    }),
    prisma.client.findMany({
      where: { deletedAt: null, status: "aktif", contracts: { some: {} } },
      orderBy: { name: "asc" },
      include: {
        contracts: {
          orderBy: { endDate: "desc" },
          select: { id: true, contractNo: true, endDate: true },
        },
      },
    }),
    prisma.employee.findMany({
      where: { deletedAt: null, status: "aktif", id: { not: employeeId } },
      orderBy: { fullName: "asc" },
      select: { id: true, nik: true, fullName: true },
    }),
  ]);

  if (!emp) {
    notFound();
  }

  if (
    managerScoped &&
    (emp.managerId === null || emp.managerId !== session.employeeId)
  ) {
    redirect("/karyawan");
  }

  const ktpPlain = decryptSensitive(emp.ktpNumber);
  const npwpPlain = emp.npwp ? decryptSensitive(emp.npwp) : null;
  const bankPlain = emp.bankAccountNo ? decryptSensitive(emp.bankAccountNo) : null;
  const bpjsKesPlain = emp.bpjsKesNo ? decryptSensitive(emp.bpjsKesNo) : null;
  const bpjsTkPlain = emp.bpjsTkNo ? decryptSensitive(emp.bpjsTkNo) : null;

  const clients: ClientWithContracts[] = rawClients.map((c) => ({
    id: c.id.toString(),
    code: c.code,
    name: c.name,
    contracts: c.contracts.map((ct) => ({
      id: ct.id.toString(),
      contractNo: ct.contractNo,
      endDate: ct.endDate.toISOString(),
    })),
  }));

  return (
    <AppShell
      session={session}
      breadcrumb={`Beranda / Karyawan / ${emp.fullName}`}
    >
      <div className="mx-auto max-w-6xl space-y-6">
        <PageHeader>
          <Link
            href="/karyawan"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Kembali ke Database Karyawan</span>
          </Link>

          <div className="mt-3 flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
            <div className="flex items-start gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-white">
                <User className="h-5 w-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-2xl font-semibold text-zinc-900">
                    {emp.fullName}
                  </h1>
                  <span className="rounded bg-zinc-100 px-2 py-0.5 font-mono text-xs font-semibold text-zinc-700">
                    {emp.nik}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${
                      emp.status === "aktif"
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-zinc-100 text-zinc-600"
                    }`}
                  >
                    {emp.status}
                  </span>
                  {emp.payrollCheckStatus === "verified" ? (
                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
                      Siap Payroll
                    </span>
                  ) : emp.payrollCheckStatus === "revision" ? (
                    <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-medium text-red-700">
                      Perlu Perbaikan HR
                    </span>
                  ) : (
                    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                      Menunggu Cek Finance
                    </span>
                  )}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-4 text-xs text-zinc-500">
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5" />
                    Masuk {formatDateID(emp.hireDate)}
                  </span>
                  <span>PTKP: {emp.ptkpStatus}</span>
                  <span>
                    BPJS: {bpjsKesPlain && bpjsTkPlain ? "Lengkap" : "Belum lengkap"}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-3 text-xs text-zinc-600">
              {emp.phone && (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5">
                  <Phone className="h-3.5 w-3.5 text-zinc-400" />
                  {emp.phone}
                </span>
              )}
              {emp.email && (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5">
                  <Mail className="h-3.5 w-3.5 text-zinc-400" />
                  {emp.email}
                </span>
              )}
              {canApproveComp && emp.payrollCheckStatus !== "verified" && (
                <Link
                  href="/karyawan/verifikasi-payroll"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                >
                  <ClipboardCheck className="h-3.5 w-3.5" />
                  Verifikasi Payroll
                </Link>
              )}
            </div>
          </div>
        </PageHeader>

        {/* Fase 13.5: Banner catatan perbaikan dari Finance */}
        {emp.payrollCheckStatus === "revision" && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
              <div className="space-y-1">
                <div className="font-semibold">
                  Perlu Perbaikan HR (Catatan dari Finance
                  {emp.payrollChecker?.name ? ` — ${emp.payrollChecker.name}` : ""})
                </div>
                <p className="text-xs text-red-800">
                  {emp.payrollCheckNote ||
                    "Finance meminta perbaikan data payroll karyawan ini."}
                </p>
                <p className="text-[11px] text-red-700">
                  Perbaiki data terkait (rekening bank, PTKP, NPWP, atau BPJS) melalui
                  menu Edit Karyawan lalu klik <b>Simpan</b>. Status akan otomatis
                  kembali ke antrean Finance.
                </p>
              </div>
            </div>
          </div>
        )}

        {emp.payrollCheckStatus === "verified" && emp.payrollCheckedAt && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-2.5 text-xs text-emerald-800">
            Data payroll terverifikasi (<b>Siap Payroll</b>)
            {emp.payrollChecker?.name ? ` oleh ${emp.payrollChecker.name}` : ""} pada{" "}
            {formatDateID(emp.payrollCheckedAt)}.
          </div>
        )}

        <EmployeeDetailManager
          employeeId={emp.id.toString()}
          sensitive={{
            ktpMasked: maskSensitive(ktpPlain, 4),
            ktpPlain: canEdit ? ktpPlain : null,
            npwpMasked: npwpPlain ? maskSensitive(npwpPlain, 4) : null,
            npwpPlain: canRevealPayroll ? npwpPlain : null,
            bankName: emp.bankName,
            bankAccountMasked: bankPlain ? maskSensitive(bankPlain, 4) : null,
            bankAccountPlain: canRevealPayroll ? bankPlain : null,
            bpjsKesMasked: bpjsKesPlain ? maskSensitive(bpjsKesPlain, 4) : null,
            bpjsKesPlain: canRevealPayroll ? bpjsKesPlain : null,
            bpjsTkMasked: bpjsTkPlain ? maskSensitive(bpjsTkPlain, 4) : null,
            bpjsTkPlain: canRevealPayroll ? bpjsTkPlain : null,
          }}
          compensation={{
            baseSalary:
              showSalary && emp.baseSalary !== null
                ? emp.baseSalary.toString()
                : null,
            allowancePosition:
              showSalary && emp.allowancePosition !== null
                ? emp.allowancePosition.toString()
                : null,
            allowanceTransport:
              showSalary && emp.allowanceTransport !== null
                ? emp.allowanceTransport.toString()
                : null,
            allowanceMeal:
              showSalary && emp.allowanceMeal !== null
                ? emp.allowanceMeal.toString()
                : null,
          }}
          placements={emp.placements.map((p) => ({
            id: p.id.toString(),
            clientName: p.client.name,
            clientCode: p.client.code,
            contractNo: p.contract.contractNo,
            location: p.location,
            position: p.position,
            startDate: p.startDate.toISOString(),
            endDate: p.endDate?.toISOString() || null,
            status: p.status,
          }))}
          contracts={emp.employmentContracts.map((c) => ({
            id: c.id.toString(),
            contractNo: c.contractNo,
            contractType: c.contractType,
            startDate: c.startDate.toISOString(),
            endDate: c.endDate?.toISOString() || null,
          }))}
          positionHistory={emp.positionHistory.map((h) => ({
            id: h.id.toString(),
            position: h.position,
            effectiveDate: h.effectiveDate.toISOString(),
          }))}
          clients={clients}
          canEdit={canEdit}
        />

        <div id="riwayat-kompensasi">
        <EmployeeLifecyclePanel
          employeeId={emp.id.toString()}
          employeeStatus={emp.status}
          resignDate={emp.resignDate ? emp.resignDate.toISOString() : null}
          resignReason={emp.resignReason}
          orgInfo={{
            managerId: emp.managerId ? emp.managerId.toString() : null,
            department: emp.department,
            emergencyContactName: emp.emergencyContactName,
            emergencyContactPhone: emp.emergencyContactPhone,
          }}
          currentComp={{
            baseSalary:
              showSalary && emp.baseSalary !== null
                ? emp.baseSalary.toString()
                : null,
            allowancePosition:
              showSalary && emp.allowancePosition !== null
                ? emp.allowancePosition.toString()
                : null,
            allowanceTransport:
              showSalary && emp.allowanceTransport !== null
                ? emp.allowanceTransport.toString()
                : null,
            allowanceMeal:
              showSalary && emp.allowanceMeal !== null
                ? emp.allowanceMeal.toString()
                : null,
          }}
          compensations={
            showSalary
              ? emp.compensations.map((c) => ({
                  id: c.id.toString(),
                  effectiveFrom: c.effectiveFrom.toISOString(),
                  baseSalary: c.baseSalary.toString(),
                  allowancePosition: c.allowancePosition.toString(),
                  allowanceTransport: c.allowanceTransport.toString(),
                  allowanceMeal: c.allowanceMeal.toString(),
                  allowanceOther: c.allowanceOther.toString(),
                  reason: c.reason,
                  skNumber: c.skNumber,
                  status: c.status,
                  creatorName: c.creator.name,
                  approverName: c.approver?.name ?? null,
                  rejectionNote: c.rejectionNote,
                }))
              : []
          }
          documents={emp.documents.map((d) => ({
            id: d.id.toString(),
            docType: d.docType,
            title: d.title || d.filePath,
            filePath: d.filePath,
            fileDataUrl: d.fileDataUrl,
            expiresAt: d.expiresAt ? d.expiresAt.toISOString() : null,
            createdAt: d.createdAt.toISOString(),
          }))}
          managerOptions={managerCandidates.map((m) => ({
            id: m.id.toString(),
            nik: m.nik,
            fullName: m.fullName,
          }))}
          canEditHr={canEdit}
          canApproveComp={canApproveComp}
        />
        </div>
      </div>
    </AppShell>
  );
}

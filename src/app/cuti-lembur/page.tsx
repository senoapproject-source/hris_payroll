import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { requireSession, hasAnyRole } from "@/lib/auth";
import { isManagerOnlyScope } from "@/lib/rbac";
import { prisma } from "@/lib/db";
import {
  LeavesOvertimeManager,
  type HrLeaveRow,
  type HrOvertimeRow,
} from "@/components/leaves-overtime/LeavesOvertimeManager";

export const dynamic = "force-dynamic";

export default async function CutiLemburPage() {
  const session = await requireSession();
  if (!hasAnyRole(session, ["admin", "owner", "hr", "manajer"])) {
    redirect("/portal");
  }

  const managerScoped = isManagerOnlyScope(session.roles);
  const subordinateFilter = managerScoped
    ? { managerId: session.employeeId ?? -1n }
    : {};

  const [leavesRaw, overtimesRaw, employeesRaw] = await Promise.all([
    prisma.leaveRequest.findMany({
      where: managerScoped ? { employee: subordinateFilter } : undefined,
      orderBy: [{ status: "desc" }, { createdAt: "desc" }],
      take: 200,
      include: {
        employee: {
          select: {
            id: true,
            nik: true,
            fullName: true,
            placements: {
              where: { status: "aktif" },
              take: 1,
              include: { client: { select: { name: true } } },
            },
          },
        },
        decider: { select: { name: true } },
      },
    }),
    prisma.overtimeRecord.findMany({
      where: managerScoped ? { employee: subordinateFilter } : undefined,
      orderBy: [{ status: "desc" }, { workDate: "desc" }],
      take: 200,
      include: {
        employee: {
          select: {
            id: true,
            nik: true,
            fullName: true,
            placements: {
              where: { status: "aktif" },
              take: 1,
              include: { client: { select: { name: true } } },
            },
          },
        },
        approver: { select: { name: true } },
      },
    }),
    prisma.employee.findMany({
      where: { deletedAt: null, status: "aktif", ...subordinateFilter },
      orderBy: { fullName: "asc" },
      select: { id: true, nik: true, fullName: true },
    }),
  ]);

  const leaves: HrLeaveRow[] = leavesRaw.map((l) => ({
    id: l.id.toString(),
    employeeId: l.employee.id.toString(),
    employeeNik: l.employee.nik,
    employeeName: l.employee.fullName,
    clientName: l.employee.placements[0]?.client.name ?? null,
    leaveType: l.leaveType,
    startDate: l.startDate.toISOString(),
    endDate: l.endDate.toISOString(),
    totalDays: l.totalDays,
    reason: l.reason,
    status: l.status,
    deciderName: l.decider?.name ?? null,
    decisionNote: l.decisionNote,
  }));

  const overtimes: HrOvertimeRow[] = overtimesRaw.map((o) => ({
    id: o.id.toString(),
    employeeId: o.employee.id.toString(),
    employeeNik: o.employee.nik,
    employeeName: o.employee.fullName,
    clientName: o.employee.placements[0]?.client.name ?? null,
    workDate: o.workDate.toISOString(),
    hours: o.hours.toString(),
    reason: o.reason,
    status: o.status,
    approverName: o.approver?.name ?? null,
  }));

  const canDecide = hasAnyRole(session, ["admin", "hr", "manajer"]);
  const canCreateForEmployee = hasAnyRole(session, ["admin", "hr"]);

  return (
    <AppShell session={session} breadcrumb="Beranda / Cuti & Lembur">
      <LeavesOvertimeManager
        leaves={leaves}
        overtimes={overtimes}
        employees={employeesRaw.map((e) => ({
          id: e.id.toString(),
          nik: e.nik,
          fullName: e.fullName,
        }))}
        canDecide={canDecide}
        canCreateForEmployee={canCreateForEmployee}
      />
    </AppShell>
  );
}

import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { hasAnyRole, requireSession } from "@/lib/auth";
import { isManagerOnlyScope } from "@/lib/rbac";
import { getTodayWibString } from "@/lib/wib";
import { AppShell } from "@/components/AppShell";
import {
  AttendanceManager,
  type AttendanceRow,
} from "@/components/attendance/AttendanceManager";

export const dynamic = "force-dynamic";

export default async function AttendancePage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const session = await requireSession();
  if (!hasAnyRole(session, ["admin", "owner", "hr", "manajer"])) {
    redirect("/portal");
  }

  const canEdit = hasAnyRole(session, ["admin", "hr"]);
  const managerScoped = isManagerOnlyScope(session.roles);
  const { date } = await searchParams;
  const selectedDate =
    date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : getTodayWibString();
  const targetDate = new Date(`${selectedDate}T00:00:00.000Z`);

  const [employees, records] = await Promise.all([
    prisma.employee.findMany({
      where: {
        deletedAt: null,
        status: "aktif",
        ...(managerScoped ? { managerId: session.employeeId ?? -1n } : {}),
      },
      orderBy: { fullName: "asc" },
      include: {
        placements: {
          where: { status: "aktif" },
          orderBy: { startDate: "desc" },
          take: 1,
          include: { client: { select: { name: true } } },
        },
      },
    }),
    prisma.attendanceRecord.findMany({
      where: { workDate: targetDate },
    }),
  ]);

  const recordByEmp = new Map(records.map((r) => [r.employeeId.toString(), r]));

  const rows: AttendanceRow[] = employees.map((e) => {
    const rec = recordByEmp.get(e.id.toString());
    const p = e.placements[0];
    return {
      employeeId: e.id.toString(),
      nik: e.nik,
      fullName: e.fullName,
      placementLabel: p ? `${p.client.name} — ${p.location}` : "Belum ditempatkan",
      status: rec?.status ?? null,
      checkIn: rec?.checkIn?.toISOString() ?? null,
      checkOut: rec?.checkOut?.toISOString() ?? null,
    };
  });

  return (
    <AppShell session={session} breadcrumb="Beranda / Absensi">
      <AttendanceManager
        selectedDate={selectedDate}
        rows={rows}
        canEdit={canEdit}
      />
    </AppShell>
  );
}

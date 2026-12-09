import { prisma } from "@/lib/db";
import { hasAnyRole, requireSession } from "@/lib/auth";
import { canSeeSalaryAmounts, isManagerOnlyScope } from "@/lib/rbac";
import { getCompanyProfile } from "@/lib/company";
import { ensureInternalHoPlacement, isHoRole } from "@/lib/ho-placement";
import { AppShell } from "@/components/AppShell";
import {
  EmployeesManager,
  type EmployeeListItem,
} from "@/components/employees/EmployeesManager";

export const dynamic = "force-dynamic";

export default async function EmployeesPage() {
  const session = await requireSession(["admin", "owner", "hr", "finance", "manajer"]);
  const canEdit = hasAnyRole(session, ["admin", "hr"]);
  const managerScoped = isManagerOnlyScope(session.roles);
  const showSalary = canSeeSalaryAmounts(session.roles);

  const [employees, clients, companyProfile] = await Promise.all([
    prisma.employee.findMany({
      where: {
        deletedAt: null,
        ...(managerScoped ? { managerId: session.employeeId ?? -1n } : {}),
      },
      orderBy: { fullName: "asc" },
      include: {
        placements: {
          where: { status: "aktif" },
          orderBy: { startDate: "desc" },
          take: 1,
          include: {
            client: { select: { id: true, code: true, name: true } },
          },
        },
        employmentContracts: {
          orderBy: { startDate: "desc" },
          take: 1,
        },
        user: {
          select: {
            isActive: true,
            userRoles: { include: { role: { select: { code: true } } } },
          },
        },
      },
    }),
    prisma.client.findMany({
      where: { deletedAt: null, status: "aktif" },
      orderBy: { name: "asc" },
      select: { id: true, code: true, name: true },
    }),
    getCompanyProfile(),
  ]);

  // Pastikan setiap staf internal aktif (HR, Finance, Marketing, Manajer) yang belum punya penempatan aktif otomatis tercatat di HO
  for (const e of employees) {
    if (e.status === "aktif" && e.placements.length === 0 && e.user?.isActive) {
      const hoRole = e.user.userRoles
        .map((ur) => ur.role.code)
        .find((code) => isHoRole(code));
      if (hoRole) {
        const createdHo = await ensureInternalHoPlacement(prisma, {
          employeeId: e.id,
          roleCode: hoRole,
          startDate: e.hireDate,
        });
        if (createdHo) {
          e.placements.push({
            ...createdHo,
            client: {
              id: createdHo.clientId,
              code: createdHo.client.code,
              name: createdHo.client.name,
            },
          });
        }
      }
    }
  }

  const serializedEmployees: EmployeeListItem[] = employees.map((e) => {
    const activePlacement = e.placements[0] || null;
    const latestContract = e.employmentContracts[0] || null;
    return {
      id: e.id.toString(),
      nik: e.nik,
      fullName: e.fullName,
      phone: e.phone,
      email: e.email,
      birthDate: e.birthDate?.toISOString() || null,
      birthPlace: e.birthPlace,
      address: e.address,
      bankName: e.bankName,
      ptkpStatus: e.ptkpStatus,
      hasBpjsKes: Boolean(e.bpjsKesNo),
      hasBpjsTk: Boolean(e.bpjsTkNo),
      baseSalary:
        showSalary && e.baseSalary !== null ? e.baseSalary.toString() : null,
      allowancePosition:
        showSalary && e.allowancePosition !== null
          ? e.allowancePosition.toString()
          : null,
      allowanceTransport:
        showSalary && e.allowanceTransport !== null
          ? e.allowanceTransport.toString()
          : null,
      allowanceMeal:
        showSalary && e.allowanceMeal !== null
          ? e.allowanceMeal.toString()
          : null,
      hireDate: e.hireDate.toISOString(),
      status: e.status,
      payrollCheckStatus: e.payrollCheckStatus,
      payrollCheckNote: e.payrollCheckNote,
      activePlacement: activePlacement
        ? {
            clientId: activePlacement.client.id.toString(),
            clientCode: activePlacement.client.code,
            clientName: activePlacement.client.name,
            location: activePlacement.location,
            position: activePlacement.position,
            startDate: activePlacement.startDate.toISOString(),
          }
        : null,
      latestContract: latestContract
        ? {
            contractNo: latestContract.contractNo,
            contractType: latestContract.contractType,
            endDate: latestContract.endDate?.toISOString() || null,
          }
        : null,
    };
  });

  const serializedClients = clients.map((c) => ({
    id: c.id.toString(),
    code: c.code,
    name: c.name,
  }));

  return (
    <AppShell session={session} breadcrumb="Beranda / Karyawan">
      <EmployeesManager
        initialEmployees={serializedEmployees}
        clients={serializedClients}
        canEdit={canEdit}
        companyEmail={companyProfile.email}
      />
    </AppShell>
  );
}

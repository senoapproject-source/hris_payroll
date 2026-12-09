import { AppShellClient } from "./AppShellClient";
import type { SessionUser } from "@/lib/auth";
import { getCompanyProfile } from "@/lib/company";
import { prisma } from "@/lib/db";

interface AppShellProps {
  session: SessionUser;
  breadcrumb?: string;
  children: React.ReactNode;
}

export async function AppShell({
  session,
  breadcrumb,
  children,
}: AppShellProps) {
  const [profile, checkCounts] = await Promise.all([
    getCompanyProfile(),
    prisma.employee
      .groupBy({
        by: ["payrollCheckStatus"],
        where: {
          deletedAt: null,
          payrollCheckStatus: { in: ["pending", "revision"] },
        },
        _count: { _all: true },
      })
      .catch(() => []),
  ]);

  let payrollPendingCount = 0;
  let payrollRevisionCount = 0;
  for (const row of checkCounts) {
    if (row.payrollCheckStatus === "pending") {
      payrollPendingCount = row._count._all;
    } else if (row.payrollCheckStatus === "revision") {
      payrollRevisionCount = row._count._all;
    }
  }

  const companyName =
    profile.name || process.env.COMPANY_NAME || "PT Contoh Outsourcing Utama";

  return (
    <AppShellClient
      companyName={companyName}
      companyLogo={profile.logoDataUrl}
      userName={session.name}
      userRoles={session.roles}
      hasEmployeeProfile={Boolean(session.employeeId)}
      payrollPendingCount={payrollPendingCount}
      payrollRevisionCount={payrollRevisionCount}
      initialTheme={session.theme}
      breadcrumb={breadcrumb}
    >
      {children}
    </AppShellClient>
  );
}

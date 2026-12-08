import { AppShellClient } from "./AppShellClient";
import type { SessionUser } from "@/lib/auth";
import { getCompanyProfile } from "@/lib/company";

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
  const profile = await getCompanyProfile();
  const companyName =
    profile.name || process.env.COMPANY_NAME || "PT Contoh Outsourcing Utama";

  return (
    <AppShellClient
      companyName={companyName}
      companyLogo={profile.logoDataUrl}
      userName={session.name}
      userRoles={session.roles}
      hasEmployeeProfile={Boolean(session.employeeId)}
      breadcrumb={breadcrumb}
    >
      {children}
    </AppShellClient>
  );
}

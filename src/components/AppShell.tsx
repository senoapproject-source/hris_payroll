import { AppSidebar } from "./AppSidebar";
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
    <div className="flex min-h-screen bg-zinc-50">
      <AppSidebar
        companyName={companyName}
        companyLogo={profile.logoDataUrl}
        userName={session.name}
        userRoles={session.roles}
        hasEmployeeProfile={Boolean(session.employeeId)}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-between border-b border-zinc-200 bg-white px-6">
          <div className="text-xs font-medium text-zinc-500">
            {breadcrumb || "Beranda"}
          </div>
          <div className="flex items-center gap-3 text-xs text-zinc-500">
            <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-medium text-emerald-700">
              Fase 3 — Billing &amp; Keuangan
            </span>
          </div>
        </header>
        <main className="flex-1 p-6">{children}</main>
      </div>
    </div>
  );
}

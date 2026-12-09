"use client";

import { useState, useEffect } from "react";
import { Menu } from "lucide-react";
import { AppSidebar } from "./AppSidebar";

interface AppShellClientProps {
  companyName: string;
  companyLogo?: string;
  userName: string;
  userRoles: string[];
  hasEmployeeProfile: boolean;
  payrollPendingCount?: number;
  payrollRevisionCount?: number;
  breadcrumb?: string;
  children: React.ReactNode;
}

export function AppShellClient({
  companyName,
  companyLogo,
  userName,
  userRoles,
  hasEmployeeProfile,
  payrollPendingCount = 0,
  payrollRevisionCount = 0,
  breadcrumb,
  children,
}: AppShellClientProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("hris_sidebar_collapsed");
      if (saved === "1") setSidebarCollapsed(true);
    } catch {
      // ignore storage errors
    }
  }, []);

  function toggleSidebarCollapse() {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("hris_sidebar_collapsed", next ? "1" : "0");
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }

  // Kunci scroll body saat drawer mobile terbuka
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [mobileMenuOpen]);

  return (
    <div className="flex min-h-dvh w-full overflow-x-hidden bg-zinc-50">
      {/* Sidebar Desktop (>= 1024px) */}
      <div className="hidden lg:flex lg:shrink-0">
        <AppSidebar
          companyName={companyName}
          companyLogo={companyLogo}
          userName={userName}
          userRoles={userRoles}
          hasEmployeeProfile={hasEmployeeProfile}
          payrollPendingCount={payrollPendingCount}
          payrollRevisionCount={payrollRevisionCount}
          collapsed={sidebarCollapsed}
          onToggleCollapse={toggleSidebarCollapse}
        />
      </div>

      {/* Drawer Sidebar Mobile & Tablet (< 1024px) */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 flex h-full max-w-[85vw]">
            <AppSidebar
              companyName={companyName}
              companyLogo={companyLogo}
              userName={userName}
              userRoles={userRoles}
              hasEmployeeProfile={hasEmployeeProfile}
              payrollPendingCount={payrollPendingCount}
              payrollRevisionCount={payrollRevisionCount}
              onNavigate={() => setMobileMenuOpen(false)}
              onClose={() => setMobileMenuOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Konten Utama */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-zinc-200 bg-white/95 px-4 backdrop-blur-xs sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka menu navigasi"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="truncate text-xs font-medium text-zinc-600 sm:text-sm">
              {breadcrumb || "Beranda"}
            </div>
          </div>
          <div className="hidden shrink-0 items-center gap-2 text-xs text-zinc-500 sm:flex">
            <span className="truncate font-medium text-zinc-700">
              {companyName}
            </span>
          </div>
        </header>
        <main className="flex-1 p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}

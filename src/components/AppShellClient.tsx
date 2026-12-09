"use client";

import { useState, useEffect, useMemo, useRef, Suspense } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Menu,
  Search,
  CornerDownLeft,
  ChevronDown,
  SlidersHorizontal,
  LogOut,
  CheckCircle2,
  MoreHorizontal,
} from "lucide-react";
import {
  AppSidebar,
  getAccessibleNavLinks,
  getMobileBottomNavItems,
  getUserInitials,
  isNavItemActive,
} from "./AppSidebar";
import {
  DEFAULT_THEME_PREFERENCE,
  type ThemePreference,
} from "@/lib/theme";
import {
  ThemeSettingsDialog,
  applyThemeToDom,
} from "@/components/theme/ThemeSettingsDialog";

interface AppShellClientProps {
  companyName: string;
  companyLogo?: string;
  userName: string;
  userRoles: string[];
  hasEmployeeProfile: boolean;
  payrollPendingCount?: number;
  payrollRevisionCount?: number;
  initialTheme?: ThemePreference;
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
  initialTheme = DEFAULT_THEME_PREFERENCE,
  breadcrumb,
  children,
}: AppShellClientProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  // Preferensi tema tersimpan (dari server) + pratinjau langsung
  const [savedTheme, setSavedTheme] = useState<ThemePreference>(initialTheme);
  const [previewTheme, setPreviewTheme] = useState<ThemePreference | null>(null);
  const [themeDialogOpen, setThemeDialogOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);

  const effectiveTheme = previewTheme ?? savedTheme;
  const isWebTheme = effectiveTheme.themeStyle === "web";

  // Command Palette (Ctrl+K)
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState("");
  const [cmdIndex, setCmdIndex] = useState(0);
  const cmdInputRef = useRef<HTMLInputElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);

  const navLinks = useMemo(
    () => getAccessibleNavLinks(userRoles, hasEmployeeProfile),
    [userRoles, hasEmployeeProfile]
  );

  const mobileBottomItems = useMemo(
    () => getMobileBottomNavItems(userRoles, hasEmployeeProfile),
    [userRoles, hasEmployeeProfile]
  );

  const filteredLinks = useMemo(() => {
    const q = cmdQuery.trim().toLowerCase();
    if (!q) return navLinks;
    return navLinks.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q)
    );
  }, [navLinks, cmdQuery]);

  // Sinkronkan preferensi server ke DOM & cache lokal saat mount / perubahan prop
  useEffect(() => {
    setSavedTheme(initialTheme);
    applyThemeToDom(initialTheme, true);
  }, [initialTheme]);

  // Dengarkan perubahan prefers-color-scheme jika mode=system & tidak dikunci
  useEffect(() => {
    if (
      savedTheme.themeMode !== "system" ||
      savedTheme.themeLocked ||
      themeDialogOpen
    ) {
      return;
    }
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyThemeToDom(savedTheme, false);
    if (mq.addEventListener) {
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    }
    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, [savedTheme, themeDialogOpen]);

  // Tutup user menu saat klik di luar
  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      const target = e.target as Node;
      if (userMenuRef.current && !userMenuRef.current.contains(target)) {
        setUserMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  // Tutup user menu saat berpindah rute
  useEffect(() => {
    setUserMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("hris_sidebar_collapsed");
      if (saved === "1") setSidebarCollapsed(true);
    } catch {
      // ignore storage errors
    }
  }, []);

  // Shortcut global Ctrl+K / Cmd+K
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setCmdOpen(false);
        setUserMenuOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (cmdOpen) {
      setCmdQuery("");
      setCmdIndex(0);
      setTimeout(() => cmdInputRef.current?.focus(), 20);
    }
  }, [cmdOpen]);

  useEffect(() => {
    setCmdIndex(0);
  }, [cmdQuery]);

  function handleCmdSelect(href: string) {
    setCmdOpen(false);
    router.push(href);
  }

  function handleCmdKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (filteredLinks.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setCmdIndex((prev) => (prev + 1) % filteredLinks.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setCmdIndex(
        (prev) => (prev - 1 + filteredLinks.length) % filteredLinks.length
      );
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = filteredLinks[cmdIndex];
      if (target) handleCmdSelect(target.href);
    }
  }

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

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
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

  const breadcrumbParts = (breadcrumb || "Beranda")
    .split("/")
    .map((p) => p.trim())
    .filter(Boolean);

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[var(--surface-base)] text-[color:var(--text-primary)]">
      {/* Sidebar Desktop (>= 1024px) — navigasi utama di Tema Software DAN Tema Web */}
      <div className="hidden lg:flex lg:h-full lg:shrink-0">
        <Suspense fallback={null}>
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
            onOpenThemeSettings={() => setThemeDialogOpen(true)}
          />
        </Suspense>
      </div>

      {/* Drawer Sidebar Mobile & Tablet (< 1024px) */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menu navigasi"
        >
          <div
            className="fixed inset-0 bg-[var(--neutral-950)]/50"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 flex h-full max-w-[85vw]">
            <Suspense fallback={null}>
              <AppSidebar
                companyName={companyName}
                companyLogo={companyLogo}
                userName={userName}
                userRoles={userRoles}
                hasEmployeeProfile={hasEmployeeProfile}
                payrollPendingCount={payrollPendingCount}
                payrollRevisionCount={payrollRevisionCount}
                onOpenThemeSettings={() => {
                  setMobileMenuOpen(false);
                  setThemeDialogOpen(true);
                }}
                onNavigate={() => setMobileMenuOpen(false)}
                onClose={() => setMobileMenuOpen(false)}
              />
            </Suspense>
          </div>
        </div>
      )}

      {/* Kolom Area Kerja */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Header Ringkas Aplikasi */}
        <header
          className={`z-30 shrink-0 select-none safe-area-top ${
            isWebTheme
              ? "bg-[var(--surface-base)]"
              : "border-b border-[var(--border-default)] bg-[var(--surface-raised)]"
          }`}
        >
          <div
            className={`flex h-[var(--header-height)] items-center justify-between gap-3 ${
              isWebTheme ? "px-4 lg:px-8" : "px-4 sm:px-5"
            }`}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Buka menu navigasi"
                className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-[var(--control-radius)] border border-[var(--border-strong)] bg-[var(--surface-raised)] text-[color:var(--text-primary)] hover:bg-[var(--surface-hover)] lg:hidden"
              >
                <Menu className="theme-icon" aria-hidden="true" />
              </button>

              <nav
                aria-label="Breadcrumb"
                className="flex min-w-0 items-center gap-1.5 text-body"
              >
                {breadcrumbParts.map((part, idx) => {
                  const isLast = idx === breadcrumbParts.length - 1;
                  return (
                    <span
                      key={`${part}-${idx}`}
                      className="flex min-w-0 items-center gap-1.5"
                    >
                      {idx > 0 && (
                        <span
                          className="text-[color:var(--text-secondary)]"
                          aria-hidden="true"
                        >
                          /
                        </span>
                      )}
                      <span
                        className={`truncate ${
                          isLast
                            ? "font-medium text-[color:var(--text-primary)]"
                            : "font-normal text-[color:var(--text-secondary)]"
                        }`}
                      >
                        {part}
                      </span>
                    </span>
                  );
                })}
              </nav>
            </div>

            {/* Kanan: Cari Menu (Ctrl+K) + Menu User */}
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => setCmdOpen(true)}
                className="inline-flex min-h-[var(--control-min-height)] items-center gap-2 rounded-[var(--control-radius)] border border-[var(--border-strong)] bg-[var(--surface-sunken)] px-2.5 text-[length:0.75rem] font-normal text-[color:var(--text-secondary)] transition-colors duration-[var(--theme-transition)] hover:bg-[var(--surface-hover)] hover:text-[color:var(--text-primary)]"
                title="Cari dan buka menu cepat (Ctrl+K)"
                aria-label="Cari menu (Ctrl+K)"
              >
                <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden md:inline">Cari menu</span>
                <kbd className="hidden rounded border border-[var(--border-default)] bg-[var(--surface-raised)] px-1.5 py-0.5 font-sans text-[length:0.6875rem] font-medium text-[color:var(--text-secondary)] md:inline-block">
                  Ctrl K
                </kbd>
              </button>

              {/* Menu User */}
              <div ref={userMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setUserMenuOpen((prev) => !prev)}
                  aria-expanded={userMenuOpen}
                  aria-haspopup="menu"
                  aria-label="Menu pengguna"
                  className="inline-flex min-h-[var(--control-min-height)] items-center gap-2 rounded-[var(--control-radius)] border border-[var(--border-strong)] bg-[var(--surface-raised)] px-2.5 text-body font-medium text-[color:var(--text-primary)] transition-colors duration-[var(--theme-transition)] hover:bg-[var(--surface-hover)]"
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[var(--border-default)] bg-[var(--surface-sunken)] text-[length:0.6875rem] font-medium text-[color:var(--text-primary)]">
                    {getUserInitials(userName)}
                  </span>
                  <span className="hidden max-w-[120px] truncate sm:inline">
                    {userName}
                  </span>
                  <ChevronDown
                    className="h-3.5 w-3.5 shrink-0 text-[color:var(--text-secondary)]"
                    aria-hidden="true"
                  />
                </button>

                {userMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 top-full z-40 mt-1 w-60 rounded-[var(--control-radius)] border border-[var(--border-strong)] bg-[var(--surface-raised)] p-1.5"
                  >
                    <div className="border-b border-[var(--border-default)] px-2.5 py-2">
                      <div className="truncate text-body font-medium text-[color:var(--text-primary)]">
                        {userName}
                      </div>
                      <div className="truncate text-[length:0.6875rem] font-normal uppercase text-[color:var(--text-secondary)]">
                        {userRoles.join(", ")} · {companyName}
                      </div>
                    </div>
                    <div className="mt-1 space-y-0.5">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setUserMenuOpen(false);
                          setThemeDialogOpen(true);
                        }}
                        className="flex min-h-[var(--control-min-height)] w-full items-center gap-2.5 rounded-[var(--control-radius)] px-2.5 text-left text-body font-medium text-[color:var(--text-primary)] hover:bg-[var(--surface-hover)]"
                      >
                        <SlidersHorizontal
                          className="theme-icon text-[color:var(--text-secondary)]"
                          aria-hidden="true"
                        />
                        <span>Pengaturan Tampilan</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={handleLogout}
                        className="flex min-h-[var(--control-min-height)] w-full items-center gap-2.5 rounded-[var(--control-radius)] px-2.5 text-left text-body font-normal text-[color:var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[color:var(--text-primary)]"
                      >
                        <LogOut className="theme-icon" aria-hidden="true" />
                        <span>Keluar</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        {/* Area Konten Penuh (32px desktop / 16px HP di Tema Web) */}
        <main
          className={`min-h-0 flex-1 overflow-y-auto overflow-x-hidden pb-20 sm:pb-6 ${
            isWebTheme ? "p-4 lg:px-8 lg:py-6" : "p-3 sm:p-4"
          }`}
        >
          <div className="theme-content-wrap">{children}</div>
        </main>

        {/* Status Bar — Tema Software saja (tanpa duplikasi nama user) */}
        {!isWebTheme && (
          <footer className="hidden h-7 shrink-0 select-none items-center justify-between border-t border-[var(--border-default)] bg-[var(--surface-raised)] px-4 text-[length:0.6875rem] text-[color:var(--text-secondary)] sm:flex sm:px-5">
            <div className="flex items-center gap-2.5">
              <span className="flex items-center gap-1.5 font-medium text-[color:var(--text-primary)]">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sistem Siap</span>
              </span>
              <span aria-hidden="true">|</span>
              <span className="truncate">{companyName}</span>
            </div>
          </footer>
        )}

        {/* Navigasi Bawah HP (< 640px): maks 5 item */}
        <nav
          aria-label="Navigasi bawah"
          className="fixed inset-x-0 bottom-0 z-30 flex items-stretch border-t border-[var(--border-default)] bg-[var(--surface-raised)] safe-area-bottom sm:hidden"
        >
          {mobileBottomItems.map((item) => {
            const Icon = item.icon;
            const active = isNavItemActive(pathname, item.href);
            const targetHref =
              item.children && item.children[0]
                ? item.children[0].href
                : item.href;
            return (
              <Link
                key={item.href}
                href={targetHref}
                className={`flex min-h-[52px] flex-1 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[length:0.6875rem] transition-colors duration-[var(--theme-transition)] ${
                  active
                    ? "font-medium text-[color:var(--text-primary)] border-t-2 border-[var(--action-primary)]"
                    : "font-normal text-[color:var(--text-secondary)]"
                }`}
              >
                <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span className="max-w-full truncate">{item.label}</span>
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Menu lainnya"
            className="flex min-h-[52px] flex-1 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[length:0.6875rem] font-normal text-[color:var(--text-secondary)]"
          >
            <MoreHorizontal className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>Lainnya</span>
          </button>
        </nav>
      </div>

      {/* Dialog Pengaturan Tampilan (pratinjau langsung) */}
      <ThemeSettingsDialog
        open={themeDialogOpen}
        savedPreference={savedTheme}
        onClose={() => setThemeDialogOpen(false)}
        onPreviewChange={setPreviewTheme}
        onSaved={(next) => {
          setSavedTheme(next);
          setPreviewTheme(null);
        }}
      />

      {/* Command Palette Modal (Ctrl+K) */}
      {cmdOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-[var(--neutral-950)]/55 px-4 pt-[12vh]"
          role="dialog"
          aria-modal="true"
          aria-label="Cari menu"
          onClick={() => setCmdOpen(false)}
        >
          <div
            className="w-full max-w-lg overflow-hidden rounded-[var(--control-radius)] border border-[var(--border-strong)] bg-[var(--surface-raised)] text-[color:var(--text-primary)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5 border-b border-[var(--border-default)] px-3.5 py-2.5">
              <Search
                className="h-4 w-4 shrink-0 text-[color:var(--text-secondary)]"
                aria-hidden="true"
              />
              <input
                ref={cmdInputRef}
                type="text"
                value={cmdQuery}
                onChange={(e) => setCmdQuery(e.target.value)}
                onKeyDown={handleCmdKeyDown}
                placeholder="Ketik nama menu atau modul..."
                className="w-full bg-transparent text-body text-[color:var(--text-primary)] placeholder:text-[color:var(--text-secondary)] focus:outline-none"
              />
              <kbd className="rounded border border-[var(--border-default)] bg-[var(--surface-sunken)] px-1.5 py-0.5 text-[length:0.6875rem] font-medium text-[color:var(--text-secondary)]">
                ESC
              </kbd>
            </div>
            <div className="max-h-72 overflow-y-auto p-1.5">
              {filteredLinks.length === 0 ? (
                <div className="px-3 py-6 text-center text-body text-[color:var(--text-secondary)]">
                  Menu tidak ditemukan untuk &ldquo;{cmdQuery}&rdquo;
                </div>
              ) : (
                filteredLinks.map((item, idx) => {
                  const Icon = item.icon;
                  const active = idx === cmdIndex;
                  return (
                    <button
                      key={item.href}
                      type="button"
                      onMouseEnter={() => setCmdIndex(idx)}
                      onClick={() => handleCmdSelect(item.href)}
                      className={`flex min-h-[var(--control-min-height)] w-full items-center justify-between rounded-[var(--control-radius)] px-3 text-left text-body transition-colors duration-[var(--theme-transition)] ${
                        active
                          ? "bg-[var(--action-primary)] text-on-action-primary"
                          : "text-[color:var(--text-primary)] hover:bg-[var(--surface-hover)]"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Icon className="theme-icon" aria-hidden="true" />
                        <span className="truncate font-medium">
                          {item.label}
                        </span>
                      </span>
                      <span
                        className={`ml-3 shrink-0 text-[length:0.75rem] ${
                          active
                            ? "opacity-80"
                            : "text-[color:var(--text-secondary)]"
                        }`}
                      >
                        {item.group}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
            <div className="flex items-center justify-between border-t border-[var(--border-default)] bg-[var(--surface-base)] px-3.5 py-2 text-[length:0.75rem] text-[color:var(--text-secondary)]">
              <span>Gunakan panah atas/bawah untuk memilih</span>
              <span className="flex items-center gap-1">
                <CornerDownLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Enter untuk buka</span>
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

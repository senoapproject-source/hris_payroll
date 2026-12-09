"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  Building2,
  MapPin,
  FileText,
  Wallet,
  Landmark,
  BarChart3,
  Settings,
  LogOut,
  UserCircle2,
  CalendarClock,
  ReceiptText,
  Clock,
  WalletCards,
  ShieldCheck,
  ClipboardCheck,
  BookOpen,
  X,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  SlidersHorizontal,
} from "lucide-react";
import { MODULE_ROLES, SETTINGS_TAB_ROLES } from "@/lib/rbac";
import { RpIcon } from "@/components/RpIcon";

interface SidebarProps {
  companyName: string;
  companyLogo?: string;
  userName: string;
  userRoles: string[];
  hasEmployeeProfile?: boolean;
  payrollPendingCount?: number;
  payrollRevisionCount?: number;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  onOpenThemeSettings?: () => void;
  onNavigate?: () => void;
  onClose?: () => void;
}

export interface NavSubItem {
  label: string;
  href: string;
  tab: string;
  roles?: readonly string[];
}

export interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
  roles?: readonly string[];
  children?: NavSubItem[];
}

export interface QuickNavLink {
  label: string;
  group: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
}

const PORTAL_NAV: NavItem[] = [
  { label: "Portal Saya", href: "/portal", icon: UserCircle2 },
];

const MAIN_NAV: NavItem[] = [
  {
    label: "Ringkasan",
    href: "/",
    icon: LayoutDashboard,
    roles: MODULE_ROLES.dashboard,
  },
  {
    label: "Karyawan",
    href: "/karyawan",
    icon: Users,
    roles: MODULE_ROLES.karyawan,
  },
  {
    label: "Client",
    href: "/clients",
    icon: Building2,
    roles: MODULE_ROLES.clients,
  },
  {
    label: "Penempatan",
    href: "/penempatan",
    icon: MapPin,
    roles: MODULE_ROLES.penempatan,
  },
  {
    label: "Kontrak",
    href: "/kontrak",
    icon: FileText,
    roles: MODULE_ROLES.kontrak,
    children: [
      { label: "Kontrak Karyawan", href: "/kontrak?tab=karyawan", tab: "karyawan" },
      { label: "Kontrak Client", href: "/kontrak?tab=client", tab: "client" },
      { label: "Kontrak Vendor", href: "/kontrak?tab=vendor", tab: "vendor" },
    ],
  },
  {
    label: "Absensi",
    href: "/absensi",
    icon: Clock,
    roles: MODULE_ROLES.absensi,
  },
  {
    label: "Cuti & Lembur",
    href: "/cuti-lembur",
    icon: CalendarClock,
    roles: MODULE_ROLES.cutiLembur,
    children: [
      { label: "Pengajuan Cuti", href: "/cuti-lembur?tab=cuti", tab: "cuti" },
      { label: "Pengajuan Lembur", href: "/cuti-lembur?tab=lembur", tab: "lembur" },
    ],
  },
];

const FINANCE_NAV: NavItem[] = [
  {
    label: "Verifikasi Payroll",
    href: "/karyawan/verifikasi-payroll",
    icon: ClipboardCheck,
    roles: MODULE_ROLES.verifikasiPayroll,
  },
  {
    label: "Payroll",
    href: "/payroll",
    icon: Wallet,
    roles: MODULE_ROLES.payroll,
  },
  {
    label: "Kasbon",
    href: "/kasbon",
    icon: WalletCards,
    roles: MODULE_ROLES.kasbon,
  },
  {
    label: "Reimbursement",
    href: "/reimbursement",
    icon: ReceiptText,
    roles: MODULE_ROLES.reimbursement,
  },
  {
    label: "Billing",
    href: "/billing",
    icon: RpIcon,
    roles: MODULE_ROLES.billing,
  },
  {
    label: "Kas dan bank",
    href: "/kas-bank",
    icon: Landmark,
    roles: MODULE_ROLES.kasBank,
  },
  {
    label: "Pajak & BPJS",
    href: "/pajak-bpjs",
    icon: ShieldCheck,
    roles: MODULE_ROLES.pajakBpjs,
    children: [
      { label: "Jadwal Setor", href: "/pajak-bpjs?tab=remittance", tab: "remittance" },
      { label: "Ekspor CSV", href: "/pajak-bpjs?tab=export", tab: "export" },
      { label: "Bukti Potong 1721-A1", href: "/pajak-bpjs?tab=a1", tab: "a1" },
    ],
  },
  {
    label: "Akuntansi (GL)",
    href: "/akuntansi",
    icon: BookOpen,
    roles: MODULE_ROLES.akuntansi,
    children: [
      { label: "Jurnal Umum", href: "/akuntansi?tab=journal", tab: "journal" },
      { label: "Neraca Saldo", href: "/akuntansi?tab=tb", tab: "tb" },
      { label: "Laba Rugi", href: "/akuntansi?tab=pnl", tab: "pnl" },
      { label: "Daftar Akun (COA)", href: "/akuntansi?tab=coa", tab: "coa" },
    ],
  },
];

const OTHER_NAV: NavItem[] = [
  {
    label: "Laporan",
    href: "/laporan",
    icon: BarChart3,
    roles: MODULE_ROLES.laporan,
    children: [
      { label: "Margin per Client", href: "/laporan?tab=margin", tab: "margin" },
      { label: "Aging Piutang", href: "/laporan?tab=aging", tab: "aging" },
      { label: "Arus Kas", href: "/laporan?tab=cashflow", tab: "cashflow" },
    ],
  },
  {
    label: "Pengaturan",
    href: "/pengaturan",
    icon: Settings,
    roles: MODULE_ROLES.pengaturan,
    children: [
      {
        label: "Profil Perusahaan",
        href: "/pengaturan?tab=company",
        tab: "company",
        roles: SETTINGS_TAB_ROLES.company,
      },
      {
        label: "Penomoran Otomatis",
        href: "/pengaturan?tab=numbering",
        tab: "numbering",
        roles: SETTINGS_TAB_ROLES.numbering,
      },
      {
        label: "Tarif BPJS & PPh 21",
        href: "/pengaturan?tab=rules",
        tab: "rules",
        roles: SETTINGS_TAB_ROLES.rules,
      },
      {
        label: "Pengguna & Hak Akses",
        href: "/pengaturan?tab=users",
        tab: "users",
        roles: SETTINGS_TAB_ROLES.users,
      },
      {
        label: "Audit Log",
        href: "/pengaturan?tab=audit",
        tab: "audit",
        roles: SETTINGS_TAB_ROLES.audit,
      },
    ],
  },
];

export function canUserSeeNav(
  item: { roles?: readonly string[] },
  userRoles: string[]
): boolean {
  if (!item.roles) return true;
  if (userRoles.includes("admin")) return true;
  return item.roles.some((r) => userRoles.includes(r));
}

export function getVisibleNavGroups(
  userRoles: string[],
  hasEmployeeProfile = false
): Array<{ title: string | null; items: NavItem[] }> {
  const isEmpOnly =
    userRoles.length > 0 && userRoles.every((r) => r === "karyawan");

  const rawGroups: Array<{ title: string | null; items: NavItem[] }> = isEmpOnly
    ? [{ title: "Portal Karyawan", items: PORTAL_NAV }]
    : [
        { title: null, items: MAIN_NAV },
        { title: "Keuangan", items: FINANCE_NAV },
        { title: "Lainnya", items: OTHER_NAV },
        ...(hasEmployeeProfile
          ? [{ title: "Pribadi", items: PORTAL_NAV }]
          : []),
      ];

  return rawGroups
    .map((group) => ({
      title: group.title,
      items: group.items
        .filter((item) => canUserSeeNav(item, userRoles))
        .map((item) => ({
          ...item,
          children: item.children?.filter((sub) =>
            canUserSeeNav(sub, userRoles)
          ),
        })),
    }))
    .filter((g) => g.items.length > 0);
}

export function getAccessibleNavLinks(
  userRoles: string[],
  hasEmployeeProfile = false
): QuickNavLink[] {
  const groups = getVisibleNavGroups(userRoles, hasEmployeeProfile);
  const links: QuickNavLink[] = [];
  for (const grp of groups) {
    const groupLabel = grp.title || "Menu Utama";
    for (const item of grp.items) {
      if (item.children && item.children.length > 0) {
        for (const sub of item.children) {
          links.push({
            label: `${item.label} / ${sub.label}`,
            group: groupLabel,
            href: sub.href,
            icon: item.icon,
          });
        }
      } else {
        links.push({
          label: item.label,
          group: groupLabel,
          href: item.href,
          icon: item.icon,
        });
      }
    }
  }
  return links;
}

/**
 * Maksimal 4 item utama untuk navigasi bawah HP (+ 1 tombol "Lainnya" = maks 5 item).
 */
export function getMobileBottomNavItems(
  userRoles: string[],
  hasEmployeeProfile = false
): NavItem[] {
  const groups = getVisibleNavGroups(userRoles, hasEmployeeProfile);
  const flat = groups.flatMap((g) => g.items);
  return flat.slice(0, 4);
}

export function isNavItemActive(pathname: string, itemHref: string): boolean {
  if (itemHref === "/") return pathname === "/";
  if (itemHref === "/karyawan") {
    return (
      pathname === "/karyawan" ||
      (pathname.startsWith("/karyawan/") &&
        !pathname.startsWith("/karyawan/verifikasi-payroll"))
    );
  }
  return pathname === itemHref || pathname.startsWith(`${itemHref}/`);
}

export function getUserInitials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");
}

export function AppSidebar({
  companyName,
  companyLogo,
  userName,
  userRoles,
  hasEmployeeProfile = false,
  payrollPendingCount = 0,
  payrollRevisionCount = 0,
  collapsed = false,
  onToggleCollapse,
  onOpenThemeSettings,
  onNavigate,
  onClose,
}: SidebarProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const activeTabParam = searchParams.get("tab");

  // Accordion: hanya satu grup menu yang terbuka pada satu waktu
  const [expandedGroup, setExpandedGroup] = useState<string | null>(null);

  useEffect(() => {
    const allItems = [...MAIN_NAV, ...FINANCE_NAV, ...OTHER_NAV];
    const activeParent = allItems.find(
      (item) =>
        item.children &&
        (pathname === item.href || pathname.startsWith(`${item.href}/`))
    );
    setExpandedGroup(activeParent ? activeParent.href : null);
  }, [pathname]);

  function toggleGroup(href: string) {
    setExpandedGroup((prev) => (prev === href ? null : href));
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const navGroups = getVisibleNavGroups(userRoles, hasEmployeeProfile);

  function renderNavGroup(title: string | null, items: NavItem[]) {
    if (items.length === 0) return null;
    return (
      <div key={title ?? "main"} className="space-y-0.5">
        {title && !collapsed && (
          <div className="px-3 pb-1 pt-4 text-[length:0.6875rem] font-medium uppercase tracking-wider text-[color:var(--text-secondary)]">
            {title}
          </div>
        )}
        {title && collapsed && (
          <div
            className="my-2 border-t border-[var(--border-default)]"
            aria-hidden="true"
          />
        )}
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = isNavItemActive(pathname, item.href);
          const visibleChildren = item.children ?? [];
          const hasSubMenu = visibleChildren.length > 0;
          const isExpanded = expandedGroup === item.href;

          let dynamicBadge = item.badge;
          if (
            item.href === "/karyawan/verifikasi-payroll" &&
            payrollPendingCount > 0
          ) {
            dynamicBadge = String(payrollPendingCount);
          } else if (
            item.href === "/karyawan" &&
            payrollRevisionCount > 0 &&
            (userRoles.includes("hr") || userRoles.includes("admin"))
          ) {
            dynamicBadge = String(payrollRevisionCount);
          }

          if (hasSubMenu && !collapsed) {
            const firstTab = visibleChildren[0]?.tab;
            const currentSubTab = isActive ? activeTabParam || firstTab : null;

            return (
              <div key={item.href} className="space-y-0.5">
                <button
                  type="button"
                  onClick={() => toggleGroup(item.href)}
                  aria-expanded={isExpanded}
                  className={`flex w-full min-h-[var(--control-min-height)] items-center justify-between rounded-[var(--control-radius)] px-3 py-1.5 text-body font-medium transition-colors duration-[var(--theme-transition)] ${
                    isActive
                      ? "bg-[var(--action-primary)] text-on-action-primary"
                      : isExpanded
                        ? "bg-[var(--surface-hover)] text-[color:var(--text-primary)]"
                        : "text-[color:var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[color:var(--text-primary)]"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="theme-icon" aria-hidden="true" />
                    <span>{item.label}</span>
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 transition-transform duration-[var(--theme-transition)] ${
                      isExpanded ? "rotate-180" : ""
                    }`}
                    aria-hidden="true"
                  />
                </button>
                {isExpanded && (
                  <div className="ml-5 space-y-0.5 border-l border-[var(--border-strong)] pl-3 py-0.5">
                    {visibleChildren.map((sub) => {
                      const subActive = isActive && currentSubTab === sub.tab;
                      return (
                        <Link
                          key={sub.href}
                          href={sub.href}
                          onClick={onNavigate}
                          className={`flex min-h-[var(--control-min-height)] items-center rounded-[var(--control-radius)] px-3 py-1.5 text-body transition-colors duration-[var(--theme-transition)] ${
                            subActive
                              ? "bg-[var(--surface-selected)] font-medium text-[color:var(--text-primary)]"
                              : "font-normal text-[color:var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[color:var(--text-primary)]"
                          }`}
                        >
                          {sub.label}
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          }

          const targetHref =
            hasSubMenu && visibleChildren[0]
              ? visibleChildren[0].href
              : item.href;

          return (
            <Link
              key={item.href}
              href={targetHref}
              onClick={onNavigate}
              title={collapsed ? item.label : undefined}
              className={`relative flex min-h-[var(--control-min-height)] items-center rounded-[var(--control-radius)] py-1.5 text-body font-medium transition-colors duration-[var(--theme-transition)] ${
                collapsed ? "justify-center px-2" : "justify-between px-3"
              } ${
                isActive
                  ? "bg-[var(--action-primary)] text-on-action-primary"
                  : "text-[color:var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[color:var(--text-primary)]"
              }`}
            >
              <span
                className={`flex items-center ${
                  collapsed ? "justify-center" : "gap-2.5"
                }`}
              >
                <Icon className="theme-icon" aria-hidden="true" />
                {!collapsed && <span>{item.label}</span>}
              </span>
              {dynamicBadge && !collapsed && (
                <span
                  className={`rounded-[var(--control-radius)] border px-1.5 py-0.5 text-[length:0.6875rem] font-medium tabular-nums ${
                    isActive
                      ? "border-[var(--on-action-primary)]/30 text-on-action-primary"
                      : "border-[var(--border-strong)] bg-[var(--surface-raised)] text-[color:var(--text-primary)]"
                  }`}
                >
                  {dynamicBadge}
                </span>
              )}
              {dynamicBadge && collapsed && (
                <span
                  aria-label={`${dynamicBadge} item`}
                  className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[var(--action-primary)]"
                />
              )}
            </Link>
          );
        })}
      </div>
    );
  }

  return (
    <aside
      className={`sticky top-0 flex h-dvh shrink-0 select-none flex-col border-r border-[var(--border-default)] bg-[var(--surface-sunken)] text-[color:var(--text-primary)] transition-all duration-[var(--theme-transition)] ${
        onClose ? "" : "app-sidebar-desktop"
      } ${collapsed ? "w-[4.25rem]" : "w-64"}`}
    >
      {/* Header Brand Sidebar */}
      <div
        className={`flex h-[var(--header-height)] shrink-0 items-center border-b border-[var(--border-default)] ${
          collapsed ? "justify-center px-2" : "justify-between gap-2 px-3"
        }`}
      >
        {onToggleCollapse ? (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? "Buka sidebar" : "Lipat sidebar"}
            title={collapsed ? "Buka sidebar" : "Lipat sidebar"}
            className={`group relative flex min-w-0 items-center rounded-[var(--control-radius)] transition-colors duration-[var(--theme-transition)] ${
              collapsed
                ? "justify-center p-1 hover:bg-[var(--surface-hover)]"
                : "gap-2.5 text-left"
            }`}
          >
            <div className="relative flex h-7 w-7 shrink-0 items-center justify-center">
              {companyLogo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={companyLogo}
                  alt={companyName}
                  className={`h-7 w-7 rounded-[var(--control-radius)] border border-[var(--border-default)] bg-[var(--surface-raised)] object-contain p-0.5 ${
                    collapsed ? "group-hover:opacity-20" : ""
                  }`}
                />
              ) : (
                <div
                  className={`flex h-7 w-7 items-center justify-center rounded-[var(--control-radius)] bg-[var(--action-primary)] text-[length:0.6875rem] font-medium text-on-action-primary ${
                    collapsed ? "group-hover:opacity-20" : ""
                  }`}
                >
                  HP
                </div>
              )}
              {collapsed && (
                <ChevronRight className="pointer-events-none absolute h-4 w-4 text-[color:var(--text-primary)] opacity-0 group-hover:opacity-100" />
              )}
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <div className="truncate text-body font-medium leading-tight text-[color:var(--text-primary)]">
                  HRIS Payroll
                </div>
                <div className="truncate text-[length:0.6875rem] font-normal text-[color:var(--text-secondary)]">
                  {companyName}
                </div>
              </div>
            )}
          </button>
        ) : (
          <div className="flex min-w-0 items-center gap-2.5">
            {companyLogo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={companyLogo}
                alt={companyName}
                className="h-7 w-7 shrink-0 rounded-[var(--control-radius)] border border-[var(--border-default)] bg-[var(--surface-raised)] object-contain p-0.5"
              />
            ) : (
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--control-radius)] bg-[var(--action-primary)] text-[length:0.6875rem] font-medium text-on-action-primary">
                HP
              </div>
            )}
            <div className="min-w-0">
              <div className="truncate text-body font-medium leading-tight text-[color:var(--text-primary)]">
                HRIS Payroll
              </div>
              <div className="truncate text-[length:0.6875rem] font-normal text-[color:var(--text-secondary)]">
                {companyName}
              </div>
            </div>
          </div>
        )}
        {onToggleCollapse && !collapsed && (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Lipat sidebar ke ikon"
            title="Lipat sidebar ke ikon"
            className="hidden h-7 w-7 shrink-0 items-center justify-center rounded-[var(--control-radius)] border border-[var(--border-strong)] bg-[var(--surface-raised)] text-[var(--text-secondary)] transition-colors duration-[var(--theme-transition)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] lg:inline-flex"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup menu"
            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-[var(--control-radius)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] lg:hidden"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Daftar Menu */}
      <nav
        aria-label="Navigasi utama"
        className={`flex-1 overflow-y-auto py-2.5 safe-area-bottom ${
          collapsed ? "px-2" : "px-2.5"
        }`}
      >
        {navGroups.map((grp) => renderNavGroup(grp.title, grp.items))}
      </nav>
    </aside>
  );
}

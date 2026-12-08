"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  Building2,
  MapPin,
  FileText,
  Wallet,
  Receipt,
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
  BookOpen,
  X,
} from "lucide-react";

interface SidebarProps {
  companyName: string;
  companyLogo?: string;
  userName: string;
  userRoles: string[];
  hasEmployeeProfile?: boolean;
  onNavigate?: () => void;
  onClose?: () => void;
}

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
  roles?: string[];
}

const PORTAL_NAV: NavItem[] = [
  { label: "Portal Saya", href: "/portal", icon: UserCircle2 },
];

const MAIN_NAV: NavItem[] = [
  {
    label: "Ringkasan",
    href: "/",
    icon: LayoutDashboard,
    roles: ["admin", "owner", "hr", "finance", "marketing", "manajer"],
  },
  {
    label: "Karyawan",
    href: "/karyawan",
    icon: Users,
    roles: ["admin", "owner", "hr", "finance", "manajer"],
  },
  {
    label: "Client",
    href: "/clients",
    icon: Building2,
    roles: ["admin", "owner", "hr", "finance", "marketing", "manajer"],
  },
  {
    label: "Penempatan",
    href: "/penempatan",
    icon: MapPin,
    roles: ["admin", "owner", "hr", "finance", "manajer"],
  },
  {
    label: "Kontrak",
    href: "/kontrak",
    icon: FileText,
    roles: ["admin", "owner", "hr", "finance", "marketing", "manajer"],
  },
  {
    label: "Absensi",
    href: "/absensi",
    icon: Clock,
    roles: ["admin", "owner", "hr", "finance", "manajer"],
  },
  {
    label: "Cuti & Lembur",
    href: "/cuti-lembur",
    icon: CalendarClock,
    roles: ["admin", "owner", "hr", "finance", "manajer"],
  },
];

const FINANCE_NAV: NavItem[] = [
  {
    label: "Payroll",
    href: "/payroll",
    icon: Wallet,
    roles: ["admin", "owner", "hr", "finance", "manajer"],
  },
  {
    label: "Kasbon",
    href: "/kasbon",
    icon: WalletCards,
    roles: ["admin", "owner", "finance", "hr", "manajer"],
  },
  {
    label: "Reimbursement",
    href: "/reimbursement",
    icon: ReceiptText,
    roles: ["admin", "owner", "finance", "hr", "manajer"],
  },
  {
    label: "Billing",
    href: "/billing",
    icon: Receipt,
    roles: ["admin", "owner", "finance", "manajer"],
  },
  {
    label: "Kas dan bank",
    href: "/kas-bank",
    icon: Landmark,
    roles: ["admin", "owner", "finance", "manajer"],
  },
  {
    label: "Pajak & BPJS",
    href: "/pajak-bpjs",
    icon: ShieldCheck,
    roles: ["admin", "owner", "finance", "hr", "manajer"],
  },
  {
    label: "Akuntansi (GL)",
    href: "/akuntansi",
    icon: BookOpen,
    roles: ["admin", "owner", "finance", "manajer"],
  },
];

const OTHER_NAV: NavItem[] = [
  {
    label: "Laporan",
    href: "/laporan",
    icon: BarChart3,
    roles: ["admin", "owner", "hr", "finance", "manajer"],
  },
  {
    label: "Pengaturan",
    href: "/pengaturan",
    icon: Settings,
    roles: ["admin", "owner", "hr", "finance"],
  },
];

function getInitials(name: string): string {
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
  onNavigate,
  onClose,
}: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const isEmployeeOnly =
    userRoles.length > 0 && userRoles.every((r) => r === "karyawan");

  function canSee(item: NavItem): boolean {
    if (!item.roles) return true;
    if (userRoles.includes("admin")) return true;
    return item.roles.some((r) => userRoles.includes(r));
  }

  function renderNavGroup(title: string | null, items: NavItem[]) {
    const visible = items.filter(canSee);
    if (visible.length === 0) return null;
    return (
      <div className="space-y-1">
        {title && (
          <div className="px-3 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            {title}
          </div>
        )}
        {visible.map((item) => {
          const Icon = item.icon;
          const isActive =
            item.href === "/"
              ? pathname === "/"
              : pathname === item.href || pathname.startsWith(`${item.href}/`);

          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              className={`flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition ${
                isActive
                  ? "bg-zinc-900 text-white"
                  : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </span>
              {item.badge && (
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                    isActive
                      ? "bg-zinc-700 text-zinc-200"
                      : "bg-zinc-100 text-zinc-500"
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </Link>
          );
        })}
      </div>
    );
  }

  return (
    <aside className="sticky top-0 flex h-dvh w-64 shrink-0 flex-col border-r border-zinc-200 bg-white">
      <div className="flex items-center justify-between gap-2 border-b border-zinc-200 px-4 py-4">
        <div className="flex min-w-0 items-center gap-3">
          {companyLogo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={companyLogo}
              alt={companyName}
              className="h-9 w-9 shrink-0 rounded-lg border border-zinc-200 bg-white object-contain p-0.5"
            />
          ) : (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-zinc-900 text-xs font-bold text-white">
              HP
            </div>
          )}
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold text-zinc-900">
              HRIS Payroll
            </div>
            <div className="truncate text-xs text-zinc-500">{companyName}</div>
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup menu"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-3">
        {isEmployeeOnly ? (
          renderNavGroup("Portal Karyawan", PORTAL_NAV)
        ) : (
          <>
            {renderNavGroup(null, MAIN_NAV)}
            {renderNavGroup("Keuangan", FINANCE_NAV)}
            {renderNavGroup("Lainnya", OTHER_NAV)}
            {hasEmployeeProfile && renderNavGroup("Pribadi", PORTAL_NAV)}
          </>
        )}
      </nav>

      <div className="border-t border-zinc-200 p-3">
        <div className="flex items-center justify-between gap-2 rounded-lg bg-zinc-50 px-3 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-zinc-200 text-xs font-semibold text-zinc-700">
              {getInitials(userName)}
            </div>
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-zinc-900">
                {userName}
              </div>
              <div className="truncate text-[11px] uppercase text-zinc-500">
                {userRoles.join(", ")}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Keluar"
            className="rounded-md p-1.5 text-zinc-500 transition hover:bg-zinc-200 hover:text-zinc-900"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </aside>
  );
}

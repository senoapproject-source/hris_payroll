import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/auth";
import { getAllNumberingConfigs } from "@/lib/numbering";
import { getCompanyProfile } from "@/lib/company";
import { AppShell } from "@/components/AppShell";
import {
  SettingsManager,
  type UserItem,
  type AuditLogItem,
} from "@/components/settings/SettingsManager";
import type { RuleVersionItem } from "@/components/settings/PayrollRulesPanel";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const session = await requireSession(["admin", "owner", "hr", "finance"]);
  const isAdmin = session.roles.includes("admin");
  const canViewUsersAudit = isAdmin || session.roles.includes("owner");

  const [
    rawUsers,
    rawUnlinkedEmployees,
    rawLogs,
    rawRules,
    numberingConfigs,
    companyProfile,
  ] = await Promise.all([
    canViewUsersAudit
      ? prisma.user.findMany({
          orderBy: { name: "asc" },
          include: {
            employee: { select: { nik: true } },
            userRoles: { include: { role: { select: { code: true } } } },
          },
        })
      : Promise.resolve([]),
    isAdmin
      ? prisma.employee.findMany({
          where: { deletedAt: null, status: "aktif", user: null },
          orderBy: { fullName: "asc" },
          select: { id: true, nik: true, fullName: true, email: true },
        })
      : Promise.resolve([]),
    canViewUsersAudit
      ? prisma.auditLog.findMany({
          orderBy: { occurredAt: "desc" },
          take: 50,
          include: {
            user: { select: { name: true, email: true } },
          },
        })
      : Promise.resolve([]),
    prisma.ruleVersion.findMany({
      orderBy: [
        { ruleType: "asc" },
        { ruleCode: "asc" },
        { effectiveFrom: "desc" },
      ],
      include: { verifier: { select: { name: true } } },
    }),
    getAllNumberingConfigs(),
    getCompanyProfile(),
  ]);

  const users: UserItem[] = rawUsers.map((u) => ({
    id: u.id.toString(),
    name: u.name,
    email: u.email,
    employeeNik: u.employee?.nik ?? null,
    isActive: u.isActive,
    lastLoginAt: u.lastLoginAt?.toISOString() || null,
    roles: u.userRoles.map((ur) => ur.role.code),
  }));

  const unlinkedEmployees = rawUnlinkedEmployees.map((e) => ({
    id: e.id.toString(),
    nik: e.nik,
    fullName: e.fullName,
    email: e.email,
  }));

  const auditLogs: AuditLogItem[] = rawLogs.map((l) => ({
    id: l.id.toString(),
    occurredAt: l.occurredAt.toISOString(),
    userName: l.user ? l.user.name : "Sistem",
    action: l.action,
    entity: l.entity,
    entityId: l.entityId,
    ipAddress: l.ipAddress,
  }));

  const ruleVersions: RuleVersionItem[] = rawRules.map((r) => ({
    id: r.id.toString(),
    ruleType: r.ruleType,
    ruleCode: r.ruleCode,
    valueNumeric: r.valueNumeric !== null ? r.valueNumeric.toString() : null,
    bracketCount: Array.isArray(r.valueJson) ? r.valueJson.length : 0,
    effectiveFrom: r.effectiveFrom.toISOString(),
    effectiveTo: r.effectiveTo ? r.effectiveTo.toISOString() : null,
    sourceRef: r.sourceRef,
    verifierName: r.verifier?.name ?? null,
  }));

  return (
    <AppShell session={session} breadcrumb="Beranda / Pengaturan">
      <SettingsManager
        users={users}
        unlinkedEmployees={unlinkedEmployees}
        currentUserId={session.id.toString()}
        auditLogs={auditLogs}
        ruleVersions={ruleVersions}
        initialCompanyProfile={companyProfile}
        initialNumberingConfigs={numberingConfigs}
        isAdmin={isAdmin}
        userRoles={session.roles}
      />
    </AppShell>
  );
}

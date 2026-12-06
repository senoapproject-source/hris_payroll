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
  const session = await requireSession(["admin", "hr", "finance"]);
  const isAdmin = session.roles.includes("admin");

  const [rawUsers, rawLogs, rawRules, numberingConfigs, companyProfile] =
    await Promise.all([
      prisma.user.findMany({
        orderBy: { name: "asc" },
        include: {
          userRoles: { include: { role: { select: { code: true } } } },
        },
      }),
      prisma.auditLog.findMany({
        orderBy: { occurredAt: "desc" },
        take: 50,
        include: {
          user: { select: { name: true, email: true } },
        },
      }),
      prisma.ruleVersion.findMany({
        orderBy: [{ ruleType: "asc" }, { ruleCode: "asc" }, { effectiveFrom: "desc" }],
        include: { verifier: { select: { name: true } } },
      }),
      getAllNumberingConfigs(),
      getCompanyProfile(),
    ]);

  const users: UserItem[] = rawUsers.map((u) => ({
    id: u.id.toString(),
    name: u.name,
    email: u.email,
    isActive: u.isActive,
    lastLoginAt: u.lastLoginAt?.toISOString() || null,
    roles: u.userRoles.map((ur) => ur.role.code),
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
        auditLogs={auditLogs}
        ruleVersions={ruleVersions}
        initialCompanyProfile={companyProfile}
        initialNumberingConfigs={numberingConfigs}
        isAdmin={isAdmin}
      />
    </AppShell>
  );
}

import { Prisma } from "@prisma/client";
import { prisma } from "./db";

export type AuditAction =
  | "CREATE"
  | "UPDATE"
  | "DELETE"
  | "LOCK"
  | "APPROVE"
  | "REJECT"
  | "LOGIN"
  | "LOGOUT"
  | "IMPORT"
  | "EXPORT";

export interface AuditLogInput {
  userId?: bigint | null;
  action: AuditAction | string;
  entity: string;
  entityId: string | number | bigint;
  before?: unknown;
  after?: unknown;
  ipAddress?: string | null;
}

function sanitizeJson(value: unknown): Prisma.InputJsonValue | undefined {
  if (value === undefined || value === null) return undefined;
  return JSON.parse(
    JSON.stringify(value, (_key, val) => {
      if (typeof val === "bigint") return val.toString();
      if (val instanceof Uint8Array || Buffer.isBuffer(val)) return "[ENCRYPTED]";
      return val;
    })
  ) as Prisma.InputJsonValue;
}

/**
 * Mencatat jejak perubahan ke tabel append-only `audit_logs`.
 * Data sensitif bertipe Buffer/Uint8Array otomatis disamarkan menjadi "[ENCRYPTED]".
 */
export async function recordAuditLog(
  input: AuditLogInput,
  tx?: Prisma.TransactionClient
) {
  const client = tx ?? prisma;
  return client.auditLog.create({
    data: {
      userId: input.userId ?? null,
      action: input.action,
      entity: input.entity,
      entityId: String(input.entityId),
      beforeJson: sanitizeJson(input.before),
      afterJson: sanitizeJson(input.after),
      ipAddress: input.ipAddress ?? null,
    },
  });
}

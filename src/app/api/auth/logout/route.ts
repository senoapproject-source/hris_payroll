import { NextRequest, NextResponse } from "next/server";
import { clearSessionCookie, getSession, getTrustedClientIp } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";

export async function POST(req: NextRequest) {
  const session = await getSession();
  const ipAddress = getTrustedClientIp(req.headers);
  const revokeAll = new URL(req.url).searchParams.get("all") === "1";

  if (session) {
    await recordAuditLog({
      userId: session.id,
      action: revokeAll ? "LOGOUT_ALL_DEVICES" : "LOGOUT",
      entity: "users",
      entityId: session.id,
      ipAddress,
    });
  }

  await clearSessionCookie(
    revokeAll && session ? { revokeAllForUserId: session.id } : undefined
  );
  return NextResponse.json({ ok: true });
}

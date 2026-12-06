import { NextRequest, NextResponse } from "next/server";
import { clearSessionCookie, getSession } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";

export async function POST(req: NextRequest) {
  const session = await getSession();
  const ipAddress =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    null;

  if (session) {
    await recordAuditLog({
      userId: session.id,
      action: "LOGOUT",
      entity: "users",
      entityId: session.id,
      ipAddress,
    });
  }

  await clearSessionCookie();
  return NextResponse.json({ ok: true });
}

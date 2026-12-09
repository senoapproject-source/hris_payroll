import crypto from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "./db";
import { isInitialSetupCompleted } from "./numbering";
import { normalizeThemePreference, type ThemePreference } from "./theme";

export const SESSION_COOKIE_NAME = "hris_session";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 8; // 8 jam

export type RoleCode =
  | "admin"
  | "owner"
  | "hr"
  | "finance"
  | "marketing"
  | "manajer"
  | "karyawan";

export interface SessionUser {
  id: bigint;
  employeeId: bigint | null;
  name: string;
  email: string;
  roles: RoleCode[];
  hasTotp?: boolean;
  theme: ThemePreference;
}

interface SessionPayload {
  uid: string;
  exp: number;
  sid?: string;
}

/**
 * Mengambil IP klien dari header proxy tepercaya (Vercel x-vercel-forwarded-for / x-real-ip)
 * sebelum fallback ke x-forwarded-for agar tidak mudah dipalsukan oleh header injeksi klien.
 */
export function getTrustedClientIp(headers: Headers): string | null {
  const vercelIp = headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim();
  if (vercelIp) return vercelIp;
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  const fwd = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return fwd || null;
}

function getAuthSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("AUTH_SECRET minimal 32 karakter harus diset di environment variable.");
  }
  return secret;
}

function signPayload(data: string): string {
  return crypto
    .createHmac("sha256", getAuthSecret())
    .update(data)
    .digest("base64url");
}

function hashSessionToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export function createSessionToken(userId: bigint): {
  token: string;
  expiresAt: Date;
} {
  const exp = Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SECONDS;
  const payload: SessionPayload = {
    uid: userId.toString(),
    exp,
    sid: crypto.randomBytes(16).toString("hex"),
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = signPayload(encoded);
  return {
    token: `${encoded}.${sig}`,
    expiresAt: new Date(exp * 1000),
  };
}

export function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;

  const [encoded, sig] = parts;
  const expected = signPayload(encoded);
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expected);

  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as SessionPayload;

    if (!parsed.uid || typeof parsed.exp !== "number") return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function setSessionCookie(
  userId: bigint,
  meta?: { ipAddress?: string | null; userAgent?: string | null }
): Promise<void> {
  const { token, expiresAt } = createSessionToken(userId);
  const tokenHash = hashSessionToken(token);

  await prisma.userSession.create({
    data: {
      userId,
      tokenHash,
      ipAddress: meta?.ipAddress?.slice(0, 64) ?? null,
      userAgent: meta?.userAgent?.slice(0, 255) ?? null,
      expiresAt,
    },
  });

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function clearSessionCookie(opts?: {
  revokeAllForUserId?: bigint;
}): Promise<void> {
  const cookieStore = await cookies();
  const currentToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;

  if (opts?.revokeAllForUserId) {
    await prisma.userSession.updateMany({
      where: { userId: opts.revokeAllForUserId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  } else if (currentToken) {
    const tokenHash = hashSessionToken(currentToken);
    await prisma.userSession.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  cookieStore.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

/**
 * Mengambil user aktif beserta role terbarunya & memvalidasi status sesi di server (revocable session).
 */
export async function getSession(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const payload = verifySessionToken(token);
  if (!payload) return null;

  let userId: bigint;
  try {
    userId = BigInt(payload.uid);
  } catch {
    return null;
  }

  // Untuk token baru yang memiliki sid, wajib terdaftar aktif & belum dicabut (revoked) di user_sessions
  if (payload.sid) {
    const tokenHash = hashSessionToken(token);
    const dbSession = await prisma.userSession.findUnique({
      where: { tokenHash },
      select: { revokedAt: true, expiresAt: true },
    });
    if (
      !dbSession ||
      dbSession.revokedAt !== null ||
      dbSession.expiresAt.getTime() < Date.now()
    ) {
      return null;
    }
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      employeeId: true,
      name: true,
      email: true,
      isActive: true,
      totpSecret: true,
      themeStyle: true,
      themeMode: true,
      themeLocked: true,
      userRoles: {
        select: {
          role: { select: { code: true } },
        },
      },
    },
  });

  if (!user || !user.isActive) return null;

  return {
    id: user.id,
    employeeId: user.employeeId,
    name: user.name,
    email: user.email,
    roles: user.userRoles.map((ur) => ur.role.code as RoleCode),
    hasTotp: Boolean(user.totpSecret),
    theme: normalizeThemePreference({
      themeStyle: user.themeStyle,
      themeMode: user.themeMode,
      themeLocked: user.themeLocked,
    }),
  };
}

export function hasAnyRole(session: SessionUser, allowed: RoleCode[]): boolean {
  if (session.roles.includes("admin")) return true;
  return allowed.some((r) => session.roles.includes(r));
}

export function isEmployeeOnly(session: SessionUser): boolean {
  return (
    session.roles.length > 0 &&
    session.roles.every((r) => r === "karyawan")
  );
}

export async function requireSession(allowedRoles?: RoleCode[]): Promise<SessionUser> {
  const [session, setupDone] = await Promise.all([
    getSession(),
    isInitialSetupCompleted(),
  ]);
  if (!session) {
    redirect("/login");
  }
  if (!setupDone) {
    redirect("/setup");
  }
  if (allowedRoles && allowedRoles.length > 0 && !hasAnyRole(session, allowedRoles)) {
    redirect(isEmployeeOnly(session) ? "/portal" : "/?error=forbidden");
  }
  return session;
}

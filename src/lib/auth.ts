import crypto from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "./db";
import { isInitialSetupCompleted } from "./numbering";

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
}

interface SessionPayload {
  uid: string;
  exp: number;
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

export function createSessionToken(userId: bigint): string {
  const payload: SessionPayload = {
    uid: userId.toString(),
    exp: Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = signPayload(encoded);
  return `${encoded}.${sig}`;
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

export async function setSessionCookie(userId: bigint): Promise<void> {
  const token = createSessionToken(userId);
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

/**
 * Mengambil user aktif beserta role terbarunya dari database berdasarkan cookie sesi.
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

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      employeeId: true,
      name: true,
      email: true,
      isActive: true,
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

/**
 * Guard untuk halaman Server Component. Redirect ke /login jika belum login.
 */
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

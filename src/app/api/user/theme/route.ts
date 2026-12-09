import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  DEFAULT_THEME_PREFERENCE,
  normalizeThemePreference,
  validateThemePatch,
} from "@/lib/theme";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { authenticated: false, ...DEFAULT_THEME_PREFERENCE },
      { status: 200 }
    );
  }

  return NextResponse.json(
    { authenticated: true, ...session.theme },
    { status: 200 }
  );
}

export async function PATCH(request: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { error: "Silakan login untuk menyimpan preferensi tampilan." },
      { status: 401 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Format JSON tidak valid." },
      { status: 400 }
    );
  }

  const parsed = validateThemePatch(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const updated = await prisma.user.update({
    where: { id: session.id },
    data: {
      ...(parsed.data.themeStyle !== undefined
        ? { themeStyle: parsed.data.themeStyle }
        : {}),
      ...(parsed.data.themeMode !== undefined
        ? { themeMode: parsed.data.themeMode }
        : {}),
      ...(parsed.data.themeLocked !== undefined
        ? { themeLocked: parsed.data.themeLocked }
        : {}),
    },
    select: {
      themeStyle: true,
      themeMode: true,
      themeLocked: true,
    },
  });

  const pref = normalizeThemePreference(updated);
  return NextResponse.json({ authenticated: true, ...pref }, { status: 200 });
}

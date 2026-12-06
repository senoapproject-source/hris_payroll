import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";

export interface WilayahOption {
  code: string;
  name: string;
}

const cache = new Map<string, WilayahOption[]>();
const postalCache = new Map<string, string[]>();

const VALID_LEVELS = new Set([
  "provinces",
  "regencies",
  "districts",
  "villages",
  "postal",
]);
const VALID_PARENT_REGEX = /^\d{2}(\.\d{2}){0,2}$/;

function normText(s: string): string {
  return s
    .toLowerCase()
    .replace(/^(kota administrasi|kabupaten administrasi|kota|kabupaten|kab\.?)\s+/i, "")
    .replace(/[^a-z0-9]/g, "");
}

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const level = searchParams.get("level") || "";
  const parent = searchParams.get("parent") || "";

  if (!VALID_LEVELS.has(level)) {
    return NextResponse.json({ error: "Parameter level tidak valid." }, { status: 400 });
  }

  if (level === "postal") {
    const village = (searchParams.get("village") || "").trim();
    const district = (searchParams.get("district") || "").trim();
    if (!village) {
      return NextResponse.json({ data: [] });
    }

    const pKey = `${normText(village)}:${normText(district)}`;
    const cachedPostal = postalCache.get(pKey);
    if (cachedPostal) {
      return NextResponse.json({ data: cachedPostal });
    }

    try {
      const url = `https://alamat.thecloudalert.com/api/cari/index/?keyword=${encodeURIComponent(village)}`;
      const res = await fetch(url, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) {
        return NextResponse.json({ data: [] });
      }
      const json = (await res.json()) as {
        result?: {
          desakel?: string;
          kecamatan?: string;
          kodepos?: string;
        }[];
      };
      const vNorm = normText(village);
      const dNorm = normText(district);
      const rows = json.result || [];

      const exact = rows.filter(
        (r) =>
          normText(r.desakel || "") === vNorm &&
          (!dNorm || normText(r.kecamatan || "") === dNorm)
      );
      const pool = exact.length > 0 ? exact : rows.filter((r) => normText(r.desakel || "") === vNorm);
      const codes = Array.from(
        new Set(
          pool
            .map((r) => String(r.kodepos || "").trim())
            .filter((c) => /^\d{5}$/.test(c))
        )
      );

      postalCache.set(pKey, codes);
      return NextResponse.json({ data: codes });
    } catch {
      return NextResponse.json({ data: [] });
    }
  }

  if (level !== "provinces" && !VALID_PARENT_REGEX.test(parent)) {
    return NextResponse.json({ error: "Parameter parent tidak valid." }, { status: 400 });
  }

  const cacheKey = level === "provinces" ? "provinces" : `${level}:${parent}`;
  const cached = cache.get(cacheKey);
  if (cached) {
    return NextResponse.json({ data: cached });
  }

  const upstreamUrl =
    level === "provinces"
      ? "https://wilayah.id/api/provinces.json"
      : `https://wilayah.id/api/${level}/${parent}.json`;

  try {
    const res = await fetch(upstreamUrl, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: "Gagal mengambil data wilayah." },
        { status: 502 }
      );
    }

    const json = (await res.json()) as {
      data?: { code: string; name: string }[];
    };
    const items: WilayahOption[] = (json.data || [])
      .map((item) => ({
        code: String(item.code).trim(),
        name: String(item.name).trim(),
      }))
      .sort((a, b) => a.name.localeCompare(b.name, "id"));

    cache.set(cacheKey, items);
    return NextResponse.json({ data: items });
  } catch {
    return NextResponse.json(
      { error: "Layanan wilayah sedang tidak dapat dijangkau." },
      { status: 502 }
    );
  }
}

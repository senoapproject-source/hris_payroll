/**
 * Pencarian bergaya SQL `LIKE '%term%'` (mendukung wildcard `%` eksplisit maupun multi-kata).
 * Semua token pada query harus cocok (case-insensitive) terhadap salah satu field baris data.
 */
export function matchesSearch(
  query: string,
  ...fields: Array<string | number | bigint | null | undefined>
): boolean {
  const raw = query.trim().toLowerCase();
  if (!raw) return true;

  const tokens = raw
    .split(/[%+\s]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  if (tokens.length === 0) return true;

  const haystack = fields
    .filter((f) => f !== null && f !== undefined)
    .map((f) => String(f).toLowerCase())
    .join(" ");

  return tokens.every((token) => haystack.includes(token));
}

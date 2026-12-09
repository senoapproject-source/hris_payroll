#!/usr/bin/env node
/**
 * Guard pencegahan regresi tema & mode gelap (Fase 16):
 * 1. Melarang nilai warna langsung (hex/rgb/hsl) & kelas warna tetap (bg-white, text-black, text-gray-500, dll.)
 *    pada komponen shell, primitif UI, tabel, dan halaman utama yang sudah ditokenisasi.
 * 2. Memverifikasi rasio kontras WCAG (>= 4.5:1) untuk semua pasangan token teks & latar di mode terang & gelap.
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();

const STRICT_FILES = [
  "src/components/AppShellClient.tsx",
  "src/components/AppSidebar.tsx",
  "src/components/PageHeader.tsx",
  "src/components/SpreadsheetTable.tsx",
  "src/components/ui/primitives.tsx",
  "src/components/theme/ThemeSettingsDialog.tsx",
  "src/app/page.tsx",
];

const FORBIDDEN_PATTERNS = [
  {
    name: "Hardcoded hex color",
    regex: /#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/g,
  },
  {
    name: "Hardcoded rgb()/hsl() color",
    regex: /\b(?:rgba?|hsla?)\s*\(/g,
  },
  {
    name: "Static Tailwind color class (bg-white/text-black/bg-zinc/text-gray/etc.)",
    regex:
      /\b(?:odd:|even:|hover:|focus:|group-hover:)?(?:bg|text|border)-(?:white|black|(?:zinc|gray|slate|neutral|stone|sky|blue|amber|red|emerald|green)-\d{2,3}(?:\/\d+)?)\b/g,
  },
  {
    name: "Ambiguous Tailwind v4 text-[var(--text-body)] (gunakan class text-body)",
    regex: /text-\[var\(--text-body\)\]/g,
  },
];

let hasFailure = false;

console.log("1) Memeriksa larangan warna langsung & kelas warna tetap...");
for (const relPath of STRICT_FILES) {
  const fullPath = path.join(ROOT, relPath);
  if (!fs.existsSync(fullPath)) continue;
  const content = fs.readFileSync(fullPath, "utf8");
  const lines = content.split(/\r?\n/);

  lines.forEach((line, idx) => {
    for (const rule of FORBIDDEN_PATTERNS) {
      const matches = line.match(rule.regex);
      if (matches) {
        hasFailure = true;
        console.error(
          `  [FAIL] ${relPath}:${idx + 1} — ${rule.name}: ${matches.join(", ")}`
        );
      }
    }
  });
}

if (!hasFailure) {
  console.log(`  [OK] ${STRICT_FILES.length} file inti bersih dari warna hardcoded.`);
}

// 2) Pemeriksaan kontras WCAG >= 4.5:1 pada pasangan token terang & gelap
function hexToRgb(hex) {
  const clean = hex.replace("#", "").trim();
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean;
  const num = parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function relativeLuminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fgHex, bgHex) {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

const PALETTES = {
  light: {
    "surface-base": "#F5F5F5",
    "surface-raised": "#FFFFFF",
    "surface-sunken": "#EBEBEB",
    "surface-row-alt": "#FAFAFA",
    "surface-hover": "#E5E5E5",
    "text-primary": "#171717",
    "text-secondary": "#525252",
    "action-primary": "#171717",
    "on-action-primary": "#FFFFFF",
    "status-error": "#B91C1C",
  },
  dark: {
    "surface-base": "#0A0A0A",
    "surface-raised": "#141414",
    "surface-sunken": "#1C1C1C",
    "surface-row-alt": "#181818",
    "surface-hover": "#222222",
    "text-primary": "#FAFAFA",
    "text-secondary": "#A3A3A3",
    "action-primary": "#FAFAFA",
    "on-action-primary": "#0A0A0A",
    "status-error": "#F87171",
  },
};

const PAIRS = [
  ["text-primary", "surface-base"],
  ["text-primary", "surface-raised"],
  ["text-primary", "surface-sunken"],
  ["text-primary", "surface-row-alt"],
  ["text-primary", "surface-hover"],
  ["text-secondary", "surface-base"],
  ["text-secondary", "surface-raised"],
  ["text-secondary", "surface-sunken"],
  ["text-secondary", "surface-row-alt"],
  ["on-action-primary", "action-primary"],
  ["status-error", "surface-base"],
  ["status-error", "surface-raised"],
];

console.log("2) Memeriksa rasio kontras WCAG (>= 4.5:1) mode terang & gelap...");
for (const [mode, tokens] of Object.entries(PALETTES)) {
  for (const [fg, bg] of PAIRS) {
    const ratio = contrastRatio(tokens[fg], tokens[bg]);
    if (ratio < 4.5) {
      hasFailure = true;
      console.error(
        `  [FAIL] [${mode}] ${fg} (${tokens[fg]}) di atas ${bg} (${tokens[bg]}) = ${ratio.toFixed(2)}:1 (< 4.5:1)`
      );
    }
  }
}

if (!hasFailure) {
  console.log(
    `  [OK] Semua ${PAIRS.length * 2} pasangan token lolos kontras WCAG >= 4.5:1.`
  );
  process.exit(0);
} else {
  process.exit(1);
}

export type ThemeStyle = "software" | "web";
export type ThemeMode = "light" | "dark" | "system";
export type ResolvedThemeMode = "light" | "dark";

export interface ThemePreference {
  themeStyle: ThemeStyle;
  themeMode: ThemeMode;
  themeLocked: boolean;
}

export const THEME_STORAGE_KEY = "hris_theme_pref_v1";
export const THEME_COLOR_LIGHT = "#F5F5F5";
export const THEME_COLOR_DARK = "#0A0A0A";

export const DEFAULT_THEME_PREFERENCE: ThemePreference = {
  themeStyle: "software",
  themeMode: "system",
  themeLocked: false,
};

export function isValidThemeStyle(value: unknown): value is ThemeStyle {
  return value === "software" || value === "web";
}

export function isValidThemeMode(value: unknown): value is ThemeMode {
  return value === "light" || value === "dark" || value === "system";
}

export function normalizeThemePreference(input: unknown): ThemePreference {
  if (!input || typeof input !== "object") {
    return { ...DEFAULT_THEME_PREFERENCE };
  }
  const obj = input as Record<string, unknown>;
  return {
    themeStyle: isValidThemeStyle(obj.themeStyle)
      ? obj.themeStyle
      : DEFAULT_THEME_PREFERENCE.themeStyle,
    themeMode: isValidThemeMode(obj.themeMode)
      ? obj.themeMode
      : DEFAULT_THEME_PREFERENCE.themeMode,
    themeLocked:
      typeof obj.themeLocked === "boolean"
        ? obj.themeLocked
        : DEFAULT_THEME_PREFERENCE.themeLocked,
  };
}

export function validateThemePatch(
  input: unknown
):
  | { ok: true; data: Partial<ThemePreference> }
  | { ok: false; error: string } {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, error: "Payload preferensi tema tidak valid." };
  }
  const obj = input as Record<string, unknown>;
  const data: Partial<ThemePreference> = {};

  if ("themeStyle" in obj) {
    if (!isValidThemeStyle(obj.themeStyle)) {
      return {
        ok: false,
        error: "Tema harus bernilai 'software' atau 'web'.",
      };
    }
    data.themeStyle = obj.themeStyle;
  }

  if ("themeMode" in obj) {
    if (!isValidThemeMode(obj.themeMode)) {
      return {
        ok: false,
        error: "Mode harus bernilai 'light', 'dark', atau 'system'.",
      };
    }
    data.themeMode = obj.themeMode;
  }

  if ("themeLocked" in obj) {
    if (typeof obj.themeLocked !== "boolean") {
      return {
        ok: false,
        error: "Kunci tema harus berupa boolean.",
      };
    }
    data.themeLocked = obj.themeLocked;
  }

  if (Object.keys(data).length === 0) {
    return { ok: false, error: "Tidak ada perubahan preferensi yang dikirim." };
  }

  return { ok: true, data };
}

export function resolveThemeMode(
  mode: ThemeMode,
  systemPrefersDark: boolean,
  themeLocked = false,
  lockedModeFallback: ResolvedThemeMode = "light"
): ResolvedThemeMode {
  if (mode === "light") return "light";
  if (mode === "dark") return "dark";
  if (themeLocked) return lockedModeFallback;
  return systemPrefersDark ? "dark" : "light";
}

export function getThemeColorForMode(mode: ResolvedThemeMode): string {
  return mode === "dark" ? THEME_COLOR_DARK : THEME_COLOR_LIGHT;
}

/**
 * Script ES5 inline untuk dipasang di <head> sebelum render pertama.
 * Memasang data-theme, data-mode, dan meta theme-color tanpa kedipan (FOUC).
 */
export function getNoFlashInitScript(): string {
  return `(function(){try{var k="${THEME_STORAGE_KEY}";var raw=window.localStorage.getItem(k);var p=raw?JSON.parse(raw):null;var style=(p&&(p.themeStyle==="software"||p.themeStyle==="web"))?p.themeStyle:"software";var mode=(p&&(p.themeMode==="light"||p.themeMode==="dark"||p.themeMode==="system"))?p.themeMode:"system";var locked=Boolean(p&&p.themeLocked);var sysDark=window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches;var resolved=mode==="light"?"light":mode==="dark"?"dark":locked?"light":(sysDark?"dark":"light");var el=document.documentElement;el.setAttribute("data-theme",style);el.setAttribute("data-mode",resolved);el.setAttribute("data-theme-locked",locked?"true":"false");var color=resolved==="dark"?"${THEME_COLOR_DARK}":"${THEME_COLOR_LIGHT}";var m=document.querySelector('meta[name="theme-color"]');if(!m){m=document.createElement("meta");m.setAttribute("name","theme-color");document.head.appendChild(m);}m.setAttribute("content",color);}catch(e){var r=document.documentElement;r.setAttribute("data-theme","software");r.setAttribute("data-mode","light");}})();`;
}

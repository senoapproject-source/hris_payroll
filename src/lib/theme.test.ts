import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_THEME_PREFERENCE,
  THEME_COLOR_DARK,
  THEME_COLOR_LIGHT,
  getNoFlashInitScript,
  getThemeColorForMode,
  normalizeThemePreference,
  resolveThemeMode,
  validateThemePatch,
} from "./theme";

test("default theme preference is software + system + unlocked", () => {
  assert.deepEqual(DEFAULT_THEME_PREFERENCE, {
    themeStyle: "software",
    themeMode: "system",
    themeLocked: false,
  });
});

test("normalizeThemePreference falls back safely on invalid values", () => {
  assert.deepEqual(normalizeThemePreference(null), DEFAULT_THEME_PREFERENCE);
  assert.deepEqual(
    normalizeThemePreference({
      themeStyle: "invalid",
      themeMode: "neon",
      themeLocked: "yes",
    }),
    DEFAULT_THEME_PREFERENCE
  );
  assert.deepEqual(
    normalizeThemePreference({
      themeStyle: "web",
      themeMode: "dark",
      themeLocked: true,
    }),
    { themeStyle: "web", themeMode: "dark", themeLocked: true }
  );
});

test("validateThemePatch validates partial updates and rejects invalid payloads", () => {
  assert.equal(validateThemePatch({}).ok, false);
  assert.equal(validateThemePatch({ themeStyle: "classic" }).ok, false);
  assert.equal(validateThemePatch({ themeMode: "sepia" }).ok, false);
  assert.equal(validateThemePatch({ themeLocked: 1 }).ok, false);

  const okStyle = validateThemePatch({ themeStyle: "web" });
  assert.equal(okStyle.ok, true);
  if (okStyle.ok) assert.deepEqual(okStyle.data, { themeStyle: "web" });

  const okAll = validateThemePatch({
    themeStyle: "software",
    themeMode: "dark",
    themeLocked: true,
  });
  assert.equal(okAll.ok, true);
  if (okAll.ok) {
    assert.deepEqual(okAll.data, {
      themeStyle: "software",
      themeMode: "dark",
      themeLocked: true,
    });
  }
});

test("resolveThemeMode respects explicit modes, system preference, and lock", () => {
  assert.equal(resolveThemeMode("light", true, false), "light");
  assert.equal(resolveThemeMode("dark", false, false), "dark");
  assert.equal(resolveThemeMode("system", true, false), "dark");
  assert.equal(resolveThemeMode("system", false, false), "light");
  // When locked on system mode, stays on locked fallback instead of following OS
  assert.equal(resolveThemeMode("system", true, true, "light"), "light");
  assert.equal(resolveThemeMode("system", false, true, "dark"), "dark");
});

test("theme color meta matches neutral light/dark surfaces", () => {
  assert.equal(getThemeColorForMode("light"), THEME_COLOR_LIGHT);
  assert.equal(getThemeColorForMode("dark"), THEME_COLOR_DARK);
});

test("no-flash init script sets data-theme, data-mode, and theme-color meta", () => {
  const script = getNoFlashInitScript();
  assert.ok(script.includes('setAttribute("data-theme"'));
  assert.ok(script.includes('setAttribute("data-mode"'));
  assert.ok(script.includes('meta[name="theme-color"]'));
});

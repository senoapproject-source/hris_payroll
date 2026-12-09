"use client";

import { useState, useEffect } from "react";
import {
  Monitor,
  Sun,
  Moon,
  LayoutPanelLeft,
  Globe,
  Lock,
  Unlock,
  AlertCircle,
  Check,
} from "lucide-react";
import {
  THEME_STORAGE_KEY,
  getThemeColorForMode,
  resolveThemeMode,
  type ResolvedThemeMode,
  type ThemeMode,
  type ThemePreference,
  type ThemeStyle,
} from "@/lib/theme";
import { UiButton, UiDialog } from "@/components/ui/primitives";

export function getSystemPrefersDark(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function applyThemeToDom(
  pref: ThemePreference,
  persistCache = false
): ResolvedThemeMode {
  const sysDark = getSystemPrefersDark();
  const currentDomMode =
    typeof document !== "undefined" &&
    document.documentElement.getAttribute("data-mode") === "dark"
      ? "dark"
      : "light";

  const resolved = resolveThemeMode(
    pref.themeMode,
    sysDark,
    pref.themeLocked,
    currentDomMode
  );

  if (typeof document !== "undefined") {
    const el = document.documentElement;
    el.setAttribute("data-theme", pref.themeStyle);
    el.setAttribute("data-mode", resolved);
    el.setAttribute("data-theme-locked", pref.themeLocked ? "true" : "false");

    const color = getThemeColorForMode(resolved);
    let meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement("meta");
      meta.setAttribute("name", "theme-color");
      document.head.appendChild(meta);
    }
    meta.setAttribute("content", color);
  }

  if (persistCache && typeof window !== "undefined") {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(pref));
    } catch {
      // abaikan jika storage tidak tersedia (mode privat)
    }
  }

  return resolved;
}

interface ThemeSettingsDialogProps {
  open: boolean;
  savedPreference: ThemePreference;
  onClose: () => void;
  onSaved: (next: ThemePreference) => void;
  onPreviewChange?: (preview: ThemePreference | null) => void;
}

export function ThemeSettingsDialog({
  open,
  savedPreference,
  onClose,
  onSaved,
  onPreviewChange,
}: ThemeSettingsDialogProps) {
  const [draft, setDraft] = useState<ThemePreference>(savedPreference);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sinkronkan draft saat dialog dibuka
  useEffect(() => {
    if (open) {
      setDraft(savedPreference);
      setError(null);
    }
  }, [open, savedPreference]);

  // Pratinjau langsung pada DOM saat draft berubah (tanpa menulis cache permanen)
  useEffect(() => {
    if (!open) return;
    applyThemeToDom(draft, false);
    onPreviewChange?.(draft);
  }, [open, draft, onPreviewChange]);

  function handleCancel() {
    // Kembalikan tampilan ke preferensi tersimpan jika batal
    applyThemeToDom(savedPreference, false);
    onPreviewChange?.(null);
    onClose();
  }

  function handleToggleLock() {
    setDraft((prev) => {
      const nextLocked = !prev.themeLocked;
      // Jika dikunci saat mode "system", bekukan ke mode aktif saat ini agar tidak ikut sistem/perangkat
      if (nextLocked && prev.themeMode === "system") {
        const currentResolved: ThemeMode = getSystemPrefersDark()
          ? "dark"
          : "light";
        return {
          ...prev,
          themeLocked: true,
          themeMode: currentResolved,
        };
      }
      return { ...prev, themeLocked: nextLocked };
    });
  }

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/user/theme", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || "Gagal menyimpan preferensi tampilan.");
        setSaving(false);
        return;
      }
      const committed: ThemePreference = {
        themeStyle: json.themeStyle ?? draft.themeStyle,
        themeMode: json.themeMode ?? draft.themeMode,
        themeLocked: Boolean(json.themeLocked ?? draft.themeLocked),
      };
      applyThemeToDom(committed, true);
      onPreviewChange?.(null);
      onSaved(committed);
      onClose();
    } catch {
      setError("Tidak dapat terhubung ke server. Coba lagi.");
    } finally {
      setSaving(false);
    }
  }

  const styleOptions: Array<{
    value: ThemeStyle;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      value: "software",
      label: "Software",
      icon: LayoutPanelLeft,
    },
    {
      value: "web",
      label: "Web",
      icon: Globe,
    },
  ];

  const modeOptions: Array<{
    value: ThemeMode;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { value: "light", label: "Terang", icon: Sun },
    { value: "dark", label: "Gelap", icon: Moon },
    { value: "system", label: "Ikuti sistem", icon: Monitor },
  ];

  return (
    <UiDialog
      open={open}
      onClose={handleCancel}
      title="Pengaturan Tampilan"
      footer={
        <>
          <UiButton variant="secondary" onClick={handleCancel} disabled={saving}>
            Batal
          </UiButton>
          <UiButton variant="primary" onClick={handleSave} disabled={saving}>
            <Check className="theme-icon" aria-hidden="true" />
            <span>{saving ? "Menyimpan..." : "Simpan"}</span>
          </UiButton>
        </>
      }
    >
      <div className="space-y-4">
        {/* Pilihan Gaya Tema */}
        <fieldset className="space-y-2">
          <legend className="text-body font-medium text-[var(--text-primary)]">
            Gaya tampilan
          </legend>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {styleOptions.map((opt) => {
              const Icon = opt.icon;
              const selected = draft.themeStyle === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({ ...prev, themeStyle: opt.value }))
                  }
                  aria-pressed={selected}
                  className={`flex flex-col items-start gap-1 rounded-[var(--control-radius)] border p-3 text-left transition-colors duration-[var(--theme-transition)] min-h-[var(--control-min-height)] ${
                    selected
                      ? "border-[var(--action-primary)] bg-[var(--action-primary)] text-on-action-primary"
                      : "border-[var(--border-strong)] bg-[var(--surface-base)] text-[color:var(--text-primary)] hover:bg-[var(--surface-hover)]"
                  }`}
                >
                  <span className="flex items-center gap-2 font-medium">
                    <Icon className="theme-icon" aria-hidden="true" />
                    <span>{opt.label}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>

        {/* Pilihan Mode Warna */}
        <fieldset className="space-y-2">
          <legend className="text-body font-medium text-[var(--text-primary)]">
            Mode warna
          </legend>
          <div className="grid grid-cols-3 gap-2">
            {modeOptions.map((opt) => {
              const Icon = opt.icon;
              const selected = draft.themeMode === opt.value;
              const disabledByLock =
                draft.themeLocked && opt.value === "system";
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={disabledByLock}
                  onClick={() =>
                    setDraft((prev) => ({ ...prev, themeMode: opt.value }))
                  }
                  aria-pressed={selected}
                  className={`flex flex-col items-center justify-center gap-1 rounded-[var(--control-radius)] border px-2 py-2.5 text-center text-[length:0.75rem] font-medium transition-colors duration-[var(--theme-transition)] min-h-[var(--control-min-height)] disabled:cursor-not-allowed disabled:opacity-40 ${
                    selected
                      ? "border-[var(--action-primary)] bg-[var(--action-primary)] text-on-action-primary"
                      : "border-[var(--border-strong)] bg-[var(--surface-base)] text-[color:var(--text-primary)] hover:bg-[var(--surface-hover)]"
                  }`}
                >
                  <Icon className="theme-icon" aria-hidden="true" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </fieldset>

        {/* Kunci Tema */}
        <div className="flex items-center justify-between gap-3 rounded-[var(--control-radius)] border border-[var(--border-default)] bg-[var(--surface-base)] p-3">
          <div className="flex min-w-0 items-center gap-1.5 text-body font-medium text-[color:var(--text-primary)]">
            {draft.themeLocked ? (
              <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <Unlock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>Kunci tema dan mode</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={draft.themeLocked}
            aria-label="Kunci tema dan mode"
            onClick={handleToggleLock}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-[var(--theme-transition)] ${
              draft.themeLocked
                ? "border-[var(--action-primary)] bg-[var(--action-primary)]"
                : "border-[var(--border-strong)] bg-[var(--surface-sunken)]"
            }`}
          >
            <span
              className={`inline-block h-4 w-4 rounded-full transition-transform duration-[var(--theme-transition)] ${
                draft.themeLocked
                  ? "translate-x-5 bg-[var(--action-primary-text)]"
                  : "translate-x-1 bg-[var(--text-secondary)]"
              }`}
            />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-[var(--control-radius)] border border-[var(--status-error)] bg-[var(--surface-base)] px-3 py-2 text-[0.75rem] font-medium text-[var(--status-error)]"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
      </div>
    </UiDialog>
  );
}

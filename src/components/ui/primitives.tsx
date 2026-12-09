"use client";

import React, { useEffect } from "react";
import { X, AlertCircle, CheckCircle2, Info, Clock } from "lucide-react";

/* ==========================================================================
   1. TOMBOL (Button)
   ========================================================================== */
export interface UiButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost";
  size?: "default" | "icon";
}

export function UiButton({
  variant = "secondary",
  size = "default",
  className = "",
  type = "button",
  ...props
}: UiButtonProps) {
  const base =
    "inline-flex items-center justify-center gap-2 font-medium transition-colors duration-[var(--theme-transition)] disabled:opacity-50 disabled:cursor-not-allowed rounded-[var(--control-radius)] min-h-[var(--control-min-height)]";
  const sizes =
    size === "icon"
      ? "min-w-[var(--control-min-height)] px-2"
      : "px-3 text-body";
  const variants =
    variant === "primary"
      ? "bg-[var(--action-primary)] text-on-action-primary border border-[var(--action-primary)] hover:opacity-90"
      : variant === "ghost"
        ? "bg-transparent text-[color:var(--text-primary)] border border-transparent hover:bg-[var(--surface-hover)]"
        : "bg-[var(--surface-raised)] text-[color:var(--text-primary)] border border-[var(--border-strong)] hover:bg-[var(--surface-hover)]";

  return (
    <button
      type={type}
      className={`${base} ${sizes} ${variants} ${className}`}
      {...props}
    />
  );
}

/* ==========================================================================
   2. INPUT (Teks, Angka dengan inputmode="numeric", Tanggal native)
   ========================================================================== */
export interface UiInputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
  numeric?: boolean;
}

export function UiInput({
  label,
  error,
  hint,
  numeric = false,
  id,
  className = "",
  inputMode,
  ...props
}: UiInputProps) {
  return (
    <div className="flex flex-col gap-1">
      {label && (
        <label
          htmlFor={id}
          className="text-body font-medium text-[color:var(--text-primary)]"
        >
          {label}
        </label>
      )}
      <input
        id={id}
        inputMode={numeric ? "numeric" : inputMode}
        aria-invalid={Boolean(error) || undefined}
        className={`w-full min-h-[var(--control-min-height)] rounded-[var(--control-radius)] border bg-[var(--surface-sunken)] px-3 text-body font-normal text-[color:var(--text-primary)] placeholder:text-[color:var(--text-secondary)] transition-colors duration-[var(--theme-transition)] ${
          error
            ? "border-[var(--status-error)]"
            : "border-[var(--border-strong)]"
        } ${className}`}
        {...props}
      />
      {error ? (
        <p
          role="alert"
          className="flex items-center gap-1.5 text-[0.75rem] font-medium text-[var(--status-error)]"
        >
          <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : hint ? (
        <p className="text-[0.75rem] font-normal text-[var(--text-secondary)]">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/* ==========================================================================
   3. BADGE (Status dibedakan dengan ikon + teks, tidak hanya warna)
   ========================================================================== */
export type UiBadgeStatus = "neutral" | "active" | "pending" | "error";

export interface UiBadgeProps {
  status?: UiBadgeStatus;
  children: React.ReactNode;
  className?: string;
}

export function UiBadge({
  status = "neutral",
  children,
  className = "",
}: UiBadgeProps) {
  const Icon =
    status === "active"
      ? CheckCircle2
      : status === "pending"
        ? Clock
        : status === "error"
          ? AlertCircle
          : Info;

  const tone =
    status === "error"
      ? "border-[var(--status-error)] text-[color:var(--status-error)] bg-[var(--surface-raised)]"
      : status === "active"
        ? "border-[var(--action-primary)] bg-[var(--action-primary)] text-on-action-primary"
        : "border-[var(--border-strong)] bg-[var(--surface-sunken)] text-[color:var(--text-primary)]";

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[var(--control-radius)] border px-2 py-0.5 text-[0.75rem] font-medium ${tone} ${className}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </span>
  );
}

/* ==========================================================================
   4. KARTU (Card — datar, 1px border, padding mengikuti token tema)
   ========================================================================== */
export interface UiCardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
}

export function UiCard({ children, className = "", ...props }: UiCardProps) {
  return (
    <div
      className={`cq-container rounded-[var(--control-radius)] border border-[var(--border-default)] bg-[var(--surface-raised)] p-[var(--card-padding)] text-[var(--text-primary)] ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}

/* ==========================================================================
   5. TABEL RESPONSIF (Container query -> daftar kartu 3 kolom utama di layar sempit)
   ========================================================================== */
export interface UiTableColumn<T> {
  key: string;
  header: string;
  primary?: boolean;
  align?: "left" | "right";
  render: (row: T) => React.ReactNode;
}

export interface UiTableProps<T> {
  columns: UiTableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  emptyText?: string;
}

export function UiTable<T>({
  columns,
  rows,
  rowKey,
  emptyText = "Belum ada data.",
}: UiTableProps<T>) {
  const cardColumns = columns.filter((c) => c.primary).slice(0, 3);
  const effectiveCardCols =
    cardColumns.length > 0 ? cardColumns : columns.slice(0, 3);

  return (
    <div className="cq-container w-full overflow-x-auto rounded-[var(--control-radius)] border border-[var(--border-default)] bg-[var(--surface-raised)]">
      {/* Tampilan tabel penuh untuk container lebar */}
      <table className="cq-table-desktop border-collapse text-left text-body">
        <thead>
          <tr className="border-b border-[var(--border-default)] bg-[var(--surface-sunken)]">
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                className={`px-3 py-2 font-medium text-[var(--text-secondary)] ${
                  col.align === "right" ? "text-right" : "text-left"
                }`}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td
                colSpan={columns.length}
                className="px-3 py-6 text-center text-[var(--text-secondary)]"
              >
                {emptyText}
              </td>
            </tr>
          ) : (
            rows.map((row) => (
              <tr
                key={rowKey(row)}
                className="border-b border-[var(--border-default)] last:border-b-0 hover:bg-[var(--surface-hover)]"
              >
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={`h-[var(--table-row-height)] px-3 text-[var(--text-primary)] ${
                      col.align === "right" ? "text-right" : "text-left"
                    }`}
                  >
                    {col.render(row)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>

      {/* Tampilan daftar kartu (3 kolom utama) untuk container sempit */}
      <div className="cq-table-cards p-2">
        {rows.length === 0 ? (
          <div className="py-6 text-center text-[var(--text-secondary)]">
            {emptyText}
          </div>
        ) : (
          rows.map((row) => (
            <div
              key={rowKey(row)}
              className="rounded-[var(--control-radius)] border border-[var(--border-default)] bg-[var(--surface-base)] p-3"
            >
              <dl className="grid grid-cols-1 gap-1.5">
                {effectiveCardCols.map((col) => (
                  <div
                    key={col.key}
                    className="flex items-baseline justify-between gap-3"
                  >
                    <dt className="text-[0.75rem] font-normal text-[var(--text-secondary)]">
                      {col.header}
                    </dt>
                    <dd className="text-body font-medium text-[var(--text-primary)] text-right">
                      {col.render(row)}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/* ==========================================================================
   6. NAVIGASI (Item navigasi seragam, tanpa warna hardcoded)
   ========================================================================== */
export interface UiNavItemProps {
  active?: boolean;
  children: React.ReactNode;
  className?: string;
}

export function getUiNavItemClass(active = false): string {
  return `flex items-center gap-2.5 rounded-[var(--control-radius)] min-h-[var(--control-min-height)] px-3 text-body font-medium transition-colors duration-[var(--theme-transition)] ${
    active
      ? "bg-[var(--action-primary)] text-on-action-primary"
      : "text-[color:var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[color:var(--text-primary)]"
  }`;
}

/* ==========================================================================
   7. DRAWER (Panel samping datar untuk HP/tablet)
   ========================================================================== */
export interface UiDrawerProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
}

export function UiDrawer({ open, onClose, title, children }: UiDrawerProps) {
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex"
      role="dialog"
      aria-modal="true"
      aria-label={title || "Menu navigasi"}
    >
      <div
        className="fixed inset-0 bg-[var(--neutral-950)]/50"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-r border-[var(--border-default)] bg-[var(--surface-raised)] safe-area-top safe-area-bottom">
        {title && (
          <div className="flex h-[var(--header-height)] shrink-0 items-center justify-between border-b border-[var(--border-default)] px-3">
            <span className="text-body font-medium text-[var(--text-primary)]">
              {title}
            </span>
            <UiButton
              variant="ghost"
              size="icon"
              onClick={onClose}
              aria-label="Tutup panel"
            >
              <X className="theme-icon" />
            </UiButton>
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

/* ==========================================================================
   8. DIALOG (Modal datar dengan pembatas 1px, tanpa blur/bayangan tebal)
   ========================================================================== */
export interface UiDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function UiDialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
}: UiDialogProps) {
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--neutral-950)]/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ui-dialog-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-[var(--control-radius)] border border-[var(--border-strong)] bg-[var(--surface-raised)] text-[var(--text-primary)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-default)] p-[var(--card-padding)]">
          <div className="min-w-0">
            <h2
              id="ui-dialog-title"
              className="text-[1rem] font-medium text-[var(--text-primary)]"
            >
              {title}
            </h2>
            {description && (
              <p className="mt-0.5 text-[0.75rem] font-normal text-[var(--text-secondary)]">
                {description}
              </p>
            )}
          </div>
          <UiButton
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label="Tutup dialog"
          >
            <X className="theme-icon" />
          </UiButton>
        </div>
        <div className="p-[var(--card-padding)]">{children}</div>
        {footer && (
          <div className="flex items-center justify-end gap-2 border-t border-[var(--border-default)] bg-[var(--surface-base)] px-[var(--card-padding)] py-2.5">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

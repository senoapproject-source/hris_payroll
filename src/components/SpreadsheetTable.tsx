import type { ReactNode } from "react";

export const SS_THEAD =
  "sticky top-0 z-20 bg-[var(--surface-sunken)] text-[length:0.6875rem] font-medium uppercase tracking-wide text-[color:var(--text-secondary)]";
export const SS_TH_NUM =
  "software-only-cell sticky left-0 top-0 z-30 w-10 border-b border-r border-[var(--border-strong)] bg-[var(--surface-sunken)] px-2 py-2 text-center font-mono text-[color:var(--text-secondary)]";
export const SS_TH =
  "whitespace-nowrap border-b border-r border-[var(--border-strong)] bg-[var(--surface-sunken)] px-3 py-2";
export const SS_TH_LAST =
  "whitespace-nowrap border-b border-[var(--border-strong)] bg-[var(--surface-sunken)] px-3 py-2";
export const SS_TR =
  "group odd:bg-[var(--surface-raised)] even:bg-[var(--surface-row-alt)] hover:bg-[var(--surface-hover)]";
export const SS_TD_NUM =
  "software-only-cell sticky left-0 z-10 border-b border-r border-[var(--border-default)] bg-[var(--surface-sunken)] px-2 py-1.5 text-center font-mono text-[length:0.6875rem] text-[color:var(--text-secondary)] select-none group-hover:bg-[var(--surface-hover)]";
export const SS_TD =
  "whitespace-nowrap border-b border-r border-[var(--border-default)] px-3 py-1.5 text-[color:var(--text-primary)]";
export const SS_TD_LAST =
  "whitespace-nowrap border-b border-[var(--border-default)] px-3 py-1.5 text-[color:var(--text-primary)]";

interface SpreadsheetTableProps {
  rowCount: number;
  totalCount?: number;
  children: ReactNode;
}

/**
 * Pembungkus tabel adaptif:
 * - Tema Software: gaya spreadsheet (kolom nomor baris sticky, grid tipis, padat).
 * - Tema Web: gaya tabel SaaS modern (tanpa kolom nomor baris, tanpa garis vertikal, lapang).
 */
export function SpreadsheetTable({
  rowCount,
  totalCount,
  children,
}: SpreadsheetTableProps) {
  const countText =
    totalCount !== undefined && totalCount !== rowCount
      ? `Menampilkan ${rowCount} dari ${totalCount} data`
      : `Menampilkan ${rowCount} data`;

  return (
    <div className="ss-table-shell cq-container overflow-hidden rounded-[var(--card-radius)] border border-[var(--border-strong)] bg-[var(--surface-raised)]">
      <div className="ss-table-scroll max-h-[72vh] overflow-auto">
        <table className="w-full border-collapse text-left text-body">
          {children}
        </table>
      </div>
      <div className="ss-table-footer flex items-center justify-between border-t border-[var(--border-default)] bg-[var(--surface-sunken)] px-3 py-1.5 text-[length:0.6875rem] text-[color:var(--text-secondary)]">
        <span>{countText}</span>
      </div>
    </div>
  );
}

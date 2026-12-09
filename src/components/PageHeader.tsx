import type { ReactNode } from "react";

interface PageHeaderProps {
  children: ReactNode;
  className?: string;
}

/**
 * Header halaman yang tetap menempel (sticky) di bagian atas area konten utama
 * saat pengguna melakukan scroll di dalam menu.
 */
export function PageHeader({ children, className = "" }: PageHeaderProps) {
  return (
    <div
      className={`page-header-clean sticky top-0 z-20 -mx-4 -mt-4 border-b border-[var(--border-default)] bg-[var(--surface-base)] px-4 pt-4 pb-3 sm:-mx-6 sm:-mt-6 sm:px-6 sm:pt-5 sm:pb-4 ${className}`}
    >
      {children}
    </div>
  );
}

interface RpIconProps {
  className?: string;
}

/**
 * Ikon mata uang Rupiah ("Rp") pengganti ikon "$" agar sesuai konteks Indonesia.
 */
export function RpIcon({ className = "h-4 w-4" }: RpIconProps) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded border border-current px-0.5 text-[9px] leading-none font-bold tracking-tighter select-none ${className}`}
    >
      Rp
    </span>
  );
}

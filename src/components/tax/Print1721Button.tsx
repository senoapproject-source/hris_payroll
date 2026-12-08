"use client";

import Link from "next/link";
import { ArrowLeft, Printer } from "lucide-react";

export function Print1721Button({ backHref }: { backHref: string }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
      <Link
        href={backHref}
        className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Kembali
      </Link>
      <button
        type="button"
        onClick={() => window.print()}
        className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-zinc-800"
      >
        <Printer className="h-3.5 w-3.5" />
        Cetak / Simpan PDF (1721-A1)
      </button>
    </div>
  );
}

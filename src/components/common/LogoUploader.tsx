"use client";

import { useRef, useState } from "react";
import { Upload, Trash2, Building2 } from "lucide-react";

interface LogoUploaderProps {
  value: string;
  onChange: (dataUrl: string) => void;
  disabled?: boolean;
}

const MAX_BYTES = 500 * 1024; // 500 KB
const ALLOWED_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

export function LogoUploader({
  value,
  onChange,
  disabled = false,
}: LogoUploaderProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [error, setError] = useState<string | null>(null);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    setError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_TYPES.has(file.type)) {
      setError("Format logo harus PNG, JPG, atau WebP.");
      e.target.value = "";
      return;
    }

    if (file.size > MAX_BYTES) {
      setError("Ukuran logo maksimal 500 KB.");
      e.target.value = "";
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        onChange(reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  }

  return (
    <div>
      <label className="block text-xs font-medium text-zinc-700">
        Logo Perusahaan (opsional)
      </label>
      <div className="mt-1.5 flex items-center gap-4">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50">
          {value ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={value}
              alt="Logo Perusahaan"
              className="h-full w-full object-contain p-1"
            />
          ) : (
            <Building2 className="h-6 w-6 text-zinc-400" />
          )}
        </div>

        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={inputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={disabled}
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              disabled={disabled}
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50 disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{value ? "Ganti Logo" : "Unggah Logo"}</span>
            </button>
            {value && !disabled && (
              <button
                type="button"
                onClick={() => onChange("")}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-red-600 transition hover:bg-red-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Hapus</span>
              </button>
            )}
          </div>
          <p className="text-[11px] text-zinc-500">
            PNG, JPG, atau WebP (maks. 500 KB). Akan tampil di sidebar, slip gaji, dan invoice.
          </p>
          {error && <p className="text-xs font-medium text-red-600">{error}</p>}
        </div>
      </div>
    </div>
  );
}

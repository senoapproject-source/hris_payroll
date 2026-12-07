"use client";

import { useState, FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Pencil, X, AlertCircle } from "lucide-react";
import {
  onlyDigits,
  formatNpwpInput,
  formatOfficePhoneInput,
} from "@/lib/input-format";

interface MissingFieldsFlags {
  npwp: boolean;
  bankName: boolean;
  bankAccountNo: boolean;
  bpjsKesNo: boolean;
  bpjsTkNo: boolean;
  phone: boolean;
  birthPlace: boolean;
  birthDate: boolean;
  address: boolean;
}

export function PortalProfileEditModal({
  missing,
}: {
  missing: MissingFieldsFlags;
}) {
  const router = useRouter();
  const hasAnyMissing = Object.values(missing).some(Boolean);

  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [npwp, setNpwp] = useState("");
  const [bankName, setBankName] = useState("");
  const [bankAccountNo, setBankAccountNo] = useState("");
  const [bpjsKesNo, setBpjsKesNo] = useState("");
  const [bpjsTkNo, setBpjsTkNo] = useState("");
  const [phone, setPhone] = useState("");
  const [birthPlace, setBirthPlace] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [address, setAddress] = useState("");

  if (!hasAnyMissing) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const payload: Record<string, string> = {};
      if (missing.npwp && npwp.trim()) payload.npwp = npwp.trim();
      if (missing.bankName && bankName.trim()) payload.bankName = bankName.trim();
      if (missing.bankAccountNo && bankAccountNo.trim()) {
        payload.bankAccountNo = bankAccountNo.trim();
      }
      if (missing.bpjsKesNo && bpjsKesNo.trim()) {
        payload.bpjsKesNo = bpjsKesNo.trim();
      }
      if (missing.bpjsTkNo && bpjsTkNo.trim()) {
        payload.bpjsTkNo = bpjsTkNo.trim();
      }
      if (missing.phone && phone.trim()) payload.phone = phone.trim();
      if (missing.birthPlace && birthPlace.trim()) {
        payload.birthPlace = birthPlace.trim();
      }
      if (missing.birthDate && birthDate.trim()) {
        payload.birthDate = birthDate.trim();
      }
      if (missing.address && address.trim()) payload.address = address.trim();

      const res = await fetch("/api/portal/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal menyimpan data.");
        setSaving(false);
        return;
      }
      setOpen(false);
      router.refresh();
    } catch {
      setError("Tidak dapat terhubung ke server.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
        className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
      >
        <Pencil className="h-3.5 w-3.5" />
        <span>Lengkapi Data Pribadi</span>
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-zinc-900">
                  Lengkapi Data Pribadi
                </h2>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Hanya kolom yang belum diisi oleh HRD yang dapat dilengkapi di sini.
                  Pastikan data benar sebelum disimpan.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {error && (
              <div className="mt-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
              {missing.npwp && (
                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    NPWP (15/16 digit)
                  </label>
                  <input
                    type="text"
                    maxLength={20}
                    value={npwp}
                    onChange={(e) => setNpwp(formatNpwpInput(e.target.value))}
                    placeholder="01.234.567.8-901.000"
                    className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm focus:border-zinc-900 focus:outline-none"
                  />
                </div>
              )}

              {(missing.bankName || missing.bankAccountNo) && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {missing.bankName && (
                    <div>
                      <label className="block text-xs font-medium text-zinc-700">
                        Nama Bank
                      </label>
                      <input
                        type="text"
                        maxLength={80}
                        value={bankName}
                        onChange={(e) => setBankName(e.target.value)}
                        placeholder="BCA / Mandiri / BRI"
                        className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                      />
                    </div>
                  )}
                  {missing.bankAccountNo && (
                    <div>
                      <label className="block text-xs font-medium text-zinc-700">
                        No. Rekening (8-20 digit)
                      </label>
                      <input
                        type="text"
                        maxLength={20}
                        value={bankAccountNo}
                        onChange={(e) =>
                          setBankAccountNo(onlyDigits(e.target.value, 20))
                        }
                        placeholder="1234567890"
                        className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm focus:border-zinc-900 focus:outline-none"
                      />
                    </div>
                  )}
                </div>
              )}

              {(missing.bpjsKesNo || missing.bpjsTkNo) && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {missing.bpjsKesNo && (
                    <div>
                      <label className="block text-xs font-medium text-zinc-700">
                        No. BPJS Kesehatan (13 digit)
                      </label>
                      <input
                        type="text"
                        maxLength={13}
                        value={bpjsKesNo}
                        onChange={(e) =>
                          setBpjsKesNo(onlyDigits(e.target.value, 13))
                        }
                        placeholder="0001234567890"
                        className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm focus:border-zinc-900 focus:outline-none"
                      />
                    </div>
                  )}
                  {missing.bpjsTkNo && (
                    <div>
                      <label className="block text-xs font-medium text-zinc-700">
                        No. BPJS TK (11/16 digit)
                      </label>
                      <input
                        type="text"
                        maxLength={16}
                        value={bpjsTkNo}
                        onChange={(e) =>
                          setBpjsTkNo(onlyDigits(e.target.value, 16))
                        }
                        placeholder="12345678901"
                        className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm focus:border-zinc-900 focus:outline-none"
                      />
                    </div>
                  )}
                </div>
              )}

              {missing.phone && (
                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    Telepon / WhatsApp
                  </label>
                  <input
                    type="text"
                    maxLength={20}
                    value={phone}
                    onChange={(e) =>
                      setPhone(formatOfficePhoneInput(e.target.value))
                    }
                    placeholder="081234567890"
                    className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm focus:border-zinc-900 focus:outline-none"
                  />
                </div>
              )}

              {(missing.birthPlace || missing.birthDate) && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {missing.birthPlace && (
                    <div>
                      <label className="block text-xs font-medium text-zinc-700">
                        Tempat Lahir
                      </label>
                      <input
                        type="text"
                        maxLength={100}
                        value={birthPlace}
                        onChange={(e) => setBirthPlace(e.target.value)}
                        placeholder="Jakarta"
                        className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                      />
                    </div>
                  )}
                  {missing.birthDate && (
                    <div>
                      <label className="block text-xs font-medium text-zinc-700">
                        Tanggal Lahir
                      </label>
                      <input
                        type="date"
                        value={birthDate}
                        onChange={(e) => setBirthDate(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                      />
                    </div>
                  )}
                </div>
              )}

              {missing.address && (
                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    Alamat Domisili
                  </label>
                  <textarea
                    rows={2}
                    maxLength={500}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Jl. ..."
                    className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-lg border border-zinc-300 px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-60"
                >
                  {saving ? "Menyimpan..." : "Simpan Data"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

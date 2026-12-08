"use client";

import { useState, FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Lock, Mail, AlertCircle, ShieldCheck } from "lucide-react";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [requireTotp, setRequireTotp] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password,
          ...(requireTotp ? { totpCode } : {}),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Login gagal.");
        setLoading(false);
        return;
      }

      if (data.requireTotp) {
        setRequireTotp(true);
        setLoading(false);
        return;
      }

      router.push("/");
      router.refresh();
    } catch {
      setError("Tidak dapat terhubung ke server.");
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-zinc-50 px-4">
      <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-8 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-zinc-900 text-sm font-bold text-white">
            HP
          </div>
          <div>
            <h1 className="text-lg font-semibold text-zinc-900">HRIS &amp; Payroll</h1>
            <p className="text-xs text-zinc-500">Sistem Manajemen Outsourcing</p>
          </div>
        </div>

        <div className="mt-6">
          <h2 className="text-base font-medium text-zinc-900">
            {requireTotp ? "Verifikasi Dua Faktor (2FA)" : "Masuk ke akun Anda"}
          </h2>
          <p className="mt-1 text-sm text-zinc-500">
            {requireTotp
              ? "Masukkan 6 digit kode dari aplikasi Google Authenticator / Authy Anda."
              : "Gunakan email dan kata sandi yang terdaftar di kantor."}
          </p>
        </div>

        {error && (
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {!requireTotp ? (
            <>
              <div>
                <label
                  htmlFor="email"
                  className="block text-sm font-medium text-zinc-700"
                >
                  Email
                </label>
                <div className="relative mt-1.5">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                  <input
                    id="email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nama@perusahaan.com"
                    className="w-full rounded-lg border border-zinc-300 bg-white py-2.5 pl-9 pr-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="password"
                    className="block text-sm font-medium text-zinc-700"
                  >
                    Kata sandi
                  </label>
                  <Link
                    href="/forgot-password"
                    className="text-xs font-medium text-zinc-600 hover:text-zinc-900 hover:underline"
                  >
                    Lupa kata sandi?
                  </Link>
                </div>
                <div className="relative mt-1.5">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                  <input
                    id="password"
                    type="password"
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-lg border border-zinc-300 bg-white py-2.5 pl-9 pr-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none"
                  />
                </div>
              </div>
            </>
          ) : (
            <div>
              <label
                htmlFor="totpCode"
                className="block text-sm font-medium text-zinc-700"
              >
                Kode Autentikator (6 digit)
              </label>
              <div className="relative mt-1.5">
                <ShieldCheck className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                <input
                  id="totpCode"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  autoFocus
                  value={totpCode}
                  onChange={(e) =>
                    setTotpCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                  }
                  placeholder="123456"
                  className="w-full rounded-lg border border-zinc-300 bg-white py-2.5 pl-9 pr-3 font-mono text-base tracking-widest text-zinc-900 focus:border-zinc-900 focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setRequireTotp(false);
                  setTotpCode("");
                  setError(null);
                }}
                className="mt-2 text-xs font-medium text-zinc-500 hover:text-zinc-900"
              >
                ← Ganti akun email
              </button>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading
              ? "Memverifikasi..."
              : requireTotp
              ? "Verifikasi & Masuk"
              : "Masuk"}
          </button>
        </form>
      </div>
    </div>
  );
}

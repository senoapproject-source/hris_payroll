"use client";

import { useState, FormEvent } from "react";
import Link from "next/link";
import {
  Lock,
  CheckCircle2,
  AlertCircle,
  ArrowLeft,
  Eye,
  EyeOff,
  Clock,
} from "lucide-react";
import { evaluatePassword } from "@/lib/input-format";
import { PasswordChecklist } from "@/components/common/PasswordChecklist";
import type { ResetTokenStatus } from "@/lib/tokens";

interface ResetPasswordClientProps {
  token: string;
  tokenStatus: ResetTokenStatus;
  userName?: string;
}

export function ResetPasswordClient({
  token,
  tokenStatus,
  userName,
}: ResetPasswordClientProps) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const checks = evaluatePassword(password);
  const canSubmit = checks.isValid && password === confirm && !loading;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!token) {
      setError("Tautan reset tidak lengkap atau tidak valid.");
      return;
    }
    if (!checks.isValid) {
      setError(
        "Kata sandi wajib minimal 8 karakter dan mengandung huruf besar, huruf kecil, angka, serta simbol."
      );
      return;
    }
    if (password !== confirm) {
      setError("Verifikasi kata sandi baru tidak cocok.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal memperbarui kata sandi.");
        setLoading(false);
        return;
      }
      setDone(true);
    } catch {
      setError("Tidak dapat terhubung ke server.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 px-4">
      <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-8 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-zinc-900 text-sm font-bold text-white">
            HP
          </div>
          <div>
            <h1 className="text-lg font-semibold text-zinc-900">
              Buat Kata Sandi Baru
            </h1>
            <p className="text-xs text-zinc-500">
              {userName ? `Akun: ${userName}` : "HRIS & Payroll"}
            </p>
          </div>
        </div>

        {done ? (
          <div className="mt-6 space-y-4">
            <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm text-emerald-800">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Kata sandi berhasil diperbarui dan tautan ini kini otomatis tidak
                berlaku lagi. Anda dapat masuk sekarang.
              </span>
            </div>
            <Link
              href="/login"
              className="block w-full rounded-lg bg-zinc-900 px-4 py-2.5 text-center text-sm font-medium text-white hover:bg-zinc-800"
            >
              Masuk Sekarang
            </Link>
          </div>
        ) : tokenStatus === "used" ? (
          <div className="mt-6 space-y-4">
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm text-amber-800">
              <Clock className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Tautan aktivasi / reset kata sandi ini sudah pernah digunakan dan
                otomatis kedaluwarsa. Silakan masuk menggunakan kata sandi Anda,
                atau minta tautan baru di halaman Lupa Kata Sandi.
              </span>
            </div>
            <div className="flex flex-col gap-2">
              <Link
                href="/login"
                className="block w-full rounded-lg bg-zinc-900 px-4 py-2.5 text-center text-sm font-medium text-white hover:bg-zinc-800"
              >
                Masuk ke Aplikasi
              </Link>
              <Link
                href="/forgot-password"
                className="inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium text-zinc-600 hover:text-zinc-900"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Minta tautan reset baru</span>
              </Link>
            </div>
          </div>
        ) : tokenStatus === "expired" ? (
          <div className="mt-6 space-y-4">
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700">
              <Clock className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Tautan aktivasi / reset kata sandi ini sudah melewati batas waktu
                berlaku. Silakan minta tautan baru di halaman Lupa Kata Sandi atau
                hubungi HRD / Administrator.
              </span>
            </div>
            <Link
              href="/forgot-password"
              className="block w-full rounded-lg bg-zinc-900 px-4 py-2.5 text-center text-sm font-medium text-white hover:bg-zinc-800"
            >
              Minta Tautan Baru
            </Link>
          </div>
        ) : tokenStatus === "invalid" ? (
          <div className="mt-6 space-y-4">
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Tautan reset tidak valid. Silakan minta tautan baru di halaman
                Lupa Kata Sandi atau hubungi Administrator.
              </span>
            </div>
            <Link
              href="/forgot-password"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-700 hover:text-zinc-900"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Minta tautan reset baru</span>
            </Link>
          </div>
        ) : (
          <>
            {error && (
              <div className="mt-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-zinc-700">
                  Kata sandi baru
                </label>
                <div className="relative mt-1.5">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Contoh: Hris@2026"
                    className="w-full rounded-lg border border-zinc-300 bg-white py-2.5 pl-9 pr-10 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700"
                    title={showPassword ? "Sembunyikan" : "Tampilkan"}
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-zinc-700">
                  Verifikasi kata sandi baru
                </label>
                <div className="relative mt-1.5">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    placeholder="Ketik ulang kata sandi baru"
                    className="w-full rounded-lg border border-zinc-300 bg-white py-2.5 pl-9 pr-3 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                  />
                </div>
              </div>

              <PasswordChecklist password={password} confirmPassword={confirm} />

              <button
                type="submit"
                disabled={!canSubmit}
                className="w-full rounded-lg bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loading ? "Menyimpan..." : "Simpan Kata Sandi Baru"}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}

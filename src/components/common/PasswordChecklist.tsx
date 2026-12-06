"use client";

import { Check, Circle } from "lucide-react";
import { evaluatePassword } from "@/lib/input-format";

interface PasswordChecklistProps {
  password: string;
  confirmPassword?: string;
}

export function PasswordChecklist({
  password,
  confirmPassword,
}: PasswordChecklistProps) {
  const checks = evaluatePassword(password);
  const showConfirm = confirmPassword !== undefined;
  const matches =
    showConfirm && password.length > 0 && password === confirmPassword;

  const items = [
    { ok: checks.minLength, label: "Minimal 8 karakter" },
    { ok: checks.hasUpper, label: "Mengandung huruf besar (A-Z)" },
    { ok: checks.hasLower, label: "Mengandung huruf kecil (a-z)" },
    { ok: checks.hasNumber, label: "Mengandung angka (0-9)" },
    { ok: checks.hasSymbol, label: "Mengandung simbol (!@#$%^&*)" },
    ...(showConfirm
      ? [{ ok: matches, label: "Konfirmasi kata sandi cocok" }]
      : []),
  ];

  return (
    <ul className="grid grid-cols-1 gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs sm:grid-cols-2">
      {items.map((item) => (
        <li
          key={item.label}
          className={`flex items-center gap-2 ${
            item.ok ? "font-medium text-emerald-700" : "text-zinc-500"
          }`}
        >
          {item.ok ? (
            <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white">
              <Check className="h-2.5 w-2.5" />
            </span>
          ) : (
            <Circle className="h-4 w-4 shrink-0 text-zinc-300" />
          )}
          <span>{item.label}</span>
        </li>
      ))}
    </ul>
  );
}

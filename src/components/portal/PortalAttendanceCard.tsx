"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Clock, LogIn, LogOut, CheckCircle2, AlertCircle } from "lucide-react";
import { formatDateID } from "@/lib/format";
import { formatTimeWib } from "@/lib/wib";

export interface PortalAttendanceItem {
  id: string;
  workDate: string;
  status: string;
  checkIn: string | null;
  checkOut: string | null;
}

export function PortalAttendanceCard({
  todayDateStr,
  todayRecord,
  recentRecords,
}: {
  todayDateStr: string;
  todayRecord: PortalAttendanceItem | null;
  recentRecords: PortalAttendanceItem[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<"check_in" | "check_out" | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const hasCheckedIn = Boolean(todayRecord?.checkIn);
  const hasCheckedOut = Boolean(todayRecord?.checkOut);

  async function handleClock(action: "check_in" | "check_out") {
    setBusy(action);
    setFeedback(null);
    try {
      const res = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error || "Gagal mencatat absensi." });
      } else {
        setFeedback({ type: "ok", text: data.message });
        router.refresh();
      }
    } catch {
      setFeedback({ type: "err", text: "Tidak dapat terhubung ke server." });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <Clock className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-zinc-900">
              Absensi Harian — {formatDateID(`${todayDateStr}T00:00:00.000Z`)}
            </h2>
            <p className="text-xs text-zinc-500">
              {hasCheckedOut
                ? `Selesai hari ini • Masuk ${formatTimeWib(todayRecord?.checkIn)} WIB — Pulang ${formatTimeWib(todayRecord?.checkOut)} WIB`
                : hasCheckedIn
                ? `Sudah absen masuk pukul ${formatTimeWib(todayRecord?.checkIn)} WIB. Jangan lupa absen pulang.`
                : "Anda belum melakukan absen masuk hari ini."}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!hasCheckedIn && (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => handleClock("check_in")}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <LogIn className="h-4 w-4" />
              <span>{busy === "check_in" ? "Mencatat..." : "Absen Masuk"}</span>
            </button>
          )}
          {hasCheckedIn && !hasCheckedOut && (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => handleClock("check_out")}
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
            >
              <LogOut className="h-4 w-4" />
              <span>{busy === "check_out" ? "Mencatat..." : "Absen Pulang"}</span>
            </button>
          )}
          {hasCheckedOut && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700">
              <CheckCircle2 className="h-4 w-4" />
              <span>Absensi Lengkap</span>
            </span>
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={`mt-4 flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium ${
            feedback.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{feedback.text}</span>
        </div>
      )}

      {recentRecords.length > 0 && (
        <div className="mt-4 border-t border-zinc-100 pt-4">
          <div className="text-[11px] font-medium text-zinc-500">
            Riwayat 7 Hari Terakhir
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
            {recentRecords.map((r) => (
              <div
                key={r.id}
                className="rounded-lg border border-zinc-100 bg-zinc-50 px-2.5 py-2 text-xs"
              >
                <div className="font-medium text-zinc-800">
                  {formatDateID(r.workDate)}
                </div>
                <div className="mt-0.5 font-mono text-[11px] text-zinc-600">
                  {formatTimeWib(r.checkIn)} — {formatTimeWib(r.checkOut)}
                </div>
                <div className="mt-0.5 text-[10px] font-medium capitalize text-emerald-700">
                  {r.status}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

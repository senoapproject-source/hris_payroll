"use client";

import { useState } from "react";
import { Mail } from "lucide-react";

export function SendOwnerReportButton() {
  const [sending, setSending] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  async function handleSend() {
    setMsg(null);
    setSending(true);
    try {
      const res = await fetch("/api/cron/monthly-owner-report", {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok) {
        setMsg({ type: "err", text: json.error || "Gagal mengirim laporan." });
      } else {
        setMsg({ type: "ok", text: json.message || "Laporan terkirim ke Owner." });
      }
    } catch {
      setMsg({ type: "err", text: "Gagal terhubung ke server." });
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1.5">
      <button
        type="button"
        disabled={sending}
        onClick={handleSend}
        className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
      >
        <Mail className="h-3.5 w-3.5" />
        <span>
          {sending ? "Mengirim..." : "Kirim Laporan ke Email Owner"}
        </span>
      </button>
      {msg && (
        <span
          className={`text-[11px] font-medium ${
            msg.type === "ok" ? "text-emerald-700" : "text-red-600"
          }`}
        >
          {msg.text}
        </span>
      )}
    </div>
  );
}

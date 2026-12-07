import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { sendMonthlyOwnerReport } from "@/lib/owner-report";

/**
 * Dipicu otomatis oleh Vercel Cron setiap tanggal 1 pukul 08:00 WIB (01:00 UTC)
 * untuk mengirim ringkasan laporan bulan sebelumnya ke seluruh email akun Owner.
 */
export async function GET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (cronSecret) {
    const authHeader = req.headers.get("authorization");
    if (authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  // Ambil bulan sebelumnya
  const now = new Date();
  const prev = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const result = await sendMonthlyOwnerReport(
    req.nextUrl.origin,
    prev.getUTCFullYear(),
    prev.getUTCMonth() + 1
  );

  return NextResponse.json({ ok: true, ...result });
}

/**
 * Trigger manual oleh Administrator dari halaman /laporan untuk tes atau kirim laporan bulan berjalan.
 */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!session.roles.includes("admin")) {
    return NextResponse.json(
      { error: "Hanya Administrator yang dapat mengirim laporan manual ke Owner." },
      { status: 403 }
    );
  }

  const result = await sendMonthlyOwnerReport(req.nextUrl.origin);
  if (result.skippedReason) {
    return NextResponse.json({ error: result.skippedReason }, { status: 400 });
  }
  if (result.sentCount === 0) {
    return NextResponse.json(
      { error: "Gagal mengirim email laporan via Brevo." },
      { status: 502 }
    );
  }

  return NextResponse.json({
    message: `Laporan ${result.periodLabel} berhasil dikirim ke ${result.sentCount} email Owner (${result.recipients.join(", ")}).`,
  });
}

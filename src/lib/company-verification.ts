import crypto from "node:crypto";
import {
  getPublicAppUrl,
  sendBrevoEmail,
  wrapEmailLayout,
  type SendEmailResult,
} from "./email";

const VERIFY_TTL_SECONDS = 60 * 60 * 24; // 24 jam

interface VerifyPayload {
  purpose: "company_email_verify";
  email: string;
  exp: number;
}

function getSecret(): string {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) {
    throw new Error("AUTH_SECRET minimal 32 karakter harus diset.");
  }
  return s;
}

function sign(data: string): string {
  return crypto.createHmac("sha256", getSecret()).update(data).digest("base64url");
}

export function createCompanyVerifyToken(email: string): string {
  const payload: VerifyPayload = {
    purpose: "company_email_verify",
    email: email.trim().toLowerCase(),
    exp: Math.floor(Date.now() / 1000) + VERIFY_TTL_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  return `${encoded}.${sign(encoded)}`;
}

export function verifyCompanyVerifyToken(token: string): VerifyPayload | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = sign(encoded);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as VerifyPayload;
    if (
      parsed.purpose !== "company_email_verify" ||
      !parsed.email ||
      typeof parsed.exp !== "number"
    ) {
      return null;
    }
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function sendCompanyVerificationEmail(
  email: string,
  companyName: string,
  fallbackOrigin: string
): Promise<SendEmailResult> {
  const token = createCompanyVerifyToken(email);
  const verifyUrl = `${getPublicAppUrl(fallbackOrigin)}/api/settings/company/verify?token=${encodeURIComponent(token)}`;

  return sendBrevoEmail({
    toEmail: email,
    toName: companyName || "Administrator",
    subject: `Verifikasi Email Resmi Perusahaan — ${companyName || "HRIS & Payroll"}`,
    htmlContent: wrapEmailLayout(
      "Verifikasi Email Resmi Perusahaan",
      `
        <p>Halo <strong>${companyName || "Administrator"}</strong>,</p>
        <p>Terima kasih telah melengkapi Profil Perusahaan. Klik tombol di bawah ini untuk memverifikasi alamat email resmi perusahaan Anda (<strong>${email}</strong>). Tautan ini berlaku selama <strong>24 jam</strong>:</p>
        <p style="margin: 22px 0;">
          <a href="${verifyUrl}" style="display:inline-block;background:#18181b;color:#ffffff;text-decoration:none;padding:11px 20px;border-radius:8px;font-weight:600;font-size:13px;">Verifikasi Email Perusahaan</a>
        </p>
        <p style="font-size:12px;color:#52525b;">Jika tombol tidak bisa diklik, salin tautan berikut ke browser Anda:<br/><span style="word-break:break-all;">${verifyUrl}</span></p>
      `
    ),
  });
}

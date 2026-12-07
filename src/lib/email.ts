/**
 * Layanan pengiriman email transaksional menggunakan Brevo (Sendinblue) HTTP API.
 * Tidak memerlukan library SMTP tambahan dan 100% kompatibel dengan Vercel Serverless & Docker.
 *
 * Environment variables:
 * - BREVO_API_KEY      : API key v3 dari dashboard Brevo (SMTP & API -> API Keys)
 * - BREVO_SENDER_EMAIL : Email pengirim yang sudah diverifikasi di Brevo
 * - BREVO_SENDER_NAME  : Nama pengirim (opsional, default "HRIS & Payroll")
 * - APP_URL            : Base URL publik aplikasi (opsional, fallback ke request origin)
 */

export interface SendEmailInput {
  toEmail: string;
  toName?: string;
  subject: string;
  htmlContent: string;
}

export interface SendEmailResult {
  sent: boolean;
  skipped?: boolean;
  messageId?: string;
  error?: string;
}

export function isBrevoConfigured(): boolean {
  return Boolean(
    process.env.BREVO_API_KEY?.trim() && process.env.BREVO_SENDER_EMAIL?.trim()
  );
}

export function getPublicAppUrl(fallbackOrigin: string): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl) {
    return envUrl.replace(/\/+$/, "");
  }
  return fallbackOrigin.replace(/\/+$/, "");
}

export async function sendBrevoEmail(
  input: SendEmailInput
): Promise<SendEmailResult> {
  const apiKey = process.env.BREVO_API_KEY?.trim();
  const senderEmail = process.env.BREVO_SENDER_EMAIL?.trim();
  const senderName =
    process.env.BREVO_SENDER_NAME?.trim() ||
    process.env.COMPANY_NAME?.trim() ||
    "HRIS & Payroll";

  if (!apiKey || !senderEmail) {
    return { sent: false, skipped: true };
  }

  try {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "api-key": apiKey,
      },
      body: JSON.stringify({
        sender: {
          name: senderName,
          email: senderEmail,
        },
        to: [
          {
            email: input.toEmail,
            ...(input.toName ? { name: input.toName } : {}),
          },
        ],
        subject: input.subject,
        htmlContent: input.htmlContent,
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.error("[Brevo Email Error]", res.status, errText);
      return {
        sent: false,
        error: `Brevo API error (${res.status})`,
      };
    }

    const data = (await res.json().catch(() => ({}))) as { messageId?: string };
    return { sent: true, messageId: data.messageId };
  } catch (err) {
    console.error("[Brevo Email Exception]", err);
    return {
      sent: false,
      error: err instanceof Error ? err.message : "Gagal menghubungi Brevo API",
    };
  }
}

export function wrapEmailLayout(title: string, bodyHtml: string): string {
  const appName = process.env.APP_NAME?.trim() || "HRIS & Payroll";
  return `
  <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #f4f4f5; padding: 24px;">
    <div style="max-width: 560px; margin: 0 auto; background: #ffffff; border: 1px solid #e4e4e7; border-radius: 12px; overflow: hidden;">
      <div style="background: #18181b; color: #ffffff; padding: 18px 24px;">
        <div style="font-size: 15px; font-weight: 700; letter-spacing: 0.2px;">${appName}</div>
        <div style="font-size: 12px; color: #a1a1aa; margin-top: 2px;">${title}</div>
      </div>
      <div style="padding: 24px; color: #27272a; font-size: 14px; line-height: 1.6;">
        ${bodyHtml}
      </div>
      <div style="background: #fafafa; border-top: 1px solid #e4e4e7; padding: 14px 24px; font-size: 11px; color: #71717a;">
        Email ini dikirim secara otomatis oleh sistem ${appName}. Mohon tidak membalas langsung ke email ini.
      </div>
    </div>
  </div>
  `;
}

/**
 * Formatter input & validator terpusat untuk seluruh field standar Indonesia.
 * Dipakai di frontend (saat user mengetik) dan backend (validasi Zod).
 */

export function onlyDigits(value: string, maxLen?: number): string {
  const d = value.replace(/\D/g, "");
  return maxLen ? d.slice(0, maxLen) : d;
}

/**
 * Format NPWP otomatis saat diketik:
 * - Hingga 15 digit: 01.234.567.8-901.000
 * - 16 digit (NPWP baru / NIK): 16 digit angka utuh
 */
export function formatNpwpInput(value: string): string {
  const d = onlyDigits(value, 16);
  if (d.length === 16) return d;
  const parts: string[] = [];
  if (d.length > 0) parts.push(d.slice(0, 2));
  if (d.length > 2) parts.push("." + d.slice(2, 5));
  if (d.length > 5) parts.push("." + d.slice(5, 8));
  if (d.length > 8) parts.push("." + d.slice(8, 9));
  if (d.length > 9) parts.push("-" + d.slice(9, 12));
  if (d.length > 12) parts.push("." + d.slice(12, 15));
  return parts.join("");
}

export function isValidNpwp(value: string): boolean {
  const digits = onlyDigits(value);
  return digits.length === 15 || digits.length === 16;
}

/**
 * Format telepon kantor: izinkan angka, + di awal, dan tanda hubung (-).
 */
export function formatOfficePhoneInput(value: string): string {
  const cleaned = value.replace(/[^\d+-]/g, "");
  return cleaned.slice(0, 20);
}

export function isValidOfficePhone(value: string): boolean {
  if (!/^\+?[\d-]+$/.test(value.trim())) return false;
  const digits = onlyDigits(value);
  return digits.length >= 7 && digits.length <= 15;
}

/**
 * Format WhatsApp Indonesia: hanya angka (atau + di awal).
 * Wajib diawali 08, 628, atau +628 dengan 10-15 digit angka.
 */
export function formatWhatsAppInput(value: string): string {
  const trimmed = value.trim();
  const hasPlus = trimmed.startsWith("+");
  const digits = onlyDigits(trimmed, 15);
  return hasPlus ? `+${digits}` : digits;
}

export function isValidWhatsApp(value: string): boolean {
  const v = value.trim();
  if (!/^\+?\d+$/.test(v)) return false;
  const digits = onlyDigits(v);
  if (digits.length < 10 || digits.length > 15) return false;
  return digits.startsWith("08") || digits.startsWith("628");
}

export function isValidKtp(value: string): boolean {
  return /^\d{16}$/.test(value.trim());
}

export function isValidBpjsKes(value: string): boolean {
  return /^\d{13}$/.test(value.trim());
}

export function isValidBpjsTk(value: string): boolean {
  const v = value.trim();
  return /^\d{11}$/.test(v) || /^\d{16}$/.test(v);
}

export function isValidBankAccount(value: string): boolean {
  return /^\d{8,20}$/.test(value.trim());
}

export function isValidWebsite(value: string): boolean {
  if (!value.trim()) return true;
  try {
    const u = new URL(value.trim());
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

export interface PasswordChecks {
  minLength: boolean;
  hasUpper: boolean;
  hasLower: boolean;
  hasNumber: boolean;
  hasSymbol: boolean;
  isValid: boolean;
}

export function evaluatePassword(password: string): PasswordChecks {
  const minLength = password.length >= 8;
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasNumber = /\d/.test(password);
  const hasSymbol = /[^A-Za-z0-9\s]/.test(password);
  return {
    minLength,
    hasUpper,
    hasLower,
    hasNumber,
    hasSymbol,
    isValid: minLength && hasUpper && hasLower && hasNumber && hasSymbol,
  };
}

export function isStrongPassword(password: string): boolean {
  return evaluatePassword(password).isValid;
}

import crypto from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

function getEncryptionKey(): Buffer {
  const hexKey = process.env.APP_ENCRYPTION_KEY;
  if (!hexKey || !/^[0-9a-fA-F]{64}$/.test(hexKey)) {
    throw new Error(
      "APP_ENCRYPTION_KEY harus berupa 64 karakter hex (32 byte) di environment variable."
    );
  }
  return Buffer.from(hexKey, "hex");
}

/**
 * Enkripsi teks sensitif (KTP, NPWP, no rekening, TOTP secret) menjadi BYTEA.
 * Format buffer: [12-byte IV][16-byte AuthTag][Ciphertext]
 */
export function encryptSensitive(plaintext: string): Uint8Array<ArrayBuffer> {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  const combined = Buffer.concat([iv, authTag, encrypted]);

  return new Uint8Array(
    combined.buffer.slice(combined.byteOffset, combined.byteOffset + combined.byteLength)
  );
}

/**
 * Dekripsi BYTEA dari database kembali menjadi plaintext.
 */
export function decryptSensitive(payload: Uint8Array | Buffer): string {
  const buf = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);
  if (buf.length <= IV_LENGTH + AUTH_TAG_LENGTH) {
    throw new Error("Payload enkripsi tidak valid atau rusak.");
  }

  const key = getEncryptionKey();
  const iv = buf.subarray(0, IV_LENGTH);
  const authTag = buf.subarray(IV_LENGTH, IV_LENGTH + AUTH_TAG_LENGTH);
  const ciphertext = buf.subarray(IV_LENGTH + AUTH_TAG_LENGTH);

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

/**
 * Masking string sensitif untuk tampilan UI/log (mis. KTP/rekening).
 */
export function maskSensitive(value: string, visibleEnd = 4): string {
  if (value.length <= visibleEnd) return "*".repeat(value.length);
  return `${"*".repeat(value.length - visibleEnd)}${value.slice(-visibleEnd)}`;
}

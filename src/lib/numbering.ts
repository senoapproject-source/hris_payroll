import { Prisma } from "@prisma/client";
import { prisma } from "./db";

export type NumberingKey =
  | "nik_format"
  | "client_code_format"
  | "client_contract_format"
  | "employee_contract_format"
  | "invoice_format"
  | "journal_format";

export interface NumberingConfig {
  prefix: string;
  separator: "" | "-" | "/";
  includeYear: boolean;
  seqDigits: number; // 3..6
  nextSeq: number; // >= 1
}

export interface NumberingMeta {
  key: NumberingKey;
  label: string;
  description: string;
  maxLength: number;
  defaults: NumberingConfig;
}

export const NUMBERING_REGISTRY: Record<NumberingKey, NumberingMeta> = {
  nik_format: {
    key: "nik_format",
    label: "NIK Karyawan",
    description: "Nomor induk internal otomatis saat menambah karyawan baru.",
    maxLength: 20,
    defaults: {
      prefix: "EMP",
      separator: "-",
      includeYear: true,
      seqDigits: 4,
      nextSeq: 1,
    },
  },
  client_code_format: {
    key: "client_code_format",
    label: "Kode Client",
    description: "Kode unik otomatis untuk setiap perusahaan pengguna jasa.",
    maxLength: 20,
    defaults: {
      prefix: "CLN",
      separator: "-",
      includeYear: false,
      seqDigits: 4,
      nextSeq: 1,
    },
  },
  client_contract_format: {
    key: "client_contract_format",
    label: "Nomor Kontrak Client (PKS)",
    description: "Nomor otomatis untuk kontrak kerja sama dengan client.",
    maxLength: 60,
    defaults: {
      prefix: "PKS",
      separator: "/",
      includeYear: true,
      seqDigits: 4,
      nextSeq: 1,
    },
  },
  employee_contract_format: {
    key: "employee_contract_format",
    label: "Nomor Kontrak Kerja Karyawan",
    description: "Nomor otomatis untuk kontrak PKWT / PKWTT karyawan.",
    maxLength: 60,
    defaults: {
      prefix: "CTR",
      separator: "/",
      includeYear: true,
      seqDigits: 4,
      nextSeq: 1,
    },
  },
  invoice_format: {
    key: "invoice_format",
    label: "Nomor Invoice Client",
    description: "Nomor faktur tagihan client otomatis (atomik, bebas duplikat).",
    maxLength: 60,
    defaults: {
      prefix: "INV",
      separator: "/",
      includeYear: true,
      seqDigits: 4,
      nextSeq: 1,
    },
  },
  journal_format: {
    key: "journal_format",
    label: "Nomor Jurnal Umum (GL)",
    description: "Nomor entri jurnal akuntansi otomatis.",
    maxLength: 60,
    defaults: {
      prefix: "JRN",
      separator: "/",
      includeYear: true,
      seqDigits: 5,
      nextSeq: 1,
    },
  },
};

export const ALL_NUMBERING_KEYS = Object.keys(
  NUMBERING_REGISTRY
) as NumberingKey[];

export function normalizeNumberingConfig(
  key: NumberingKey,
  raw: unknown
): NumberingConfig {
  const def = NUMBERING_REGISTRY[key].defaults;
  if (!raw || typeof raw !== "object") return { ...def };
  const obj = raw as Record<string, unknown>;

  const prefix =
    typeof obj.prefix === "string"
      ? obj.prefix.trim().toUpperCase().slice(0, 10)
      : def.prefix;
  const separator: "" | "-" | "/" =
    obj.separator === "" || obj.separator === "-" || obj.separator === "/"
      ? obj.separator
      : def.separator;
  const includeYear =
    typeof obj.includeYear === "boolean" ? obj.includeYear : def.includeYear;
  const seqDigitsRaw = Number(obj.seqDigits);
  const seqDigits =
    Number.isInteger(seqDigitsRaw) && seqDigitsRaw >= 3 && seqDigitsRaw <= 6
      ? seqDigitsRaw
      : def.seqDigits;
  const nextSeqRaw = Number(obj.nextSeq);
  const nextSeq =
    Number.isInteger(nextSeqRaw) && nextSeqRaw >= 1
      ? nextSeqRaw
      : def.nextSeq;

  return { prefix, separator, includeYear, seqDigits, nextSeq };
}

export function formatNumberPreview(
  key: NumberingKey,
  config: NumberingConfig,
  seqOverride?: number,
  yearOverride?: number
): string {
  const parts: string[] = [];
  if (config.prefix.trim()) {
    parts.push(config.prefix.trim().toUpperCase());
  }
  if (config.includeYear) {
    parts.push(String(yearOverride ?? new Date().getFullYear()));
  }
  const seq = seqOverride ?? config.nextSeq;
  parts.push(String(seq).padStart(config.seqDigits, "0"));

  return parts
    .join(config.separator)
    .slice(0, NUMBERING_REGISTRY[key].maxLength);
}

export async function getNumberingConfig(
  key: NumberingKey,
  client: Prisma.TransactionClient | typeof prisma = prisma
): Promise<NumberingConfig> {
  const row = await client.appSetting.findUnique({ where: { key } });
  return normalizeNumberingConfig(key, row?.valueJson);
}

export const INITIAL_SETUP_KEY = "initial_setup_completed";

export async function isInitialSetupCompleted(): Promise<boolean> {
  const row = await prisma.appSetting.findUnique({
    where: { key: INITIAL_SETUP_KEY },
    select: { valueJson: true },
  });
  if (!row || typeof row.valueJson !== "object" || row.valueJson === null) {
    return false;
  }
  return (row.valueJson as { completed?: boolean }).completed === true;
}

export async function assertInitialSetupCompleted(): Promise<void> {
  const done = await isInitialSetupCompleted();
  if (!done) {
    throw new Error(
      "Pengaturan awal penomoran (NIK & Kode Client) belum diselesaikan. Selesaikan dulu di halaman /setup."
    );
  }
}

export async function getAllNumberingConfigs(): Promise<
  Record<NumberingKey, NumberingConfig>
> {
  const rows = await prisma.appSetting.findMany({
    where: { key: { in: ALL_NUMBERING_KEYS } },
  });
  const map = new Map(rows.map((r) => [r.key, r.valueJson]));
  const result = {} as Record<NumberingKey, NumberingConfig>;
  for (const key of ALL_NUMBERING_KEYS) {
    result[key] = normalizeNumberingConfig(key, map.get(key));
  }
  return result;
}

async function numberExists(
  tx: Prisma.TransactionClient,
  key: NumberingKey,
  candidate: string
): Promise<boolean> {
  switch (key) {
    case "nik_format":
      return Boolean(
        await tx.employee.findUnique({
          where: { nik: candidate },
          select: { id: true },
        })
      );
    case "client_code_format":
      return Boolean(
        await tx.client.findUnique({
          where: { code: candidate },
          select: { id: true },
        })
      );
    case "client_contract_format":
      return Boolean(
        await tx.clientContract.findUnique({
          where: { contractNo: candidate },
          select: { id: true },
        })
      );
    case "employee_contract_format":
      return Boolean(
        await tx.employmentContract.findUnique({
          where: { contractNo: candidate },
          select: { id: true },
        })
      );
    case "invoice_format":
      return Boolean(
        await tx.clientInvoice.findUnique({
          where: { invoiceNo: candidate },
          select: { id: true },
        })
      );
    case "journal_format":
      return Boolean(
        await tx.journalEntry.findUnique({
          where: { entryNo: candidate },
          select: { id: true },
        })
      );
  }
}

/**
 * Menghasilkan nomor/kode unik secara atomik di dalam transaksi Prisma
 * dan menaikkan counter `nextSeq` di `app_settings`.
 */
export async function generateNextNumber(
  tx: Prisma.TransactionClient,
  key: NumberingKey,
  referenceDate: Date = new Date(),
  updatedBy?: bigint | null
): Promise<string> {
  // Advisory transaction lock: mengantrekan request bersamaan di PostgreSQL
  // sehingga tidak mungkin 2 user mendapat nomor urut yang sama (0% race condition).
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;

  const config = await getNumberingConfig(key, tx);
  const year = referenceDate.getUTCFullYear();
  let seq = config.nextSeq;
  let candidate = formatNumberPreview(key, config, seq, year);

  for (let attempts = 0; attempts < 500; attempts++) {
    const exists = await numberExists(tx, key, candidate);
    if (!exists) break;
    seq += 1;
    candidate = formatNumberPreview(key, config, seq, year);
  }

  const nextConfig: NumberingConfig = {
    ...config,
    nextSeq: seq + 1,
  };

  await tx.appSetting.upsert({
    where: { key },
    update: {
      valueJson: nextConfig as unknown as Prisma.InputJsonValue,
      updatedBy: updatedBy ?? null,
    },
    create: {
      key,
      valueJson: nextConfig as unknown as Prisma.InputJsonValue,
      updatedBy: updatedBy ?? null,
    },
  });

  return candidate;
}

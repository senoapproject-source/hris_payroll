import { Prisma } from "@prisma/client";
import { prisma } from "./db";
import {
  formatNumberPreview,
  generateNextNumber,
  getNumberingConfig,
  NUMBERING_REGISTRY,
  type NumberingConfig,
} from "./numbering";

export const NIK_SETTING_KEY = "nik_format" as const;
export type NikFormatConfig = NumberingConfig;
export const DEFAULT_NIK_CONFIG: NikFormatConfig =
  NUMBERING_REGISTRY.nik_format.defaults;

export function formatNikPreview(
  config: NikFormatConfig,
  seqOverride?: number,
  yearOverride?: number
): string {
  return formatNumberPreview("nik_format", config, seqOverride, yearOverride);
}

export async function getNikFormatConfig(
  client: Prisma.TransactionClient | typeof prisma = prisma
): Promise<NikFormatConfig> {
  return getNumberingConfig("nik_format", client);
}

export async function generateNextNik(
  tx: Prisma.TransactionClient,
  hireDate: Date,
  updatedBy?: bigint | null
): Promise<string> {
  return generateNextNumber(tx, "nik_format", hireDate, updatedBy);
}

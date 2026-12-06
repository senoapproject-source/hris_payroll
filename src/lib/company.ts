import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "./db";
import {
  isValidNpwp,
  isValidOfficePhone,
  isValidWebsite,
  isValidWhatsApp,
} from "./input-format";

export const COMPANY_PROFILE_KEY = "company_profile";

export interface CompanyProfile {
  name: string;
  email: string;
  emailVerified: boolean;
  phone: string;
  whatsapp: string;
  npwp: string;
  address: string;
  provinceCode: string;
  province: string;
  cityCode: string;
  city: string;
  districtCode: string;
  district: string;
  villageCode: string;
  village: string;
  postalCode: string;
  website: string;
  logoDataUrl: string;
}

export const DEFAULT_COMPANY_PROFILE: CompanyProfile = {
  name: "",
  email: "",
  emailVerified: false,
  phone: "",
  whatsapp: "",
  npwp: "",
  address: "",
  provinceCode: "",
  province: "",
  cityCode: "",
  city: "",
  districtCode: "",
  district: "",
  villageCode: "",
  village: "",
  postalCode: "",
  website: "",
  logoDataUrl: "",
};

export const companyProfileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Nama perusahaan wajib diisi (minimal 2 karakter)")
    .max(160),
  email: z
    .string()
    .trim()
    .email("Format email resmi perusahaan tidak valid")
    .max(160)
    .transform((v) => v.toLowerCase()),
  phone: z
    .string()
    .trim()
    .refine(
      isValidOfficePhone,
      "No. telepon kantor harus berupa angka (7-15 digit, boleh pakai tanda -)"
    ),
  whatsapp: z
    .string()
    .trim()
    .refine(
      isValidWhatsApp,
      "No. WhatsApp harus diawali 08 atau 628 (10-15 digit angka)"
    ),
  npwp: z
    .string()
    .trim()
    .refine(
      isValidNpwp,
      "NPWP perusahaan harus 15 digit (XX.XXX.XXX.X-XXX.XXX) atau 16 digit"
    ),
  address: z
    .string()
    .trim()
    .min(5, "Alamat lengkap jalan/gedung wajib diisi")
    .max(400),
  provinceCode: z.string().trim().max(10).optional().default(""),
  province: z.string().trim().min(2, "Provinsi wajib dipilih").max(100),
  cityCode: z.string().trim().max(15).optional().default(""),
  city: z.string().trim().min(2, "Kota / Kabupaten wajib dipilih").max(100),
  districtCode: z.string().trim().max(20).optional().default(""),
  district: z.string().trim().min(2, "Kecamatan wajib dipilih").max(100),
  villageCode: z.string().trim().max(25).optional().default(""),
  village: z.string().trim().min(2, "Kelurahan / Desa wajib dipilih").max(100),
  postalCode: z
    .string()
    .trim()
    .regex(/^\d{5}$/, "Kode pos harus tepat 5 digit angka"),
  website: z
    .string()
    .trim()
    .max(160)
    .optional()
    .default("")
    .refine(
      isValidWebsite,
      "Format website harus diawali http:// atau https:// (contoh: https://perusahaan.co.id)"
    ),
  logoDataUrl: z
    .string()
    .trim()
    .max(700_000, "Ukuran file logo terlalu besar (maksimal 500 KB)")
    .optional()
    .default("")
    .refine(
      (v) =>
        !v ||
        /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(v),
      "Logo harus berupa gambar PNG, JPG, atau WebP."
    ),
});

export function normalizeCompanyProfile(raw: unknown): CompanyProfile {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_COMPANY_PROFILE };
  const o = raw as Record<string, unknown>;
  return {
    name: typeof o.name === "string" ? o.name : "",
    email: typeof o.email === "string" ? o.email : "",
    emailVerified: o.emailVerified === true,
    phone: typeof o.phone === "string" ? o.phone : "",
    whatsapp: typeof o.whatsapp === "string" ? o.whatsapp : "",
    npwp: typeof o.npwp === "string" ? o.npwp : "",
    address: typeof o.address === "string" ? o.address : "",
    provinceCode: typeof o.provinceCode === "string" ? o.provinceCode : "",
    province: typeof o.province === "string" ? o.province : "",
    cityCode: typeof o.cityCode === "string" ? o.cityCode : "",
    city: typeof o.city === "string" ? o.city : "",
    districtCode: typeof o.districtCode === "string" ? o.districtCode : "",
    district: typeof o.district === "string" ? o.district : "",
    villageCode: typeof o.villageCode === "string" ? o.villageCode : "",
    village: typeof o.village === "string" ? o.village : "",
    postalCode: typeof o.postalCode === "string" ? o.postalCode : "",
    website: typeof o.website === "string" ? o.website : "",
    logoDataUrl: typeof o.logoDataUrl === "string" ? o.logoDataUrl : "",
  };
}

export async function getCompanyProfile(
  client: Prisma.TransactionClient | typeof prisma = prisma
): Promise<CompanyProfile> {
  const row = await client.appSetting.findUnique({
    where: { key: COMPANY_PROFILE_KEY },
  });
  return normalizeCompanyProfile(row?.valueJson);
}

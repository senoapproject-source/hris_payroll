import { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { getCompanyProfile } from "./company";

export const INTERNAL_HO_CLIENT_CODE = "INTERNAL-HO";
export const INTERNAL_HO_CONTRACT_NO = "INTERNAL-HO";

export const HO_ROLE_POSITIONS: Record<string, string> = {
  hr: "Staf HRD",
  finance: "Staf Finance",
  marketing: "Staf Marketing",
  manajer: "Manajer",
};

export function isHoRole(roleCode: string): boolean {
  return Object.prototype.hasOwnProperty.call(HO_ROLE_POSITIONS, roleCode);
}

/**
 * Memastikan client & kontrak internal Head Office (HO) tersedia,
 * lalu menempatkan karyawan di HO jika belum memiliki penempatan aktif.
 */
export async function ensureInternalHoPlacement(
  tx: Prisma.TransactionClient | typeof prisma,
  params: {
    employeeId: bigint;
    roleCode: string;
    startDate: Date;
  }
) {
  const position = HO_ROLE_POSITIONS[params.roleCode];
  if (!position) return null;

  const existingActive = await tx.placement.findFirst({
    where: {
      employeeId: params.employeeId,
      status: "aktif",
    },
    select: { id: true },
  });
  if (existingActive) return null;

  const company = await getCompanyProfile(tx);
  const hoName = company.name
    ? `${company.name} (Head Office)`
    : "Head Office (Internal)";

  let hoClient = await tx.client.findUnique({
    where: { code: INTERNAL_HO_CLIENT_CODE },
  });
  if (!hoClient) {
    hoClient = await tx.client.create({
      data: {
        code: INTERNAL_HO_CLIENT_CODE,
        name: hoName,
        address: company.address || null,
        picEmail: company.email || null,
        status: "aktif",
      },
    });
  } else if (hoClient.deletedAt) {
    hoClient = await tx.client.update({
      where: { id: hoClient.id },
      data: { deletedAt: null, status: "aktif", name: hoName },
    });
  }

  let hoContract = await tx.clientContract.findUnique({
    where: { contractNo: INTERNAL_HO_CONTRACT_NO },
  });
  if (!hoContract) {
    hoContract = await tx.clientContract.create({
      data: {
        clientId: hoClient.id,
        contractNo: INTERNAL_HO_CONTRACT_NO,
        docType: "PKS_PAYUNG",
        startDate: new Date("2020-01-01T00:00:00.000Z"),
        endDate: new Date("2099-12-31T00:00:00.000Z"),
        feeType: "fixed_monthly",
        feeValue: BigInt(0),
        notes: "Penempatan internal staf Head Office (HR, Finance, Marketing, Manajer).",
      },
    });
  }

  const placement = await tx.placement.create({
    data: {
      employeeId: params.employeeId,
      clientId: hoClient.id,
      contractId: hoContract.id,
      location: "Head Office (HO)",
      position,
      startDate: params.startDate,
      status: "aktif",
    },
    include: {
      client: { select: { name: true, code: true } },
    },
  });

  await tx.positionHistory.create({
    data: {
      employeeId: params.employeeId,
      position,
      effectiveDate: params.startDate,
    },
  });

  return placement;
}

import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

const DEFAULT_ROLES = [
  { code: "admin", name: "Administrator" },
  { code: "owner", name: "Owner / Pemilik" },
  { code: "hr", name: "HRD / Personalia" },
  { code: "finance", name: "Finance & Payroll" },
  { code: "marketing", name: "Marketing" },
  { code: "manajer", name: "Manajer" },
  { code: "karyawan", name: "Karyawan" },
] as const;

async function main() {
  for (const role of DEFAULT_ROLES) {
    await prisma.role.upsert({
      where: { code: role.code },
      update: { name: role.name },
      create: role,
    });
  }

  const adminEmail = "admin@hris.local";
  const adminRole = await prisma.role.findUniqueOrThrow({
    where: { code: "admin" },
  });

  const existingAdmin = await prisma.user.findUnique({
    where: { email: adminEmail },
  });

  if (!existingAdmin) {
    const passwordHash = await bcrypt.hash("Admin123!", 12);
    const admin = await prisma.user.create({
      data: {
        name: "Administrator",
        email: adminEmail,
        passwordHash,
        isActive: true,
        userRoles: {
          create: {
            roleId: adminRole.id,
          },
        },
      },
    });

    await prisma.auditLog.create({
      data: {
        userId: null,
        action: "SEED",
        entity: "users",
        entityId: admin.id.toString(),
        afterJson: { email: admin.email, roles: ["admin"] },
      },
    });

    console.log(`Seeded default admin: ${adminEmail} (password: Admin123!)`);
  } else {
    console.log(`Default admin already exists: ${adminEmail}`);
  }
}

main()
  .catch((err) => {
    console.error("Seed error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

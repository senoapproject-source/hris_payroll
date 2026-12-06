import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { encryptSensitive } from "../src/lib/crypto";

// Muat .env secara otomatis saat dijalankan via tsx di luar Next.js
function loadDotEnv() {
  const envPath = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadDotEnv();

const prisma = new PrismaClient();

const FIRST_NAMES = [
  "Adi", "Agus", "Ahmad", "Aisyah", "Andi", "Angga", "Anisa", "Arif", "Ayu", "Bagus",
  "Bambang", "Bayu", "Budi", "Cahya", "Citra", "Dani", "Dedi", "Dewi", "Dian", "Dimas",
  "Dwi", "Eka", "Eko", "Endah", "Fajar", "Fani", "Farhan", "Fitri", "Galih", "Gita",
  "Hadi", "Hana", "Hendra", "Indah", "Indra", "Intan", "Irfan", "Joko", "Kartika", "Kurniawan",
  "Lestari", "Lukman", "Maya", "Mega", "Mulyadi", "Nadia", "Nanda", "Novi", "Nur", "Putra",
  "Putri", "Rahmat", "Rani", "Ratna", "Reza", "Rina", "Rini", "Rizky", "Rudi", "Sari",
  "Setiawan", "Siti", "Slamet", "Sri", "Surya", "Taufik", "Tiara", "Tri", "Wahyu", "Wulan",
  "Yanto", "Yudi", "Yuli", "Yusuf", "Zahra",
];

const LAST_NAMES = [
  "Pratama", "Saputra", "Wijaya", "Santoso", "Kusuma", "Hidayat", "Nugroho", "Ramadhan",
  "Permana", "Setiawan", "Wibowo", "Utama", "Purnama", "Suharto", "Maulana", "Hakim",
  "Siregar", "Nasution", "Harahap", "Simanjuntak", "Gunawan", "Susanto", "Hartono", "Salim",
  "Kurnia", "Lestari", "Anggraini", "Handayani", "Rahmawati", "Puspita", "Wulandari", "Maharani",
  "Febrianto", "Oktaviani", "Suryani", "Haryanto", "Prabowo", "Subekti", "Widodo", "Mulyono",
];

const PTKP_POOL = ["TK0", "TK0", "TK1", "K0", "K1", "K1", "K2", "K3"];
const BANKS = ["BCA", "Bank Mandiri", "BRI", "BNI", "CIMB Niaga"];

interface DemoClientSpec {
  code: string;
  name: string;
  npwp: string;
  address: string;
  picName: string;
  picPhone: string;
  picEmail: string;
  contractNo: string;
  feeType: "percent" | "fixed_per_employee";
  feeValue: bigint;
  employeeCount: number;
  locations: string[];
  positions: string[];
  defaultPay: {
    BASIC: bigint;
    ALLOW_POS?: bigint;
    ALLOW_TRANS?: bigint;
    ALLOW_MEAL?: bigint;
  };
  seniorOverrideBasic?: bigint; // untuk beberapa karyawan senior agar menguji cap BPJS & TER tinggi
}

const DEMO_CLIENTS: DemoClientSpec[] = [
  {
    code: "DEMO-CLN-01",
    name: "PT Nusantara Logistik Mandiri",
    npwp: "01.842.319.4-052.000",
    address: "Kawasan Industri MM2100 Blok E-12, Cikarang Barat, Bekasi",
    picName: "Hendra Wijaya",
    picPhone: "081288991101",
    picEmail: "hendra.wijaya@nusantaralogistik.example.id",
    contractNo: "DEMO-PKS/2026/0001",
    feeType: "percent",
    feeValue: 850n, // 8.50%
    employeeCount: 60,
    locations: ["Gudang Cikarang", "Hub Bekasi Timur", "Depo Tanjung Priok"],
    positions: ["Operator Gudang", "Driver Forklift", "Admin Logistik", "Checker Barang", "Koordinator Shift"],
    defaultPay: {
      BASIC: 5_200_000n,
      ALLOW_TRANS: 600_000n,
      ALLOW_MEAL: 500_000n,
    },
    seniorOverrideBasic: 7_800_000n,
  },
  {
    code: "DEMO-CLN-02",
    name: "PT Bank Sentral Retail Tbk",
    npwp: "02.415.778.9-073.000",
    address: "Jl. Jend. Sudirman Kav. 52-53, Kebayoran Baru, Jakarta Selatan",
    picName: "Ratna Puspita",
    picPhone: "081377662202",
    picEmail: "ratna.puspita@bsretail.example.id",
    contractNo: "DEMO-PKS/2026/0002",
    feeType: "fixed_per_employee",
    feeValue: 450_000n,
    employeeCount: 55,
    locations: ["KC Sudirman", "KCP Kelapa Gading", "KCP Pondok Indah", "KCP BSD City"],
    positions: ["Customer Service", "Teller Support", "Security", "Back Office Support", "Team Leader"],
    defaultPay: {
      BASIC: 6_000_000n,
      ALLOW_POS: 750_000n,
      ALLOW_TRANS: 650_000n,
    },
    seniorOverrideBasic: 9_500_000n,
  },
  {
    code: "DEMO-CLN-03",
    name: "PT Teknologi Digital Nusantara",
    npwp: "03.901.552.1-011.000",
    address: "Menara Cyber 2 Lt. 18, Jl. HR Rasuna Said, Kuningan, Jakarta Selatan",
    picName: "Dimas Pratama",
    picPhone: "081199883303",
    picEmail: "dimas.pratama@tekdiginusantara.example.id",
    contractNo: "DEMO-PKS/2026/0003",
    feeType: "percent",
    feeValue: 1000n, // 10.00%
    employeeCount: 50,
    locations: ["HQ Kuningan", "Data Center Sentul", "Hub Bandung"],
    positions: ["IT Support", "Helpdesk L1", "QA Tester", "Admin Proyek", "Senior System Engineer"],
    defaultPay: {
      BASIC: 8_500_000n,
      ALLOW_POS: 1_500_000n,
      ALLOW_MEAL: 700_000n,
    },
    seniorOverrideBasic: 14_500_000n, // Menguji cap BPJS Kes (12 jt) & JP (10,04 jt)
  },
];

function pad(num: number, len: number): string {
  return String(num).padStart(len, "0");
}

async function main() {
  console.log("=== Seed Data Testing Payroll (3 Client, 165 Karyawan) ===");

  // Pastikan master pay_components sudah ada
  const components = await prisma.payComponent.findMany();
  const compByCode = new Map(components.map((c) => [c.code, c]));
  for (const requiredCode of ["BASIC", "ALLOW_POS", "ALLOW_TRANS", "ALLOW_MEAL"]) {
    if (!compByCode.has(requiredCode)) {
      throw new Error(
        `PayComponent '${requiredCode}' belum ditemukan. Jalankan 'npm run db:seed:payroll' terlebih dahulu.`
      );
    }
  }

  const effectiveFrom = new Date("2026-01-01T00:00:00.000Z");
  const contractEnd = new Date("2027-12-31T00:00:00.000Z");

  let globalEmpIdx = 0;
  let totalCreatedEmployees = 0;
  let totalCreatedPlacements = 0;
  let totalCreatedLoans = 0;

  for (const spec of DEMO_CLIENTS) {
    // 1. Upsert Client
    const client = await prisma.client.upsert({
      where: { code: spec.code },
      update: {
        name: spec.name,
        status: "aktif",
        deletedAt: null,
      },
      create: {
        code: spec.code,
        name: spec.name,
        npwp: spec.npwp,
        address: spec.address,
        picName: spec.picName,
        picPhone: spec.picPhone,
        picEmail: spec.picEmail,
        status: "aktif",
      },
    });

    // 2. Upsert Kontrak Client (PKS)
    const clientContract = await prisma.clientContract.upsert({
      where: { contractNo: spec.contractNo },
      update: {},
      create: {
        clientId: client.id,
        contractNo: spec.contractNo,
        startDate: effectiveFrom,
        endDate: contractEnd,
        feeType: spec.feeType,
        feeValue: spec.feeValue,
      },
    });

    // 3. Buat Struktur Gaji Default Client jika belum ada
    const defaultEntries = Object.entries(spec.defaultPay) as [
      "BASIC" | "ALLOW_POS" | "ALLOW_TRANS" | "ALLOW_MEAL",
      bigint | undefined,
    ][];

    for (const [compCode, amount] of defaultEntries) {
      if (!amount) continue;
      const comp = compByCode.get(compCode)!;
      const existingStruct = await prisma.clientPayStructure.findFirst({
        where: {
          clientId: client.id,
          placementId: null,
          componentId: comp.id,
          effectiveTo: null,
        },
      });
      if (!existingStruct) {
        await prisma.clientPayStructure.create({
          data: {
            clientId: client.id,
            placementId: null,
            componentId: comp.id,
            amount,
            effectiveFrom,
          },
        });
      }
    }

    // 4. Buat Karyawan, Kontrak Kerja, Penempatan Aktif, dan variasi Kasbon/Override Gaji
    let createdInClient = 0;
    for (let i = 1; i <= spec.employeeCount; i++) {
      globalEmpIdx += 1;
      const nik = `DEMO-${spec.code.slice(-2)}-${pad(i, 4)}`;
      const existingEmp = await prisma.employee.findUnique({
        where: { nik },
        include: {
          placements: { where: { clientId: client.id, status: "aktif" } },
        },
      });

      if (existingEmp) {
        continue;
      }

      const firstName = FIRST_NAMES[(globalEmpIdx * 7) % FIRST_NAMES.length];
      const lastName = LAST_NAMES[(globalEmpIdx * 13) % LAST_NAMES.length];
      const fullName = `${firstName} ${lastName}`;
      const ptkpStatus = PTKP_POOL[globalEmpIdx % PTKP_POOL.length];
      const bankName = BANKS[globalEmpIdx % BANKS.length];

      // ~10% sengaja belum lengkap BPJS untuk menguji badge peringatan "BPJS belum lengkap"
      const missingBpjsKes = i % 15 === 0;
      const missingBpjsTk = i % 19 === 0;

      const ktpPlain = `3174${pad(10 + (globalEmpIdx % 18), 2)}${pad(
        1 + (globalEmpIdx % 28),
        2
      )}${pad(1 + (globalEmpIdx % 12), 2)}${pad(80 + (globalEmpIdx % 20), 2)}${pad(
        globalEmpIdx,
        4
      )}`;
      const npwpPlain = `${pad(10 + (globalEmpIdx % 89), 2)}.${pad(
        100 + (globalEmpIdx % 899),
        3
      )}.${pad(100 + ((globalEmpIdx * 3) % 899), 3)}.${globalEmpIdx % 9}-${pad(
        10 + (globalEmpIdx % 89),
        3
      )}.000`;
      const bankAccPlain = `${1000000000 + globalEmpIdx * 137}`;
      const bpjsKesPlain = `0001${pad(globalEmpIdx * 97, 9)}`;
      const bpjsTkPlain = `2601${pad(globalEmpIdx * 83, 7)}`;

      const hireMonth = (globalEmpIdx % 6) + 1;
      const hireDay = (globalEmpIdx % 25) + 1;
      const hireDate = new Date(
        `2026-${pad(hireMonth, 2)}-${pad(hireDay, 2)}T00:00:00.000Z`
      );

      const emp = await prisma.employee.create({
        data: {
          nik,
          fullName,
          ktpNumber: encryptSensitive(ktpPlain),
          npwp: encryptSensitive(npwpPlain),
          birthDate: new Date(
            `${1985 + (globalEmpIdx % 16)}-${pad((globalEmpIdx % 12) + 1, 2)}-${pad(
              (globalEmpIdx % 27) + 1,
              2
            )}T00:00:00.000Z`
          ),
          birthPlace: ["Jakarta", "Bekasi", "Bandung", "Surabaya", "Semarang"][
            globalEmpIdx % 5
          ],
          address: `Jl. Merdeka No. ${10 + (globalEmpIdx % 190)}, RT 0${
            (globalEmpIdx % 9) + 1
          }/RW 0${(globalEmpIdx % 7) + 1}`,
          phone: `0812${pad(10000000 + globalEmpIdx * 7919, 8).slice(0, 8)}`,
          email: `${firstName.toLowerCase()}.${lastName.toLowerCase()}.${globalEmpIdx}@karyawan.example.id`,
          bankName,
          bankAccountNo: encryptSensitive(bankAccPlain),
          ptkpStatus,
          bpjsKesNo: missingBpjsKes ? null : encryptSensitive(bpjsKesPlain),
          bpjsTkNo: missingBpjsTk ? null : encryptSensitive(bpjsTkPlain),
          hireDate,
          status: "aktif",
        },
      });
      totalCreatedEmployees += 1;
      createdInClient += 1;

      // Kontrak Kerja PKWT
      await prisma.employmentContract.create({
        data: {
          employeeId: emp.id,
          contractNo: `DEMO-CTR/2026/${pad(globalEmpIdx, 4)}`,
          startDate: hireDate,
          endDate: contractEnd,
          contractType: i % 5 === 0 ? "PKWTT" : "PKWT",
        },
      });

      // Penempatan aktif di client
      const isSenior = i % 10 === 0;
      const position = isSenior
        ? spec.positions[spec.positions.length - 1]
        : spec.positions[i % (spec.positions.length - 1)];
      const location = spec.locations[i % spec.locations.length];

      const placement = await prisma.placement.create({
        data: {
          employeeId: emp.id,
          clientId: client.id,
          contractId: clientContract.id,
          location,
          position,
          startDate: hireDate,
          status: "aktif",
        },
      });
      totalCreatedPlacements += 1;

      // Override Gaji Pokok khusus untuk posisi Senior / Koordinator (10% karyawan)
      if (isSenior && spec.seniorOverrideBasic) {
        const basicComp = compByCode.get("BASIC")!;
        await prisma.clientPayStructure.create({
          data: {
            clientId: client.id,
            placementId: placement.id,
            componentId: basicComp.id,
            amount: spec.seniorOverrideBasic,
            effectiveFrom,
          },
        });
      }

      // Berikan kasbon aktif pada ~12% karyawan untuk menguji potongan LOAN_INST
      if (i % 8 === 0) {
        await prisma.loan.create({
          data: {
            employeeId: emp.id,
            principal: 3_000_000n,
            monthlyInstallment: 500_000n,
            startPeriod: new Date("2026-10-01T00:00:00.000Z"),
            remaining: 2_000_000n,
            status: "aktif",
            note: "Kasbon operasional (data demo)",
          },
        });
        totalCreatedLoans += 1;
      }
    }

    console.log(
      `✓ ${spec.code} (${spec.name}): +${createdInClient} karyawan baru (target ${spec.employeeCount})`
    );
  }

  console.log(
    `\nSelesai! Total dibuat: ${totalCreatedEmployees} karyawan, ${totalCreatedPlacements} penempatan aktif, ${totalCreatedLoans} kasbon aktif.`
  );
}

main()
  .catch((err) => {
    console.error("Gagal seed data demo payroll:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

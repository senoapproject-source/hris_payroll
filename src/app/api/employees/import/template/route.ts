import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { getSession, hasAnyRole } from "@/lib/auth";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAnyRole(session, ["admin", "hr"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "HRIS & Payroll";
  workbook.created = new Date();

  // ======================================================
  // TAB 1: KARYAWAN (DATA IMPOR)
  // ======================================================
  const sheet = workbook.addWorksheet("Karyawan", {
    views: [{ state: "frozen", ySplit: 1 }],
  });

  sheet.columns = [
    { header: "nik", key: "nik", width: 16 },
    { header: "full_name", key: "full_name", width: 26 },
    { header: "ktp_number", key: "ktp_number", width: 20 },
    { header: "npwp", key: "npwp", width: 22 },
    { header: "ptkp_status", key: "ptkp_status", width: 14 },
    { header: "hire_date", key: "hire_date", width: 14 },
    { header: "phone", key: "phone", width: 16 },
    { header: "email", key: "email", width: 24 },
    { header: "bank_name", key: "bank_name", width: 14 },
    { header: "bank_account_no", key: "bank_account_no", width: 20 },
    { header: "bpjs_kes_no", key: "bpjs_kes_no", width: 18 },
    { header: "bpjs_tk_no", key: "bpjs_tk_no", width: 18 },
    { header: "status", key: "status", width: 12 },
    { header: "base_salary", key: "base_salary", width: 16 },
    { header: "allowance_position", key: "allowance_position", width: 20 },
    { header: "allowance_transport", key: "allowance_transport", width: 20 },
    { header: "allowance_meal", key: "allowance_meal", width: 16 },
    { header: "contract_type", key: "contract_type", width: 15 },
    { header: "contract_start_date", key: "contract_start_date", width: 20 },
    { header: "contract_end_date", key: "contract_end_date", width: 20 },
  ];

  // Format kolom angka panjang sebagai Text (@) agar tidak berubah jadi 3.17E+15 di Excel
  const textCols = [
    "nik",
    "ktp_number",
    "npwp",
    "phone",
    "bank_account_no",
    "bpjs_kes_no",
    "bpjs_tk_no",
  ];
  for (const key of textCols) {
    sheet.getColumn(key).numFmt = "@";
  }

  for (const key of [
    "base_salary",
    "allowance_position",
    "allowance_transport",
    "allowance_meal",
  ]) {
    sheet.getColumn(key).numFmt = "#,##0";
  }

  // Style header
  const headerRow = sheet.getRow(1);
  headerRow.height = 24;
  headerRow.eachCell((cell, colNumber) => {
    const isSalaryCol = colNumber >= 14 && colNumber <= 17;
    const isContractCol = colNumber >= 18;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: {
        argb: isSalaryCol
          ? "FF0F766E"
          : isContractCol
          ? "FF3F3F46"
          : "FF18181B",
      },
    };
    cell.alignment = { vertical: "middle", horizontal: "left" };
  });

  // 2 baris contoh (1 PKWT dengan NIK otomatis & gaji khusus, 1 PKWTT ikut standar client)
  sheet.addRow({
    nik: "",
    full_name: "Siti Rahayu",
    ktp_number: "3174015203950001",
    npwp: "12.345.678.9-012.000",
    ptkp_status: "TK0",
    hire_date: "2026-01-15",
    phone: "081234567890",
    email: "siti.rahayu@contoh.id",
    bank_name: "BCA",
    bank_account_no: "1234567890",
    bpjs_kes_no: "0001234567890",
    bpjs_tk_no: "18012345678",
    status: "aktif",
    base_salary: 6500000,
    allowance_position: 1000000,
    allowance_transport: 600000,
    allowance_meal: 500000,
    contract_type: "PKWT",
    contract_start_date: "2026-01-15",
    contract_end_date: "2027-01-14",
  });

  sheet.addRow({
    nik: "",
    full_name: "Andi Pratama",
    ktp_number: "3216021506920002",
    npwp: "",
    ptkp_status: "K1",
    hire_date: "2026-02-01",
    phone: "081398765432",
    email: "",
    bank_name: "Mandiri",
    bank_account_no: "9876543210",
    bpjs_kes_no: "",
    bpjs_tk_no: "",
    status: "aktif",
    base_salary: "",
    allowance_position: "",
    allowance_transport: "",
    allowance_meal: "",
    contract_type: "PKWTT",
    contract_start_date: "2026-02-01",
    contract_end_date: "",
  });

  // ======================================================
  // TAB 2: PANDUAN & KETENTUAN
  // ======================================================
  const guide = workbook.addWorksheet("Panduan & Ketentuan");
  guide.columns = [
    { key: "col1", width: 24 },
    { key: "col2", width: 14 },
    { key: "col3", width: 46 },
    { key: "col4", width: 26 },
  ];

  const titleRow = guide.addRow(["PANDUAN IMPOR DATA KARYAWAN & KONTRAK KERJA"]);
  titleRow.font = { bold: true, size: 13, color: { argb: "FF18181B" } };
  guide.mergeCells("A1:D1");

  guide.addRow([]);

  const stepHeader = guide.addRow(["CARA UPLOAD FILE EXCEL"]);
  stepHeader.font = { bold: true, size: 11, color: { argb: "FF18181B" } };
  guide.mergeCells("A3:D3");

  const steps = [
    "1. Isi data karyawan pada tab 'Karyawan' mulai dari baris ke-2 (hapus 2 baris contoh terlebih dahulu).",
    "2. JANGAN mengubah nama header pada baris ke-1 tab 'Karyawan' dan jangan menghapus tab 'Karyawan'.",
    "3. Kolom 'nik' boleh dikosongkan — sistem akan membuat NIK otomatis sesuai format di menu Pengaturan.",
    "4. Nomor kontrak kerja juga dibuat otomatis oleh sistem jika Anda mengisi kolom 'contract_type'.",
    "5. Simpan file dalam format .xlsx, lalu unggah melalui menu Karyawan -> Impor dari Excel.",
  ];
  for (const s of steps) {
    const r = guide.addRow([s]);
    guide.mergeCells(`A${r.number}:D${r.number}`);
    r.font = { size: 10, color: { argb: "FF3F3F46" } };
  }

  guide.addRow([]);

  const tableHeader = guide.addRow([
    "Nama Kolom",
    "Status",
    "Ketentuan & Format Pengisian",
    "Contoh",
  ]);
  tableHeader.height = 22;
  tableHeader.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF18181B" },
    };
    cell.alignment = { vertical: "middle" };
  });

  const rules: [string, string, string, string][] = [
    [
      "nik",
      "Opsional",
      "Kosongkan agar otomatis dibuat sistem. Jika diisi (migrasi data lama), harus unik maks. 20 karakter.",
      "(kosong) atau EMP-2026-0001",
    ],
    ["full_name", "WAJIB", "Nama lengkap karyawan sesuai KTP (maks. 160 karakter).", "Siti Rahayu"],
    [
      "ktp_number",
      "WAJIB",
      "Nomor KTP 16 digit. Format sel sudah Text agar angka tidak terpotong.",
      "3174015203950001",
    ],
    ["npwp", "Opsional", "Nomor NPWP (15/16 digit, boleh pakai titik/strip).", "12.345.678.9-012.000"],
    [
      "ptkp_status",
      "Opsional",
      "Default: TK0. Nilai valid: TK0, TK1, TK2, TK3, K0, K1, K2, K3, K/I/0, K/I/1, K/I/2, K/I/3.",
      "TK0 atau K1",
    ],
    ["hire_date", "WAJIB", "Tanggal masuk kerja, format wajib YYYY-MM-DD.", "2026-01-15"],
    ["phone", "Opsional", "Nomor telepon / WhatsApp aktif.", "081234567890"],
    ["email", "Opsional", "Alamat email valid karyawan.", "siti@contoh.id"],
    ["bank_name", "Opsional", "Nama bank untuk transfer gaji.", "BCA / Mandiri / BRI"],
    ["bank_account_no", "Opsional", "Nomor rekening bank karyawan.", "1234567890"],
    ["bpjs_kes_no", "Opsional", "Nomor kartu BPJS Kesehatan.", "0001234567890"],
    ["bpjs_tk_no", "Opsional", "Nomor kepesertaan BPJS Ketenagakerjaan.", "18012345678"],
    ["status", "Opsional", "Default: aktif. Nilai valid: aktif, nonaktif, resign.", "aktif"],
    [
      "base_salary",
      "Opsional",
      "Gaji Pokok bulanan dalam rupiah utuh (angka tanpa desimal). Kosongkan jika mengikuti Struktur Gaji default Client.",
      "6500000",
    ],
    [
      "allowance_position",
      "Opsional",
      "Tunjangan Jabatan bulanan dalam rupiah utuh (mis. khusus Lead/Koordinator). Kosongkan jika tidak dapat.",
      "1000000",
    ],
    [
      "allowance_transport",
      "Opsional",
      "Tunjangan Transport bulanan dalam rupiah utuh. Kosongkan jika mengikuti default Client atau tidak dapat.",
      "600000",
    ],
    [
      "allowance_meal",
      "Opsional",
      "Tunjangan Makan bulanan dalam rupiah utuh. Kosongkan jika mengikuti default Client atau tidak dapat.",
      "500000",
    ],
    [
      "contract_type",
      "Opsional",
      "Isi PKWT atau PKWTT jika ingin sekaligus membuat kontrak kerja awal (nomor kontrak otomatis). Kosongkan jika belum ada kontrak.",
      "PKWT atau PKWTT",
    ],
    [
      "contract_start_date",
      "Opsional",
      "Tanggal mulai kontrak (YYYY-MM-DD). Jika kosong namun contract_type diisi, otomatis mengikuti hire_date.",
      "2026-01-15",
    ],
    [
      "contract_end_date",
      "Wajib jika PKWT",
      "Tanggal berakhir kontrak (YYYY-MM-DD). WAJIB diisi untuk PKWT, dan KOSONGKAN untuk PKWTT (tetap).",
      "2027-01-14",
    ],
  ];

  for (const rowData of rules) {
    const r = guide.addRow(rowData);
    r.alignment = { vertical: "top", wrapText: true };
    r.getCell(1).font = { bold: true, name: "Consolas", size: 10 };
    if (rowData[1].includes("WAJIB")) {
      r.getCell(2).font = { bold: true, color: { argb: "FFB91C1C" }, size: 10 };
    } else {
      r.getCell(2).font = { color: { argb: "FF52525B" }, size: 10 };
    }
    r.getCell(3).font = { size: 10 };
    r.getCell(4).font = { size: 10, color: { argb: "FF3F3F46" } };
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return new NextResponse(Buffer.from(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="template-impor-karyawan.xlsx"',
    },
  });
}

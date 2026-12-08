import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession, getTrustedClientIp, hasAnyRole } from "@/lib/auth";
import { decryptSensitive } from "@/lib/crypto";
import { recordAuditLog } from "@/lib/audit";
import { loadActivePayrollRules } from "@/lib/payroll-rules";
import {
  mapPtkpToTerCategory,
  minBigInt,
  multiplyRate,
} from "@/lib/payroll-engine";

function safeDecrypt(buf: Uint8Array | Buffer | null | undefined): string {
  if (!buf) return "";
  try {
    return decryptSensitive(buf);
  } catch {
    return "";
  }
}

function escapeCsvCell(val: string | number | bigint): string {
  const s = String(val ?? "");
  if (/[;"\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session || !hasAnyRole(session, ["admin", "owner", "finance"])) {
    return NextResponse.json(
      { error: "Hanya Finance, Owner, atau Admin yang berwenang mengekspor data pajak/BPJS." },
      { status: 403 }
    );
  }

  const sp = req.nextUrl.searchParams;
  const exportType = sp.get("type") === "bpjs" ? "bpjs" : "ebupot";
  const year = Number(sp.get("year") || new Date().getUTCFullYear());
  const month = Number(sp.get("month") || new Date().getUTCMonth() + 1);

  if (!Number.isInteger(year) || year < 2020 || year > 2100 || !Number.isInteger(month) || month < 1 || month > 12) {
    return NextResponse.json({ error: "Parameter bulan/tahun tidak valid." }, { status: 400 });
  }

  const periods = await prisma.payrollPeriod.findMany({
    where: {
      year,
      month,
      status: "locked",
    },
    include: {
      client: { select: { name: true, code: true } },
      runs: {
        orderBy: { revisionNo: "desc" },
        take: 1,
        include: {
          slips: {
            include: {
              employee: true,
              lines: { include: { component: true } },
            },
          },
        },
      },
    },
  });

  const { rules } = await loadActivePayrollRules(
    new Date(Date.UTC(year, month - 1, 25))
  );
  const rows: string[] = [];

  if (exportType === "ebupot") {
    rows.push(
      [
        "Masa Pajak",
        "Tahun Pajak",
        "Jenis Periode",
        "NIK Karyawan",
        "No KTP (16 Digit)",
        "NPWP",
        "Nama Lengkap",
        "Kode Objek Pajak",
        "Status PTKP",
        "Kategori TER",
        "Penghasilan Bruto Kena Pajak",
        "PPh 21 Dipotong",
        "Client Penempatan",
      ].join(";")
    );

    for (const p of periods) {
      const run = p.runs[0];
      if (!run) continue;
      for (const sl of run.slips) {
        const ktp = safeDecrypt(sl.employee.ktpNumber);
        const npwp = safeDecrypt(sl.employee.npwp);
        let taxableEarnings = 0n;
        let bpjsBase = 0n;
        for (const ln of sl.lines) {
          if (ln.component.kind === "earning") {
            if (ln.component.isTaxable) taxableEarnings += ln.amount;
            if (ln.component.isBpjsBase) bpjsBase += ln.amount;
          }
        }
        const hasKes = Boolean(sl.employee.bpjsKesNo);
        const hasTk = Boolean(sl.employee.bpjsTkNo);
        const kesComp = hasKes && bpjsBase > 0n
          ? multiplyRate(minBigInt(bpjsBase, rules.bpjs.kesCap), rules.bpjs.kesComp)
          : 0n;
        const jkkComp = hasTk && bpjsBase > 0n ? multiplyRate(bpjsBase, rules.bpjs.jkkComp) : 0n;
        const jkmComp = hasTk && bpjsBase > 0n ? multiplyRate(bpjsBase, rules.bpjs.jkmComp) : 0n;
        const taxableGross = taxableEarnings + kesComp + jkkComp + jkmComp;

        rows.push(
          [
            String(month).padStart(2, "0"),
            year,
            p.periodType.toUpperCase(),
            sl.employee.nik,
            ktp ? `'${ktp}` : "",
            npwp ? `'${npwp}` : "",
            sl.employee.fullName,
            "21-100-01",
            sl.employee.ptkpStatus,
            mapPtkpToTerCategory(sl.employee.ptkpStatus),
            taxableGross,
            sl.pph21Total,
            p.client.name,
          ]
            .map(escapeCsvCell)
            .join(";")
        );
      }
    }
  } else {
    rows.push(
      [
        "Periode",
        "NIK Karyawan",
        "No KTP",
        "Nama Lengkap",
        "No BPJS Kesehatan",
        "No BPJS Ketenagakerjaan",
        "Upah Dasar BPJS",
        "BPJS Kes Karyawan (1%)",
        "BPJS Kes Perusahaan (4%)",
        "JHT Karyawan (2%)",
        "JHT Perusahaan (3.7%)",
        "JP Karyawan (1%)",
        "JP Perusahaan (2%)",
        "JKK Perusahaan (0.24%)",
        "JKM Perusahaan (0.30%)",
        "Total Iuran BPJS",
        "Client Penempatan",
      ].join(";")
    );

    for (const p of periods) {
      if (p.periodType === "thr") continue;
      const run = p.runs[0];
      if (!run) continue;
      for (const sl of run.slips) {
        const ktp = safeDecrypt(sl.employee.ktpNumber);
        const bpjsKes = safeDecrypt(sl.employee.bpjsKesNo);
        const bpjsTk = safeDecrypt(sl.employee.bpjsTkNo);
        let bpjsBase = 0n;
        for (const ln of sl.lines) {
          if (ln.component.kind === "earning" && ln.component.isBpjsBase) {
            bpjsBase += ln.amount;
          }
        }
        const hasKes = Boolean(bpjsKes);
        const hasTk = Boolean(bpjsTk);
        const kesWage = minBigInt(bpjsBase, rules.bpjs.kesCap);
        const jpWage = minBigInt(bpjsBase, rules.bpjs.jpCap);

        const kesEmp = hasKes && bpjsBase > 0n ? multiplyRate(kesWage, rules.bpjs.kesEmp) : 0n;
        const kesComp = hasKes && bpjsBase > 0n ? multiplyRate(kesWage, rules.bpjs.kesComp) : 0n;
        const jhtEmp = hasTk && bpjsBase > 0n ? multiplyRate(bpjsBase, rules.bpjs.jhtEmp) : 0n;
        const jhtComp = hasTk && bpjsBase > 0n ? multiplyRate(bpjsBase, rules.bpjs.jhtComp) : 0n;
        const jpEmp = hasTk && bpjsBase > 0n ? multiplyRate(jpWage, rules.bpjs.jpEmp) : 0n;
        const jpComp = hasTk && bpjsBase > 0n ? multiplyRate(jpWage, rules.bpjs.jpComp) : 0n;
        const jkkComp = hasTk && bpjsBase > 0n ? multiplyRate(bpjsBase, rules.bpjs.jkkComp) : 0n;
        const jkmComp = hasTk && bpjsBase > 0n ? multiplyRate(bpjsBase, rules.bpjs.jkmComp) : 0n;
        const totalBpjs =
          kesEmp + kesComp + jhtEmp + jhtComp + jpEmp + jpComp + jkkComp + jkmComp;

        rows.push(
          [
            `${year}-${String(month).padStart(2, "0")}`,
            sl.employee.nik,
            ktp ? `'${ktp}` : "",
            sl.employee.fullName,
            bpjsKes ? `'${bpjsKes}` : "",
            bpjsTk ? `'${bpjsTk}` : "",
            bpjsBase,
            kesEmp,
            kesComp,
            jhtEmp,
            jhtComp,
            jpEmp,
            jpComp,
            jkkComp,
            jkmComp,
            totalBpjs,
            p.client.name,
          ]
            .map(escapeCsvCell)
            .join(";")
        );
      }
    }
  }

  await recordAuditLog({
    userId: session.id,
    action: "EXPORT",
    entity: `tax_export_${exportType}`,
    entityId: `${year}-${String(month).padStart(2, "0")}`,
    after: { year, month, exportType, rowCount: rows.length - 1 },
    ipAddress: getTrustedClientIp(req.headers),
  });

  const bom = "\uFEFF";
  const filename =
    exportType === "ebupot"
      ? `eBupot_PPh21_${year}_${String(month).padStart(2, "0")}.csv`
      : `Rekap_BPJS_SIPP_Edabu_${year}_${String(month).padStart(2, "0")}.csv`;

  return new NextResponse(bom + rows.join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}

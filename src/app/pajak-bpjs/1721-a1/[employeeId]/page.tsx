import { notFound, redirect } from "next/navigation";
import { requireSession, hasAnyRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { decryptSensitive } from "@/lib/crypto";
import { getCompanyProfile } from "@/lib/company";
import { formatRupiah } from "@/lib/format";
import { loadActivePayrollRules } from "@/lib/payroll-rules";
import {
  calculateFinalPeriodPph21,
  minBigInt,
  multiplyRate,
} from "@/lib/payroll-engine";
import { Print1721Button } from "@/components/tax/Print1721Button";

export const dynamic = "force-dynamic";

function safeDecrypt(buf: Uint8Array | Buffer | null | undefined): string {
  if (!buf) return "-";
  try {
    return decryptSensitive(buf);
  } catch {
    return "-";
  }
}

export default async function BuktiPotong1721A1Page({
  params,
  searchParams,
}: {
  params: Promise<{ employeeId: string }>;
  searchParams: Promise<{ year?: string }>;
}) {
  const session = await requireSession();
  const { employeeId } = await params;
  const sp = await searchParams;

  if (!/^\d+$/.test(employeeId)) notFound();
  const empId = BigInt(employeeId);

  const isStaff = hasAnyRole(session, ["admin", "owner", "finance", "hr"]);
  const isSelf = session.employeeId !== null && session.employeeId === empId;
  if (!isStaff && !isSelf) {
    redirect("/portal");
  }

  const year = Number(sp.year || new Date().getUTCFullYear());
  if (!Number.isInteger(year) || year < 2020 || year > 2100) notFound();

  const [employee, company, lockedPeriods] = await Promise.all([
    prisma.employee.findUnique({
      where: { id: empId },
      include: {
        placements: {
          orderBy: { startDate: "desc" },
          take: 1,
        },
      },
    }),
    getCompanyProfile(),
    prisma.payrollPeriod.findMany({
      where: {
        year,
        status: "locked",
      },
      include: {
        runs: {
          orderBy: { revisionNo: "desc" },
          take: 1,
          include: {
            slips: {
              where: { employeeId: empId },
              include: {
                lines: { include: { component: true } },
              },
            },
          },
        },
      },
      orderBy: { month: "asc" },
    }),
  ]);

  if (!employee) notFound();

  const { rules } = await loadActivePayrollRules(
    new Date(Date.UTC(year, 11, 31))
  );
  let baseSalaryTotal = 0n;
  let allowanceTotal = 0n;
  let overtimeTotal = 0n;
  let thrBonusTotal = 0n;
  let bpjsPremiCompTaxable = 0n; // Kes + JKK + JKM
  let jhtJpEmpDeduction = 0n; // JHT + JP karyawan
  let totalPph21Withheld = 0n;
  const activeMonthsSet = new Set<number>();

  for (const p of lockedPeriods) {
    const run = p.runs[0];
    const slip = run?.slips[0];
    if (!slip) continue;

    activeMonthsSet.add(p.month);
    totalPph21Withheld += slip.pph21Total;

    let bpjsBase = 0n;
    for (const ln of slip.lines) {
      if (ln.component.kind !== "earning") continue;
      if (ln.component.isBpjsBase) bpjsBase += ln.amount;

      if (!ln.component.isTaxable) continue; // Reimbursement non-objek pajak
      if (p.periodType === "thr" || ln.component.code === "THR" || ln.component.code === "BONUS") {
        thrBonusTotal += ln.amount;
      } else if (ln.component.code === "BASIC") {
        baseSalaryTotal += ln.amount;
      } else if (ln.component.code === "OVERTIME") {
        overtimeTotal += ln.amount;
      } else {
        allowanceTotal += ln.amount;
      }
    }

    const hasKes = Boolean(employee.bpjsKesNo);
    const hasTk = Boolean(employee.bpjsTkNo);
    const kesWage = minBigInt(bpjsBase, rules.bpjs.kesCap);
    const jpWage = minBigInt(bpjsBase, rules.bpjs.jpCap);

    if (p.periodType !== "thr" && bpjsBase > 0n) {
      const kesComp = hasKes ? multiplyRate(kesWage, rules.bpjs.kesComp) : 0n;
      const jkkComp = hasTk ? multiplyRate(bpjsBase, rules.bpjs.jkkComp) : 0n;
      const jkmComp = hasTk ? multiplyRate(bpjsBase, rules.bpjs.jkmComp) : 0n;
      const jhtEmp = hasTk ? multiplyRate(bpjsBase, rules.bpjs.jhtEmp) : 0n;
      const jpEmp = hasTk ? multiplyRate(jpWage, rules.bpjs.jpEmp) : 0n;

      bpjsPremiCompTaxable += kesComp + jkkComp + jkmComp;
      jhtJpEmpDeduction += jhtEmp + jpEmp;
    }
  }

  const monthsArr = Array.from(activeMonthsSet).sort((a, b) => a - b);
  const minMonth = monthsArr[0] ?? 1;
  const maxMonth = monthsArr[monthsArr.length - 1] ?? 12;
  const monthsWorked = monthsArr.length > 0 ? maxMonth - minMonth + 1 : 1;

  const annualTaxableGross =
    baseSalaryTotal +
    allowanceTotal +
    overtimeTotal +
    bpjsPremiCompTaxable +
    thrBonusTotal;

  const calc = calculateFinalPeriodPph21({
    annualTaxableGross,
    annualBpjsJhtJpEmp: jhtJpEmpDeduction,
    ptkpStatus: employee.ptkpStatus,
    monthsWorked,
    ytdPph21AlreadyPaid: totalPph21Withheld,
  });

  const ktpPlain = safeDecrypt(employee.ktpNumber);
  const npwpPlain = employee.npwp ? safeDecrypt(employee.npwp) : "Belum Ada (Menggunakan NIK)";
  const position = employee.placements[0]?.position || employee.department || "Karyawan";
  const formNumber = `1.1-${String(maxMonth).padStart(2, "0")}.${String(year).slice(-2)}-${employee.id.toString().padStart(7, "0")}`;

  return (
    <div className="min-h-screen bg-zinc-100 px-4 py-6 print:bg-white print:p-0">
      <div className="mx-auto max-w-4xl">
        <Print1721Button backHref={isStaff ? `/pajak-bpjs?year=${year}` : "/portal"} />

        <div className="rounded-xl border border-zinc-300 bg-white p-6 text-zinc-900 shadow-sm sm:p-8 print:rounded-none print:border-0 print:p-4 print:shadow-none">
          {/* Header Resmi 1721-A1 */}
          <div className="grid grid-cols-1 gap-3 border-b-2 border-zinc-900 pb-4 sm:grid-cols-12">
            <div className="sm:col-span-3">
              <div className="text-xs font-bold uppercase tracking-wider text-zinc-600">
                Kementerian Keuangan RI
              </div>
              <div className="text-[11px] text-zinc-500">
                Direktorat Jenderal Pajak
              </div>
            </div>
            <div className="text-center sm:col-span-6">
              <h1 className="text-sm font-bold uppercase tracking-wide">
                Bukti Pemotongan Pajak Penghasilan Pasal 21
              </h1>
              <p className="text-xs text-zinc-600">
                Bagi Pegawai Tetap atau Penerima Pensiun / THT / JHT Berkala
              </p>
              <div className="mt-1 inline-block rounded border border-zinc-900 px-2.5 py-0.5 text-xs font-bold">
                NOMOR: {formNumber}
              </div>
            </div>
            <div className="text-left sm:col-span-3 sm:text-right">
              <div className="text-sm font-extrabold">FORMULIR 1721 - A1</div>
              <div className="mt-0.5 text-xs text-zinc-600">
                Masa Perolehan: <strong>{String(minMonth).padStart(2, "0")}</strong> s/d{" "}
                <strong>{String(maxMonth).padStart(2, "0")}</strong> ({year})
              </div>
            </div>
          </div>

          {/* Pemotong */}
          <div className="mt-4 rounded-lg border border-zinc-300 p-3 text-xs">
            <div className="font-bold uppercase text-zinc-700">
              Identitas Pemotong Pajak (Perusahaan)
            </div>
            <div className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <span className="text-zinc-500">Nama Pemotong:</span>{" "}
                <strong>{company.name || "PT EMPAT SINERGI UTAMA"}</strong>
              </div>
              <div>
                <span className="text-zinc-500">NPWP Pemotong:</span>{" "}
                <strong>{company.npwp || "-"}</strong>
              </div>
            </div>
          </div>

          {/* A. Identitas Penerima Penghasilan */}
          <div className="mt-4">
            <div className="bg-zinc-900 px-3 py-1.5 text-xs font-bold uppercase text-white">
              A. Identitas Penerima Penghasilan yang Dipotong
            </div>
            <div className="grid grid-cols-1 gap-2 border border-t-0 border-zinc-300 p-3 text-xs sm:grid-cols-2">
              <div>
                <span className="text-zinc-500">1. NPWP:</span>{" "}
                <strong>{npwpPlain}</strong>
              </div>
              <div>
                <span className="text-zinc-500">2. NIK / No. KTP:</span>{" "}
                <strong>{ktpPlain}</strong>
              </div>
              <div>
                <span className="text-zinc-500">3. Nama Lengkap:</span>{" "}
                <strong>{employee.fullName}</strong> ({employee.nik})
              </div>
              <div>
                <span className="text-zinc-500">4. Status PTKP:</span>{" "}
                <strong>{employee.ptkpStatus}</strong>
              </div>
              <div>
                <span className="text-zinc-500">5. Jabatan:</span>{" "}
                <strong>{position}</strong>
              </div>
              <div>
                <span className="text-zinc-500">6. Kode Objek Pajak:</span>{" "}
                <strong>21-100-01 (Pegawai Tetap)</strong>
              </div>
              <div className="sm:col-span-2">
                <span className="text-zinc-500">7. Alamat:</span>{" "}
                <span>{employee.address || "-"}</span>
              </div>
            </div>
          </div>

          {/* B. Rincian Penghasilan dan Penghitungan PPh Pasal 21 */}
          <div className="mt-4">
            <div className="bg-zinc-900 px-3 py-1.5 text-xs font-bold uppercase text-white">
              B. Rincian Penghasilan dan Penghitungan PPh Pasal 21 Setahun ({year})
            </div>
            <table className="w-full border-collapse border border-t-0 border-zinc-300 text-xs">
              <tbody>
                <tr className="bg-zinc-50 font-semibold">
                  <td className="border border-zinc-300 px-3 py-1.5" colSpan={2}>
                    PENGHASILAN BRUTO
                  </td>
                  <td className="border border-zinc-300 px-3 py-1.5 text-right">
                    JUMLAH (Rp)
                  </td>
                </tr>
                <tr>
                  <td className="w-10 border border-zinc-300 px-3 py-1.5 text-center">1</td>
                  <td className="border border-zinc-300 px-3 py-1.5">Gaji / Pensiun atau THT / JHT</td>
                  <td className="border border-zinc-300 px-3 py-1.5 text-right font-mono">
                    {formatRupiah(baseSalaryTotal)}
                  </td>
                </tr>
                <tr>
                  <td className="border border-zinc-300 px-3 py-1.5 text-center">2</td>
                  <td className="border border-zinc-300 px-3 py-1.5">Tunjangan Tetap &amp; Tidak Tetap Lainnya</td>
                  <td className="border border-zinc-300 px-3 py-1.5 text-right font-mono">
                    {formatRupiah(allowanceTotal)}
                  </td>
                </tr>
                <tr>
                  <td className="border border-zinc-300 px-3 py-1.5 text-center">3</td>
                  <td className="border border-zinc-300 px-3 py-1.5">Uang Lembur (PP 35/2021)</td>
                  <td className="border border-zinc-300 px-3 py-1.5 text-right font-mono">
                    {formatRupiah(overtimeTotal)}
                  </td>
                </tr>
                <tr>
                  <td className="border border-zinc-300 px-3 py-1.5 text-center">4</td>
                  <td className="border border-zinc-300 px-3 py-1.5">
                    Premi Asuransi yang Dibayar Pemberi Kerja (BPJS Kes 4%, JKK, JKM)
                  </td>
                  <td className="border border-zinc-300 px-3 py-1.5 text-right font-mono">
                    {formatRupiah(bpjsPremiCompTaxable)}
                  </td>
                </tr>
                <tr>
                  <td className="border border-zinc-300 px-3 py-1.5 text-center">5</td>
                  <td className="border border-zinc-300 px-3 py-1.5">
                    Tantiem, Bonus, Gratifikasi, Jasa Produksi, dan THR
                  </td>
                  <td className="border border-zinc-300 px-3 py-1.5 text-right font-mono">
                    {formatRupiah(thrBonusTotal)}
                  </td>
                </tr>
                <tr className="bg-zinc-50 font-bold">
                  <td className="border border-zinc-300 px-3 py-1.5 text-center">6</td>
                  <td className="border border-zinc-300 px-3 py-1.5">
                    JUMLAH PENGHASILAN BRUTO (1 s.d. 5)
                  </td>
                  <td className="border border-zinc-300 px-3 py-1.5 text-right font-mono">
                    {formatRupiah(annualTaxableGross)}
                  </td>
                </tr>

                <tr className="bg-zinc-50 font-semibold">
                  <td className="border border-zinc-300 px-3 py-1.5" colSpan={3}>
                    PENGURANGAN
                  </td>
                </tr>
                <tr>
                  <td className="border border-zinc-300 px-3 py-1.5 text-center">7</td>
                  <td className="border border-zinc-300 px-3 py-1.5">
                    Biaya Jabatan (5% Bruto, maks. Rp 500.000 x {monthsWorked} bulan)
                  </td>
                  <td className="border border-zinc-300 px-3 py-1.5 text-right font-mono">
                    {formatRupiah(calc.annualBiayaJabatan)}
                  </td>
                </tr>
                <tr>
                  <td className="border border-zinc-300 px-3 py-1.5 text-center">8</td>
                  <td className="border border-zinc-300 px-3 py-1.5">
                    Iuran Pensiun atau Iuran THT/JHT &amp; JP yang Dibayar Karyawan
                  </td>
                  <td className="border border-zinc-300 px-3 py-1.5 text-right font-mono">
                    {formatRupiah(jhtJpEmpDeduction)}
                  </td>
                </tr>
                <tr className="bg-zinc-50 font-bold">
                  <td className="border border-zinc-300 px-3 py-1.5 text-center">9</td>
                  <td className="border border-zinc-300 px-3 py-1.5">
                    JUMLAH PENGURANGAN (7 + 8)
                  </td>
                  <td className="border border-zinc-300 px-3 py-1.5 text-right font-mono">
                    {formatRupiah(calc.annualBiayaJabatan + jhtJpEmpDeduction)}
                  </td>
                </tr>

                <tr className="bg-zinc-50 font-semibold">
                  <td className="border border-zinc-300 px-3 py-1.5" colSpan={3}>
                    PENGHITUNGAN PPh PASAL 21 (TARIF PASAL 17 UU HPP)
                  </td>
                </tr>
                <tr>
                  <td className="border border-zinc-300 px-3 py-1.5 text-center">10</td>
                  <td className="border border-zinc-300 px-3 py-1.5">
                    Jumlah Penghasilan Neto (6 - 9)
                  </td>
                  <td className="border border-zinc-300 px-3 py-1.5 text-right font-mono font-semibold">
                    {formatRupiah(calc.annualNeto)}
                  </td>
                </tr>
                <tr>
                  <td className="border border-zinc-300 px-3 py-1.5 text-center">11</td>
                  <td className="border border-zinc-300 px-3 py-1.5">
                    Penghasilan Tidak Kena Pajak / PTKP ({employee.ptkpStatus})
                  </td>
                  <td className="border border-zinc-300 px-3 py-1.5 text-right font-mono">
                    {formatRupiah(calc.ptkpAmount)}
                  </td>
                </tr>
                <tr>
                  <td className="border border-zinc-300 px-3 py-1.5 text-center">12</td>
                  <td className="border border-zinc-300 px-3 py-1.5">
                    Penghasilan Kena Pajak Setahun / PKP (dibulatkan ribuan ke bawah)
                  </td>
                  <td className="border border-zinc-300 px-3 py-1.5 text-right font-mono">
                    {formatRupiah(calc.pkp)}
                  </td>
                </tr>
                <tr className="bg-amber-50/70 font-bold">
                  <td className="border border-zinc-300 px-3 py-1.5 text-center">13</td>
                  <td className="border border-zinc-300 px-3 py-1.5">
                    PPh Pasal 21 Terutang Setahun (Tarif Progresif Pasal 17)
                  </td>
                  <td className="border border-zinc-300 px-3 py-1.5 text-right font-mono">
                    {formatRupiah(calc.annualTaxTotal)}
                  </td>
                </tr>
                <tr>
                  <td className="border border-zinc-300 px-3 py-1.5 text-center">14</td>
                  <td className="border border-zinc-300 px-3 py-1.5">
                    PPh Pasal 21 yang Telah Dipotong &amp; Dilunasi ({monthsArr.length} periode terkunci)
                  </td>
                  <td className="border border-zinc-300 px-3 py-1.5 text-right font-mono font-semibold text-emerald-700">
                    {formatRupiah(totalPph21Withheld)}
                  </td>
                </tr>
                <tr className="bg-zinc-100 font-bold">
                  <td className="border border-zinc-300 px-3 py-1.5 text-center">15</td>
                  <td className="border border-zinc-300 px-3 py-1.5">
                    Selisih Rekonsiliasi Akhir Tahun:{" "}
                    {calc.overpaidTax > 0n
                      ? "Lebih Potong (Wajib Dikembalikan / Kompensasi)"
                      : calc.currentMonthTax > 0n
                        ? "Kurang Potong (Belum Terpotong di Masa Desember)"
                        : "Nihil / Lunas Sesuai Pasal 17"}
                  </td>
                  <td className="border border-zinc-300 px-3 py-1.5 text-right font-mono">
                    {calc.overpaidTax > 0n
                      ? `(${formatRupiah(calc.overpaidTax)})`
                      : formatRupiah(calc.currentMonthTax)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* C. Identitas & Tanda Tangan Pemotong */}
          <div className="mt-6 flex flex-col justify-between gap-4 border-t border-zinc-300 pt-4 text-xs sm:flex-row sm:items-end">
            <div className="text-zinc-500">
              <div>Dokumen ini diterbitkan secara elektronik dari sistem HRIS &amp; Payroll.</div>
              <div>
                Jumlah periode payroll terkunci yang dihitung:{" "}
                <strong>{monthsArr.length} periode</strong> di tahun pajak {year}.
              </div>
            </div>
            <div className="text-left sm:text-right">
              <div>
                {company.city || "Jakarta"},{" "}
                {new Date().toLocaleDateString("id-ID", {
                  day: "2-digit",
                  month: "long",
                  year: "numeric",
                })}
              </div>
              <div className="mt-10 font-bold text-zinc-900">
                {company.name || "PT EMPAT SINERGI UTAMA"}
              </div>
              <div className="text-zinc-500">Pemotong Pajak PPh Pasal 21</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

import { prisma } from "./db";
import type { PayrollRuleSet, TerBracket } from "./payroll-engine";

/**
 * Mengambil paket aturan BPJS & PPh 21 TER dari `rule_versions` yang berlaku pada tanggal `asOfDate`.
 * Juga mengembalikan `snapshot` JSON untuk disimpan permanen pada `payroll_runs.rule_snapshot`.
 */
export async function loadActivePayrollRules(asOfDate: Date): Promise<{
  rules: PayrollRuleSet;
  snapshot: Record<string, unknown>;
}> {
  const rows = await prisma.ruleVersion.findMany({
    where: {
      effectiveFrom: { lte: asOfDate },
      OR: [{ effectiveTo: null }, { effectiveTo: { gte: asOfDate } }],
    },
    orderBy: [{ effectiveFrom: "desc" }],
  });

  const numMap = new Map<string, number>();
  const terMap = new Map<string, TerBracket[]>();
  const sources: Record<string, string> = {};

  for (const row of rows) {
    const key = `${row.ruleType}:${row.ruleCode}`;
    if (sources[key]) continue; // ambil versi paling baru yang berlaku
    sources[key] = row.sourceRef;

    if (row.ruleType === "BPJS_RATE" && row.valueNumeric !== null) {
      numMap.set(row.ruleCode, Number(row.valueNumeric));
    } else if (row.ruleType === "PPH21_TER" && row.valueJson) {
      const obj = row.valueJson as { brackets?: TerBracket[] };
      if (Array.isArray(obj.brackets)) {
        terMap.set(row.ruleCode, obj.brackets);
      }
    }
  }

  const rules: PayrollRuleSet = {
    bpjs: {
      kesEmp: numMap.get("KES_EMP") ?? 0.01,
      kesComp: numMap.get("KES_COMP") ?? 0.04,
      kesCap: BigInt(Math.round(numMap.get("KES_CAP") ?? 12_000_000)),
      jhtEmp: numMap.get("JHT_EMP") ?? 0.02,
      jhtComp: numMap.get("JHT_COMP") ?? 0.037,
      jpEmp: numMap.get("JP_EMP") ?? 0.01,
      jpComp: numMap.get("JP_COMP") ?? 0.02,
      jpCap: BigInt(Math.round(numMap.get("JP_CAP") ?? 10_547_400)),
      jkkComp: numMap.get("JKK_COMP") ?? 0.0024,
      jkmComp: numMap.get("JKM_COMP") ?? 0.003,
    },
    ter: {
      A: terMap.get("TER_A") ?? [],
      B: terMap.get("TER_B") ?? [],
      C: terMap.get("TER_C") ?? [],
    },
  };

  const snapshot = {
    asOfDate: asOfDate.toISOString().slice(0, 10),
    bpjs: {
      ...rules.bpjs,
      kesCap: rules.bpjs.kesCap.toString(),
      jpCap: rules.bpjs.jpCap.toString(),
    },
    terBracketCounts: {
      A: rules.ter.A.length,
      B: rules.ter.B.length,
      C: rules.ter.C.length,
    },
    sources,
  };

  return { rules, snapshot };
}

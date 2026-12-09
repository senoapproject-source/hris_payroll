import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  canAccessModule,
  canAccessSettingsTab,
  canSeeDashboardFinance,
  canSeeDashboardPayroll,
  canSeeSalaryAmounts,
  isManagerOnlyScope,
} from "./rbac";

describe("Fase 14 — Matriks RBAC & Data Scoping", () => {
  it("manajer murni tidak boleh mengakses modul keuangan, client, kontrak, penempatan, dan laporan", () => {
    const roles = ["manajer"];
    assert.equal(canAccessModule(roles, "dashboard"), true);
    assert.equal(canAccessModule(roles, "karyawan"), true);
    assert.equal(canAccessModule(roles, "absensi"), true);
    assert.equal(canAccessModule(roles, "cutiLembur"), true);

    assert.equal(canAccessModule(roles, "billing"), false);
    assert.equal(canAccessModule(roles, "kasBank"), false);
    assert.equal(canAccessModule(roles, "akuntansi"), false);
    assert.equal(canAccessModule(roles, "payroll"), false);
    assert.equal(canAccessModule(roles, "verifikasiPayroll"), false);
    assert.equal(canAccessModule(roles, "kasbon"), false);
    assert.equal(canAccessModule(roles, "reimbursement"), false);
    assert.equal(canAccessModule(roles, "pajakBpjs"), false);
    assert.equal(canAccessModule(roles, "clients"), false);
    assert.equal(canAccessModule(roles, "penempatan"), false);
    assert.equal(canAccessModule(roles, "kontrak"), false);
    assert.equal(canAccessModule(roles, "laporan"), false);
    assert.equal(canAccessModule(roles, "pengaturan"), false);
  });

  it("finance tidak melihat Absensi & Cuti/Lembur, tetapi dapat mengakses seluruh modul keuangan", () => {
    const roles = ["finance"];
    assert.equal(canAccessModule(roles, "absensi"), false);
    assert.equal(canAccessModule(roles, "cutiLembur"), false);

    assert.equal(canAccessModule(roles, "verifikasiPayroll"), true);
    assert.equal(canAccessModule(roles, "payroll"), true);
    assert.equal(canAccessModule(roles, "billing"), true);
    assert.equal(canAccessModule(roles, "kasBank"), true);
    assert.equal(canAccessModule(roles, "akuntansi"), true);
    assert.equal(canAccessModule(roles, "laporan"), true);
    assert.equal(canAccessModule(roles, "karyawan"), true);
  });

  it("hr tidak melihat Reimbursement, Billing, Kas/Bank, Akuntansi, dan Laporan keuangan", () => {
    const roles = ["hr"];
    assert.equal(canAccessModule(roles, "karyawan"), true);
    assert.equal(canAccessModule(roles, "absensi"), true);
    assert.equal(canAccessModule(roles, "cutiLembur"), true);
    assert.equal(canAccessModule(roles, "verifikasiPayroll"), true);
    assert.equal(canAccessModule(roles, "payroll"), true);
    assert.equal(canAccessModule(roles, "kasbon"), true);
    assert.equal(canAccessModule(roles, "pajakBpjs"), true);

    assert.equal(canAccessModule(roles, "reimbursement"), false);
    assert.equal(canAccessModule(roles, "billing"), false);
    assert.equal(canAccessModule(roles, "kasBank"), false);
    assert.equal(canAccessModule(roles, "akuntansi"), false);
    assert.equal(canAccessModule(roles, "laporan"), false);
  });

  it("karyawan tidak boleh mengakses modul internal mana pun", () => {
    const roles = ["karyawan"];
    assert.equal(canAccessModule(roles, "karyawan"), false);
    assert.equal(canAccessModule(roles, "clients"), false);
    assert.equal(canAccessModule(roles, "penempatan"), false);
    assert.equal(canAccessModule(roles, "kontrak"), false);
    assert.equal(canAccessModule(roles, "payroll"), false);
    assert.equal(canAccessModule(roles, "pengaturan"), false);
  });

  it("scoping manajer & sensor gaji: hanya manajer murni yang dibatasi bawahan dan tidak melihat gaji", () => {
    assert.equal(isManagerOnlyScope(["manajer"]), true);
    assert.equal(isManagerOnlyScope(["marketing", "manajer"]), true);
    assert.equal(isManagerOnlyScope(["hr", "manajer"]), false);
    assert.equal(isManagerOnlyScope(["finance", "manajer"]), false);
    assert.equal(isManagerOnlyScope(["admin"]), false);

    assert.equal(canSeeSalaryAmounts(["manajer"]), false);
    assert.equal(canSeeSalaryAmounts(["marketing"]), false);
    assert.equal(canSeeSalaryAmounts(["karyawan"]), false);
    assert.equal(canSeeSalaryAmounts(["hr"]), true);
    assert.equal(canSeeSalaryAmounts(["finance"]), true);

    assert.equal(canSeeDashboardFinance(["manajer"]), false);
    assert.equal(canSeeDashboardFinance(["hr"]), false);
    assert.equal(canSeeDashboardFinance(["finance"]), true);
    assert.equal(canSeeDashboardPayroll(["manajer"]), false);
    assert.equal(canSeeDashboardPayroll(["hr"]), true);
  });

  it("pemisahan tab Pengaturan sesuai role", () => {
    assert.equal(canAccessSettingsTab(["hr"], "company"), true);
    assert.equal(canAccessSettingsTab(["hr"], "numbering"), true);
    assert.equal(canAccessSettingsTab(["hr"], "rules"), false);
    assert.equal(canAccessSettingsTab(["hr"], "users"), false);

    assert.equal(canAccessSettingsTab(["finance"], "rules"), true);
    assert.equal(canAccessSettingsTab(["finance"], "company"), false);
    assert.equal(canAccessSettingsTab(["finance"], "users"), false);

    assert.equal(canAccessSettingsTab(["owner"], "users"), true);
    assert.equal(canAccessSettingsTab(["owner"], "audit"), true);
    assert.equal(canAccessSettingsTab(["admin"], "audit"), true);
  });
});

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  canVerifyPayrollCheck,
  computePayrollFieldDiff,
  evaluatePeriodVerification,
  hasDirectSalaryEdit,
  resolveNextPayrollCheckState,
} from "./payroll-verification";

describe("Fase 13 — Verifikasi Payroll Karyawan (HR -> Finance)", () => {
  it("menolak PATCH profil yang mencoba mengubah gaji/tunjangan langsung", () => {
    assert.equal(hasDirectSalaryEdit({ baseSalary: "6000000" }), true);
    assert.equal(hasDirectSalaryEdit({ allowancePosition: 500000 }), true);
    assert.equal(hasDirectSalaryEdit({ allowanceTransport: "300000" }), true);
    assert.equal(hasDirectSalaryEdit({ allowanceMeal: null }), true);
    assert.equal(
      hasDirectSalaryEdit({ address: "Jl. Sudirman No. 1", phone: "08123456789" }),
      false
    );
  });

  it("mendeteksi perubahan field sensitif payroll (nilai lama -> nilai baru)", () => {
    const diff = computePayrollFieldDiff(
      {
        bankName: "BCA",
        bankAccountNo: "1234567890",
        ptkpStatus: "TK0",
        npwp: "123456789012345",
        bpjsKesNo: "0001234567890",
        bpjsTkNo: "18012345678",
      },
      {
        bankName: "Mandiri",
        bankAccountNo: "9876543210",
        ptkpStatus: "TK0",
        npwp: "123456789012345",
        bpjsKesNo: "0001234567890",
        bpjsTkNo: "18012345678",
      }
    );

    assert.deepEqual(Object.keys(diff).sort(), ["bankAccountNo", "bankName"]);
    assert.equal(diff.bankName.old, "BCA");
    assert.equal(diff.bankName.new, "Mandiri");
    assert.equal(diff.bankAccountNo.old, "1234567890");
    assert.equal(diff.bankAccountNo.new, "9876543210");
  });

  it("ubah rekening mereset verified -> pending, ubah alamat tetap verified, simpan revisi -> pending", () => {
    const resetOnBankChange = resolveNextPayrollCheckState("verified", {
      bankAccountNo: { label: "Nomor Rekening", old: "111", new: "222" },
    });
    assert.equal(resetOnBankChange.nextStatus, "pending");
    assert.equal(resetOnBankChange.triggered, true);
    assert.equal(resetOnBankChange.clearNote, true);

    const keepOnAddressChange = resolveNextPayrollCheckState("verified", {});
    assert.equal(keepOnAddressChange.nextStatus, "verified");
    assert.equal(keepOnAddressChange.triggered, false);

    const resubmitAfterRevision = resolveNextPayrollCheckState("revision", {});
    assert.equal(resubmitAfterRevision.nextStatus, "pending");
    assert.equal(resubmitAfterRevision.triggered, true);
    assert.equal(resubmitAfterRevision.clearNote, true);
  });

  it("menegakkan SoD: penginput tidak boleh memverifikasi sendiri jika approver >= 2", () => {
    const blocked = canVerifyPayrollCheck({
      actorId: 10n,
      changedById: 10n,
      activeApproverCount: 2,
    });
    assert.equal(blocked.allowed, false);

    const allowedDifferentUser = canVerifyPayrollCheck({
      actorId: 11n,
      changedById: 10n,
      activeApproverCount: 2,
    });
    assert.equal(allowedDifferentUser.allowed, true);

    const allowedSinglePilot = canVerifyPayrollCheck({
      actorId: 10n,
      changedById: 10n,
      activeApproverCount: 1,
    });
    assert.equal(allowedSinglePilot.allowed, true);
  });

  it("menolak finance_approve jika ada karyawan belum verified atau data berubah setelah dihitung", () => {
    const calcTime = new Date("2026-12-09T08:00:00.000Z");

    const hasPending = evaluatePeriodVerification({
      calculatedAt: calcTime,
      employees: [
        {
          id: "1",
          nik: "EMP-001",
          fullName: "Budi",
          payrollCheckStatus: "verified",
          payrollCheckNote: null,
          payrollChangedAt: new Date("2026-12-08T08:00:00.000Z"),
        },
        {
          id: "2",
          nik: "EMP-002",
          fullName: "Siti",
          payrollCheckStatus: "pending",
          payrollCheckNote: null,
          payrollChangedAt: new Date("2026-12-08T09:00:00.000Z"),
        },
      ],
    });
    assert.equal(hasPending.canFinanceApprove, false);
    assert.equal(hasPending.unverifiedEmployees.length, 1);
    assert.equal(hasPending.unverifiedEmployees[0].fullName, "Siti");

    const hasStale = evaluatePeriodVerification({
      calculatedAt: calcTime,
      employees: [
        {
          id: "1",
          nik: "EMP-001",
          fullName: "Budi",
          payrollCheckStatus: "verified",
          payrollCheckNote: null,
          payrollChangedAt: new Date("2026-12-09T09:00:00.000Z"),
        },
      ],
    });
    assert.equal(hasStale.canFinanceApprove, false);
    assert.equal(hasStale.needsRecalculation, true);
    assert.equal(hasStale.staleEmployees.length, 1);

    const allReady = evaluatePeriodVerification({
      calculatedAt: calcTime,
      employees: [
        {
          id: "1",
          nik: "EMP-001",
          fullName: "Budi",
          payrollCheckStatus: "verified",
          payrollCheckNote: null,
          payrollChangedAt: new Date("2026-12-09T07:00:00.000Z"),
        },
      ],
    });
    assert.equal(allReady.canFinanceApprove, true);
    assert.equal(allReady.unverifiedEmployees.length, 0);
    assert.equal(allReady.needsRecalculation, false);
  });
});

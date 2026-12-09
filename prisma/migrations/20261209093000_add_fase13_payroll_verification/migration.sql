-- Fase 13: Verifikasi Payroll Karyawan (Maker-Checker HR -> Finance)

ALTER TABLE "employees"
    ADD COLUMN "payroll_check_status" VARCHAR(20) NOT NULL DEFAULT 'pending',
    ADD COLUMN "payroll_checked_by" BIGINT,
    ADD COLUMN "payroll_checked_at" TIMESTAMPTZ(6),
    ADD COLUMN "payroll_check_note" TEXT,
    ADD COLUMN "payroll_changed_by" BIGINT,
    ADD COLUMN "payroll_changed_at" TIMESTAMPTZ(6),
    ADD COLUMN "payroll_diff_json" JSONB;

CREATE INDEX "employees_payroll_check_status_idx" ON "employees"("payroll_check_status");

ALTER TABLE "employees"
    ADD CONSTRAINT "employees_payroll_checked_by_fkey"
    FOREIGN KEY ("payroll_checked_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "employees"
    ADD CONSTRAINT "employees_payroll_changed_by_fkey"
    FOREIGN KEY ("payroll_changed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Migrasi data lama: semua karyawan yang sudah ada dianggap Siap Payroll (verified)
-- agar tidak mengganggu payroll yang sedang berjalan.
UPDATE "employees"
SET "payroll_check_status" = 'verified'
WHERE "payroll_check_status" = 'pending';

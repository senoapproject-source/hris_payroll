-- AlterTable: tambah kolom paket gaji opsional pada profil karyawan (rupiah utuh BIGINT)
ALTER TABLE "employees"
  ADD COLUMN IF NOT EXISTS "base_salary" BIGINT,
  ADD COLUMN IF NOT EXISTS "allowance_position" BIGINT,
  ADD COLUMN IF NOT EXISTS "allowance_transport" BIGINT,
  ADD COLUMN IF NOT EXISTS "allowance_meal" BIGINT;

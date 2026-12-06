/*
  Warnings:

  - The `bpjs_kes_no` column on the `employees` table would be dropped and recreated. This will lead to data loss if there is data in the column.
  - The `bpjs_tk_no` column on the `employees` table would be dropped and recreated. This will lead to data loss if there is data in the column.

*/
-- AlterTable
ALTER TABLE "employees" DROP COLUMN "bpjs_kes_no",
ADD COLUMN     "bpjs_kes_no" BYTEA,
DROP COLUMN "bpjs_tk_no",
ADD COLUMN     "bpjs_tk_no" BYTEA;

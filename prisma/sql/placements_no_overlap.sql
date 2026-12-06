-- Constraint anti-overlap penempatan aktif per karyawan (Fase 1)
-- Jalankan setelah migrasi awal Prisma.

CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE placements
DROP CONSTRAINT IF EXISTS placements_no_overlap;

ALTER TABLE placements
ADD CONSTRAINT placements_no_overlap
EXCLUDE USING gist (
  employee_id WITH =,
  daterange(start_date, COALESCE(end_date, 'infinity'::date), '[]') WITH &&
)
WHERE (status = 'aktif');

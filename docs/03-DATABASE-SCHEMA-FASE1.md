# Skema Database — Fase 1 (Modul 1 & 2)

Dokumen ini mengunci tabel yang akan dibuat pada migrasi **Fase 1**, mengacu pada Lampiran Skema Database di [Roadmap_Aplikasi_HRIS_Payroll_Outsourcing_Skema_DB.pdf](../Roadmap_Aplikasi_HRIS_Payroll_Outsourcing_Skema_DB.pdf).

> **Catatan:** Modul 3–5 (Aturan Payroll, Absensi, Payroll) dibuat di Fase 2; Modul 6 (Billing & Keuangan) di Fase 3; Modul 7 (`license`) di Fase 4.

---

## Ringkasan Relasi Fase 1
- `users` N — M `roles` (melalui `user_roles`)
- `users` 1 — N `audit_logs`
- `clients` 1 — N `client_contracts` 1 — N `placements` N — 1 `employees`
- `employees` 1 — N `employee_documents`
- `employees` 1 — N `employment_contracts`
- `employees` 1 — N `position_history`

---

## Modul 1: Akses dan Audit

### 1. `users`
| Kolom | Tipe | Constraint / Keterangan |
|---|---|---|
| `id` | `BIGSERIAL` | `PRIMARY KEY` |
| `name` | `VARCHAR(120)` | `NOT NULL` |
| `email` | `VARCHAR(160)` | `UNIQUE NOT NULL` |
| `password_hash` | `VARCHAR(255)` | `NOT NULL` (Argon2id / bcrypt) |
| `totp_secret` | `BYTEA` | `NULL`, terenkripsi di aplikasi (2FA) |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT true` |
| `last_login_at` | `TIMESTAMPTZ` | `NULL` |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |

### 2. `roles`
| Kolom | Tipe | Constraint / Keterangan |
|---|---|---|
| `id` | `SMALLSERIAL` | `PRIMARY KEY` |
| `code` | `VARCHAR(30)` | `UNIQUE NOT NULL` (`admin`, `hr`, `finance`, `manajer`) |
| `name` | `VARCHAR(80)` | `NOT NULL` |

### 3. `user_roles`
| Kolom | Tipe | Constraint / Keterangan |
|---|---|---|
| `user_id` | `BIGINT` | `FK -> users(id)`, bagian dari PK |
| `role_id` | `SMALLINT` | `FK -> roles(id)`, bagian dari PK |
| **PK** | `(user_id, role_id)` | |

### 4. `audit_logs` (Append-Only)
| Kolom | Tipe | Constraint / Keterangan |
|---|---|---|
| `id` | `BIGSERIAL` | `PRIMARY KEY` |
| `occurred_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |
| `user_id` | `BIGINT` | `FK -> users(id) NULL` (`NULL` untuk proses sistem) |
| `action` | `VARCHAR(40)` | `NOT NULL` (`CREATE`, `UPDATE`, `DELETE`, `LOCK`, `APPROVE`, `LOGIN`, dll.) |
| `entity` | `VARCHAR(60)` | `NOT NULL` (nama tabel, mis. `employees`) |
| `entity_id` | `VARCHAR(64)` | `NOT NULL` |
| `before_json` | `JSONB` | `NULL` |
| `after_json` | `JSONB` | `NULL` |
| `ip_address` | `INET` | `NULL` |

- **Indeks wajib:** `(occurred_at)`, `(entity, entity_id)`.

---

## Modul 2: Client, Karyawan, dan Penempatan

### 5. `clients`
| Kolom | Tipe | Constraint / Keterangan |
|---|---|---|
| `id` | `BIGSERIAL` | `PRIMARY KEY` |
| `code` | `VARCHAR(20)` | `UNIQUE NOT NULL` (mis. `MLN`) |
| `name` | `VARCHAR(160)` | `NOT NULL` |
| `npwp` | `VARCHAR(25)` | `NULL` |
| `address` | `TEXT` | `NULL` |
| `pic_name` | `VARCHAR(120)` | `NULL` |
| `pic_phone` | `VARCHAR(30)` | `NULL` |
| `pic_email` | `VARCHAR(160)` | `NULL` |
| `status` | `VARCHAR(20)` | `NOT NULL DEFAULT 'aktif'` (`aktif`, `nonaktif`) |
| `deleted_at` | `TIMESTAMPTZ` | `NULL` (soft delete) |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |

### 6. `client_contracts`
| Kolom | Tipe | Constraint / Keterangan |
|---|---|---|
| `id` | `BIGSERIAL` | `PRIMARY KEY` |
| `client_id` | `BIGINT` | `FK -> clients(id) NOT NULL` |
| `contract_no` | `VARCHAR(60)` | `UNIQUE NOT NULL` |
| `start_date` | `DATE` | `NOT NULL` |
| `end_date` | `DATE` | `NOT NULL` (untuk pengingat masa berlaku) |
| `fee_type` | `VARCHAR(20)` | `NOT NULL` (`percent`, `fixed_per_employee`) |
| `fee_value` | `BIGINT` | `NOT NULL` (basis poin: `150` = 1,5%, atau rupiah utuh per orang) |
| `document_path` | `VARCHAR(255)` | `NULL` |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |

### 7. `employees`
| Kolom | Tipe | Constraint / Keterangan |
|---|---|---|
| `id` | `BIGSERIAL` | `PRIMARY KEY` |
| `nik` | `VARCHAR(20)` | `UNIQUE NOT NULL` (NIK internal) |
| `full_name` | `VARCHAR(160)` | `NOT NULL` |
| `ktp_number` | `BYTEA` | `NOT NULL` — **terenkripsi di aplikasi** |
| `npwp` | `BYTEA` | `NULL` — **terenkripsi di aplikasi** |
| `birth_date` | `DATE` | `NULL` |
| `birth_place` | `VARCHAR(100)` | `NULL` |
| `address` | `TEXT` | `NULL` |
| `phone` | `VARCHAR(30)` | `NULL` |
| `email` | `VARCHAR(160)` | `NULL` |
| `bank_name` | `VARCHAR(80)` | `NULL` |
| `bank_account_no` | `BYTEA` | `NULL` — **terenkripsi di aplikasi** |
| `ptkp_status` | `VARCHAR(10)` | `NOT NULL DEFAULT 'TK0'` (`TK0`, `K0`, `K1`, `K/I/2`, dll.) |
| `bpjs_kes_no` | `BYTEA` | `NULL` — **terenkripsi di aplikasi** |
| `bpjs_tk_no` | `BYTEA` | `NULL` — **terenkripsi di aplikasi** |
| `hire_date` | `DATE` | `NOT NULL` |
| `status` | `VARCHAR(20)` | `NOT NULL DEFAULT 'aktif'` (`aktif`, `nonaktif`, `resign`) |
| `deleted_at` | `TIMESTAMPTZ` | `NULL` (soft delete) |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |

- **Indeks wajib:** `UNIQUE(nik)`, `(status, deleted_at)`.

### 8. `employee_documents`
| Kolom | Tipe | Constraint / Keterangan |
|---|---|---|
| `id` | `BIGSERIAL` | `PRIMARY KEY` |
| `employee_id` | `BIGINT` | `FK -> employees(id) NOT NULL` |
| `doc_type` | `VARCHAR(30)` | `NOT NULL` (`ktp`, `npwp`, `kontrak`, `ijazah`, `lainnya`) |
| `file_path` | `VARCHAR(255)` | `NOT NULL` (tersimpan terenkripsi di storage terpisah) |
| `expires_at` | `DATE` | `NULL` (pengingat kedaluwarsa) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |

### 9. `employment_contracts`
| Kolom | Tipe | Constraint / Keterangan |
|---|---|---|
| `id` | `BIGSERIAL` | `PRIMARY KEY` |
| `employee_id` | `BIGINT` | `FK -> employees(id) NOT NULL` |
| `contract_no` | `VARCHAR(60)` | `UNIQUE NOT NULL` |
| `start_date` | `DATE` | `NOT NULL` |
| `end_date` | `DATE` | `NULL` (`NULL` untuk PKWTT/tetap) |
| `contract_type` | `VARCHAR(20)` | `NOT NULL` (`PKWT`, `PKWTT`) |
| `document_id` | `BIGINT` | `FK -> employee_documents(id) NULL` |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |

### 10. `placements`
| Kolom | Tipe | Constraint / Keterangan |
|---|---|---|
| `id` | `BIGSERIAL` | `PRIMARY KEY` |
| `employee_id` | `BIGINT` | `FK -> employees(id) NOT NULL` |
| `client_id` | `BIGINT` | `FK -> clients(id) NOT NULL` |
| `contract_id` | `BIGINT` | `FK -> client_contracts(id) NOT NULL` |
| `location` | `VARCHAR(120)` | `NOT NULL` |
| `position` | `VARCHAR(100)` | `NOT NULL` |
| `start_date` | `DATE` | `NOT NULL` |
| `end_date` | `DATE` | `NULL` (`NULL` = masih aktif) |
| `status` | `VARCHAR(20)` | `NOT NULL DEFAULT 'aktif'` (`aktif`, `selesai`, `dibatalkan`) |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |

- **Indeks wajib:** `(employee_id, end_date)`, `(client_id, status)`.
- **Constraint Anti-Overlap (PostgreSQL `btree_gist`):**
  ```sql
  CREATE EXTENSION IF NOT EXISTS btree_gist;

  ALTER TABLE placements
  ADD CONSTRAINT placements_no_overlap
  EXCLUDE USING gist (
    employee_id WITH =,
    daterange(start_date, COALESCE(end_date, 'infinity'::date), '[]') WITH &&
  )
  WHERE (status = 'aktif');
  ```

### 11. `position_history`
| Kolom | Tipe | Constraint / Keterangan |
|---|---|---|
| `id` | `BIGSERIAL` | `PRIMARY KEY` |
| `employee_id` | `BIGINT` | `FK -> employees(id) NOT NULL` |
| `position` | `VARCHAR(100)` | `NOT NULL` |
| `effective_date` | `DATE` | `NOT NULL` |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |

---

## Catatan Implementasi Keamanan
- Enkripsi kolom `BYTEA` (`ktp_number`, `npwp`, `bank_account_no`, `bpjs_kes_no`, `bpjs_tk_no`, `totp_secret`) menggunakan **AES-256-GCM** di lapisan aplikasi dengan key dari environment variable (`APP_ENCRYPTION_KEY`) yang tidak pernah masuk ke repo Git maupun database.
- Setiap migrasi SQL khusus (seperti `btree_gist` dan `EXCLUDE` constraint pada `placements`) wajib masuk dalam file migrasi ORM agar otomatis terpasang di setiap instalasi customer baru.

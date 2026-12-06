# Functional Requirements Document (FRD) — Versi 1 (MVP Fase 1)

Dokumen ini menetapkan ruang lingkup **Fase 1 (Fondasi)** berdasarkan [Roadmap_Aplikasi_HRIS_Payroll_Outsourcing_Skema_DB.pdf](../Roadmap_Aplikasi_HRIS_Payroll_Outsourcing_Skema_DB.pdf) dan [Mockup HRIS & Payroll.html](../Mockup%20HRIS%20%26%20Payroll.html).

---

## 1. Tujuan & Kriteria Selesai Fase 1
- **Tujuan:** Membangun sistem dasar yang aman dan siap dipakai tim HR kantor untuk mengelola data karyawan, client, kontrak, dan penempatan.
- **Kriteria Selesai (Definition of Done):** HR kantor bisa memasukkan dan mengimpor data nyata karyawan, client, kontrak, dan penempatan **tanpa bantuan developer**.

---

## 2. Role & Matriks Hak Akses (RBAC)
Aplikasi memiliki 4 role utama (mendukung multi-role per user via `user_roles`):

| Modul / Aksi | `admin` | `hr` | `finance` | `manajer` |
|---|---|---|---|---|
| Manajemen User & Role | Penuh | - | - | - |
| Audit Log | Lihat | Lihat (terbatas) | Lihat (terbatas) | - |
| Dashboard Ringkasan | Lihat | Lihat | Lihat | Lihat |
| Master Client & Kontrak Client | Penuh | Penuh | Lihat | Lihat |
| Master Karyawan, Dokumen, Kontrak | Penuh | Penuh | Lihat (tanpa edit) | Lihat (ringkas) |
| Penempatan & Riwayat Jabatan | Penuh | Penuh | Lihat | Lihat |
| Impor Excel Karyawan | Penuh | Penuh | - | - |
| Payroll *(Fase 2)* | Penuh | Hitung & Review | Approve & Lock | Lihat |
| Billing & Keuangan *(Fase 3)* | Penuh | - | Penuh | Lihat |

---

## 3. Daftar Modul & Fitur Fase 1

### 3.1 Autentikasi, Keamanan & Audit Log
- Login dengan email + password kuat (hashing Argon2id/bcrypt).
- 2FA (TOTP) untuk akun sensitif (`admin`, `finance`, `hr`).
- Pencatatan otomatis ke `audit_logs` untuk setiap operasi ubah data penting (menyimpan `before_json`, `after_json`, `user_id`, `action`, `ip_address`).

### 3.2 Dashboard Ringkasan (Sesuai Mockup: *Ringkasan*)
- KPI Cards:
  - Total **Karyawan aktif** (perbandingan bulan sebelumnya).
  - Total **Client aktif**.
  - **Kontrak berakhir dalam 30 hari** (dan highlight yang berakhir minggu ini).
  - *(Card Piutang & Status Payroll per Client ditampilkan sebagai placeholder terstruktur sampai Fase 2 & 3 siap).*
- Daftar **Tindakan yang perlu dilakukan** (notifikasi kontrak karyawan & kontrak client yang akan berakhir, data karyawan belum lengkap seperti BPJS/KTP).

### 3.3 Database Client & Kontrak Client
- CRUD data client (`code`, `name`, `npwp`, `address`, PIC, `status`).
- CRUD kontrak kerja sama client (`contract_no`, `start_date`, `end_date`, skema `fee_type`: `percent` basis poin atau `fixed_per_employee`, upload PDF kontrak).
- Pengingat otomatis masa berlaku kontrak client.

### 3.4 Database Karyawan, Dokumen & Kontrak Kerja (Sesuai Mockup: *Database Karyawan*)
- Daftar karyawan dengan pencarian (nama/NIK), tab filter cepat (*Semua, Aktif, Kontrak akan berakhir, Data belum lengkap, Nonaktif*), serta filter *Client, Lokasi, Jabatan, Status BPJS*.
- CRUD data pribadi karyawan dengan enkripsi aplikasi untuk `ktp_number`, `npwp`, dan `bank_account_no`.
- Status PTKP (`TK0`, `K0`, `K1`, dll.) dan nomor BPJS Kesehatan & Ketenagakerjaan.
- Manajemen dokumen karyawan (`ktp`, `npwp`, `kontrak`, `ijazah`, `lainnya`) beserta tanggal kedaluwarsa.
- Manajemen kontrak kerja karyawan (`PKWT` / `PKWTT`) dengan pengingat masa berlaku.

### 3.5 Penempatan (Placements) & Riwayat Jabatan
- Mencatat penempatan karyawan di client tertentu di bawah kontrak client tertentu (`location`, `position`, `start_date`, `end_date`, `status`).
- **Aturan Keras:** Satu karyawan **tidak boleh** memiliki dua penempatan aktif dengan rentang tanggal yang tumpang tindih (ditegakkan di level database & aplikasi).
- Pencatatan riwayat jabatan (`position_history`).

### 3.6 Impor Data dari Excel
- Unduh template Excel standar untuk data karyawan (+ penempatan awal).
- Validasi per baris sebelum simpan (cek NIK duplikat, format tanggal, client valid, kelengkapan kolom wajib) dengan laporan baris error yang jelas.
- Fitur ini juga menjadi fondasi onboarding customer baru di masa depan.

---

## 4. Ruang Lingkup yang Sengaja BELUM Dikerjakan di Fase 1
Untuk mencegah *scope creep*, fitur berikut **tidak** dibangun di Fase 1:
- **Fase 2:** Absensi harian, lembur, kasbon/cicilan, aturan tarif berversi (`rule_versions`), perhitungan Payroll (BPJS, PPh 21 TER, THR), approval bertingkat, kunci periode, slip gaji PDF, kirim slip massal email/WA, dan ekspor file transfer bank.
- **Fase 3:** Invoice ke client, pelacakan piutang & pembayaran, buku kas/bank, pemasukan/pengeluaran, laporan laba rugi & arus kas.
- **Fase 4:** Modul kunci lisensi penuh (`read_only` otomatis), skrip instalasi otomatis per customer, enkripsi backup terpisah, dan dokumentasi legal/onboarding.

---

## 5. Checklist Bahan Nyata dari Kantor (Paralel Fase 0)
Sambil membangun Fase 1, lengkapi bahan berikut sebelum masuk Fase 2:
- [ ] Contoh Excel master karyawan yang dipakai kantor saat ini (untuk menyamakan format impor Excel Fase 1).
- [ ] Contoh kontrak karyawan (PKWT/PKWTT) dan kontrak client.
- [ ] Contoh Excel perhitungan payroll & slip gaji saat ini (untuk persiapan test case Fase 2).
- [ ] Contoh invoice ke client (untuk persiapan Fase 3).
- [ ] Wawancara singkat dengan HR & Finance tentang kendala terbesar alur kerja saat ini.

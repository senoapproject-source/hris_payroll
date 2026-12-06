# Catatan Keputusan Proyek (Project Decisions)

Dokumen ini adalah "ingatan tetap" proyek Aplikasi HRIS & Payroll Outsourcing. Setiap keputusan penting di sini wajib diikuti di setiap sesi pengerjaan agar arsitektur dan aturan bisnis tetap konsisten.

---

## 1. Visi Produk & Model Bisnis
- **Produk:** Web app HRIS, Payroll, dan Billing khusus **perusahaan outsourcing** (ratusan karyawan ditempatkan di berbagai client).
- **Platform:** Web app responsif (aman diakses dari MacBook, Windows, dan HP lewat browser).
- **Target Customer:** Perusahaan outsourcing yang tidak punya tim IT dan server sendiri.
- **Model Penjualan:** **Lisensi Tahunan + Managed Hosting** (bukan SaaS self-service, bukan jual putus).
  - Paket tahunan berdasarkan tier jumlah karyawan **aktif** (`max_employees`) + biaya setup/migrasi awal.
  - Sudah termasuk hosting, backup, update regulasi (PPh 21 & BPJS), dan support.
  - Jika ada customer enterprise yang meminta *on-premise*, tetap menggunakan **lisensi tahunan** (bukan jual putus) dengan *signed license key*.

## 2. Arsitektur & Strategi Infrastruktur (Gratis → VPS Berbayar)
- **Arsitektur Multi-Customer:** **Single-Tenant** (1 instalasi aplikasi + 1 database PostgreSQL terpisah per customer). Tidak ada kolom `tenant_id`.
- **Strategi Biaya Nol (Tahap Awal / Development & Pilot Internal):**
  - **Lokal:** Next.js + PostgreSQL via Docker Compose (Rp 0).
  - **Repository:** GitHub Private Repo (Rp 0).
  - **Uji Coba Online (HR/Finance Kantor):** Vercel (free tier) + Neon/Supabase PostgreSQL (free tier) + Cloudflare R2 / Supabase Storage (free tier) — Rp 0.
- **Strategi Produksi (Saat Ada Customer Berbayar Pertama):**
  - **1 VPS** (Docker Compose + Reverse Proxy Caddy/Nginx) untuk menampung 10–20 customer pertama dengan subdomain masing-masing.
  - **Backup Wajib Terpisah:** Dump PostgreSQL harian + file dokumen ke *object storage* eksternal (Cloudflare R2 / Backblaze B2 / S3) dengan uji restore berkala.
- **Aturan Anti Vendor Lock-In:**
  - Gunakan **PostgreSQL standar** lewat ORM (jangan mengikat ke fitur khusus Supabase/Firebase).
  - Autentikasi dan *file storage* (S3-compatible) harus portabel agar pindah dari cloud gratis ke VPS Docker cukup ganti `.env` tanpa ubah kode.

## 3. Tech Stack
| Komponen | Pilihan | Catatan |
|---|---|---|
| Bahasa & Framework | **TypeScript + Next.js (App Router)** | Satu bahasa untuk UI & server; *type safety* tinggi |
| Database | **PostgreSQL** (via Docker Compose lokal) | Mendukung transaksi ACID & constraint `EXCLUDE` |
| ORM | **Prisma** | Skema & migrasi terdokumentasi rapi, mudah tambah custom SQL constraint (`btree_gist`) |
| Styling UI | **Tailwind CSS** | Mengikuti gaya bersih di `Mockup HRIS & Payroll.html` |
| Pembuatan PDF (Fase 2+) | Library PDF server-side | Slip gaji, invoice, laporan |
| Job Queue (Fase 2+) | Antrean background job | Hitung payroll ratusan orang & kirim slip massal |
| Deployment | **Docker Compose** | 1 template standar untuk setiap customer baru |

## 4. Prinsip Teknis Wajib (Tidak Boleh Dilanggar)
1. **Uang pakai `BIGINT` (rupiah utuh):** Dilarang keras memakai `FLOAT` / `DOUBLE` untuk nominal uang. Persentase memakai `NUMERIC`.
2. **Tarif & Regulasi adalah Data (`rule_versions`):** Tarif BPJS, PPh 21 TER, PTKP, UMK, dan THR disimpan sebagai data berversi tanggal (`effective_from`, `effective_to`), tidak boleh *hardcode* di kode.
3. **Payroll Final Bersifat Immutabel (Dikunci):** Setelah status `locked`, data tidak boleh diedit atau dihapus. Koreksi wajib membuat revisi baru (`payroll_runs` + `rule_snapshot`).
4. **Audit Log Sejak Hari Pertama:** Semua perubahan data penting (`CREATE`, `UPDATE`, `DELETE`, `LOCK`, `APPROVE`) dicatat di `audit_logs` (*append-only*).
5. **Enkripsi Data Sensitif:** Kolom `ktp_number`, `npwp`, `bank_account_no`, `bpjs_kes_no`, `bpjs_tk_no`, dan `totp_secret` dienkripsi (`AES-256-GCM`) di lapisan aplikasi dengan kunci enkripsi terpisah dari database.
6. **Soft Delete untuk Master Data:** `employees` dan `clients` memakai `deleted_at`, bukan hard delete.
7. **Test-First untuk Perhitungan Payroll (Fase 2):** Tulis *unit test* dari kasus nyata yang sudah diverifikasi konsultan pajak sebelum implementasi rumus.

## 5. Aturan Bisnis Lisensi (Implementasi Penuh di Fase 4)
- **Mode Expired:** Jika lisensi habis, instalasi otomatis menjadi **`read_only`** (arsip tetap bisa dilihat untuk pajak/audit, tetapi tidak bisa proses payroll/tambah data baru).
- **Grace Period:** Peringatan muncul mulai **H-30**, plus masa tenggang **7–14 hari** setelah `valid_until` sebelum masuk mode `read_only`.
- **Kuota Karyawan (`max_employees`):** Hanya menghitung karyawan dengan status **`aktif`** (mengakomodasi *turnover* tinggi outsourcing), dengan *warning* di 95% dan sedikit *buffer* agar operasional rekrutmen mendadak tidak langsung macet.
- **Mekanisme Teknis (Fase 4):** Menggunakan *signed license token* (bukan edit DB manual), dan sejak Fase 1 cukup siapkan *hook* `checkLicense()` sederhana.

## 6. Keputusan Terbuka (Perlu Diisi/Konfirmasi)
- [x] **Pilihan ORM:** Prisma (dikunci)
- [x] **Nama proyek sementara:** `hris-payroll` (nama brand & domain final menyusul)
- [ ] **Nama brand & domain** final
- [ ] **Konsultan pajak/akuntan** untuk verifikasi rumus Fase 2
- [ ] **PIC internal kantor** (HR & Finance) untuk uji coba Fase 1

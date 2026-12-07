# Alur Bisnis Sistem HRIS & Payroll Outsourcing

Dokumen ini merangkum arsitektur hak akses dan alur bisnis end-to-end aplikasi **HRIS & Payroll** untuk perusahaan outsourcing (**PT EMPAT SINERGI UTAMA**).

---

## Diagram Alur End-to-End

```mermaid
flowchart TD
    T1["1. Setup Awal (Administrator)<br/>Profil Perusahaan, Penomoran, Tarif BPJS/PPh,<br/>Akun Owner/Admin, Rekening Kas & Bank"]
    T2["2. Client & Kontrak Kerja Sama (Marketing / HR)<br/>Master Client Eksternal, PKS / PPJP / Rate Card,<br/>Struktur Gaji Standar Client"]
    T3["3. Onboarding Karyawan (HR / Admin)<br/>Input Karyawan + Kontrak PKWT/PKWTT + Email Aktivasi<br/>Staf Internal -> HO | Tenaga Outsourcing -> Client"]
    T4["4. Operasional Harian & Bulanan<br/>Portal Saya: Data Diri, Cuti/Lembur (Approve HR/Manajer),<br/>Reimbursement + Struk (Approve Finance), Absensi"]
    T5["5. Payroll Bulanan (HR & Finance)<br/>Hitung Otomatis (Gaji + Lembur + Reimburse Non-PPh<br/>- BPJS - PPh 21 TER - Kasbon) -> 5 Tahap -> Locked"]
    T6["6. Billing & Kas/Bank (Finance)<br/>Generate Invoice Client (Cost-Plus / Lump Sum / Rate Card)<br/>Pembayaran Masuk -> Otomatis ke Kas & Bank"]
    T7["7. Monitoring & Laporan (Owner / Manajemen)<br/>Laporan Margin Client, Aging Piutang, Arus Kas<br/>+ Email Laporan Bulanan Otomatis ke Owner (Tgl 1, 08:00 WIB)"]

    T1 --> T2
    T1 --> T3
    T2 --> T3
    T3 --> T4
    T4 --> T5
    T5 --> T6
    T6 --> T7
    T5 --> T7
```

---

## 1. Pembagian 7 Role & Hak Akses

| Role | Fokus Kerja & Kewenangan | Portal Saya | Pengaturan Sistem |
| :--- | :--- | :---: | :--- |
| **Administrator** | Setup awal, Profil Perusahaan, Penomoran, Tarif BPJS/PPh, buat akun **Owner & Admin**, Audit Log, akses penuh seluruh modul. | Tidak *(bukan karyawan)* | Penuh (termasuk Pengguna & Audit Log) |
| **Owner** | **Pantau penuh (read-only)** tanpa tombol ubah/hapus + terima **Laporan Bulanan otomatis** ke email tiap tanggal 1. | Tidak *(bukan karyawan)* | Baca saja (tanpa Pengguna & Audit Log) |
| **HR / HC** | Database Karyawan, Kontrak PKWT/PKWTT, Penempatan, Approve Cuti & Lembur, Review Payroll tahap 1. | Ya *(staf HO)* | Profil, Penomoran, Tarif (baca/sesuai izin) |
| **Finance** | Approve **Reimbursement**, Hitung/Approve/Kunci **Payroll**, **Billing/Invoice Client**, **Kas & Bank**. | Ya *(staf HO)* | Profil, Penomoran, Tarif (baca/sesuai izin) |
| **Marketing** | Kelola **Client Eksternal** & **Kontrak Kerja Sama (PKS / PPJP / Addendum / Rate Card)**. | Ya *(staf HO)* | Tidak |
| **Manajer** | Pantau operasional & Approve Cuti/Lembur tim. | Ya *(staf HO)* | Tidak |
| **Karyawan** | **Khusus Portal Saya**: cek/lengkapi data pribadi, lihat penempatan & kontrak, ajukan Cuti/Lembur/Reimbursement, unduh Slip Gaji *(+ rencana Absensi)*. | Ya *(menu tunggal)* | Tidak |

> **Catatan Arsitektur `users` vs `employees`:**
> - Tabel `users` menyimpan **akun login** (termasuk Administrator & Owner yang bukan karyawan).
> - Tabel `employees` menyimpan **data kepegawaian & payroll** (KTP, NPWP, BPJS, kontrak, penempatan, slip gaji).
> - Saat karyawan resign, akun login dinonaktifkan agar tidak bisa masuk, sementara arsip karyawan & riwayat pajak/gaji tetap terjaga untuk audit.

---

## 2. Rincian Alur Bisnis (7 Tahap)

### Tahap 1 — Setup Awal *(Administrator)*
1. Lengkapi **Profil Perusahaan** dan lakukan **verifikasi email resmi** via Brevo.
2. Atur **Penomoran Otomatis** (NIK Karyawan, Kode Client, Kontrak PKS, Kontrak Kerja).
3. Verifikasi **Tarif BPJS & PPh 21 TER** (default PP 58/2023 sudah aktif).
4. Buat akun **Owner** atau **Administrator tambahan** di *Pengaturan → Pengguna & Hak Akses* (tautan aktivasi berlaku 24 jam, sekali pakai, langsung expired setelah dipakai).
5. Tambahkan akun rekening di **Kas & Bank** (mis. *BCA Operasional*, *Kas Kecil HO*) — tidak memerlukan Client.

### Tahap 2 — Akuisisi Client & Kontrak Kerja Sama *(Marketing / HR / Admin)*
1. Tambahkan perusahaan pengguna jasa di menu **Client**.
   - Entitas internal **Head Office (HO)** disembunyikan dari daftar Client, Kontrak PKS, Billing, dan KPI jumlah Client agar tidak tercampur dengan client eksternal.
2. Buat **Kontrak Kerja Sama** (`PKS Payung` → `PPJP` → `Addendum` / `LOI` / `Performance Bond`) lengkap dengan skema tagih:
   - **Cost-Plus** (% management fee atau nominal tetap per orang)
   - **Lump Sum** (nominal tetap bulanan)
   - **Rate Card** (tarif tagih per jabatan)
3. Isi **Struktur Gaji Standar Client** *(opsional)* sebagai default gaji untuk karyawan yang ditempatkan di client tersebut.

### Tahap 3 — Onboarding Karyawan & Aktivasi Akun *(HR / Admin)*
1. Input karyawan di menu **Karyawan** (form satuan atau **Impor Excel**) beserta kontrak kerja awal (**PKWT** / **PKWTT**).
   - **Jagaan Email:** tidak boleh duplikat antar karyawan/akun login dan **tidak boleh memakai email resmi perusahaan**.
   - **Jagaan Kontrak:** karyawan yang sudah berstatus **PKWTT (Tetap)** tidak bisa ditambah kontrak baru; kontrak **PKWT** baru tidak boleh tumpang tindih (overlap) dengan kontrak sebelumnya.
2. Sistem membuat akun login dan mengirim **email aktivasi** via Brevo (link otomatis expired begitu password dibuat).
3. **Penempatan Otomatis vs Client:**
   - Staf internal (**HR, Finance, Marketing, Manajer**) → otomatis ditempatkan di **Head Office (HO)**.
   - Tenaga outsourcing (**Karyawan**) → ditempatkan ke **Client** di halaman detail karyawan (*anti-overlap: 1 karyawan hanya boleh punya 1 penempatan aktif*).
4. Karyawan login ke **Portal Saya** (`/portal`):
   - Dapat melihat langsung data pribadi penuh (KTP, NPWP, Rekening, BPJS).
   - Dapat **melengkapi sendiri** kolom yang masih kosong (belum diisi HRD); kolom yang sudah terisi otomatis terkunci.

### Tahap 4 — Operasional Harian & Bulanan *(Karyawan → HR / Manajer / Finance)*
1. **Cuti / Izin & Lembur:**
   - Karyawan mengajukan dari **Portal Saya**.
   - **HR / Manajer** menyetujui atau menolak di menu **Cuti & Lembur** (notifikasi email otomatis ke karyawan).
   - Jam lembur yang disetujui otomatis masuk perhitungan gaji dengan rumus **PP 35/2021** (jam ke-1 = 1,5x, jam ke-2+ = 2x dari 1/173 upah tetap).
2. **Reimbursement (Non-Objek PPh 21):**
   - Karyawan mengajukan dari **Portal Saya** dengan wajib mengisi **Judul, Kategori, Detail Keperluan, Nominal**, dan upload **Bukti/Struk** (JPG/PNG/WebP/PDF maks 2 MB).
   - **Approval khusus Finance / Admin** di menu **Reimbursement** (notifikasi email otomatis ke karyawan).
   - Reimbursement yang disetujui otomatis dibayarkan bersamaan dengan gaji periode berikutnya **di luar PPh 21 & BPJS**.
3. **Absensi Harian *(Rencana Tahap Berikutnya)*:**
   - Clock-In / Clock-Out harian oleh karyawan di **Portal Saya** (dan/atau impor rekap absensi site client).

### Tahap 5 — Proses Payroll Bulanan *(HR & Finance)*
1. Buat **Periode Payroll** untuk masing-masing **Client eksternal** maupun **Head Office (HO)**.
2. Klik **Hitung Payroll** — mesin menghitung dalam rupiah utuh (`BigInt`, tanpa selisih koma):
   - **Prioritas Gaji 3 Lapis:** *Override Penempatan → Paket Gaji Profil Karyawan → Standar Default Client*.
   - **Komponen Otomatis:** Lembur disetujui, Reimbursement disetujui Finance *(Non-PPh 21 & Non-BPJS)*, Cicilan Kasbon aktif, Iuran BPJS (dengan batas atas/cap resmi), dan PPh 21 TER kategori A/B/C.
3. **Alur Persetujuan 5 Tahap:**
   `Draft` → `Calculated` → `Review HR` → `Approve Finance` → `Locked`
4. **Saat Periode Dikunci (`Locked`) oleh Finance:**
   - **Slip Gaji PDF** otomatis tersedia di **Portal Saya** masing-masing karyawan + notifikasi email otomatis.
   - Semua **Reimbursement** yang ikut dibayarkan otomatis ditandai **Dibayar** (anti-bayar dobel).
   - Finance dapat mengunduh **CSV Transfer Bank** dan mencatat pencairan gaji di **Kas & Bank**.

### Tahap 6 — Penagihan Client & Kas/Bank *(Finance)*
1. Di menu **Billing**, klik **Buat / Generate Invoice** dari periode Payroll Client (otomatis menghitung sesuai skema PKS: Cost-Plus / Lump Sum / Rate Card + PPN + No. PO/BAST).
2. Cetak **PDF Invoice** dan kirim ke client.
3. Saat pembayaran client diterima → catat pembayaran pada Invoice → saldo **Kas & Bank** otomatis bertambah sebagai pemasukan.
4. Pengeluaran operasional lain (vendor, sewa, utilitas, pencairan gaji) dicatat langsung di **Kas & Bank**.

### Tahap 7 — Monitoring & Laporan Eksekutif *(Owner & Manajemen)*
1. Menu **Laporan** menampilkan **Margin/Profit per Client**, **Aging Piutang**, dan **Ringkasan Arus Kas**.
2. Setiap **tanggal 1 pukul 08.00 WIB**, Vercel Cron otomatis mengirimkan **Laporan Bulanan Eksekutif** ke email seluruh akun **Owner** (Admin juga bisa kirim manual kapan saja lewat tombol di halaman Laporan).

---

## 3. Poin Penyelarasan Sebelum Finalisasi

Daftar hal yang disarankan untuk segera dikunci agar sistem 100% konsisten:

- [x] **Sinkronisasi 2 Arah `Karyawan` ↔ `Pengguna & Hak Akses`:**
  - Perubahan **Nama**, **Email**, atau **Status (`resign` / `nonaktif`)** di menu **Karyawan** otomatis memperbarui akun di `Pengguna & Hak Akses`.
  - Opsi *"Sekalian buatkan akun login & kirim email aktivasi"* dibuat **aktif secara default (ON)** saat tambah karyawan baru.
- [x] **Pembersihan Data Uji Coba Duplikat:**
  - 1 kontrak PKWTT ganda (`CTRDEMO20260004`) pada akun uji coba (*Seno*) sudah dihapus di database produksi Neon.
- [x] **Modul Absensi Mandiri (`/portal` & `/absensi`):**
  - Clock-In / Clock-Out harian WIB di **Portal Saya** + rekap & input manual HR/Admin di menu **Absensi**.
- [ ] **Tahap Opsional (Ditunda):**
  - Integrasi / ekspor jurnal **Accurate Online** (COA mapping + Excel).
  - **Fase 4:** Lisensi Aplikasi & Packaging Docker VPS.

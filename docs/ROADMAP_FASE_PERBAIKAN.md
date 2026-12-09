# Roadmap Fase Perbaikan — HRIS & Payroll Standar

Gabungan dari: (1) review internal sistem, (2) file `enhancement_HRIS_&_Payroll.txt`, (3) kebutuhan tambahan agar sistem setara HRIS & Payroll standar untuk perusahaan outsourcing.

> **Catatan penting**
> - Item hasil review eksternal ditandai **[V]** = perlu **diverifikasi ke kode** sebelum dikerjakan.
> - Semua aturan pajak, BPJS, THR, pesangon, dan PPN **wajib dicek ke konsultan pajak/hukum** sebelum dipakai produksi.
> - Fase 1–4 yang sudah selesai: HRIS inti, Payroll dasar, Billing, Kas/Bank, Reimbursement, Absensi dasar, Portal.

---

## Ringkasan Fase

| Fase | Fokus | Prioritas | Alasan |
| :--- | :--- | :---: | :--- |
| **5** | Kebenaran perhitungan payroll | 🔴 Kritis | Salah hitung gaji/pajak berdampak langsung ke karyawan |
| **6** | Integritas data & alur transaksi | 🔴 Kritis | Mencegah nomor ganda, saldo salah, uang tak tercatat |
| **7** | Keamanan & kontrol akses | 🔴 Kritis | Data gaji, KTP, rekening sangat sensitif |
| **8** | Pajak & kepatuhan (Indonesia) | 🟠 Tinggi | Bukti potong, pelaporan, BPJS |
| **9** | HRIS lengkap (siklus karyawan) | 🟠 Tinggi | Offboarding, dokumen, hierarki, shift |
| **10** | Akuntansi (GL, AR/AP) & integrasi | 🟡 Menengah | Jurnal otomatis, neraca, laba rugi |
| **11** | Operasional, kualitas & skala | 🟡 Menengah | Test, background job, backup, monitoring |
| **12** | Lisensi & distribusi | 🟢 Rendah | Rencana penjualan aplikasi |
| **13** | Verifikasi payroll karyawan (HR → Finance) | 🔴 Kritis | Gaji awal, rekening, PTKP, BPJS dari HR langsung aktif tanpa dicek Finance |
| **14** | Perapian hak akses role & visibilitas menu (RBAC) | 🔴 Kritis | Menu keuangan/gaji masih terlihat oleh Manajer & beberapa URL/API belum ber-guard role |
| **15** | Sistem tema Software & Web (netral, tokenized, per-user) | 🟠 Tinggi | Aplikasi lisensi perlu tampilan netral (terang/gelap), pilihan gaya Software & Web per pengguna, responsif lintas OS & browser |
| **16** | Perbaikan mode gelap, konsistensi tema aplikasi, & pencegahan regresi | 🔴 Kritis | Sisa kelas warna terang tetap (`odd:bg-white`, `bg-amber-50`, dll.), sidebar harus tetap jadi navigasi utama di kedua tema, dan guard otomatis kontras/lint |
| **17** | Pembeda visual Tema Web vs Software, hapus duplikasi info user, & ringkas teks bantuan | 🟠 Tinggi | Tema Web harus terasa seperti SaaS modern (sidebar melayang 16px, kartu ringkasan, tabel tanpa garis vertikal + avatar + pill), hilangkan info Administrator ganda & teks penjelasan berlebih di semua menu |

---

## Fase 5 — Kebenaran Perhitungan Payroll 🔴

### 5.1 Kompensasi karyawan (riwayat & kontrol)
- [x] Tabel **riwayat kompensasi**: gaji pokok + tunjangan, **tanggal efektif**, alasan, no. SK, penginput.
- [x] Payroll memakai gaji **yang berlaku pada periode**, bukan angka terakhir.
- [x] **Approval perubahan gaji** (Finance/Owner) sebelum aktif.
- [ ] Master **komponen tunjangan fleksibel** per karyawan (shift, masa kerja, site, dll.), tidak hanya 4 komponen tetap.
- [x] Validasi **UMK/UMP** per wilayah (diisi Admin) + peringatan jika di bawah.
- [ ] Kenaikan gaji massal (per client / per jabatan) dengan preview.

### 5.2 Gaji bulan berjalan
- [x] **Pro-rata** karyawan masuk/keluar tengah bulan (basis hari kalender atau hari kerja, dapat dikonfigurasi).
- [x] **Absensi → payroll**: potongan **alpha**, keterlambatan (opsional), hari kerja efektif.
- [x] **Cuti tanpa gaji (unpaid)** memotong gaji.
- [x] Cuti disetujui **otomatis mengisi absensi** (`cuti`/`sakit`/`izin`).
- [x] **Saldo cuti tahunan**: jatah, pemakaian, sisa, hangus/carry-over.
- [x] **Lembur**: pengali hari libur (2x/3x/4x), komponen upah tetap yang dipakai sebagai dasar dikonfigurasi, otomatis dari absensi jika diaktifkan **[V]**.

### 5.3 Pajak & komponen khusus
- [x] **PPh 21 masa Desember / akhir tahun** (penyesuaian tahunan tarif Pasal 17) — **paling mendesak, sekarang Desember**.
- [x] **PPh 21 karyawan keluar** di tengah tahun (perhitungan masa terakhir).
- [x] **THR** (hitung proporsional masa kerja, pajak non-reguler).
- [x] **Bonus / insentif / komponen non-reguler** dengan perlakuan pajak yang benar.
- [ ] **Pesangon, UPMK, UPH** + pajak final/progresif.
- [ ] Opsi **gross / net / gross-up** untuk tunjangan pajak.
- [ ] Hitung **PPh 21 pegawai tidak tetap / harian** (jika ada tenaga harian).

### 5.4 Kasbon (alur penuh) **[V]**
- [x] Pengajuan kasbon oleh karyawan → approval Finance → pencairan (tercatat di Kas & Bank).
- [x] Cicilan dipotong saat payroll; **`remaining` berkurang saat periode di-lock** (cegah potongan melebihi pokok).
- [x] Status otomatis `lunas`; riwayat cicilan per kasbon.

### 5.5 Pencairan gaji
- [x] Bank export → **otomatis membuat transaksi kas keluar** (`payroll_disbursement`) per batch (cegah lupa/ganda).
- [ ] Status **sudah ditransfer** per karyawan + rekonsiliasi gagal transfer.
- [x] Reimbursement ditandai **dibayar saat transfer terkonfirmasi**, bukan saat lock **[V]**.
- [x] Format ekspor bank multi-bank (BCA, Mandiri, BRI, BNI, dll.).

---

## Fase 6 — Integritas Data & Alur Transaksi 🔴

### 6.1 Invoice & pembayaran **[V]**
- [x] Nomor invoice memakai **`numbering.ts`** (atomik, advisory lock), bukan `count + 1`.
- [x] Pembayaran invoice **atomik** (update dalam transaksi / row lock) agar pembayaran bersamaan tidak saling menimpa.
- [x] **Rekening kas wajib dipilih** saat catat pembayaran (cegah piutang lunas tapi kas kosong).
- [x] **Void invoice membalik** pembayaran dan mutasi kas terkait.
- [x] Invoice **otomatis `overdue`** setelah jatuh tempo (cron).
- [ ] **Edit invoice draft**, **credit note / debit note**, invoice revisi.
- [x] Faktur pajak: nomor seri, PPh 23 yang dipotong client, bukti potong diterima.

### 6.2 Larangan hapus permanen
- [x] Transaksi kas: **tidak boleh DELETE**, gunakan **jurnal/entri pembalik** **[V]**.
- [x] Cuti, lembur, reimbursement: ganti hapus permanen menjadi status `dibatalkan` + alasan **[V]**.
- [x] Soft-delete konsisten untuk karyawan, client, kontrak.

### 6.3 Audit log
- [x] **Append-only dijamin DB** (trigger / `REVOKE UPDATE, DELETE`) **[V]**.
- [x] IP hanya dari proxy tepercaya (Vercel `x-real-ip` / `x-vercel-forwarded-for`), bukan header bebas.
- [ ] Hash chain / checksum untuk deteksi manipulasi (opsional).
- [ ] Halaman audit log: filter per modul, pengguna, tanggal, ekspor.

### 6.4 Kas & bank
- [ ] **Rekonsiliasi bank** (impor mutasi, pencocokan).
- [ ] **Tutup periode kas** (kunci transaksi bulan lalu).
- [ ] Transfer antar rekening.

---

## Fase 7 — Keamanan & Kontrol Akses 🔴

### 7.1 Autentikasi
- [x] **Rate limit & lockout** login (per akun + per IP) **[V]**.
- [x] **2FA TOTP** (kolom `totpSecret` sudah ada, aktifkan; wajib untuk Admin/Owner/Finance).
- [ ] Kebijakan password: riwayat, kedaluwarsa opsional, notifikasi login baru.
- [x] **Session server-side** (tabel sesi, bisa dicabut; logout membatalkan token; "keluar dari semua perangkat") **[V]**.
- [x] Middleware memvalidasi token, bukan hanya cek cookie **[V]**; audit semua route punya guard.

### 7.2 Pemisahan tugas (Segregation of Duties)
- [x] **Admin tidak otomatis lolos** semua approval; satu orang **tidak boleh** hitung + review HR + approve Finance + lock sekaligus **[V]**.
- [x] **Larangan menyetujui pengajuan sendiri** (reimbursement, cuti, kasbon, perubahan gaji) **[V]**.
- [x] **Hierarki atasan–bawahan** di data karyawan; Manajer hanya approve **timnya sendiri** **[V]**.
- [ ] **Multi-level approval** berdasarkan nominal (ambang nilai).
- [x] Reject payroll hanya di tahap yang sesuai role.
- [ ] **Role/izin per modul dapat dikonfigurasi** (matriks izin), bukan hardcode.

### 7.3 Data & penyimpanan
- [ ] **Object storage** (bukan base64 di DB) untuk bukti reimbursement & dokumen karyawan.
- [ ] Batas ukuran/tipe file + pemindaian dasar, link unduh bertanda waktu.
- [ ] Enkripsi kolom sensitif sudah ada; tambah **rotasi kunci** (key versioning).
- [ ] **Masking data sensitif** per role (HR vs Finance vs Manajer).

### 7.4 Kebersihan rahasia
- [ ] **Putar ulang** `AUTH_SECRET`, `APP_ENCRYPTION_KEY`, password database Neon, dan `BREVO_API_KEY` (kredensial sempat dibagikan lewat chat/ZIP).
- [x] Pastikan `.env` dan `.git` tidak pernah ikut ZIP/distribusi.
- [x] Header keamanan (CSP, HSTS, X-Frame-Options), proteksi CSRF.

---

## Fase 8 — Pajak & Kepatuhan Indonesia 🟠

- [x] **Bukti potong 1721-A1** (tahunan) & **1721-VI** (karyawan keluar) — PDF + data.
- [x] **SPT Masa PPh 21**: rekap bulanan + **ekspor e-Bupot** (format DJP).
- [x] **Liabilitas & jadwal setor**: PPh 21 (tgl 10), BPJS (tgl 15), status sudah/belum setor + bukti.
- [x] **Laporan BPJS Kesehatan & Ketenagakerjaan** (format upload) + rekonsiliasi iuran.
- [x] **PPN invoice**: tinjau dasar pengenaan untuk jasa outsourcing (pass-through gaji/BPJS vs fee) **[konsultan]**.
- [x] **PPh 23** atas jasa (dipotong client) + penagihan bukti potong.
- [x] **e-Faktur** (nomor seri faktur pajak).
- [ ] **Perlindungan data pribadi (UU PDP)**: persetujuan, retensi, hak akses/hapus data karyawan.
- [ ] **Wajib lapor ketenagakerjaan** (WLKP) & data PKWT sesuai ketentuan.

---

## Fase 9 — HRIS Lengkap (Siklus Karyawan) 🟠

### 9.1 Data karyawan
- [x] **Dokumen karyawan** (KTP, KK, ijazah, NPWP, kontrak) upload + masa berlaku + pengingat.
- [x] Data keluarga/tanggungan (dasar PTKP), kontak darurat.
- [x] **Hierarki organisasi**: atasan langsung, departemen, jabatan master, level.
- [ ] Master **jabatan & grade** + rentang gaji.
- [ ] Pengingat otomatis: kontrak PKWT berakhir, ulang tahun, masa percobaan, dokumen kedaluwarsa.

### 9.2 Onboarding & offboarding
- [ ] **Checklist onboarding** (berkas, akun, BPJS, rekening, seragam/aset).
- [x] **Offboarding resign/PHK**: alasan, tanggal efektif, serah terima aset, **gaji terakhir prorata + sisa cuti + pesangon**, nonaktif akun otomatis.
- [ ] **Surat otomatis**: kontrak, SP, paklaring, keterangan kerja (template + PDF).
- [ ] Riwayat mutasi/promosi/demosi terhubung ke kompensasi.

### 9.3 Operasional outsourcing (khusus)
- [ ] **Shift & roster** per site/client.
- [ ] **Absensi lanjutan**: lokasi (geofence) / foto, impor rekap fingerprint & timesheet site client.
- [ ] **Timesheet approval oleh client** sebagai dasar invoice.
- [ ] **Rotasi / mutasi penempatan massal** dan perpanjangan kontrak massal.
- [ ] **Sanksi/disiplin** (SP1–SP3) dan **pelatihan/sertifikasi** (mis. Gada Pratama untuk security).
- [ ] **Inventaris aset/seragam** yang dipinjam karyawan.
- [ ] Pengingat **habis kontrak client** dan kesiapan personil pengganti.

### 9.4 Self-service & komunikasi
- [ ] Notifikasi in-app + email (approval, slip terbit, kontrak hampir habis).
- [ ] Pengumuman perusahaan, form ubah data (dengan approval HR).
- [ ] Aplikasi/PWA mobile untuk absen & portal (offline-friendly).

---

## Fase 10 — Akuntansi & Integrasi 🟡

- [x] **Chart of Accounts (COA)** + periode akuntansi + **tutup buku**.
- [x] **Jurnal double-entry otomatis**:
  - Payroll lock → beban gaji, utang BPJS, utang PPh 21, utang gaji.
  - Transfer gaji → kas/bank keluar, lunas utang gaji.
  - Invoice terbit → piutang usaha, pendapatan, PPN keluaran.
  - Pembayaran invoice → kas masuk, lunas piutang.
  - Kasbon, reimbursement → piutang karyawan / beban.
- [ ] **AR/AP**: **vendor bill** & utang usaha (ikatan ke `VendorAgreement`).
- [x] Laporan: **Buku besar, neraca saldo, laba rugi, neraca, arus kas** (akrual).
- [x] **Ekspor jurnal Accurate Online** (mapping COA + Excel) — sudah direncanakan.
- [ ] Anggaran vs realisasi per client/proyek, **profitabilitas per kontrak**.
- [ ] (Opsional) multi-entitas, multi-cabang, multi-mata-uang.

---

## Fase 11 — Operasional, Kualitas & Skala 🟡

- [x] **Perhitungan payroll di background job** (batch per chunk, progress, retry); hindari timeout untuk ratusan karyawan; `createMany` bukan satu per satu **[V]**.
- [x] **Test otomatis** untuk: kasbon, invoice, workflow approval, pro-rata, THR, PPh 21 Desember, SoD, API guard.
- [ ] **CI** (typecheck + test + build) di GitHub sebelum deploy.
- [ ] **Backup & restore terotomasi** (Neon PITR / dump terjadwal) + uji restore.
- [x] **Health check, monitoring, alert error** (mis. Sentry), log terstruktur.
- [ ] **Masa transisi data**: impor massal karyawan, saldo awal kasbon, saldo kas, cuti, YTD pajak (untuk perusahaan yang pindah di tengah tahun).
- [ ] Ekspor Excel/PDF konsisten di semua laporan; pagination & pencarian server-side.
- [ ] Aksesibilitas, bahasa, dan UX responsif (mobile sudah diperbaiki).
- [ ] Dokumentasi pengguna per role + video/panduan alur (HTML interaktif).

---

## Fase 12 — Lisensi & Distribusi 🟢

- [ ] **Lisensi nyata** (`license.ts` saat ini stub selalu aktif): kunci lisensi, masa berlaku, batas karyawan/entitas, mode baca-saja saat kedaluwarsa.
- [ ] **Packaging Docker/VPS** + panduan instalasi + skrip upgrade/migrasi.
- [ ] Multi-tenant atau single-tenant per pelanggan (putuskan model bisnis).
- [ ] Halaman admin lisensi & audit penggunaan.

---

## Fase 13 — Verifikasi Payroll Karyawan (Maker-Checker HR → Finance) 🔴

**Latar belakang (hasil cek kode):**
- `POST /api/employees` (dan impor massal) menyimpan gaji awal, rekening, PTKP, NPWP, BPJS **langsung aktif** — tidak ada pengecekan Finance.
- `PATCH /api/employees/[id]` membolehkan HR **mengubah `baseSalary`/tunjangan langsung**, sehingga melewati approval `employee_compensations` yang sudah ada (celah SoD).
- `GET /api/employees/[id]` hanya membuka nomor rekening untuk `admin`/`hr`; Finance sebagai checker **tidak bisa melihat** data yang harus ia verifikasi.

**Prinsip desain (agar tidak membingungkan):**
1. **HR tidak pernah diblokir** — karyawan tetap bisa dibuat, dikontrak, dan ditempatkan.
2. **Finance cukup satu layar, satu klik** — data payroll + gaji awal diverifikasi sekaligus (tidak ada approval ganda).
3. **Tidak ada karyawan yang "hilang diam-diam" dari payroll** — payroll tetap dihitung, tetapi periode **tidak bisa disetujui Finance** selama masih ada karyawan yang belum dicek. Masalah terlihat jelas, bukan terlewat.
4. **Hanya 3 status**, dengan label yang mudah dipahami.

### Status & arti

| Status (kode) | Label di layar | Artinya | Siapa yang bertindak |
| :--- | :--- | :--- | :--- |
| `pending` | 🟡 Menunggu Cek Finance | Data baru / data payroll baru diubah HR | Finance |
| `revision` | 🔴 Perlu Perbaikan HR | Finance menemukan kesalahan (ada catatan) | HR |
| `verified` | 🟢 Siap Payroll | Data payroll sudah dicek Finance | — |

### Alur

```mermaid
flowchart LR
    A["HR tambah / ubah data payroll karyawan"] --> B["Menunggu Cek Finance"]
    B -->|"Finance: Data benar"| C["Siap Payroll"]
    B -->|"Finance: Minta perbaikan + catatan"| D["Perlu Perbaikan HR"]
    D -->|"HR simpan perbaikan"| B
    C -->|"HR ubah rekening / PTKP / NPWP / BPJS"| B
```

### Cara pakai per role

- **HR:** input karyawan seperti biasa. Jika muncul badge 🔴 *Perlu Perbaikan HR*, buka karyawan, baca catatan Finance, perbaiki, lalu **Simpan** — status otomatis kembali ke Finance (tidak perlu tombol "kirim ulang").
- **Finance:** buka menu **Verifikasi Payroll** → pilih karyawan → cek checklist → klik **Data Benar** atau **Minta Perbaikan** (catatan wajib).
- **Saat payroll bulanan:** jika masih ada karyawan 🟡/🔴 di periode tersebut, tombol **Setujui (Finance)** terkunci dan muncul daftar nama karyawan yang harus diselesaikan dulu.

---

### 13.1 Skema data
- [x] Tambah kolom di `employees`:
  - `payrollCheckStatus` (`pending` | `verified` | `revision`), default `pending`.
  - `payrollCheckedBy` (FK `users`), `payrollCheckedAt`, `payrollCheckNote` (catatan untuk HR).
- [x] Index `@@index([payrollCheckStatus])` untuk antrean Finance.
- [x] Migrasi data: **semua karyawan yang sudah ada → `verified`** (data lama dianggap sudah benar karena sudah dipakai payroll), sehingga fitur ini hanya berlaku untuk input/perubahan baru dan tidak mengganggu payroll berjalan.

### 13.2 Sisi HR (pemicu status)
- [x] Tambah karyawan baru (form & **impor Excel**) → `pending`.
- [x] HR mengubah **field payroll** → status kembali `pending`: `bankName`, `bankAccountNo`, `ptkpStatus`, `npwp`, `bpjsKesNo`, `bpjsTkNo`.
- [x] Field non-payroll (alamat, telepon, kontak darurat, dll.) **tidak** mengubah status.
- [x] Status `revision` + HR menyimpan perbaikan → otomatis `pending`.
- [x] Gaji awal karyawan baru dicatat sebagai `employee_compensations` (alasan: *"Gaji awal karyawan baru"*), **ikut disetujui otomatis saat Finance klik "Data Benar"** — Finance tidak perlu approve dua kali.
- [x] **Tutup celah**: `PATCH /api/employees/[id]` **tidak boleh** lagi mengubah `baseSalary`/tunjangan; form edit mengarahkan ke tombol **"Ajukan Perubahan Gaji"** (alur `/compensations` yang sudah ada).

### 13.3 Sisi Finance (verifikasi)
- [x] Endpoint `POST /api/employees/[id]/payroll-check` — role `finance`/`owner`/`admin`:
  - `verified` → simpan checker & waktu; approve kompensasi gaji awal yang masih `pending` (jika ada).
  - `revision` → **catatan wajib**.
- [x] **SoD** (pola sama dengan kompensasi): orang yang terakhir menginput/mengubah data tidak boleh memverifikasinya sendiri, jika ada ≥ 2 approver aktif.
- [x] Buka akses **lihat (bukan ubah)** nomor rekening, NPWP, BPJS untuk role `finance`.
- [x] Audit log untuk setiap verifikasi / permintaan perbaikan.

### 13.4 Pengaman di payroll
- [x] `calculate` **tetap menghitung semua karyawan**, tetapi menampilkan banner: *"X karyawan belum Siap Payroll"* + daftar nama & tautan.
- [x] Workflow periode (`calculated → hr_reviewed → finance_approved → locked`): aksi **`finance_approve` ditolak** selama ada karyawan di periode itu yang belum `verified`.
- [x] Jika data payroll diubah **setelah** periode dihitung, periode ditandai "data berubah, hitung ulang" (cegah slip memakai rekening/PTKP lama).

### 13.5 UI
- [x] Halaman **Karyawan**: badge status (🟡/🔴/🟢) + filter status.
- [x] Menu Finance **"Verifikasi Payroll"** dengan **angka badge** jumlah antrean. Isi tiap karyawan dalam satu layar:
  - Checklist: gaji pokok vs UMK, rekening & nama bank, PTKP, NPWP, BPJS Kes/TK, kesesuaian dengan rate card klien (dari `placement`).
  - Untuk perubahan data: tampilkan **nilai lama → nilai baru** agar Finance cukup cek yang berubah.
  - Tombol **Data Benar** / **Minta Perbaikan**.
- [x] Detail karyawan (HR): banner merah berisi catatan Finance saat status `revision`.
- [x] Menu HR: angka badge jumlah karyawan *Perlu Perbaikan HR*.

### 13.6 Notifikasi
- [x] Angka badge di menu (13.5) sudah cukup untuk tahap awal — **tidak bergantung** Fase 9.4.
- [ ] (Opsional) email ringkasan harian ke Finance/HR jika ada antrean.

### 13.7 Test & selesai
- [x] Test: buat karyawan → `pending`; ubah rekening → `pending`; ubah alamat → tetap `verified`; revisi + simpan → `pending`; HR tidak bisa verifikasi; SoD pembuat ≠ checker; verifikasi ikut meng-approve gaji awal; `finance_approve` ditolak jika ada karyawan belum verified; `PATCH` gaji langsung ditolak.
- [x] Typecheck + test + migrasi Neon + uji coba alur bersama tim HR & Finance.

**Urutan pengerjaan:** 13.1 → 13.2 → 13.3 → 13.4 → 13.5 → 13.6 → 13.7 (backend & pengaman payroll dulu, UI menyusul).

---

## Fase 14 — Perapian Hak Akses Role & Visibilitas Menu (RBAC & Data Scoping) 🔴

**Latar belakang (hasil audit kode):**
- **Role `manajer` terlalu terbuka:** melihat **15 dari 17 menu** di `AppSidebar.tsx`, termasuk `Billing`, `Kas dan bank`, `Akuntansi (GL)`, `Payroll`, `Pajak & BPJS`, `Kasbon`, `Reimbursement`, `Laporan` (berisi omzet invoice & arus kas perusahaan), widget keuangan di `Ringkasan` (`src/app/page.tsx`), serta dapat melihat seluruh karyawan & nominal gaji di `/karyawan`.
- **Menu lintas-divisi yang membingungkan (tanpa aksi):**
  - `finance` melihat `Absensi` dan `Cuti & Lembur` padahal hanya *read-only* (rekapnya sudah otomatis masuk saat hitung payroll).
  - `hr` melihat `Laporan` keuangan/arus kas perusahaan dan `Reimbursement` (yang persetujuannya di Finance).
- **Celah guard halaman & API (bisa ditembus lewat URL langsung):**
  - Halaman `/penempatan` dan `/kontrak` hanya memanggil `requireSession()` tanpa filter role — akun `karyawan` bisa membuka halaman tersebut jika mengetik URL langsung.
  - Endpoint `GET /api/employees`, `GET /api/employees/[id]`, `GET /api/clients`, dan `GET /api/clients/[id]` hanya memeriksa login (`getSession()`), belum membatasi role, sehingga akun `karyawan` dapat membaca daftar klien atau gaji karyawan lain via API.

**Prinsip desain:**
1. **Menu yang tidak relevan = tidak ditampilkan** (sidebar bersih sesuai pekerjaan harian tiap role).
2. **Sembunyi di menu = terkunci juga di URL halaman & API** (satu aturan terpusat, tidak hanya disembunyikan di UI).
3. **`manajer` hanya mengurus timnya sendiri** (`managerId`) dan tidak boleh melihat data keuangan perusahaan maupun nominal gaji staf.

### Matriks Visibilitas Menu Target

| Menu | `admin` | `owner` | `hr` | `finance` | `marketing` | `manajer` | `karyawan` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Ringkasan** (`/`) | ✅ Semua | ✅ Semua | ✅ Ops SDM | ✅ Keuangan | ✅ Klien/Kontrak | ✅ Timnya saja | — *(ke `/portal`)* |
| **Karyawan** (`/karyawan`) | ✅ | ✅ | ✅ Kelola | ✅ Lihat | — | ✅ Bawahan saja *(tanpa gaji)* | — |
| **Client** (`/clients`) | ✅ | ✅ | ✅ | ✅ Lihat | ✅ Kelola | — | — |
| **Penempatan** (`/penempatan`) | ✅ | ✅ | ✅ Kelola | ✅ Lihat | — | — | — |
| **Kontrak** (`/kontrak`) | ✅ | ✅ | ✅ Kelola | ✅ Vendor/Lihat | ✅ Kontrak Klien | — | — |
| **Absensi** (`/absensi`) | ✅ | ✅ | ✅ Kelola | — | — | ✅ Bawahan saja | — |
| **Cuti & Lembur** (`/cuti-lembur`) | ✅ | ✅ | ✅ Kelola | — | — | ✅ Approve bawahan | — |
| **Verifikasi Payroll** | ✅ | ✅ | ✅ Pantau revisi | ✅ Verifikasi | — | — | — |
| **Payroll** (`/payroll`) | ✅ | ✅ | ✅ Hitung & Review HR | ✅ Approve & Lock | — | — | — |
| **Kasbon** (`/kasbon`) | ✅ | ✅ | ✅ Input/Lihat | ✅ Approve | — | — | — |
| **Reimbursement** (`/reimbursement`) | ✅ | ✅ | — | ✅ Approve | — | — | — |
| **Billing** (`/billing`) | ✅ | ✅ | — | ✅ Kelola | — | — | — |
| **Kas dan bank** (`/kas-bank`) | ✅ | ✅ | — | ✅ Kelola | — | — | — |
| **Pajak & BPJS** (`/pajak-bpjs`) | ✅ | ✅ | ✅ Lihat 1721/BPJS | ✅ Setor & Kelola | — | — | — |
| **Akuntansi (GL)** (`/akuntansi`) | ✅ | ✅ | — | ✅ Kelola | — | — | — |
| **Laporan** (`/laporan`) | ✅ | ✅ | — *(khusus Owner/Finance)* | ✅ | — | — | — |
| **Pengaturan** (`/pengaturan`) | ✅ Semua tab | ✅ Lihat | ✅ Tab SDM/Nomor | ✅ Tab Aturan Payroll | — | — | — |
| **Portal Saya** (`/portal`) | *(jika punya profil)* | *(jika punya profil)* | ✅ | ✅ | ✅ | ✅ | ✅ *(satu-satunya)* |

---

### 14.1 Konfigurasi RBAC terpusat
- [x] Buat modul `src/lib/rbac.ts` sebagai **satu sumber kebenaran** (*single source of truth*) daftar role per rute halaman & item sidebar, agar `AppSidebar.tsx` dan guard `page.tsx` tidak pernah beda aturan.

### 14.2 Perapian sidebar & ringkasan dashboard
- [x] Update `AppSidebar.tsx` mengikuti Matriks Visibilitas Menu di atas:
  - Hilangkan seluruh menu **Keuangan**, `Client`, `Kontrak`, `Penempatan`, dan `Laporan` dari `manajer`.
  - Hilangkan `Absensi` dan `Cuti & Lembur` dari `finance`.
  - Hilangkan `Reimbursement` dan `Laporan` keuangan dari `hr`.
- [x] Update dashboard `src/app/page.tsx`:
  - Hapus `manajer` dari `canSeeFinance` dan `canSeePayroll` (tampilkan ringkasan pengajuan cuti/lembur bawahan yang menunggu persetujuan saja).
  - Pastikan `hr` dan `marketing` tidak melihat kartu saldo kas/omzet invoice.

### 14.3 Pembatasan cakupan data (*Data Scoping*) untuk `manajer`
- [x] Di `/karyawan` & `/karyawan/[id]` (beserta API-nya): jika user hanya berperan `manajer` (bukan `admin`/`owner`/`hr`/`finance`), filter daftar karyawan hanya `where: { managerId: session.employeeId }` dan **sembunyikan field gaji & tunjangan** (`baseSalary`, `allowance*`).
- [x] Di `/absensi` (beserta `GET /api/attendance`): `manajer` hanya melihat rekap absensi bawahannya (`managerId = session.employeeId`).
- [x] Pastikan `/cuti-lembur` juga hanya menampilkan daftar pengajuan bawahan untuk `manajer`.

### 14.4 Tutup celah guard halaman & API
- [x] Halaman `/penempatan` (`src/app/penempatan/page.tsx`): batasi hanya `["admin", "owner", "hr", "finance"]`, selain itu redirect ke `/portal` atau `/`.
- [x] Halaman `/kontrak` (`src/app/kontrak/page.tsx`): batasi hanya `["admin", "owner", "hr", "finance", "marketing"]`.
- [x] Halaman `/billing`, `/kas-bank`, `/akuntansi`, `/payroll`, `/kasbon`, `/reimbursement`, `/pajak-bpjs`, `/laporan`, `/clients`: selaraskan guard `hasAnyRole` dengan matriks baru (keluarkan `manajer` dari halaman keuangan, keluarkan `finance` dari `/absensi` & `/cuti-lembur`, keluarkan `hr` dari `/reimbursement` & `/laporan`).
- [x] Endpoint API:
  - `GET /api/employees` & `GET /api/employees/[id]`: tolak (`403`) jika bukan `["admin", "owner", "hr", "finance", "manajer"]` (dan terapkan scoping bawahan + sensor gaji untuk `manajer`).
  - `GET /api/clients` & `GET /api/clients/[id]`: tolak (`403`) jika bukan `["admin", "owner", "hr", "finance", "marketing"]`.
  - `GET /api/settings/*`: batasi hanya `["admin", "owner", "hr", "finance"]`.

### 14.5 Pemisahan tab di halaman `Pengaturan`
- [x] Di `SettingsManager.tsx` & `/pengaturan`:
  - Tab **Manajemen User & Audit Log**: hanya `admin` (dan `owner` *read-only*).
  - Tab **Profil Perusahaan & Format Nomor/NIK**: `admin`, `owner`, `hr`.
  - Tab **Aturan Payroll, Pajak TER, BPJS & UMK**: `admin`, `owner`, `finance` (`hr` tidak perlu melihat/mengubah tarif pajak).

### 14.6 Test & selesai
- [x] Unit test matriks `rbac.ts`: verifikasi akses menu & halaman untuk ke-7 role (`admin`, `owner`, `hr`, `finance`, `marketing`, `manajer`, `karyawan`).
- [x] Test skenario keamanan: `karyawan` ditolak di `/api/employees` & `/api/clients`; `manajer` tidak bisa akses halaman keuangan dan tidak menerima field gaji di API karyawan.
- [x] Typecheck + test + deploy.

**Urutan pengerjaan:** 14.1 → 14.4 → 14.3 → 14.2 → 14.5 → 14.6 (kunci API & guard URL dulu, baru scoping data dan penyembunyian menu UI).

---

## Fase 15 — Sistem Tema Software & Web (Netral, Tokenized, Per-User) 🟠

**Latar belakang & tujuan:**
Aplikasi dijual dengan lisensi sehingga tampilannya harus **netral** (abu-abu dan hitam putih, tanpa warna brand, datar tanpa gradien/bayangan tebal/blur/glow), mendukung **dua gaya tampilan** (**Software** & **Web**) serta **mode Terang / Gelap / Ikuti sistem**, disimpan **per pengguna di server**, dan berjalan konsisten di semua browser (termasuk Chrome, Edge, Firefox, Safari, Samsung Internet, Opera, Brave, Vivaldi) dan OS (Windows, macOS, Linux, Android, iOS, iPadOS) tanpa kedipan saat muat awal.

### Prinsip Visual & Palet Netral
- **Netral & datar**: tanpa warna brand, tanpa gradien, tanpa bayangan tebal, tanpa blur/glow; pemisahan area memakai pembatas tipis `1px` dan lapisan permukaan.
- **Tipografi**: dua ketebalan huruf (`400` dan `500`), kontras minimal `4.5:1` di mode terang & gelap, ukuran `rem`/`clamp`, font sistem native OS.
- **Palet**:
  - **Terang**: `surface-base #F5F5F5`, `surface-raised #FFFFFF`, `surface-sunken #EBEBEB`, `text-primary #171717`, `text-secondary #525252`, `border-default #E5E5E5`, `action-primary #171717` (teks `#FFFFFF`).
  - **Gelap**: `surface-base #0A0A0A`, `surface-raised #141414`, `surface-sunken #1C1C1C`, `text-primary #FAFAFA`, `text-secondary #A3A3A3`, `border-default #262626`, `action-primary #FAFAFA` (teks `#0A0A0A`).
  - **Error validasi**: `#B91C1C` (terang) / `#F87171` (gelap) — khusus pesan error validasi; status lain dibedakan lewat ikon & teks.

### Skala & Kepadatan Dua Tema

| Aspek | Tema Software (Default) | Tema Web |
| :--- | :--- | :--- |
| Tinggi baris tabel | `34px` desktop, `44px` sentuh | `48px` |
| Ukuran teks isi | `13px` (`0.8125rem`) | `15px` (`0.9375rem`) |
| Tinggi header aplikasi | `44px` (`2.75rem`) | `64px` (`4rem`) |
| Radius kontrol | `6px` (`0.375rem`) | `10px` (`0.625rem`) |
| Padding kartu | `12px` (`0.75rem`) | `20px` (`1.25rem`) |
| Lebar konten | Penuh (`100%`) | Maks `1200px`, rata tengah |
| Judul halaman | `18px` (`clamp`) | `28px` (`clamp`) |
| Navigasi utama | Sidebar lipat-ikon di desktop, bottom nav + drawer di HP | Header horizontal di desktop, bottom nav + drawer di HP |
| Tabel layar sempit | Daftar kartu (3 kolom utama) | Daftar kartu (3 kolom utama) |

### 15.1 Token Primitif, Semantik, & Komponen (`globals.css`)
- [x] Definisikan token primitif (`--neutral-50`..`--neutral-950`, `--red-700`, `--red-400`), semantik (`--surface-base`, `--surface-raised`, `--surface-sunken`, `--text-primary`, `--text-secondary`, `--border-default`, `--action-primary`, `--action-primary-text`, `--status-error`, `--focus-ring`), dan komponen (`--table-row-height`, `--text-body`, `--header-height`, `--control-radius`, `--card-padding`, `--content-max-width`, `--page-title-size`, `--icon-size`).
- [x] Pasang transisi antar tema maksimal `150ms`, hormati `prefers-reduced-motion`, fokus keyboard cincin `2px` netral kontras tinggi, `env(safe-area-inset-*)`, dan container query (`@container`) dengan fallback browser lama.
- [x] Dokumentasikan token di `docs/04-THEME-TOKENS.md`.

### 15.2 Penyimpanan Preferensi Tema Per Pengguna (DB + API + No-Flash)
- [x] Tambah kolom preferensi di tabel `users` (`themeStyle`: `software`|`web` default `software`, `themeMode`: `light`|`dark`|`system` default `system`, `themeLocked`: `boolean` default `false`).
- [x] Endpoint `GET/PATCH /api/user/theme` untuk membaca & menyimpan preferensi per pengguna (bukan per role/perusahaan).
- [x] Script inline *no-flash* di `<head>` (`src/app/layout.tsx`) yang memasang `data-theme`, `data-mode`, dan `<meta name="theme-color">` sebelum render pertama dari cache `localStorage`, lalu sinkron dengan nilai server saat terautentikasi (pengguna belum login memakai default sistem).

### 15.3 Komponen Dasar UI & Menu Pengaturan Tema di Menu User
- [x] Buat komponen dasar tokenized (`src/components/ui/primitives.tsx`): Tombol, Input (`inputmode="numeric"` / native date), Badge (ikon + teks), Tabel (responsif container-query ke kartu 3 kolom), Kartu, Navigasi, Drawer, dan Dialog.
- [x] Buat panel/dialog **Pengaturan Tampilan** di menu user dengan pilihan **Tema (Software / Web)**, **Mode (Terang / Gelap / Ikuti sistem)**, **Kunci tema**, serta **pratinjau langsung sebelum disimpan** (batal mengembalikan tampilan sebelumnya).

### 15.4 Refactor Shell, Navigasi Software & Web, serta Adaptasi HP/Tablet
- [x] Refactor `AppShell`, `AppShellClient`, `AppSidebar`, dan `PageHeader` sepenuhnya memakai token CSS (tanpa warna hardcoded, tanpa blur/bayangan tebal/gradien).
- [x] Implementasi navigasi **Tema Software** (sidebar lipat ke ikon di desktop) dan **Tema Web** (header horizontal dengan dropdown menu di desktop, lebar konten maks `1200px` rata tengah).
- [x] Implementasi **Navigasi Bawah HP (`< 640px`)** maksimal 5 item (4 menu utama + tombol drawer "Lainnya"), kontrol sentuh minimal `44×44px`, dan safe-area inset untuk notch/home indicator.

### 15.5 Verifikasi & Test
- [x] Unit test logika resolusi tema, mode, kunci tema, dan validasi payload API.
- [x] Typecheck (`tsc --noEmit`), migrasi DB, dan pengecekan lintas kombinasi tema (Software/Web × Terang/Gelap).

---

## Fase 16 — Perbaikan Mode Gelap, Konsistensi Tema Aplikasi, & Pencegahan Regresi 🔴

**Latar belakang (hasil audit screenshot mode gelap & tema web):**
- Beberapa baris tabel masih memakai `odd:bg-white`, `even:bg-zinc-50/50`, `hover:bg-sky-50/60`, dan badge pastel (`bg-amber-50`, `bg-red-50`, `bg-emerald-50`) sehingga teks tidak terbaca di mode gelap.
- Bentrok utilitas `text-[var(--text-body)]` dengan warna teks di Tailwind v4 menyebabkan item aktif sidebar kehilangan kontras teks.
- Navigasi horizontal atas di Tema Web terasa seperti company profile; **sidebar tetap harus menjadi navigasi utama di kedua tema (Software dan Web)**, dengan area kerja penuh dan hierarki visual aplikasi SaaS modern.
- Halaman `Database Karyawan` masih memiliki judul besar + deskripsi + kartu filter berbingkai + container sempit `max-w-6xl mx-auto`, serta header sticky tabel bertabrakan `z-index` dengan nomor baris.

### 16.1 Fondasi Token & State (Terang & Gelap)
- [x] Tambah token `--on-action-primary`, `--surface-selected`, `--surface-row-alt`, dan utility class semantik eksplisit (`.text-body`, `.text-on-action-primary`) agar tidak bentrok dengan Tailwind v4.
- [x] Pastikan semua pasangan token teks & latar lolos kontras minimal `4.5:1` di kedua mode.

### 16.2 Perbaikan Komponen Dasar, Sidebar, & Shell (Software & Web)
- [x] Pertahankan **sidebar sebagai navigasi utama** di tema **Software** maupun **Web** (hapus navigasi horizontal bar atas).
- [x] Perbaiki item aktif sidebar agar memakai pasangan `--action-primary` + `--on-action-primary` (terbaca jelas di terang & gelap).
- [x] Hilangkan container sempit berpusat gaya company profile; area kerja penuh dengan perbedaan kepadatan/ritme antara tema Software (padat, toolbar ringkas) dan Web (lega, SaaS modern).

### 16.3 Perbaikan `SpreadsheetTable` & Halaman Utama
- [x] Ganti seluruh warna hardcoded di `SpreadsheetTable.tsx` & `EmployeesManager.tsx` (baris putih, hover `sky-50`, sticky `z-index`, badge status `Berakhir` / `Belum lengkap`, teks kosong `Penempatan`/`Jabatan`).
- [x] Hapus judul besar/deskripsi panjang & kartu filter berbingkai di atas tabel `Database Karyawan`; jadikan toolbar filter & pencarian langsung di atas tabel.
- [x] Terapkan container query & prioritas kolom agar kolom `Cek Payroll` dan `Kontrak Berakhir` tidak terpotong di tepi kanan.
- [x] Perbarui halaman utama (`Ringkasan`, `Database Karyawan`, `Detail Karyawan`, `Payroll`, `Billing`, `Kasbon`) agar konsisten di mode terang & gelap tanpa `bg-white`/`odd:bg-white` yang memecah mode gelap.

### 16.4 Pencegahan Regresi (Kontras WCAG + Lint Warna)
- [x] Tes otomatis pemeriksaan kontras WCAG (`>= 4.5:1`) untuk seluruh pasangan token teks & latar di mode terang dan gelap.
- [x] Skrip lint pencegahan regresi (`npm run check:theme`) untuk melarang nilai warna langsung (hex/rgb/hsl) dan kelas warna tetap (`bg-white`, `text-black`, `text-gray-500`) pada komponen & halaman yang sudah dimigrasi.

---

## Fase 17 — Pembeda Visual Tema Web vs Software, Hapus Duplikasi User, & Ringkas Teks Bantuan 🟠

**Latar belakang:**
- Tema Web sebelumnya terlalu mirip dengan Tema Software (hanya beda sedikit ukuran), sehingga pengguna tidak merasakan dua gaya tampilan yang benar-benar berbeda.
- Informasi profil pengguna (**Administrator**) tampil ganda di pojok kanan atas header, pojok kiri bawah sidebar, dan status bar kanan bawah.
- Teks penjelasan/deskripsi panjang di dialog pengaturan dan di bawah judul halaman pada berbagai menu membuat antarmuka terasa berisik.

### 17.1 Token Khusus Tema Web (`globals.css`)
- [x] Tambah token pembeda Tema Web: radius besar (`--card-radius: 1rem` / `16px`, `--control-radius: 0.75rem` / `12px`), padding konten `32px` desktop / `16px` HP, lebar konten maks `1440px`, baris tabel `56px–64px`, teks isi `15px`, judul halaman `28px`, serta warna latar canvas lembut dengan kartu terangkat (`--surface-raised`).
- [x] Pertahankan Tema Software tetap padat (`34px` baris, `13px` teks, `6px` radius, garis grid penuh, sidebar menempel tepi kiri).

### 17.2 Layout & Sidebar Melayang Tema Web + Hapus Duplikasi Info User
- [x] Di **Tema Web**: sidebar melayang dengan sudut `16px` dan jarak `12px` dari tepi menggunakan `--surface-raised`.
- [x] Hapus duplikasi profil **Administrator** di bawah sidebar dan di status bar kanan bawah; pusatkan menu pengguna di **satu tempat saja** (pojok kanan atas header).

### 17.3 Komponen Khusus Tema Web (`SpreadsheetTable` & `Database Karyawan`)
- [x] Di **Tema Web**: tampilkan **4 kartu ringkasan** (angka `32px` weight `500`, sudut `16px`) di atas tabel `Database Karyawan` (tidak tampil di Tema Software).
- [x] Di **Tema Web**: tabel tanpa garis vertikal (hanya pembatas horizontal), header `13px` normal-case (bukan huruf kapital), kolom Nama dengan avatar inisial `32px` + NIK di bawahnya, status berbentuk **pill dengan titik status + label**, serta tombol `Detail` dengan ikon panah (ikon edit/hapus tampil saat hover di desktop, selalu terlihat di HP).

### 17.4 Hilangkan Teks Keterangan Berlebih di Semua Menu
- [x] Hapus teks penjelasan berlebih di dialog **Pengaturan Tampilan** (`ThemeSettingsDialog.tsx`) dan teks bantuan/deskripsi berulang di header halaman semua menu serta footer tabel.

### 17.5 Verifikasi
- [x] `npm run check:theme` (lint token + kontras WCAG ≥ 4.5:1), unit test, dan `tsc --noEmit`.

---

## Urutan Eksekusi yang Disarankan

1. **Sprint A (mendesak, sekarang Desember):**
   PPh 21 Desember, THR, riwayat kompensasi + approval, pro-rata, kasbon penuh, absensi/cuti → payroll, pencairan gaji → kas.
2. **Sprint B:** Integritas invoice/kas, larangan hapus permanen, SoD + hierarki atasan, audit log append-only.
3. **Sprint C:** Rate limit, 2FA, sesi server-side, object storage, rotasi rahasia.
4. **Sprint D:** Bukti potong 1721-A1, e-Bupot, laporan BPJS, setor pajak/BPJS.
5. **Sprint E:** Offboarding, dokumen karyawan, hierarki, shift/roster, timesheet client.
6. **Sprint F:** GL/jurnal otomatis, AR/AP, laporan keuangan, ekspor Accurate.
7. **Sprint G:** Background job, test lengkap, CI, backup/monitoring, lisensi.
8. **Sprint H (selesai):** Fase 13 — verifikasi payroll karyawan HR → Finance + tutup celah ubah gaji langsung.
9. **Sprint I (selesai):** Fase 14 — perapian hak akses role, visibilitas menu per divisi, scoping data Manajer, dan penutupan celah guard URL/API.
10. **Sprint J (selesai):** Fase 15 — sistem tema Software & Web (netral, datar, tokenized, preferensi per-user di server, no-flash, responsif lintas browser & OS).
11. **Sprint K (selesai):** Fase 16 — perbaikan mode gelap menyeluruh, sidebar sebagai navigasi utama di kedua tema, perapian Database Karyawan & halaman utama, serta tes kontras WCAG + lint pencegahan regresi.
12. **Sprint L (selesai):** Fase 17 — pembeda visual tegas Tema Web (SaaS modern: sidebar melayang 16px, kartu ringkasan, tabel avatar tanpa garis vertikal, pill status) vs Tema Software, hapus duplikasi info user, dan bersihkan teks penjelasan berlebih di semua menu.

> Setiap sprint diakhiri: **typecheck + test + migrasi Neon + review alur bisnis** sebelum lanjut.

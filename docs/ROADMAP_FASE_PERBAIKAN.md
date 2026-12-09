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
- [ ] Typecheck + test + migrasi Neon + uji coba alur bersama tim HR & Finance.

**Urutan pengerjaan:** 13.1 → 13.2 → 13.3 → 13.4 → 13.5 → 13.6 → 13.7 (backend & pengaman payroll dulu, UI menyusul).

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
8. **Sprint H (disarankan didahulukan sebelum payroll Januari):** Fase 13 — verifikasi payroll karyawan HR → Finance + tutup celah ubah gaji langsung.

> Setiap sprint diakhiri: **typecheck + test + migrasi Neon + review alur bisnis** sebelum lanjut.

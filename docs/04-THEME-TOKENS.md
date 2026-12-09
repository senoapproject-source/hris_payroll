# Dokumentasi Token Tema Software & Web (Fase 15)

Semua warna, jarak, tipografi, dan radius di sistem tema HRIS & Payroll disimpan sebagai CSS Custom Properties di `src/app/globals.css`. Komponen UI tidak boleh menulis nilai hex atau ukuran statis secara langsung.

## 1. Token Primitif

| Token | Nilai | Keterangan |
| :--- | :--- | :--- |
| `--white` | `#FFFFFF` | Putih murni |
| `--neutral-50` | `#FAFAFA` | Abu sangat terang / teks utama gelap |
| `--neutral-100` | `#F5F5F5` | Latar halaman mode terang |
| `--neutral-150` | `#EBEBEB` | Area sunken (input/sidebar) mode terang |
| `--neutral-200` | `#E5E5E5` | Pembatas tipis mode terang |
| `--neutral-300` | `#D4D4D4` | Pembatas tegas mode terang |
| `--neutral-400` | `#A3A3A3` | Teks sekunder mode gelap |
| `--neutral-500` | `#737373` | Abu tengah |
| `--neutral-600` | `#525252` | Teks sekunder mode terang (kontras ≥ 7:1) |
| `--neutral-700` | `#404040` | Pembatas tegas mode gelap |
| `--neutral-800` | `#262626` | Pembatas tipis mode gelap |
| `--neutral-850` | `#1C1C1C` | Area sunken (input/sidebar) mode gelap |
| `--neutral-900` | `#171717` | Teks utama & aksi utama mode terang |
| `--neutral-925` | `#141414` | Permukaan kartu/panel mode gelap |
| `--neutral-950` | `#0A0A0A` | Latar halaman mode gelap |
| `--red-700` | `#B91C1C` | Khusus error validasi mode terang |
| `--red-400` | `#F87171` | Khusus error validasi mode gelap |

## 2. Token Semantik

| Token | Mode Terang | Mode Gelap | Fungsi |
| :--- | :--- | :--- | :--- |
| `--surface-base` | `#F5F5F5` | `#0A0A0A` | Latar halaman |
| `--surface-raised` | `#FFFFFF` | `#141414` | Kartu, panel, header, dan drawer |
| `--surface-sunken` | `#EBEBEB` | `#1C1C1C` | Area input dan sidebar |
| `--surface-hover` | `#E5E5E5` | `#262626` | State hover netral (tambahan) |
| `--text-primary` | `#171717` | `#FAFAFA` | Teks utama (kontras > 15:1) |
| `--text-secondary` | `#525252` | `#A3A3A3` | Label dan keterangan (kontras ≥ 7:1) |
| `--border-default` | `#E5E5E5` | `#262626` | Pembatas tipis `1px` |
| `--border-strong` | `#D4D4D4` | `#404040` | Pembatas input / kontrol |
| `--action-primary` | `#171717` | `#FAFAFA` | Tombol utama & item aktif |
| `--action-primary-text` | `#FFFFFF` | `#0A0A0A` | Teks di atas `--action-primary` |
| `--status-error` | `#B91C1C` | `#F87171` | Pesan error validasi saja |
| `--focus-ring` | `#171717` | `#FAFAFA` | Cincin fokus keyboard `2px` |

## 3. Token Komponen (Perbedaan Skala & Kepadatan)

| Token | Tema Software (`data-theme="software"`) | Tema Web (`data-theme="web"`) |
| :--- | :--- | :--- |
| `--table-row-height` | `2.125rem` (`34px` desktop) / `2.75rem` (`44px` sentuh) | `3rem` (`48px`) |
| `--text-body` | `0.8125rem` (`13px`) | `0.9375rem` (`15px`) |
| `--header-height` | `2.75rem` (`44px`) | `4rem` (`64px`) |
| `--control-radius` | `0.375rem` (`6px`) | `0.625rem` (`10px`) |
| `--card-padding` | `0.75rem` (`12px`) | `1.25rem` (`20px`) |
| `--content-max-width` | `100%` (Penuh) | `75rem` (`1200px`, rata tengah) |
| `--page-title-size` | `clamp(1.0625rem, 1rem + 0.3vw, 1.125rem)` (~18px) | `clamp(1.375rem, 1.1rem + 1.1vw, 1.75rem)` (~28px) |
| `--icon-size` | `1rem` (`16px`) | `1.125rem` (`18px`) |
| `--control-min-height` | `2.125rem` desktop / `2.75rem` sentuh | `2.5rem` desktop / `2.75rem` sentuh |
| `--theme-transition` | `150ms` (`0ms` jika `prefers-reduced-motion`) | `150ms` (`0ms` jika `prefers-reduced-motion`) |

# OmprengQ — Edukasi Gizi Harian & Kalkulator Porsi Personal MBG

Aplikasi web progresif (*Progressive Web App*/PWA) yang mengubah data menu harian **Makan Bergizi Gratis (MBG)** menjadi informasi gizi yang mudah dipahami oleh guru, siswa, dan orang tua melalui kode QR sekolah — lengkap dengan kalkulator selisih kebutuhan gizi harian yang berjalan penuh secara lokal di perangkat (*privacy-first*, tanpa mengirim data biologis anak ke server) serta kuis edukasi ruang kelas 3D.

---

## Demo Langsung & Akun Uji

<p align="center">
  <a href="https://omprengq-production.up.railway.app/">
    <img src="./docs/images/omprengq-preview.jpg" alt="Tampilan Aplikasi OmprengQ" width="100%" />
  </a>
</p>

<p align="center">
  <a href="https://omprengq-production.up.railway.app/">
    <img src="https://img.shields.io/badge/Buka%20Website%20OmprengQ-15803D?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Buka Website OmprengQ" />
  </a>
  &nbsp;
  <a href="https://omprengq-production.up.railway.app/admin/login">
    <img src="https://img.shields.io/badge/Login%20Admin-1D4ED8?style=for-the-badge&logo=lock&logoColor=white" alt="Login Admin" />
  </a>
</p>

| Peran | Email | Kata Sandi |
|---|---|---|
| **Super Admin** | `superadmin@omprengq.local` | `ganti-sandi-superadmin` |
| **Admin SPPG** | `admin.sppg@omprengq.local` | `ganti-sandi-sppg` |

> Untuk **Guru, Siswa, dan Orang Tua**, seluruh halaman menu harian sekolah, kalkulator selisih gizi lokal, dan Kuis Kelas 3D dapat langsung dibuka dari halaman utama atau pindai QR **tanpa login**.

---

## Prinsip Utama Produk

- **Privasi Pertama:** Data profil anak (usia, jenis kelamin, berat/tinggi badan, tingkat aktivitas, alergi, dan pantangan) hanya disimpan di `localStorage` browser (`mbg.profiles.v1`) dan tidak pernah dikirim ke server.
- **Aman Secara Psikologis:** Menampilkan bilah pemenuhan gizi dengan warna lembut dan bahasa positif, tanpa menghitung IMT ataupun memunculkan label status gizi klinis ("kurus", "obesitas", "stunting").
- **Tanpa Akun untuk Pengguna Akhir:** Guru, siswa, dan orang tua langsung mengakses menu sekolah lewat pindai kode QR tanpa login.
- **Satu Sumber Kebenaran (`@mbg/shared`):** Seluruh rumus BMR Schofield, AKG Permenkes No. 28/2019, kalkulasi gizi TKPI, dan rekomendasi pangan URT berada di paket bersama yang dipakai baik oleh server maupun browser offline.

---

## Fitur Utama

- **Menu Harian Publik via QR (`/s/:slug/hari-ini`, `/s/:slug/minggu`):** Otomatis menyesuaikan zona waktu sekolah (`WIB`/`WITA`/`WIT`), menyediakan **Mode Anak** & **Mode Remaja**, **Mode Presentasi Kelas** (`?mode=kelas`) untuk proyektor, serta tombol **Bagikan WA** lengkap dengan pratinjau *Open Graph* (`/api/og/s/:slug/hari-ini`).
- **Kalkulator Selisih Gizi Lokal (`/kalkulator`, `/kalkulator/profil`):** Multi-profil anak di `localStorage`, ekspor/impor berkas `profil-gizi.json`, pemilih porsi yang dimakan (`Habis` / `¾` / `½` / `¼`), peringatan alergen beserta saran protein pengganti yang aman, dan rekomendasi pangan Takaran Rumah Tangga (URT) berbasis aturan (*rule-based greedy*, deterministik, berjalan luring).
- **Kuis 3 Pintu Kelas 3D / WebXR (`/s/:slug/kelas-xr`):** Permainan kuis gizi interaktif berbasis Three.js di ruang kelas virtual Indonesia dengan soal yang dibuat otomatis dari menu sekolah hari itu (mendukung kontrol WASD/panah di desktop dan *joystick* sentuh di ponsel).
- **Gamifikasi Lokal:** Misi harian (menghabiskan sayur di ompreng, minum air putih, melengkapi buah di rumah), pelacakan *streak*, dan koleksi kartu pangan yang tersimpan lokal.
- **Dasbor Admin SPPG & Sekolah (`/admin`):** Autentikasi RBAC (`super_admin`, `sppg_admin`, `school_admin`), kelola unit SPPG dan sekolah, unduh poster QR siap cetak (PNG/SVG), kelola bahan pangan TKPI + kustom, kalender menu mingguan/bulanan dengan fitur **Salin dari Tanggal Lain**, pengaturan porsi per jenjang (`sd_low`, `sd_high`, `smp`, `sma`), serta ringkasan laporan.
- **PWA Offline-First:** Dapat dipasang ke layar utama (*Unduh Aplikasi*), melakukan *prefetch* jadwal mingguan & tabel referensi melalui Workbox, dan tetap menghitung ulang kebutuhan gizi tanpa koneksi internet.

---

## Struktur Monorepo & Tech Stack

```text
OmprengQ/
├─ apps/
│  ├─ api/              # Backend Hono + Drizzle ORM + MySQL 8 + QR generator + OG HTML
│  └─ web/              # Frontend React 19 + Vite 6 + Tailwind CSS 4 + Three.js + PWA Workbox
├─ packages/
│  └─ shared/           # Skema Zod, konstanta AKG/PAL, dan mesin gizi (BMR, gap, rekomendasi URT)
├─ docs/                # Dokumentasi dan draf proposal
└─ docker-compose.yml   # Kontainer MySQL 8.4 untuk pengembangan lokal
```

| Lapisan | Teknologi |
|---|---|
| **Monorepo & Bahasa** | pnpm workspaces, Node.js 20+, TypeScript 5.9 (`strict: true`) |
| **Frontend & PWA** | React 19, Vite 6, Tailwind CSS 4, React Router 7, TanStack Query 5, Zustand 5, React Hook Form + Zod, `vite-plugin-pwa`, Three.js |
| **Backend & Database** | Hono 4 (`@hono/node-server`, RPC client `hc`), Drizzle ORM (`mysql2`), MySQL 8.4, `argon2`, JWT cookie `httpOnly`, `qrcode` |
| **Pengujian & Kualitas** | Vitest 4, Playwright, ESLint 9, Prettier 3 |

---

## Daftar Rute Aplikasi

| Kategori | Rute | Keterangan |
|---|---|---|
| **Publik** | `/` | Beranda, pilih sekolah, dan tombol pasang PWA |
| **Publik** | `/s/:slug/hari-ini` | Menu harian sekolah, misi harian, bagikan WA, dan akses Kelas 3D |
| **Publik** | `/s/:slug/minggu` | Jadwal menu mingguan sekolah |
| **Publik** | `/s/:slug/kelas-xr` | Kuis 3 pintu di ruang kelas 3D |
| **Publik** | `/kalkulator` & `/kalkulator/profil` | Kalkulator selisih gizi lokal & kelola/ekspor/impor profil anak |
| **Publik** | `/privasi` & `/tentang` | Penjelasan privasi lokal dan sumber data gizi |
| **Admin** | `/admin/login` & `/admin` | Login & ringkasan dasbor admin |
| **Admin** | `/admin/menus` & `/admin/menus/:id` | Kalender menu, salin dari tanggal lain, dan editor porsi 4 jenjang |
| **Admin** | `/admin/schools`, `/admin/foods`, `/admin/sppg`, `/admin/reports` | Kelola sekolah & QR, bahan TKPI, unit SPPG, dan laporan |

---

## Menjalankan di Lokal

**Prasyarat:** Node.js 20+, `pnpm`, dan Docker (atau MySQL 8.4 lokal).

1. Salin `.env.example` menjadi `.env`, lalu sesuaikan nilai `DATABASE_URL`, `JWT_SECRET`, `APP_BASE_URL`, dan kredensial seed awal:

```bash
cp .env.example .env
```

2. Nyalakan database MySQL 8.4, pasang dependensi, jalankan migrasi + seed data referensi (AKG, TKPI, pangan URT, dan data awal), lalu jalankan server pengembangan:

```bash
docker compose up -d
pnpm install
pnpm db:migrate
pnpm db:seed
pnpm dev
```

- Web dev server: `http://localhost:5173`
- API server: `http://localhost:3000`

---

## Panduan Uji Cepat

1. **Masuk Admin:** Buka `https://omprengq-production.up.railway.app/admin/login` (atau `http://localhost:5173/admin/login` jika berjalan lokal) lalu masuk menggunakan akun **Super Admin** atau **Admin SPPG** pada tabel di atas.
2. **Kelola Sekolah & QR:** Buka **Sekolah & QR** (`/admin/schools`) untuk melihat daftar sekolah aktif dan mengunduh kode QR (PNG/SVG).
3. **Susun atau Salin Menu:** Buka **Menu Harian** (`/admin/menus`), pilih tanggal yang masih kosong, lalu pilih **Isi Menu** atau **Salin** dari menu tanggal lain, atur gram per jenjang, dan klik **Publikasikan**.
4. **Coba Pengalaman Siswa & Orang Tua:** Buka tautan sekolah (`/s/:slug/hari-ini`), coba **Bagikan WA**, buka **Main Kuis Kelas 3D** (`/s/:slug/kelas-xr`), lalu masuk ke **Kalkulator Gizi** (`/kalkulator`) untuk mengisi profil lokal dan melihat rekomendasi pangan URT.

---

## Pengujian & Verifikasi

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

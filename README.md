# Tuntas

**Laporan tidak boleh hilang.** Setiap laporan punya pemilik, tenggat, dan bukti selesai.

Tuntas adalah sistem akuntabilitas *closed-loop* untuk laporan kampus (fasilitas rusak, kebersihan, layanan administrasi, dan jalur rahasia). Mahasiswa melapor ≤30 detik lewat QR, AI menyarankan kategori dan unit, SLA ditegakkan dengan eskalasi otomatis, dan laporan baru dianggap tuntas setelah pelapor sendiri mengonfirmasi.

- Laravel 13 (API JSON, Sanctum Bearer, PostgreSQL + `pg_trgm`, queue & scheduler)
- React 19 + TypeScript + Vite (PWA, TanStack Query, Recharts, Leaflet)
- Design system: `design/design-system.html` dan `design/brand-book-a4.pdf`
- Made by TIK for PNJ: logo di `frontend/public/brand/`, teks kredit di `frontend/src/config/brand.ts`

## Jalankan cepat

Butuh: PHP 8.3+ (ekstensi pdo_pgsql, gd), Composer, Node 20+, Docker (untuk Postgres) atau PostgreSQL lokal.

```bash
docker compose up -d                       # Postgres di localhost:5433 (user/pass/db: tuntas)
cd backend
cp .env.example .env && composer install && php artisan key:generate
php artisan storage:link
php artisan migrate:fresh --seed           # data demo: gedung, ruang, ±220 laporan 90 hari
cd ../frontend
cp .env.example .env && npm install
cd .. && bash scripts/dev.sh               # API :8000, queue, scheduler, frontend :5173
```

Buka http://localhost:5173. Mode demo aktif (`DEMO_MODE=true`): tombol **Masuk sebagai...** di halaman Masuk, dan panel demo tersembunyi lewat **Ctrl+Shift+D** (maju waktu, laporan masuk live, reset data).

> Port 5173 sudah dipakai? Jalankan `FRONTEND_PORT=5174 bash scripts/dev.sh` dan set `FRONTEND_URL=http://localhost:5174` di `backend/.env` (dipakai untuk tautan petugas & QR). Dalam `APP_ENV=local`, CORS menerima semua port localhost.

Database sudah berisi dan hanya ingin menambah gedung baru dari `config/campus.php`:

```bash
cd backend && php artisan migrate && php artisan db:seed --class=CampusBuildingsSeeder
```

## Akun demo (kata sandi `password`)

| Peran | Email |
|---|---|
| Mahasiswa | mahasiswa@tuntas.test |
| PIC Sarpras | pic.sarpras@tuntas.test |
| PIC Kebersihan | pic.kebersihan@tuntas.test |
| Admin BAAK | admin.baak@tuntas.test |
| Kepala unit (Sarpras) | kepala.unit@tuntas.test |
| Teknisi | teknisi@tuntas.test |
| Pimpinan | pimpinan@tuntas.test |
| Satgas PPKPT | satgas@tuntas.test |
| Admin kampus | admin@tuntas.test |

## Kunci di `.env` dan perilaku tanpa kunci

| Kunci | Fungsi | Jika kosong |
|---|---|---|
| `ANTHROPIC_API_KEY` | Triase AI multimodal (`AI_MODEL`) dan insight mingguan (`AI_INSIGHT_MODEL`) | Triase berbasis aturan (kata kunci + aset); insight berbasis template. UI memberi label "Saran otomatis (aturan)" / "Insight otomatis (aturan)". |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET` | Bot pelaporan + notifikasi status + digest pimpinan | Bot nonaktif, semua panggilan Telegram jadi no-op. |

## Perintah berguna

```bash
php artisan test                 # tes fitur (SQLite in-memory, driver fallback)
php artisan tuntas:escalate      # jalankan eskalasi SLA sekarang (scheduler: tiap menit)
php artisan tuntas:insights      # buat insight mingguan (scheduler: Senin 07.00)
php artisan telegram:poll        # bot Telegram tanpa URL publik (development)
bash scripts/smoke.sh <API_URL>  # smoke test API setelah deploy
cd frontend && npm run build     # tsc + build PWA
```

## Dokumen

- `docs/DEMO_SCRIPT.md`: cerita demo 3-5 menit
- `docs/PITCH_NOTES.md`: masalah, pembeda, arsitektur, metrik, roadmap, daftar jujur mock vs nyata
- `docs/API_CONTRACT.md`, `docs/DECISIONS.md`, `docs/PROGRESS.md`, `docs/DEPLOY.md`

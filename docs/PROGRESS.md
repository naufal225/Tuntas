# Progres

Status per 27 Nov 2026.

## L0: Closed loop (selesai)
- [x] Auth Sanctum (Bearer), 7 peran, akun seed, "Masuk sebagai..." (`/demo/login-as`)
- [x] Wizard 3 langkah mobile-first: unggah dari galeri atau kamera (kompres klien), keterangan (opsional bila ada foto), lokasi berjenjang + ruangan diketik pelapor, tinjau saran AI, anonim, persetujuan
- [x] Slip sukses dengan kode pelacakan + QR
- [x] Lacak tanpa login: langkah gaya lacak paket, timeline animasi, thread balasan, konfirmasi/buka kembali + rating, banding
- [x] Laporan Saya (+ laporan yang didukung, lencana)
- [x] Inbox admin: tabel + kanban, filter, polling 10 detik, sorot laporan baru, aksi massal, pintasan keyboard, drawer detail, status termasuk menunggu anggaran/ditolak, penugasan, balasan publik vs internal, template, foto bukti

## L1: Pembeda utama (selesai)
- [x] QR per ruang/aset `/q/:code` + halaman Aset & QR + lembar QR A4
- [x] SLA + eskalasi 75/100/150% (scheduler + `tuntas:escalate`), badge hitung mundur, event timeline, notifikasi in-app
- [x] Cek duplikat (pg_trgm) + "Saya juga" + banner "sedang dalam perbaikan"
- [x] Dasbor pimpinan (KPI dengan `percentile_cont`, tren, kategori, peta hotspot, kinerja unit, eskalasi, aset berulang)
- [x] Papan akuntabilitas publik
- [x] AI triage di wizard dan detail admin

## L2: Wow & realisme (selesai)
- [x] Tautan petugas tanpa login + bagikan via WhatsApp, sekali pakai, kedaluwarsa
- [x] Layanan administrasi: katalog SOP + dokumen + estimasi, tiket dengan checklist dokumen, SLA ikut estimasi
- [x] Jalur rahasia + inbox Satgas (terenkripsi, audit log)
- [x] Peta Leaflet + fallback kartu gedung; halaman "Di sekitar saya"
- [x] Insight mingguan (AI / aturan) + digest 5 laporan terlama (Telegram bila aktif)
- [x] PWA installable, draf otomatis (IndexedDB), antrean kirim offline
- [x] Panel demo (Ctrl+Shift+D): maju waktu, laporan masuk live, reset, masuk sebagai

## L3: Perluasan (selesai, kecuali catatan)
- [x] Bot Telegram (webhook + `telegram:poll`): foto + caption → triase → pilih gedung/ruang → kode pelacakan; notifikasi status ke chat
- [x] Ekspor CSV (laporan, KPI unit) + halaman ringkasan eksekutif siap cetak
- [x] Gamifikasi ringan: lencana "Kampus Peduli" (hanya laporan yang dikonfirmasi), lencana unit tercepat/paling tepat waktu
- [x] Preferensi aksesibilitas: tema, kontras tinggi, ukuran teks
- [x] Kit deploy (`deploy/`, `docs/DEPLOY.md`), `scripts/dev.sh`, `scripts/smoke.sh`
- [ ] Playwright smoke test end-to-end (tidak dikerjakan; alur demo diverifikasi manual di browser, lihat di bawah)

## L4: Dokumentasi
- [x] Arsitektur target + roadmap di `docs/PITCH_NOTES.md`

## Verifikasi
- `php artisan test`: 12 tes fitur lulus (pembuatan laporan, transisi valid/invalid, bukti wajib, konfirmasi/buka ulang/tutup otomatis, eskalasi berjenjang, jeda SLA menunggu anggaran, anonimitas, akses sensitif, token petugas, duplikat, fallback AI, papan publik)
- `npx tsc -b`, `npm run lint` (hanya peringatan), `npm run build`: lulus
- `scripts/smoke.sh`: lulus
- Alur demo dicoba di browser (mobile 390px + desktop): QR → lapor → duplikat → kirim → admin tugaskan → tautan petugas → mulai/selesai + foto → pelapor konfirmasi 5★ → dasbor pimpinan → maju waktu (eskalasi 10 → 15)

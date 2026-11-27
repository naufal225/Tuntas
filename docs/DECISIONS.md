# Keputusan teknis

Dicatat agar juri dan tim bisa melihat *mengapa*, bukan hanya *apa*.

| # | Keputusan | Alasan |
|---|---|---|
| 1 | **Postgres lewat Docker di port 5433** | Port 5432 dipakai PostgreSQL lokal yang kredensialnya tidak diketahui. Docker menghindari bentrok dan bisa direproduksi (`docker compose up -d`). |
| 2 | **Bahasa visual mengikuti referensi "kertas & tinta"** (tinta #16302B, kertas #F4EFE4, marigold #F2B705; Bricolage Grotesque, Plus Jakarta Sans, DM Mono) | Diminta mengikuti desain di localhost:5173. Teal/indigo tua + satu aksen hangat dari brief terpenuhi oleh tinta hijau tua + marigold. Lihat `design/`. |
| 3 | **CSS token + komponen sendiri, bukan Tailwind + shadcn** | Design system referensi sudah berbentuk token CSS dan kelas komponen; memindahkannya 1:1 lebih cepat dan lebih setia daripada menerjemahkan ke utilitas Tailwind dalam satu malam. Komponen aksesibel (modal, drawer, segmented, chips) ditulis langsung dengan pola ARIA yang sama. |
| 4 | **Tanpa framer-motion** | Animasi halus (reveal, timeline, pulse langkah aktif) cukup dengan CSS keyframes dan otomatis menghormati `prefers-reduced-motion`. Bundle lebih kecil. |
| 5 | **Fetch wrapper + TanStack Query, tanpa react-hook-form** | Form di aplikasi ini pendek; validasi utama ada di server (Form Request) dan error per-field ditampilkan dari respons 422. Mengurangi dependensi. |
| 6 | **Satu `ReportStatusMachine`** | Semua transisi, jeda SLA, cap waktu, dan event timeline di satu tempat; diuji otomatis. |
| 7 | **SLA aktif = respons dulu, lalu penyelesaian** | Eskalasi dihitung terhadap tenggat respons sampai ada tanggapan pertama staf, lalu terhadap tenggat penyelesaian (level direset). Jeda (`waiting_budget`, `rejected`) menggeser kedua tenggat sebesar durasi jeda. |
| 8 | **Estimasi layanan administrasi dihitung 24 jam × hari kerja** | Penyederhanaan untuk PoC (tanpa kalender libur). Dicatat sebagai pekerjaan lanjutan. |
| 9 | **Deskripsi laporan sensitif di kolom terpisah ber-cast `encrypted`** | Laravel tidak bisa mengenkripsi kolom secara kondisional; kolom `sensitive_description` selalu terenkripsi, kolom `description` kosong untuk laporan sensitif. |
| 10 | **Laporan sensitif anonim tidak ditautkan ke akun** | Perangkat bisa dipakai bersama; satu-satunya kunci adalah kode pelacakan. |
| 11 | **Anonimitas ditegakkan di `ReportResource`** (mode staff/satgas/reporter/public) | Bukan di frontend. Staf juga tidak pernah menerima `tracking_code` karena itu kunci pelapor. Diuji di `PrivacyAndAccessTest`. |
| 12 | **Deteksi duplikat dua driver** | `pgsql`: `similarity()` pg_trgm + bobot lokasi/aset/kategori, indeks GIN. `generic`: overlap token di PHP (dipakai tes SQLite). Pilih via `DUPLICATE_DRIVER`. |
| 13 | **Median dengan `percentile_cont`** di Postgres, fallback PHP di driver lain | Sesuai brief, dan tes tetap jalan di SQLite. |
| 14 | **Klien Anthropic via HTTP langsung** (`Illuminate\Http\Client`) | Sesuai brief; JSON ketat divalidasi terhadap enum dan daftar unit; retry sekali bila JSON rusak; fallback aturan bila gagal atau kunci kosong. |
| 15 | **"Maju waktu" menggeser waktu data, bukan jam server** | `created_at`, tenggat, dan event laporan terbuka dimundurkan N jam lalu eskalasi dijalankan, sehingga juri melihat eskalasi sungguhan tanpa memalsukan jam sistem. Hanya ada saat `DEMO_MODE=true`. |
| 16 | **Pelaporan "Saya juga" anonim memakai sidik jari** (hash IP + user agent + id laporan) | Mencegah dukungan ganda tanpa memaksa login. |
| 17 | **Tautan petugas: token acak 40 karakter, berlaku 48 jam, sekali pakai untuk "Selesai"** | Petugas lapangan tidak perlu akun; tautan dibagikan lewat `wa.me` (bukan WhatsApp Business API, yang masuk roadmap). |
| 18 | **Foto dikompres di klien dan di-encode ulang di server dengan GD** | Hemat kuota mahasiswa; re-encode menghapus EXIF/GPS. Nama file acak. |
| 19 | **Seed gambar dibuat lokal dengan GD** | Tidak ada unduhan internet saat seeding; semua data fiktif. |
| 20 | **Port dev 5174 di mesin pengembangan** | Port 5173 sudah dipakai aplikasi lain; `FRONTEND_URL` disesuaikan di `.env` lokal. Default contoh tetap 5173. |

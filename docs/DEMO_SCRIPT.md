# Cerita demo (3-5 menit)

**Persiapan (5 menit sebelum tampil)**

1. `php artisan migrate:fresh --seed` (atau panel demo → *Reset data demo*), lalu `bash scripts/dev.sh`.
2. Cetak QR dari **Admin → Aset & QR → Cetak lembar QR** (filter Gedung PUT), atau buka langsung `/q/AC-PUT204-01` di HP.
3. Siapkan dua jendela: **HP/mode mobile** (mahasiswa & teknisi, tanpa login) dan **laptop** (admin, pimpinan).
4. Siapkan satu foto AC (atau pakai foto apa saja).

| QR | Isi |
|---|---|
| `AC-PUT204-01` | AC Kelas 2.04, Gedung PUT: aset yang **rusak berulang** (bintang demo) |
| `PUT-204` | Ruang Kelas 2.04 (ada proyektor yang sedang dikerjakan → banner "sedang dalam perbaikan") |
| `GSG-T1` | Toilet Lt.1 Gedung Serba Guna |
| `PUT-T2` | Toilet Lt.2 PUT (contoh unit Kebersihan yang sering terlambat) |

Gedung yang ruangannya belum terdaftar (PUT, A, Y, K, L, M, Q, Masjid, Parkir & Poliklinik, Pusgiwa) tidak punya QR: pilih gedungnya di wizard, lalu pelapor mengetik ruangannya.

Kode pelacakan tetap untuk demo: **`DEMO-AC24`** (laporan AC bocor yang sudah ada sebelumnya, dari pelapor anonim).

---

## Alur

**0. Pembuka (20 detik)**: Landing. "Masalahnya bukan tidak ada tempat lapor, tapi laporan hilang: tidak jelas ke siapa, tidak ada kabar, ditutup tanpa beres." Tunjuk cuplikan papan akuntabilitas.

**1. Scan QR → lapor (40 detik)**: HP: scan QR `AC-PUT204-01`. Lokasi dan aset **terisi otomatis**. Tekan **Unggah foto** atau **Ambil foto**, tulis "AC bocor, airnya netes ke meja depan dekat stop kontak" (keterangan boleh dikosongkan bila ada foto). Lanjut.

**2. AI triage + duplikat (40 detik)**: Langkah 3 menampilkan saran kategori, urgensi, unit (badge *Saran AI* bila kunci aktif, *Saran otomatis (aturan)* bila tidak), **peringatan risiko keselamatan** (air dekat listrik). Di atasnya: **"Sudah ada laporan serupa"**.
- Tekan **Saya juga** → dukungan tercatat, prioritas laporan induk naik.
- (Alternatif: *Masalah saya berbeda* → slip laporan + QR pelacakan, waktu kirim tercatat dalam detik.)

**3. Admin (50 detik)**: Laptop, masuk sebagai **PIC Sarpras**. Inbox terurut **prioritas** (urgensi + jumlah yang mengalami + umur + dampak), countdown SLA berwarna, badge "lewat tenggat". Buka laporan AC → banner **Akar masalah: AC-PUT204-01 sudah dilaporkan N× dalam 60 hari**. Tugaskan ke *Pak Joko*, tekan **Buat tautan petugas** → **Bagikan via WhatsApp** (tunjukkan teks wa.me).

**4. Teknisi (30 detik)**: HP, buka tautan petugas (tanpa login): satu layar, dua tombol besar. **Mulai kerjakan** → **Selesai + foto bukti**.

**5. Pelapor konfirmasi (30 detik)**: Buka `/lacak/DEMO-AC24` (atau kode dari slip). Timeline gaya lacak paket sudah bergerak; muncul **"Petugas bilang sudah selesai. Benar begitu?"** dengan foto bukti. Tekan **Sudah beres** + 5 bintang. (Sebut: kalau belum beres bisa **dibuka kembali**; tanpa tanggapan ditutup otomatis 72 jam dan *tidak* dihitung sebagai kepuasan.)

**6. Pimpinan (40 detik)**: Masuk sebagai **Pimpinan**. KPI (tepat tenggat, median respons, kepuasan, buka ulang, akurasi AI), tren mingguan, hotspot gedung di peta, **aset bermasalah berulang** dengan rekomendasi ganti, kinerja unit (Kebersihan sering terlambat, UPT TIK tercepat), **insight mingguan** (tekan *Buat insight baru*).

**7. Maju waktu (30 detik)**: **Ctrl+Shift+D** → *Maju 6 jam* (atau 24). Toast: "N pengingat, N eskalasi". Angka *Perlu perhatian sekarang* dan daftar eskalasi berubah live; di timeline laporan muncul "Tenggat terlewati, naik ke kepala unit". Opsional: *Buat laporan masuk (live)* → baris baru menyala di inbox.

**8. Penutup (30 detik)**: Buka **/akuntabilitas** (publik, tanpa login): skor per unit, laporan terbuka tertua, tanpa nama staf. Sebut **jalur rahasia** (`/sensitif`: anonim, terenkripsi, hanya Satgas PPKPT, tidak masuk dasbor/peta) dan **layanan administrasi** (`/layanan`: SOP + dokumen + estimasi hari sebelum membuat tiket). Tagline: *Laporan tidak boleh hilang.*

## Akun demo (kata sandi `password`)

mahasiswa@tuntas.test · pic.sarpras@tuntas.test · pic.kebersihan@tuntas.test · admin.baak@tuntas.test · kepala.unit@tuntas.test · teknisi@tuntas.test · pimpinan@tuntas.test · satgas@tuntas.test · admin@tuntas.test

Akun mahasiswa demo punya satu laporan berstatus *Selesai, cek dulu* (lampu ruang baca) untuk menunjukkan konfirmasi dari *Laporan Saya*.

## Jika ada yang macet

- Data berantakan setelah latihan → panel demo → **Reset data demo** (±15 detik), lalu masuk lagi.
- Peta tidak tampil (offline) → kartu gedung tampil otomatis sebagai pengganti.
- Tanpa internet → triase tetap jalan (aturan), laporan yang dibuat offline masuk antrean dan terkirim otomatis saat online.

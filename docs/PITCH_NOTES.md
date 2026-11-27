# Catatan pitch: Tuntas

## Masalah

Kampus tidak kekurangan tempat lapor. Yang hilang adalah *tindak lanjutnya*:

1. Mahasiswa **bingung melapor ke siapa**.
2. Laporan menjadi **kotak hitam**: tidak ada kabar status.
3. Laporan **ditutup tanpa tuntas**: kualitas tindak lanjut tidak konsisten (di SP4N-LAPOR! sebagian aduan ditutup tanpa solusi tuntas, dan rating dari pengadu minim).
4. Mahasiswa **takut dan tidak percaya**: pembalasan, stigma, dan ragu hasilnya.
5. Aplikasi yang ada umumnya hanya **form + status oleh admin**. Prioritas dan SLA otomatis sudah jadi baseline, bukan pembeda.

**Posisi:** Tuntas bukan kotak pengaduan digital, melainkan **sistem akuntabilitas closed-loop**. *Laporan tidak boleh hilang. Setiap laporan punya pemilik, tenggat, dan bukti selesai.*

## Pembeda (semua bisa didemokan)

| # | Pembeda | Menjawab masalah |
|---|---|---|
| 1 | Lapor ≤30 detik via **QR di ruangan/aset** (lokasi & aset otomatis), unggah atau ambil foto | 1 |
| 2 | **AI triage multimodal** (foto + teks → jenis, kategori, urgensi, unit, ringkasan, risiko keselamatan) sebagai saran yang bisa diedit, dengan fallback aturan yang diberi label jujur | 1 |
| 3 | **Deteksi duplikat** sebelum kirim + "Saya juga mengalami ini" (pg_trgm + lokasi/aset) | 2, beban petugas |
| 4 | **SLA + eskalasi berjenjang** 75% → 100% → 150% (PIC → kepala unit → pimpinan), dengan "maju waktu" untuk demo | 2, 3 |
| 5 | **Pelapor yang menutup**: konfirmasi/buka kembali + rating; tutup otomatis 72 jam *tidak* dihitung puas | 3 |
| 6 | **Papan akuntabilitas publik** per unit (tanpa nama staf) | 3, 4 |
| 7 | **Analisis akar masalah**: aset ≥3 laporan/60 hari → rekomendasi ganti; **insight mingguan AI** dari data agregat | 3 |
| 8 | **Tautan petugas tanpa login** + bagikan via `wa.me` | adopsi lapangan |
| 9 | **Jalur rahasia** terpisah: anonim, terenkripsi, hanya Satgas PPKPT, kontak darurat | 4 |
| 10 | **Layanan administrasi**: katalog SOP + dokumen + estimasi hari sebelum tiket (deflection), SLA ikut estimasi | 1 |
| 11 | **Status jujur**: "Menunggu anggaran" dan "Ditolak + alasan" menjeda SLA; pelapor boleh banding | 2, 4 |

## Arsitektur

```mermaid
flowchart LR
  subgraph Mahasiswa
    QR[QR ruang/aset] --> PWA
    TG[Bot Telegram] --> API
    PWA[PWA React<br/>offline draft & outbox] --> API
  end
  subgraph Petugas
    WA[Tautan wa.me] --> TASK[Halaman tugas<br/>tanpa login] --> API
  end
  subgraph Kampus
    ADMIN[Inbox PIC<br/>tabel/kanban] --> API
    LEAD[Dasbor pimpinan] --> API
    SATGAS[Inbox Satgas] --> API
  end
  API[Laravel API<br/>Sanctum, Policies,<br/>Rate limit] --> SM[ReportStatusMachine]
  API --> TRI[TriageService]
  TRI -->|kunci ada| CLAUDE[(Anthropic<br/>Messages API)]
  TRI -->|fallback| RULES[RuleBasedTriage]
  API --> DUP[DuplicateDetector<br/>pg_trgm / generic]
  SCHED[Scheduler tiap menit] --> ESC[EscalationService<br/>75/100/150% + auto-close 72j]
  SCHED --> INS[InsightService mingguan]
  SM --> DB[(PostgreSQL)]
  ESC --> DB
  ESC --> NOTIF[Notifikasi in-app<br/>+ Telegram]
  PUBLIC[Papan akuntabilitas publik] --> API
```

Status laporan:

```mermaid
stateDiagram-v2
  [*] --> submitted
  submitted --> verified
  submitted --> assigned
  submitted --> rejected: wajib alasan
  submitted --> duplicate: digabung
  verified --> assigned
  verified --> waiting_budget: SLA dijeda
  assigned --> in_progress
  assigned --> waiting_budget
  in_progress --> resolved: wajib foto bukti
  waiting_budget --> assigned: SLA lanjut
  resolved --> closed: pelapor setuju / otomatis 72 jam
  resolved --> reopened: pelapor bilang belum beres
  reopened --> assigned
  rejected --> verified: banding diterima
  closed --> [*]
```

## Metrik dampak yang diukur sistem (otomatis, tanpa input manual)

- **% selesai tepat tenggat** per unit dan kampus (+ perubahan terhadap periode sebelumnya)
- **Median waktu respons** dan **median waktu selesai** (`percentile_cont`)
- **Kepuasan pelapor** (hanya dari konfirmasi nyata; tutup otomatis dikecualikan)
- **Tingkat buka ulang** (indikator kualitas "selesai")
- **Akurasi saran AI** (% saran diterima tanpa diubah)
- **Eskalasi aktif**, **laporan terbuka tertua** per unit
- **Aset bermasalah berulang** (frekuensi & interval kerusakan) → dasar usulan anggaran penggantian
- **Waktu lapor** (detik dari membuka wizard sampai terkirim)

## Roadmap (L4: arsitektur target, belum dikode)

```mermaid
flowchart TB
  NOW[Sekarang: PoC Tuntas] --> A[Registri aset lengkap<br/>riwayat servis, garansi, vendor]
  A --> B[Prediksi perawatan<br/>dari interval kerusakan]
  NOW --> C[SSO kampus<br/>SAML/OIDC + data NIM]
  NOW --> D[WhatsApp Business API resmi<br/>notifikasi & lapor via WA]
  NOW --> E[Integrasi sistem anggaran<br/>status 'menunggu anggaran' otomatis]
  NOW --> F[Indoor floor-plan<br/>pin laporan di denah lantai]
  NOW --> G[Kalender hari kerja & libur<br/>untuk SLA layanan administrasi]
```

## Daftar jujur: nyata vs mock

| Fitur | Status |
|---|---|
| Lapor (web, QR), unggah/ambil foto terkompresi (cukup foto saja), ruangan diketik pelapor, anonim | **Nyata** |
| Pin peta gedung PUT, A, Y, K, L, M, Q, Masjid, Parkir & Poliklinik, Pusgiwa | **Belum ada**: koordinat belum diisi |
| AI triage & insight mingguan | **Nyata** bila `ANTHROPIC_API_KEY` diisi (memanggil Messages API, multimodal). Tanpa kunci: **aturan**, diberi label "Saran otomatis (aturan)" / "Insight otomatis (aturan)". |
| Deteksi duplikat | **Nyata** (pg_trgm di Postgres; fallback token di driver lain) |
| SLA, eskalasi, notifikasi in-app, tutup otomatis 72 jam | **Nyata** (scheduler tiap menit) |
| "Maju waktu" | **Alat demo** (hanya `DEMO_MODE`): menggeser stempel waktu data, lalu menjalankan eskalasi sungguhan |
| "Buat laporan masuk (live)" | **Alat demo**: membuat laporan nyata dari contoh teks + gambar placeholder |
| Tautan petugas + WhatsApp | **Nyata** (tautan `wa.me`, bukan WhatsApp Business API) |
| Bot Telegram | **Nyata** bila token diisi (webhook + `telegram:poll`); tidak didemokan tanpa token |
| Papan akuntabilitas, dasbor, peta, ekspor CSV, ringkasan cetak | **Nyata** dari data |
| Data kampus, laporan, nama orang | **Fiktif** (seeder), gambar placeholder dibuat lokal |
| PWA installable + draf offline + antrean kirim | **Nyata** (service worker, IndexedDB) |
| Registri aset lengkap, SSO, WA Business API, integrasi anggaran, denah lantai | **Roadmap** (L4) |

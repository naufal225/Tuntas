import { useQuery } from '@tanstack/react-query'
import { ArrowRight, BarChart3, Camera, CheckCircle2, Clock, FileText, Lock, QrCode, RotateCcw, Search, ShieldCheck, Sparkles, Users } from 'lucide-react'
import { Link } from 'react-router-dom'
import { PnjLogo } from '../components/CampusCredit'
import { brand } from '../config/brand'
import { api } from '../lib/api'
import { humanDuration, pct } from '../lib/format'
import { useTitle } from '../lib/hooks'

interface Board {
  units: { unit: { id: number; name: string }; on_time_rate: number | null; median_response_seconds: number | null; avg_rating: number | null; open: number; badges: string[] }[]
  totals: { total_30d: number; open: number; on_time_rate: number | null; median_response_seconds: number | null; avg_rating: number | null; closed_by_reporter_30d: number }
}

export default function Landing() {
  useTitle('')
  const board = useQuery({
    queryKey: ['accountability'],
    queryFn: () => api<{ data: Board }>('/public/accountability').then((r) => r.data),
  })
  const t = board.data?.totals

  return (
    <div className="page">
      <div className="stack-lg">
        <section className="hero reveal">
          <div className="hero-campus">
            <PnjLogo size={44} />
            <b>{brand.campus}</b>
          </div>
          <span className="kicker">
            <ShieldCheck size={15} /> Sistem akuntabilitas laporan kampus
          </span>
          <h1>
            Laporan tidak boleh hilang. Setiap laporan punya <em>pemilik, tenggat, dan bukti selesai.</em>
          </h1>
          <p>Foto masalahnya, kirim dalam 30 detik, lalu pantau seperti melacak paket. Laporan baru dianggap tuntas setelah kamu sendiri yang bilang beres.</p>
          <div className="cta">
            <Link to="/lapor" className="btn btn-accent btn-lg">
              <Camera size={20} /> Lapor sekarang
            </Link>
            <Link to="/lacak" className="btn btn-ghost btn-lg">
              <Search size={18} /> Lacak laporan
            </Link>
          </div>
          <div className="proof">
            <span>
              <QrCode size={15} /> Scan QR di ruangan
            </span>
            <span>
              <Lock size={15} /> Bisa anonim
            </span>
            <span>
              <Clock size={15} /> Tenggat jelas, eskalasi otomatis
            </span>
          </div>
        </section>

        {/* Live public numbers */}
        <section className="stack reveal reveal-2" aria-label="Cuplikan papan akuntabilitas">
          <div className="row-between">
            <div>
              <span className="cap">30 hari terakhir · data langsung</span>
              <h2 style={{ fontSize: '1.5rem', marginTop: 2 }}>Kampus ini bisa dimintai pertanggungjawaban</h2>
            </div>
            <Link to="/akuntabilitas" className="btn btn-ghost btn-sm">
              Papan akuntabilitas <ArrowRight size={16} />
            </Link>
          </div>
          <div className="stat-grid">
            {[
              ['Laporan masuk', t ? String(t.total_30d) : null, 'dalam 30 hari'],
              ['Tepat waktu', t ? pct(t.on_time_rate) : null, 'diselesaikan sebelum tenggat'],
              ['Respons pertama', t ? humanDuration(t.median_response_seconds) : null, 'median'],
              ['Dikonfirmasi pelapor', t ? String(t.closed_by_reporter_30d) : null, `rating rata-rata ${t?.avg_rating?.toLocaleString('id-ID') ?? '-'}`],
            ].map(([label, value, hint]) => (
              <div key={label} className="card stat">
                <span className="label">{label}</span>
                {value === null ? <span className="skeleton" style={{ display: 'block', height: 30, width: 80, marginTop: 6 }} /> : <strong>{value}</strong>}
                <span className="small muted">{hint}</span>
              </div>
            ))}
          </div>
          {board.data && (
            <div className="card">
              {board.data.units
                .filter((u) => u.on_time_rate !== null)
                .slice(0, 5)
                .map((u) => (
                  <div key={u.unit.id} className="row-between" style={{ padding: '12px 18px', borderBottom: '1px dashed var(--line)' }}>
                    <b className="grow" style={{ minWidth: 120 }}>
                      {u.unit.name} {u.badges.map((b) => <span key={b} className="badge badge-accent" style={{ marginLeft: 6 }}>{b}</span>)}
                    </b>
                    <div style={{ width: 'min(260px, 40vw)' }} className="row">
                      <div className="bar grow">
                        <i style={{ width: pct(u.on_time_rate), background: (u.on_time_rate ?? 0) >= 0.8 ? 'var(--ok)' : (u.on_time_rate ?? 0) >= 0.6 ? 'var(--c4)' : 'var(--hot)' }} />
                      </div>
                      <span className="mono small" style={{ width: 42, textAlign: 'right' }}>{pct(u.on_time_rate)}</span>
                    </div>
                  </div>
                ))}
            </div>
          )}
        </section>

        <section className="stack reveal reveal-3">
          <h2 style={{ fontSize: '1.5rem' }}>Bukan kotak pengaduan. Sebuah janji yang ditepati.</h2>
          <div className="feature-grid">
            <div className="card feature">
              <span className="ico-tile"><QrCode size={20} /></span>
              <h3>Lapor dalam 30 detik</h3>
              <p>Scan QR di ruangan atau aset. Lokasi terisi otomatis, AI menyarankan kategori dan unit tujuan. Kamu cukup memotret dan bercerita.</p>
            </div>
            <div className="card feature">
              <span className="ico-tile"><Users size={20} /></span>
              <h3>Tidak ada laporan ganda</h3>
              <p>Masalah yang sama terdeteksi sebelum dikirim. Tekan "Saya juga" supaya prioritasnya naik, bukan antre di tumpukan.</p>
            </div>
            <div className="card feature">
              <span className="ico-tile"><Clock size={20} /></span>
              <h3>Tenggat yang ditegakkan</h3>
              <p>Setiap laporan punya SLA. Lewat tenggat, sistem otomatis naik ke kepala unit lalu pimpinan. Tidak ada yang tertimbun.</p>
            </div>
            <div className="card feature">
              <span className="ico-tile"><CheckCircle2 size={20} /></span>
              <h3>Selesai kata pelapor</h3>
              <p>Petugas wajib foto bukti. Kamu yang menutup laporan, atau membukanya lagi kalau belum beres.</p>
            </div>
            <div className="card feature">
              <span className="ico-tile"><RotateCcw size={20} /></span>
              <h3>Akar masalah, bukan tambal sulam</h3>
              <p>AC yang rusak lima kali diangkat ke pimpinan sebagai rekomendasi penggantian, lengkap dengan datanya.</p>
            </div>
            <div className="card feature">
              <span className="ico-tile"><Sparkles size={20} /></span>
              <h3>Jujur soal kendala</h3>
              <p>"Menunggu anggaran" dan "Ditolak + alasan" lebih baik daripada diam. Tenggat dijeda dengan terbuka.</p>
            </div>
          </div>
        </section>

        <section className="grid-3 reveal reveal-4">
          <Link to="/sensitif" className="card card-pad stack-sm" style={{ textDecoration: 'none', background: '#16302b', color: '#fffdf8', borderColor: '#16302b' }}>
            <Lock size={22} color="#f2b705" />
            <b style={{ fontSize: '1.05rem' }}>Jalur rahasia</b>
            <span className="small" style={{ color: '#c9d4cf' }}>Perundungan, pelecehan, atau ancaman. Hanya dibaca Satgas PPKPT, anonim penuh.</span>
          </Link>
          <Link to="/layanan" className="card card-pad stack-sm" style={{ textDecoration: 'none' }}>
            <FileText size={22} />
            <b style={{ fontSize: '1.05rem' }}>Layanan administrasi</b>
            <span className="small muted">Legalisir, surat aktif, KRS, UKT: cek SOP dan dokumen dulu, sering selesai tanpa tiket.</span>
          </Link>
          <Link to="/akuntabilitas" className="card card-pad stack-sm" style={{ textDecoration: 'none' }}>
            <BarChart3 size={22} />
            <b style={{ fontSize: '1.05rem' }}>Papan akuntabilitas</b>
            <span className="small muted">Kinerja tiap unit terbuka untuk semua: kecepatan, ketepatan waktu, dan kepuasan.</span>
          </Link>
        </section>
      </div>
    </div>
  )
}

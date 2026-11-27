import { useQuery } from '@tanstack/react-query'
import { Award, Building2, Info, Timer } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Empty, ErrorState, SkeletonList, StatusBadge } from '../components/ui'
import { api, errorMessage } from '../lib/api'
import { formatDateTime, humanDuration, pct } from '../lib/format'
import { useTitle } from '../lib/hooks'
import type { Status } from '../lib/types'
import './public.css'

interface UnitRow {
  unit: { id: number; name: string }
  total: number
  open: number
  resolved: number
  on_time_rate: number | null
  median_response_seconds: number | null
  avg_rating: number | null
  breaching_now: number
  oldest_open: { code: string; title: string; status: Status; building: string | null; age_seconds: number } | null
  badges: string[]
}

interface Board {
  units: UnitRow[]
  buildings: { building: { id: number; name: string; code: string }; open: number; total_90d: number }[]
  totals: {
    total_30d: number
    open: number
    on_time_rate: number | null
    median_response_seconds: number | null
    avg_rating: number | null
    closed_by_reporter_30d: number
  }
  generated_at: string
}

function rateColor(rate: number | null): string {
  if (rate === null) return 'var(--line-strong)'
  if (rate >= 0.85) return 'var(--ok)'
  if (rate >= 0.65) return 'var(--warn)'
  return 'var(--danger)'
}

export default function Accountability() {
  useTitle('Papan Akuntabilitas')
  const q = useQuery({
    queryKey: ['public', 'accountability'],
    queryFn: () => api<{ data: Board }>('/public/accountability').then((r) => r.data),
    refetchInterval: 30000,
  })

  if (q.isLoading) {
    return (
      <div className="page">
        <SkeletonList rows={5} height={90} />
      </div>
    )
  }
  if (q.isError || !q.data) {
    return (
      <div className="page">
        <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
      </div>
    )
  }

  const b = q.data
  const units = [...b.units].filter((u) => u.total > 0).sort((a, c) => (c.on_time_rate ?? -1) - (a.on_time_rate ?? -1))
  const maxBuilding = Math.max(1, ...b.buildings.map((x) => x.open))

  return (
    <div className="page stack-lg">
      <section className="kpi-hero board-hero reveal">
        <span className="cap" style={{ color: '#f2b705', position: 'relative' }}>
          Papan Akuntabilitas Publik · 30 hari terakhir
        </span>
        <h1>
          Siapa yang <em>menuntaskan</em> laporan, dan seberapa cepat.
        </h1>
        <p>Angka dihitung otomatis dari setiap laporan. Tidak ada yang bisa mengedit papan ini, termasuk unit yang dinilai.</p>
        <div className="board-totals">
          <div>
            <span>Laporan masuk</span>
            <b>{b.totals.total_30d}</b>
          </div>
          <div>
            <span>Masih terbuka</span>
            <b>{b.totals.open}</b>
          </div>
          <div>
            <span>Tepat tenggat</span>
            <b>{pct(b.totals.on_time_rate)}</b>
          </div>
          <div>
            <span>Median respons</span>
            <b>{humanDuration(b.totals.median_response_seconds)}</b>
          </div>
          <div>
            <span>Kepuasan pelapor</span>
            <b>{b.totals.avg_rating ? `${b.totals.avg_rating.toLocaleString('id-ID', { maximumFractionDigits: 1 })}/5` : '-'}</b>
          </div>
        </div>
      </section>

      <section className="card reveal reveal-2" aria-labelledby="units-h">
        <div className="card-pad" style={{ paddingBottom: 8 }}>
          <div className="row-between">
            <h2 id="units-h" style={{ fontSize: '1.35rem' }}>
              Kinerja per unit
            </h2>
            <span className="small muted">Diperbarui {formatDateTime(b.generated_at)}</span>
          </div>
          <p className="small muted" style={{ marginTop: 4 }}>
            Data 90 hari, diurutkan dari yang paling tepat waktu.
          </p>
        </div>
        {units.length === 0 ? (
          <Empty title="Belum ada data unit">Papan akan terisi setelah laporan pertama ditangani.</Empty>
        ) : (
          <>
            <div className="board-head" aria-hidden="true">
              <span>Unit</span>
              <span>Median respons</span>
              <span>Tepat tenggat</span>
              <span>Rating</span>
              <span>Terbuka</span>
              <span>Laporan terbuka tertua</span>
            </div>
            {units.map((u, i) => (
              <div className="unit-row" key={u.unit.id}>
                <div className="stack-sm" style={{ gap: 6 }}>
                  <div className="row" style={{ gap: 8 }}>
                    <span className="unit-rank">#{i + 1}</span>
                    <span className="unit-name">{u.unit.name}</span>
                  </div>
                  <div className="row" style={{ gap: 6 }}>
                    {u.badges.map((badge) => (
                      <span key={badge} className="badge badge-accent">
                        <Award size={12} /> {badge}
                      </span>
                    ))}
                    {u.breaching_now > 0 && <span className="badge badge-danger">{u.breaching_now} lewat tenggat</span>}
                  </div>
                </div>
                <div className="metric">
                  <b>{humanDuration(u.median_response_seconds)}</b>
                  <span>median respons</span>
                </div>
                <div className="metric">
                  <b style={{ color: rateColor(u.on_time_rate) }}>{pct(u.on_time_rate)}</b>
                  <div className="bar" style={{ marginTop: 4 }} aria-hidden="true">
                    <i style={{ width: `${(u.on_time_rate ?? 0) * 100}%`, background: rateColor(u.on_time_rate) }} />
                  </div>
                  <span>tepat tenggat</span>
                </div>
                <div className="metric">
                  <b>{u.avg_rating ? u.avg_rating.toLocaleString('id-ID', { maximumFractionDigits: 1 }) : '-'}</b>
                  <span>dari 5</span>
                </div>
                <div className="metric">
                  <b>{u.open}</b>
                  <span>terbuka</span>
                </div>
                <div>
                  {u.oldest_open ? (
                    <div className="oldest">
                      <div className="row-between" style={{ gap: 6 }}>
                        <span className="mono muted">{u.oldest_open.code}</span>
                        <StatusBadge status={u.oldest_open.status} />
                      </div>
                      <b style={{ marginTop: 4 }}>{u.oldest_open.title}</b>
                      <span className="muted">
                        <Timer size={12} style={{ verticalAlign: -2 }} /> terbuka {Math.max(1, Math.round(u.oldest_open.age_seconds / 86400))} hari
                        {u.oldest_open.building ? ` · ${u.oldest_open.building}` : ''}
                      </span>
                    </div>
                  ) : (
                    <span className="badge badge-ok">Tidak ada laporan tertunda</span>
                  )}
                </div>
              </div>
            ))}
          </>
        )}
      </section>

      <div className="grid-2">
        <section className="card card-pad reveal reveal-3" aria-labelledby="bld-h">
          <div className="card-head">
            <h2 id="bld-h">
              <Building2 size={18} style={{ verticalAlign: -3 }} /> Gedung dengan laporan terbuka
            </h2>
          </div>
          {b.buildings.length === 0 ? (
            <Empty title="Belum ada gedung" />
          ) : (
            <ol className="rank-list">
              {[...b.buildings].sort((x, y) => y.open - x.open).map((x, i) => (
                <li key={x.building.id}>
                  <span className="n">{i + 1}</span>
                  <div>
                    <b style={{ fontSize: '0.9rem' }}>{x.building.name}</b>
                    <div className="bar" style={{ marginTop: 6 }} aria-hidden="true">
                      <i style={{ width: `${(x.open / maxBuilding) * 100}%`, background: x.open > 5 ? 'var(--danger)' : 'var(--ink)' }} />
                    </div>
                  </div>
                  <span className="small" style={{ textAlign: 'right' }}>
                    <b>{x.open}</b> terbuka
                    <br />
                    <span className="muted">{x.total_90d} / 90 hari</span>
                  </span>
                </li>
              ))}
            </ol>
          )}
          <Link to="/sekitar" className="btn btn-ghost btn-sm" style={{ marginTop: 12 }}>
            Lihat laporan di peta
          </Link>
        </section>

        <section className="card card-pad stack reveal reveal-4" aria-labelledby="how-h">
          <h2 id="how-h" style={{ fontSize: '1.05rem', fontFamily: 'var(--font-sans)', fontWeight: 750 }}>
            <Info size={18} style={{ verticalAlign: -3 }} /> Cara angka ini dihitung
          </h2>
          <ul className="stack-sm small ink2" style={{ margin: 0, paddingLeft: 18 }}>
            <li>
              <b>Median respons</b>: waktu dari laporan masuk sampai petugas pertama kali menanggapi. Median dipakai agar satu kasus ekstrem tidak menutupi kinerja harian.
            </li>
            <li>
              <b>Tepat tenggat</b>: persentase laporan yang diselesaikan sebelum tenggat penyelesaian. Masa "Menunggu anggaran" tidak dihitung sebagai keterlambatan.
            </li>
            <li>
              <b>Kepuasan</b> hanya dari pelapor yang mengonfirmasi. Laporan yang <b>ditutup otomatis</b> setelah 72 jam tanpa tanggapan tidak dihitung sebagai kepuasan.
            </li>
            <li>
              Laporan dari <b>jalur rahasia</b> (kekerasan, pelecehan, perundungan) tidak pernah ditampilkan di sini.
            </li>
            <li>Papan ini tidak memuat nama petugas maupun identitas pelapor. Yang dinilai adalah unit, bukan orang.</li>
          </ul>
          <p className="small muted">{b.totals.closed_by_reporter_30d} laporan dikonfirmasi tuntas oleh pelapornya sendiri dalam 30 hari terakhir.</p>
        </section>
      </div>
    </div>
  )
}

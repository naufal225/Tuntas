import { useQuery } from '@tanstack/react-query'
import { Award, Camera, ChevronRight, ImageOff, LogOut, Users } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { Empty, ErrorState, SkeletonList, StatusBadge } from '../components/ui'
import { api, errorMessage } from '../lib/api'
import { useAuth } from '../lib/auth'
import { trackedCodes } from '../lib/drafts'
import { ROLE_LABEL, timeAgo } from '../lib/format'
import { useTitle } from '../lib/hooks'
import type { Report } from '../lib/types'

interface MyReportsResponse {
  data: Report[]
  supported: Report[]
}

function ReportCard({ report, to }: { report: Report; to: string }) {
  const needsYou = report.status === 'resolved'
  return (
    <Link to={to} className="card report-card" style={needsYou ? { borderColor: 'var(--ok)', boxShadow: '0 0 0 1.5px var(--ok)' } : undefined}>
      <div className="thumb">{report.photo ? <img src={report.photo} alt="" /> : <ImageOff size={22} />}</div>
      <div className="stack-sm" style={{ gap: 6 }}>
        <div className="row-between" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
          <h3>{report.title}</h3>
          <ChevronRight size={18} className="muted" style={{ flex: 'none' }} />
        </div>
        <div className="meta">
          <StatusBadge status={report.status} />
          <span className="mono">{report.code}</span>
          <span>· {timeAgo(report.created_at)}</span>
        </div>
        <span className="small muted truncate">{report.location.label}</span>
        {needsYou && <span className="badge badge-ok" style={{ justifySelf: 'start' }}>Cek & konfirmasi</span>}
      </div>
    </Link>
  )
}

export default function MyReports() {
  useTitle('Laporan saya')
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const q = useQuery({
    queryKey: ['my-reports'],
    queryFn: () => api<MyReportsResponse>('/me/reports'),
    refetchInterval: 15000,
  })

  const own = q.data?.data ?? []
  const ownCodes = new Set(own.map((r) => r.tracking_code))
  const device = trackedCodes().filter((t) => !ownCodes.has(t.code))
  const waiting = own.filter((r) => r.status === 'resolved').length

  return (
    <div className="page page-narrow stack-lg">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h1>Halo, {user?.name.split(' ')[0]}</h1>
          <p>
            {ROLE_LABEL[user?.role ?? 'student']}
            {user?.nim ? ` · NIM ${user.nim}` : ''}
          </p>
        </div>
        <button
          className="btn btn-quiet btn-sm"
          onClick={async () => {
            await logout()
            navigate('/')
          }}
        >
          <LogOut size={16} /> Keluar
        </button>
      </div>

      {user?.badges.length ? (
        <div className="row">
          {user.badges.map((b) => (
            <span key={b.key} className="card-flat card-pad-sm row" style={{ gap: 10, borderColor: 'var(--accent)' }}>
              <span className="empty-art" style={{ width: 40, height: 40, background: 'var(--accent)', color: '#16302b' }}>
                <Award size={20} />
              </span>
              <span>
                <b>{b.label}</b>
                <div className="small muted">{b.detail}</div>
              </span>
            </span>
          ))}
        </div>
      ) : null}

      {waiting > 0 && (
        <div className="banner banner-ok">
          <Award size={18} />
          <div>
            <strong>{waiting} laporan menunggu konfirmasimu</strong>
            Petugas sudah menandai selesai. Cek foto buktinya lalu konfirmasi, supaya laporan benar-benar tuntas.
          </div>
        </div>
      )}

      <section className="stack">
        <div className="row-between">
          <h2 style={{ fontSize: '1.2rem' }}>Laporanmu</h2>
          <Link to="/lapor" className="btn btn-accent btn-sm">
            <Camera size={16} /> Lapor baru
          </Link>
        </div>
        {q.isLoading ? (
          <SkeletonList rows={3} height={108} />
        ) : q.isError ? (
          <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
        ) : !own.length ? (
          <div className="card">
            <Empty
              title="Belum ada laporan"
              icon={<Camera size={26} />}
              action={
                <Link to="/lapor" className="btn btn-primary btn-sm">
                  Lapor dalam 30 detik
                </Link>
              }
            >
              Lihat sesuatu yang rusak atau kotor di kampus? Foto dan laporkan, kami pantau sampai tuntas.
            </Empty>
          </div>
        ) : (
          <div className="list">
            {own.map((r) => (
              <ReportCard key={r.id} report={r} to={`/lacak/${r.tracking_code}`} />
            ))}
          </div>
        )}
      </section>

      {(q.data?.supported.length ?? 0) > 0 && (
        <section className="stack">
          <h2 style={{ fontSize: '1.2rem' }} className="row">
            <Users size={18} /> Laporan yang kamu dukung
          </h2>
          <div className="list">
            {q.data!.supported.map((r) => (
              <ReportCard key={r.id} report={r} to={`/laporan/${r.id}`} />
            ))}
          </div>
        </section>
      )}

      {device.length > 0 && (
        <section className="stack-sm">
          <h2 style={{ fontSize: '1.05rem' }}>Tersimpan di perangkat ini</h2>
          <div className="card">
            <div style={{ padding: '4px 18px' }}>
              {device.map((t) => (
                <Link key={t.code} to={`/lacak/${t.code}`} className="row-between" style={{ padding: '12px 0', borderBottom: '1px dashed var(--line)', textDecoration: 'none' }}>
                  <span>
                    <b className="small">{t.title}</b>
                    <div className="mono small muted">{t.code}</div>
                  </span>
                  <ChevronRight size={18} className="muted" />
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  )
}

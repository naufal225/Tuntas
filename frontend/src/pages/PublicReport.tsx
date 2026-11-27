import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Building2, MapPin, ShieldCheck, Users } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { MeTooButton } from '../components/MeTooButton'
import { ProgressSteps, Timeline } from '../components/Timeline'
import { ErrorState, SkeletonList, StatusBadge, UrgencyBadge } from '../components/ui'
import { api, ApiError, errorMessage } from '../lib/api'
import { formatDateTime, STATUS_HINT, timeAgo, TYPE_LABEL } from '../lib/format'
import { useTitle } from '../lib/hooks'
import type { Report } from '../lib/types'

const OPEN = ['submitted', 'verified', 'assigned', 'in_progress', 'waiting_budget', 'reopened']

export default function PublicReport() {
  const { id } = useParams()
  const [supporters, setSupporters] = useState<number | null>(null)
  const q = useQuery({
    queryKey: ['public', 'report', id],
    queryFn: () => api<{ data: Report }>(`/public/reports/${id}`).then((r) => r.data),
    refetchInterval: 15000,
  })
  useTitle(q.data?.title ?? 'Laporan')

  if (q.isLoading) {
    return (
      <div className="page page-narrow">
        <SkeletonList rows={3} height={140} />
      </div>
    )
  }
  if (q.isError || !q.data) {
    const notFound = q.error instanceof ApiError && q.error.status === 404
    return (
      <div className="page page-narrow">
        <ErrorState message={notFound ? 'Laporan ini tidak ada atau tidak ditampilkan untuk publik.' : errorMessage(q.error)} onRetry={notFound ? undefined : () => q.refetch()} />
      </div>
    )
  }

  const r = q.data
  const count = supporters ?? r.supporters_count
  const isOpen = OPEN.includes(r.status)

  return (
    <div className="page page-narrow stack-lg">
      <Link to="/sekitar" className="btn btn-quiet btn-sm" style={{ justifySelf: 'start' }}>
        <ArrowLeft size={16} /> Di sekitar saya
      </Link>

      <article className="card reveal" style={{ overflow: 'hidden' }}>
        {r.photo && <img src={r.photo} alt={`Foto laporan: ${r.title}`} style={{ width: '100%', aspectRatio: '16 / 9', objectFit: 'cover' }} />}
        <div className="card-pad stack">
          <div className="row" style={{ gap: 8 }}>
            <span className="mono small muted">{r.code}</span>
            <StatusBadge status={r.status} />
            <UrgencyBadge urgency={r.urgency} />
          </div>
          <h1 style={{ fontSize: 'clamp(1.4rem, 4vw, 1.9rem)' }}>{r.title}</h1>
          {r.description && <p className="ink2">{r.description}</p>}
          <div className="stack-sm small ink2">
            <span className="row" style={{ gap: 6 }}>
              <MapPin size={15} /> {r.location.label}
            </span>
            <span className="row" style={{ gap: 6 }}>
              <Building2 size={15} /> {TYPE_LABEL[r.type]} · {r.category} · ditangani {r.unit?.name ?? 'unit terkait'}
            </span>
            <span className="row" style={{ gap: 6 }}>
              <Users size={15} /> {count > 0 ? `${count + 1} orang mengalami masalah ini` : 'Baru satu orang yang melaporkan'} · dilaporkan {timeAgo(r.created_at)}
            </span>
          </div>
          <ProgressSteps status={r.status} />
          <div className="banner banner-neutral">
            <ShieldCheck size={18} />
            <span>{STATUS_HINT[r.status]}</span>
          </div>
          {isOpen && (
            <div className="stack-sm">
              <MeTooButton reportId={r.id} count={count} label="Saya juga mengalami ini" className="btn btn-primary btn-lg" onDone={setSupporters} />
              <p className="field-hint">Dukunganmu menaikkan prioritas tanpa membuat laporan baru. Identitasmu tidak ditampilkan.</p>
            </div>
          )}
        </div>
      </article>

      {r.proof && (
        <section className="card card-pad stack">
          <h2 style={{ fontSize: '1.05rem', fontFamily: 'var(--font-sans)', fontWeight: 750 }}>Bukti penyelesaian</h2>
          <img src={r.proof} alt="Foto bukti penyelesaian" style={{ borderRadius: 14, width: '100%', aspectRatio: '4 / 3', objectFit: 'cover' }} />
          {r.resolved_at && <p className="small muted">Ditandai selesai {formatDateTime(r.resolved_at)}</p>}
        </section>
      )}

      <section className="card card-pad stack">
        <h2 style={{ fontSize: '1.05rem', fontFamily: 'var(--font-sans)', fontWeight: 750 }}>Riwayat status</h2>
        <Timeline report={r} upcoming={isOpen} />
        <p className="field-hint">Percakapan antara pelapor dan petugas bersifat pribadi dan tidak ditampilkan di halaman publik.</p>
      </section>
    </div>
  )
}

import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { Camera, ImageOff, MapPin, Users } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CampusMap, type MapPoint } from '../components/CampusMap'
import { MeTooButton } from '../components/MeTooButton'
import { Empty, ErrorState, SkeletonList, StatusBadge } from '../components/ui'
import { api, errorMessage } from '../lib/api'
import { timeAgo } from '../lib/format'
import { useMeta, useTitle } from '../lib/hooks'
import type { Paginated, Report } from '../lib/types'
import './public.css'

interface MapRow {
  building: { id: number; name: string; code: string }
  lat: number
  lng: number
  open: number
  total_90d: number
  escalated: number
}

const OPEN = ['submitted', 'verified', 'assigned', 'in_progress', 'waiting_budget', 'reopened']

export default function Nearby() {
  useTitle('Di sekitar saya')
  const meta = useMeta()
  const [buildingId, setBuildingId] = useState<number | null>(null)
  const [status, setStatus] = useState<'open' | 'done' | ''>('open')

  const map = useQuery({
    queryKey: ['public', 'map'],
    queryFn: () => api<{ data: MapRow[] }>('/public/map').then((r) => r.data),
    refetchInterval: 30000,
  })

  const list = useInfiniteQuery({
    queryKey: ['public', 'reports', buildingId, status],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      api<Paginated<Report>>(`/public/reports?page=${pageParam}&per_page=12${buildingId ? `&building_id=${buildingId}` : ''}${status ? `&status=${status}` : ''}`),
    getNextPageParam: (last) => (last.meta.current_page < last.meta.last_page ? last.meta.current_page + 1 : undefined),
  })

  const points: MapPoint[] = (map.data ?? []).map((m) => ({ id: m.building.id, name: m.building.name, lat: m.lat, lng: m.lng, open: m.open, total: m.total_90d, escalated: m.escalated }))
  const reports = list.data?.pages.flatMap((p) => p.data) ?? []
  const buildingName = meta.data?.buildings.find((b) => b.id === buildingId)?.name

  return (
    <div className="page stack-lg">
      <div className="page-head">
        <div>
          <h1>Di sekitar saya</h1>
          <p>Lihat masalah yang sudah dilaporkan di kampus. Kalau kamu juga mengalaminya, tekan "Saya juga" supaya prioritasnya naik.</p>
        </div>
        <Link to="/lapor" className="btn btn-accent">
          <Camera size={18} /> Lapor masalah baru
        </Link>
      </div>

      <section className="stack">
        <div className="chips" role="group" aria-label="Pilih gedung">
          <button className="chip" aria-pressed={buildingId === null} onClick={() => setBuildingId(null)}>
            Semua gedung
          </button>
          {meta.data?.buildings.map((b) => {
            const open = points.find((p) => p.id === b.id)?.open
            return (
              <button key={b.id} className="chip" aria-pressed={buildingId === b.id} onClick={() => setBuildingId(buildingId === b.id ? null : b.id)}>
                {b.name} {open !== undefined && <small>{open}</small>}
              </button>
            )
          })}
        </div>
        {map.isLoading ? (
          <div className="skeleton" style={{ height: 320, borderRadius: 22 }} />
        ) : map.isError ? (
          <ErrorState message={errorMessage(map.error)} onRetry={() => map.refetch()} />
        ) : (
          <CampusMap
            points={points}
            center={meta.data?.campus.center}
            zoom={meta.data?.campus.zoom}
            selectedId={buildingId}
            onSelect={(id) => setBuildingId(id === buildingId ? null : id)}
            height={320}
          />
        )}
        <p className="field-hint">Angka di pin = laporan yang masih terbuka di gedung itu. Laporan dari jalur rahasia tidak pernah ditampilkan.</p>
      </section>

      <section className="stack">
        <div className="row-between">
          <h2 style={{ fontSize: '1.3rem' }}>{buildingName ? `Laporan di ${buildingName}` : 'Laporan terbaru'}</h2>
          <div className="segmented" role="group" aria-label="Filter status">
            <button aria-pressed={status === 'open'} onClick={() => setStatus('open')}>
              Masih terbuka
            </button>
            <button aria-pressed={status === 'done'} onClick={() => setStatus('done')}>
              Sudah selesai
            </button>
            <button aria-pressed={status === ''} onClick={() => setStatus('')}>
              Semua
            </button>
          </div>
        </div>

        {list.isLoading ? (
          <SkeletonList rows={5} height={108} />
        ) : list.isError ? (
          <ErrorState message={errorMessage(list.error)} onRetry={() => list.refetch()} />
        ) : reports.length === 0 ? (
          <Empty
            icon={<MapPin size={28} />}
            title={status === 'open' ? 'Tidak ada laporan terbuka di sini' : 'Belum ada laporan'}
            action={
              <Link to="/lapor" className="btn btn-primary btn-sm">
                Laporkan masalah
              </Link>
            }
          >
            Kalau kamu melihat masalah, jadilah yang pertama melapor.
          </Empty>
        ) : (
          <div className="list">
            {reports.map((r) => (
              <article key={r.id} className="card report-card">
                <Link to={`/laporan/${r.id}`} className="thumb" tabIndex={-1} aria-hidden="true">{r.photo ? <img src={r.photo} alt="" loading="lazy" /> : <ImageOff size={24} />}</Link>
                <div className="stack-sm" style={{ gap: 6 }}>
                  <div className="row-between" style={{ gap: 8, alignItems: 'flex-start' }}>
                    <h3><Link to={`/laporan/${r.id}`} style={{ textDecoration: 'none' }}>{r.title}</Link></h3>
                    <StatusBadge status={r.status} />
                  </div>
                  <div className="meta">
                    <MapPin size={13} /> {r.location.label}
                  </div>
                  <div className="row-between" style={{ gap: 8 }}>
                    <span className="meta">
                      {timeAgo(r.created_at)} · {r.category}
                      {r.supporters_count > 0 && (
                        <>
                          {' · '}
                          <Users size={13} /> {r.supporters_count + 1} orang
                        </>
                      )}
                    </span>
                    {OPEN.includes(r.status) && <MeTooButton reportId={r.id} count={r.supporters_count} />}
                  </div>
                </div>
              </article>
            ))}
            {list.hasNextPage && (
              <button className="btn btn-ghost" disabled={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>
                {list.isFetchingNextPage ? 'Memuat...' : 'Muat lebih banyak'}
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  )
}

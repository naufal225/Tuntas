import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Columns3, Keyboard, RefreshCw, Rows3, Search, TriangleAlert, Users } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Empty, ErrorState, SkeletonList, SlaPill, StatusBadge, UrgencyBadge } from '../../components/ui'
import { api, errorMessage } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { STATUS_LABEL, timeAgo } from '../../lib/format'
import { useMeta, useNow, useTitle } from '../../lib/hooks'
import { useToast } from '../../lib/toast'
import type { Paginated, Report, Status } from '../../lib/types'
import { ReportDrawer } from './ReportDrawer'

const KANBAN: { title: string; statuses: Status[] }[] = [
  { title: 'Masuk', statuses: ['submitted', 'verified', 'reopened'] },
  { title: 'Ditugaskan', statuses: ['assigned'] },
  { title: 'Dikerjakan', statuses: ['in_progress'] },
  { title: 'Menunggu anggaran', statuses: ['waiting_budget'] },
  { title: 'Cek pelapor', statuses: ['resolved'] },
]

export default function Inbox() {
  useTitle('Inbox laporan')
  const { user } = useAuth()
  const meta = useMeta()
  const toast = useToast()
  const qc = useQueryClient()
  const now = useNow(15000)
  const [params, setParams] = useSearchParams()
  const [view, setView] = useState<'table' | 'kanban'>(() => (localStorage.getItem('tuntas-inbox-view') as 'table' | 'kanban') || 'table')
  const [selected, setSelected] = useState<number[]>([])
  const [cursor, setCursor] = useState(0)
  const [showKeys, setShowKeys] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)
  const known = useRef<Set<number> | null>(null)
  const [fresh, setFresh] = useState<Set<number>>(new Set())

  const filters = {
    status: params.get('status') ?? 'open',
    type: params.get('type') ?? '',
    building_id: params.get('building_id') ?? '',
    sla: params.get('sla') ?? '',
    q: params.get('q') ?? '',
    sort: params.get('sort') ?? 'priority',
    assigned: params.get('assigned') ?? '',
  }
  const openId = params.get('r') ? Number(params.get('r')) : null
  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    next.delete('r')
    setParams(next, { replace: true })
  }
  const openReport = (id: number | null) => {
    const next = new URLSearchParams(params)
    if (id) next.set('r', String(id))
    else next.delete('r')
    setParams(next)
  }

  const query = new URLSearchParams(Object.entries({ ...filters, status: view === 'kanban' && filters.status === 'open' ? 'submitted,verified,reopened,assigned,in_progress,waiting_budget,resolved' : filters.status }).filter(([, v]) => v) as [string, string][]).toString()
  const q = useQuery({
    queryKey: ['inbox', query],
    queryFn: () => api<Paginated<Report>>(`/admin/reports?${query}&per_page=80`),
    refetchInterval: 10000,
  })
  const rows = useMemo(() => q.data?.data ?? [], [q.data])

  // Highlight reports that arrived since the last poll ("realtime" inbox).
  useEffect(() => {
    if (!q.data) return
    const ids = new Set(rows.map((r) => r.id))
    if (known.current) {
      const added = rows.filter((r) => !known.current!.has(r.id) && r.status === 'submitted')
      if (added.length) {
        toast(added.length === 1 ? `Laporan baru: ${added[0].title}` : `${added.length} laporan baru masuk`)
        setFresh(new Set(added.map((r) => r.id)))
      }
    }
    known.current = ids
  }, [q.data, rows, toast])

  useEffect(() => {
    try {
      localStorage.setItem('tuntas-inbox-view', view)
    } catch {
      /* ignore */
    }
  }, [view])

  // Keyboard: j/k move, Enter opens, / focuses search, x selects.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) || openId || e.ctrlKey || e.metaKey) return
      if (e.key === '/') {
        e.preventDefault()
        searchRef.current?.focus()
      } else if (e.key === 'j') setCursor((c) => Math.min(rows.length - 1, c + 1))
      else if (e.key === 'k') setCursor((c) => Math.max(0, c - 1))
      else if (e.key === 'Enter' && rows[cursor]) openReport(rows[cursor].id)
      else if (e.key === 'x' && rows[cursor]) setSelected((s) => (s.includes(rows[cursor].id) ? s.filter((i) => i !== rows[cursor].id) : [...s, rows[cursor].id]))
      else if (e.key === '?') setShowKeys((v) => !v)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const bulk = useMutation({
    mutationFn: (action: 'verify' | 'assign_me') => api<{ data: { done: number; skipped: number } }>('/admin/reports/bulk', { body: { ids: selected, action } }),
    onSuccess: (r) => {
      toast(`${r.data.done} laporan diperbarui${r.data.skipped ? `, ${r.data.skipped} dilewati` : ''}.`)
      setSelected([])
      void qc.invalidateQueries({ queryKey: ['inbox'] })
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  })

  const counts = q.data?.meta.status_counts ?? {}
  const openCount = ['submitted', 'verified', 'assigned', 'in_progress', 'waiting_budget', 'reopened'].reduce((a, s) => a + Number(counts[s] ?? 0), 0)
  const breached = rows.filter((r) => r.sla.state === 'breached' || r.escalation_level >= 2).length

  return (
    <div>
      <div className="page-head">
        <div>
          <span className="cap">{user?.unit_name ?? 'Semua unit'}</span>
          <h1>Inbox laporan</h1>
          <p>Diurutkan berdasarkan prioritas: urgensi, jumlah yang mengalami, umur laporan, dan dampaknya.</p>
        </div>
        <div className="row">
          {breached > 0 && (
            <button className="badge badge-danger" style={{ border: 0, cursor: 'pointer', padding: '6px 12px' }} onClick={() => setFilter('sla', 'breached')}>
              <TriangleAlert size={13} /> {breached} lewat tenggat
            </button>
          )}
          <div className="segmented" role="group" aria-label="Tampilan">
            <button aria-pressed={view === 'table'} onClick={() => setView('table')}>
              <Rows3 size={15} /> Tabel
            </button>
            <button aria-pressed={view === 'kanban'} onClick={() => setView('kanban')}>
              <Columns3 size={15} /> Kanban
            </button>
          </div>
        </div>
      </div>

      <div className="chips" style={{ marginBottom: 12 }}>
        {[
          ['open', `Terbuka · ${openCount}`],
          ['submitted', `Baru · ${counts.submitted ?? 0}`],
          ['in_progress', `Dikerjakan · ${counts.in_progress ?? 0}`],
          ['waiting_budget', `Menunggu anggaran · ${counts.waiting_budget ?? 0}`],
          ['resolved', `Cek pelapor · ${counts.resolved ?? 0}`],
          ['all', 'Semua'],
        ].map(([value, label]) => (
          <button key={value} className="chip" aria-pressed={filters.status === value} onClick={() => setFilter('status', value === 'open' ? '' : value)}>
            {label}
          </button>
        ))}
      </div>

      <div className="filter-bar">
        <div className="row" style={{ position: 'relative', flex: '1 1 240px' }}>
          <Search size={16} style={{ position: 'absolute', left: 14, color: 'var(--muted)' }} />
          <input
            ref={searchRef}
            className="input"
            style={{ paddingLeft: 38, width: '100%' }}
            placeholder="Cari judul atau kode... ( / )"
            defaultValue={filters.q}
            onKeyDown={(e) => e.key === 'Enter' && setFilter('q', (e.target as HTMLInputElement).value)}
            onBlur={(e) => e.target.value !== filters.q && setFilter('q', e.target.value)}
            aria-label="Cari laporan"
          />
        </div>
        <select className="select" value={filters.type} onChange={(e) => setFilter('type', e.target.value)} aria-label="Jenis">
          <option value="">Semua jenis</option>
          <option value="facility">Fasilitas</option>
          <option value="cleanliness">Kebersihan</option>
          <option value="admin_service">Administrasi</option>
        </select>
        <select className="select" value={filters.building_id} onChange={(e) => setFilter('building_id', e.target.value)} aria-label="Gedung">
          <option value="">Semua gedung</option>
          {meta.data?.buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        <select className="select" value={filters.sla} onChange={(e) => setFilter('sla', e.target.value)} aria-label="SLA">
          <option value="">Semua SLA</option>
          <option value="breached">Lewat tenggat</option>
          <option value="warning">Hampir lewat</option>
          <option value="ok">Aman</option>
        </select>
        <select className="select" value={filters.sort} onChange={(e) => setFilter('sort', e.target.value)} aria-label="Urutkan">
          <option value="priority">Prioritas</option>
          <option value="sla">Tenggat terdekat</option>
          <option value="created">Terbaru</option>
        </select>
        {user?.role !== 'technician' && (
          <button className="chip" aria-pressed={filters.assigned === 'me'} onClick={() => setFilter('assigned', filters.assigned === 'me' ? '' : 'me')}>
            Tugasku
          </button>
        )}
        <button className="icon-btn" onClick={() => void q.refetch()} aria-label="Muat ulang" title="Muat ulang (otomatis tiap 10 detik)">
          <RefreshCw size={17} className={q.isFetching ? 'spin' : ''} />
        </button>
        <button className="icon-btn hide-mobile" onClick={() => setShowKeys((v) => !v)} aria-label="Pintasan keyboard">
          <Keyboard size={17} />
        </button>
      </div>

      {showKeys && (
        <div className="banner banner-neutral" style={{ marginBottom: 12 }}>
          <Keyboard size={18} />
          <div className="small">
            <b className="mono">j / k</b> pindah baris · <b className="mono">Enter</b> buka · <b className="mono">x</b> pilih · <b className="mono">/</b> cari · <b className="mono">Esc</b> tutup detail · <b className="mono">?</b> bantuan
          </div>
        </div>
      )}

      {selected.length > 0 && (
        <div className="banner banner-info" style={{ marginBottom: 12, alignItems: 'center' }}>
          <b className="grow">{selected.length} laporan dipilih</b>
          <button className="btn btn-primary btn-sm" style={{ marginTop: 0 }} disabled={bulk.isPending} onClick={() => bulk.mutate('verify')}>
            Verifikasi
          </button>
          <button className="btn btn-ghost btn-sm" style={{ marginTop: 0 }} disabled={bulk.isPending} onClick={() => bulk.mutate('assign_me')}>
            Tugaskan ke saya
          </button>
          <button className="btn btn-quiet btn-sm" style={{ marginTop: 0 }} onClick={() => setSelected([])}>
            Batal
          </button>
        </div>
      )}

      {q.isLoading ? (
        <SkeletonList rows={6} height={58} />
      ) : q.isError ? (
        <ErrorState message={errorMessage(q.error)} onRetry={() => void q.refetch()} />
      ) : rows.length === 0 ? (
        <div className="card">
          <Empty title="Inbox bersih" action={<button className="btn btn-ghost btn-sm" onClick={() => setFilter('status', 'closed')}>Lihat yang sudah tuntas</button>}>
            Tidak ada laporan yang cocok dengan filter ini. Tim kamu sedang di depan jadwal.
          </Empty>
        </div>
      ) : view === 'table' ? (
        <div className="card table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th style={{ width: 36 }}>
                  <input
                    type="checkbox"
                    aria-label="Pilih semua"
                    checked={selected.length === rows.length && rows.length > 0}
                    onChange={(e) => setSelected(e.target.checked ? rows.map((r) => r.id) : [])}
                  />
                </th>
                <th>Prioritas</th>
                <th>Laporan</th>
                <th>Urgensi</th>
                <th>Status</th>
                <th>Tenggat</th>
                <th className="hide-mobile">Unit</th>
                <th className="hide-mobile">Masuk</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr
                  key={r.id}
                  className={[i === cursor ? 'selected' : '', fresh.has(r.id) ? 'is-new' : ''].join(' ')}
                  onClick={() => {
                    setCursor(i)
                    openReport(r.id)
                  }}
                >
                  <td onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      aria-label={`Pilih ${r.code}`}
                      checked={selected.includes(r.id)}
                      onChange={(e) => setSelected((s) => (e.target.checked ? [...s, r.id] : s.filter((x) => x !== r.id)))}
                    />
                  </td>
                  <td>
                    <span className="prio" style={{ ['--p' as string]: `${Math.min(100, r.priority_score ?? 0)}%` }} title="Skor prioritas">
                      <i /> {Math.round(r.priority_score ?? 0)}
                    </span>
                  </td>
                  <td className="title-cell">
                    <b>
                      {r.safety_risk && <TriangleAlert size={14} color="var(--danger)" style={{ verticalAlign: -2, marginRight: 4 }} />}
                      {r.title}
                    </b>
                    <span>
                      <span className="mono">{r.code}</span> · {r.location.label}
                      {r.supporters_count > 0 && (
                        <>
                          {' '}· <Users size={11} style={{ verticalAlign: -1 }} /> +{r.supporters_count}
                        </>
                      )}
                    </span>
                  </td>
                  <td>
                    <UrgencyBadge urgency={r.urgency} />
                  </td>
                  <td>
                    <StatusBadge status={r.status} />
                  </td>
                  <td>
                    <SlaPill sla={r.sla} now={now} compact />
                  </td>
                  <td className="hide-mobile small">{r.unit?.name}</td>
                  <td className="hide-mobile small muted">{timeAgo(r.created_at, now)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {q.data && q.data.meta.total > rows.length && <p className="small muted center" style={{ padding: 12 }}>Menampilkan {rows.length} dari {q.data.meta.total}. Persempit dengan filter.</p>}
        </div>
      ) : (
        <div className="kanban">
          {KANBAN.map((col) => {
            const items = rows.filter((r) => col.statuses.includes(r.status))
            return (
              <section key={col.title} className="kanban-col" aria-label={col.title}>
                <h3>
                  {col.title} <span className="badge badge-neutral">{items.length}</span>
                </h3>
                {items.map((r) => (
                  <button key={r.id} className={`kcard ${fresh.has(r.id) ? 'is-new' : ''}`} onClick={() => openReport(r.id)}>
                    <div className="row-between">
                      <span className="mono small muted">{r.code}</span>
                      <SlaPill sla={r.sla} now={now} compact />
                    </div>
                    <b>{r.title}</b>
                    <span className="small muted">{r.location.label}</span>
                    <div className="row" style={{ gap: 6 }}>
                      <UrgencyBadge urgency={r.urgency} />
                      {r.status !== col.statuses[0] && <StatusBadge status={r.status} label={STATUS_LABEL[r.status]} />}
                      {r.supporters_count > 0 && <span className="badge badge-warn">+{r.supporters_count}</span>}
                    </div>
                  </button>
                ))}
                {items.length === 0 && <p className="small muted center">Kosong</p>}
              </section>
            )
          })}
        </div>
      )}

      {openId && <ReportDrawer id={openId} onClose={() => openReport(null)} />}
    </div>
  )
}

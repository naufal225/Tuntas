import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Camera, CheckCircle2, MapPin, Play, TriangleAlert } from 'lucide-react'
import { useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { ErrorState, Logo, SlaPill, Spinner, StatusBadge, UrgencyBadge } from '../components/ui'
import { api, ApiError, errorMessage, toFormData } from '../lib/api'
import { useNow, useTitle } from '../lib/hooks'
import { compressImage } from '../lib/image'
import { useToast } from '../lib/toast'
import type { Sla, Status, Urgency } from '../lib/types'

interface TaskData {
  report: {
    code: string; title: string; description: string | null; category: string; urgency: Urgency; status: Status
    status_label: string; safety_risk: boolean; location: string; floor: string | null; unit: string | null
    photos: string[]; proofs: string[]; sla: Sla
  }
  assignee_label: string | null
  started_at: string | null
  used_at: string | null
  expires_at: string
  can_start: boolean
  can_finish: boolean
}

/** Technician page: no login, one screen, two big buttons. */
export default function Task() {
  useTitle('Tugas petugas')
  const { token } = useParams()
  const qc = useQueryClient()
  const toast = useToast()
  const now = useNow(30000)
  const fileRef = useRef<HTMLInputElement>(null)
  const [note, setNote] = useState('')

  const q = useQuery({
    queryKey: ['task', token],
    queryFn: () => api<{ data: TaskData }>(`/task/${token}`).then((r) => r.data),
    retry: false,
  })

  const start = useMutation({
    mutationFn: () => api<{ data: TaskData }>(`/task/${token}/start`, { method: 'POST' }),
    onSuccess: (r) => {
      qc.setQueryData(['task', token], r.data)
      toast('Tercatat: kamu mulai mengerjakan.')
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  })

  const finish = useMutation({
    mutationFn: async (file: File) => {
      const photo = await compressImage(file)
      return api<{ data: TaskData }>(`/task/${token}/finish`, { body: toFormData({ photo, note }) })
    },
    onSuccess: (r) => {
      qc.setQueryData(['task', token], r.data)
      toast('Terima kasih! Pelapor akan diminta mengonfirmasi.')
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  })

  if (q.isLoading) {
    return (
      <div className="task-page">
        <div className="skeleton" style={{ height: 260, borderRadius: 22 }} />
        <div className="skeleton" style={{ height: 72, borderRadius: 22 }} />
      </div>
    )
  }
  if (q.isError || !q.data) {
    const gone = q.error instanceof ApiError && q.error.status === 404
    return (
      <div className="task-page">
        <ErrorState message={gone ? 'Tautan tugas tidak ditemukan. Minta tautan baru ke admin.' : errorMessage(q.error)} onRetry={gone ? undefined : () => void q.refetch()} />
      </div>
    )
  }

  const { report, can_start, can_finish, used_at } = q.data
  const done = Boolean(used_at) || report.status === 'resolved' || report.status === 'closed'
  const expired = new Date(q.data.expires_at).getTime() < now && !done

  return (
    <div className="task-page">
      <div className="row-between">
        <span className="brand" style={{ fontSize: '1.1rem' }}>
          <Logo size={26} /> Tugas
        </span>
        <span className="mono small muted">{report.code}</span>
      </div>

      {report.photos[0] ? (
        <div className="task-photo">
          <img src={report.photos[0]} alt="Foto masalah dari pelapor" />
        </div>
      ) : null}

      <div className="stack-sm">
        <div className="row">
          <UrgencyBadge urgency={report.urgency} />
          <StatusBadge status={report.status} />
          <SlaPill sla={report.sla} now={now} />
        </div>
        <h1 style={{ fontSize: '1.6rem' }}>{report.title}</h1>
        <p className="row" style={{ fontWeight: 650, flexWrap: 'nowrap', alignItems: 'flex-start' }}>
          <MapPin size={18} style={{ flex: 'none', marginTop: 2 }} /> <span>{report.location}
          {report.floor ? ` · ${report.floor}` : ''}</span>
        </p>
        {report.description && <p className="ink2">{report.description}</p>}
      </div>

      {report.safety_risk && (
        <div className="banner banner-danger">
          <TriangleAlert size={20} />
          <div>
            <strong>Hati-hati: ada risiko keselamatan</strong>
            Matikan sumber listrik/air dulu bila perlu.
          </div>
        </div>
      )}

      {done ? (
        <div className="card card-pad stack center" style={{ justifyItems: 'center' }}>
          <CheckCircle2 size={48} color="var(--ok)" />
          <h2 style={{ fontSize: '1.4rem' }}>Selesai. Terima kasih!</h2>
          <p className="muted">Pelapor sedang diminta mengonfirmasi. Tautan ini sudah tidak bisa dipakai lagi.</p>
          {report.proofs[0] && (
            <div className="task-photo" style={{ width: '100%' }}>
              <img src={report.proofs[0]} alt="Foto bukti selesai" />
            </div>
          )}
        </div>
      ) : expired ? (
        <div className="banner banner-warn">
          <TriangleAlert size={20} />
          <div>
            <strong>Tautan sudah kedaluwarsa</strong>
            Minta tautan baru ke admin unit.
          </div>
        </div>
      ) : (
        <div className="stack">
          {can_start ? (
            <button className="btn btn-primary btn-xl" disabled={start.isPending} onClick={() => start.mutate()}>
              {start.isPending ? <Spinner label="Mencatat..." /> : (<><Play size={26} /> Mulai kerjakan</>)}
            </button>
          ) : (
            <div className="banner banner-info">
              <Play size={18} />
              <div>
                <strong>Sedang dikerjakan</strong>
                Setelah beres, foto hasilnya lalu tekan tombol di bawah.
              </div>
            </div>
          )}
          {can_finish && (
            <>
              <input className="input" placeholder="Catatan singkat (opsional)" value={note} onChange={(e) => setNote(e.target.value)} />
              <button className="btn btn-accent btn-xl" disabled={finish.isPending} onClick={() => fileRef.current?.click()}>
                {finish.isPending ? <Spinner label="Mengunggah bukti..." /> : (<><Camera size={26} /> Selesai + foto bukti</>)}
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                capture="environment"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) finish.mutate(f)
                  e.target.value = ''
                }}
              />
              <p className="small muted center">Foto bukti wajib. Tanpa foto, laporan tidak bisa ditandai selesai.</p>
            </>
          )}
        </div>
      )}
      <p className="small muted center">Unit: {report.unit ?? '-'} · Tautan berlaku sampai {new Date(q.data.expires_at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}</p>
    </div>
  )
}

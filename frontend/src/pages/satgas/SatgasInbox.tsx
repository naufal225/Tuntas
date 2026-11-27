import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { EyeOff, Lock, Send, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Timeline } from '../../components/Timeline'
import { Drawer, Empty, ErrorState, SkeletonList, SlaPill, StatusBadge } from '../../components/ui'
import { api, ApiError, errorMessage } from '../../lib/api'
import { formatDateTime, STATUS_LABEL, timeAgo } from '../../lib/format'
import { useNow, useTitle } from '../../lib/hooks'
import { useToast } from '../../lib/toast'
import type { Paginated, Report, Status } from '../../lib/types'

/** Calm wording for each next step, phrased for a case handler. */
const ACTION_LABEL: Partial<Record<Status, string>> = {
  verified: 'Tandai sudah ditelaah',
  assigned: 'Tetapkan pendamping',
  in_progress: 'Mulai penanganan',
  resolved: 'Selesai, minta konfirmasi pelapor',
  rejected: 'Tidak dapat diproses (wajib alasan)',
  waiting_budget: 'Jeda (menunggu pihak lain)',
  duplicate: 'Gabungkan',
}

export default function SatgasInbox() {
  useTitle('Laporan rahasia')
  const [params, setParams] = useSearchParams()
  const [filter, setFilter] = useState<'open' | ''>('open')
  const openId = params.get('r') ? Number(params.get('r')) : null
  const now = useNow(30000)

  const list = useQuery({
    queryKey: ['satgas-reports', filter],
    queryFn: () => api<Paginated<Report>>(`/satgas/reports?status=${filter}`),
    refetchInterval: 15000,
  })

  const open = (id: number | null) => {
    const next = new URLSearchParams(params)
    if (id) next.set('r', String(id))
    else next.delete('r')
    setParams(next, { replace: true })
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Laporan rahasia</h1>
          <p>Jalur aman untuk perundungan, pelecehan, kekerasan, dan ancaman. Hanya terlihat oleh Satgas PPKPT dan setiap akses tercatat.</p>
        </div>
        <div className="segmented" role="group" aria-label="Filter status">
          <button aria-pressed={filter === 'open'} onClick={() => setFilter('open')}>
            Perlu ditangani
          </button>
          <button aria-pressed={filter === ''} onClick={() => setFilter('')}>
            Semua
          </button>
        </div>
      </div>

      <div className="banner banner-neutral" style={{ marginBottom: 16 }}>
        <EyeOff size={18} />
        <div>
          <strong>Identitas pelapor tidak pernah ditampilkan</strong>
          Laporan ini tidak masuk dasbor pimpinan, peta, papan publik, maupun analitik. Isi laporan disimpan terenkripsi.
        </div>
      </div>

      {list.isLoading ? (
        <SkeletonList rows={4} height={84} />
      ) : list.isError ? (
        <ErrorState message={errorMessage(list.error)} onRetry={() => list.refetch()} />
      ) : !list.data?.data.length ? (
        <div className="card">
          <Empty title="Tidak ada laporan yang menunggu" icon={<ShieldCheck size={28} />}>
            Semua laporan rahasia sudah ditangani. Terima kasih sudah menjaga ruang aman kampus.
          </Empty>
        </div>
      ) : (
        <div className="list">
          {list.data.data.map((r) => (
            <button key={r.id} className="card card-pad-sm" style={{ textAlign: 'left', cursor: 'pointer', display: 'grid', gap: 8 }} onClick={() => open(r.id)}>
              <div className="row-between">
                <div className="row" style={{ gap: 8 }}>
                  <Lock size={16} className="muted" />
                  <b>{r.category}</b>
                  <span className="mono small muted">{r.code}</span>
                </div>
                <div className="row" style={{ gap: 6 }}>
                  <SlaPill sla={r.sla} now={now} compact />
                  <StatusBadge status={r.status} />
                </div>
              </div>
              <p className="small ink2" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                {r.description}
              </p>
              <span className="small muted">
                Masuk {timeAgo(r.created_at)} · {r.is_anonymous ? 'Anonim' : 'Pelapor terdaftar (identitas disembunyikan)'}
              </span>
            </button>
          ))}
        </div>
      )}

      {openId !== null && <SatgasDetail id={openId} onClose={() => open(null)} />}
    </>
  )
}

function SatgasDetail({ id, onClose }: { id: number; onClose: () => void }) {
  const toast = useToast()
  const qc = useQueryClient()
  const now = useNow(30000)
  const [status, setStatus] = useState<Status | ''>('')
  const [reason, setReason] = useState('')
  const [message, setMessage] = useState('')
  const [visibility, setVisibility] = useState<'public' | 'internal'>('public')
  const [error, setError] = useState<ApiError | null>(null)

  const detail = useQuery({
    queryKey: ['satgas-report', id],
    queryFn: () => api<{ data: Report }>(`/satgas/reports/${id}`).then((r) => r.data),
  })

  const done = (text: string) => {
    toast(text)
    setStatus('')
    setReason('')
    setMessage('')
    setError(null)
    void qc.invalidateQueries({ queryKey: ['satgas-report', id] })
    void qc.invalidateQueries({ queryKey: ['satgas-reports'] })
  }
  const fail = (e: unknown) => {
    if (e instanceof ApiError) setError(e)
    toast(errorMessage(e), 'error')
  }

  const changeStatus = useMutation({
    mutationFn: () => api(`/satgas/reports/${id}`, { method: 'PATCH', body: { status, reason: reason || undefined, message: message || undefined } }),
    onSuccess: () => done('Status laporan diperbarui. Pelapor dapat melihat perkembangannya.'),
    onError: fail,
  })
  const reply = useMutation({
    mutationFn: () => api(`/satgas/reports/${id}`, { method: 'PATCH', body: { message, visibility } }),
    onSuccess: () => done(visibility === 'public' ? 'Pesan terkirim ke pelapor.' : 'Catatan internal disimpan.'),
    onError: fail,
  })

  const r = detail.data

  return (
    <Drawer
      onClose={onClose}
      header={
        r ? (
          <div className="row-between">
            <div>
              <div className="cap">{r.code}</div>
              <b>{r.category}</b>
            </div>
            <StatusBadge status={r.status} />
          </div>
        ) : (
          <b>Laporan rahasia</b>
        )
      }
    >
      {detail.isLoading ? (
        <SkeletonList rows={3} />
      ) : detail.isError || !r ? (
        <ErrorState message={errorMessage(detail.error)} onRetry={() => detail.refetch()} />
      ) : (
        <>
          <div className="banner banner-neutral">
            <EyeOff size={18} />
            <div>
              <strong>Identitas pelapor tidak pernah ditampilkan</strong>
              Balas lewat kolom di bawah. Pelapor membaca balasan melalui kode pelacakannya sendiri.
            </div>
          </div>

          <section className="card card-pad stack-sm">
            <div className="row-between">
              <span className="cap">Isi laporan · terenkripsi</span>
              <SlaPill sla={r.sla} now={now} />
            </div>
            <p style={{ whiteSpace: 'pre-wrap' }}>{r.description}</p>
            <span className="small muted">Diterima {formatDateTime(r.created_at)}</span>
          </section>

          {r.next_statuses && r.next_statuses.length > 0 && (
            <section className="card card-pad stack">
              <h3 style={{ fontSize: '1rem' }}>Langkah berikutnya</h3>
              <div className="field">
                <label className="label" htmlFor="sg-status">Ubah status</label>
                <select id="sg-status" className="select" value={status} onChange={(e) => setStatus(e.target.value as Status)}>
                  <option value="">Pilih langkah</option>
                  {r.next_statuses.map((s) => (
                    <option key={s} value={s}>
                      {ACTION_LABEL[s] ?? STATUS_LABEL[s]}
                    </option>
                  ))}
                </select>
              </div>
              {status === 'rejected' && (
                <div className="field">
                  <label className="label" htmlFor="sg-reason">Alasan (dibaca pelapor)</label>
                  <textarea id="sg-reason" className="textarea" value={reason} onChange={(e) => setReason(e.target.value)} aria-invalid={Boolean(error?.field('reason'))} />
                  {error?.field('reason') && <span className="field-error">{error.field('reason')}</span>}
                </div>
              )}
              {status && (
                <div className="field">
                  <label className="label" htmlFor="sg-msg">Pesan untuk pelapor (opsional)</label>
                  <textarea id="sg-msg" className="textarea" style={{ minHeight: 80 }} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Tulis dengan tenang dan jelas. Sebutkan langkah berikutnya bila ada." />
                </div>
              )}
              <button className="btn btn-primary" disabled={!status || changeStatus.isPending} onClick={() => changeStatus.mutate()}>
                {changeStatus.isPending ? 'Menyimpan...' : 'Simpan langkah'}
              </button>
            </section>
          )}

          <section className="card card-pad stack">
            <div className="row-between">
              <h3 style={{ fontSize: '1rem' }}>Balasan</h3>
              <div className="segmented" role="group" aria-label="Jenis balasan">
                <button aria-pressed={visibility === 'public'} onClick={() => setVisibility('public')}>
                  Ke pelapor
                </button>
                <button aria-pressed={visibility === 'internal'} onClick={() => setVisibility('internal')}>
                  Catatan internal
                </button>
              </div>
            </div>
            <textarea
              className="textarea"
              value={status ? '' : message}
              disabled={Boolean(status)}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={visibility === 'public' ? 'Contoh: Terima kasih sudah berani bercerita. Kami ingin menawarkan pendampingan...' : 'Catatan hanya untuk tim Satgas.'}
              aria-label="Isi balasan"
            />
            <button className="btn btn-ghost" disabled={Boolean(status) || message.trim().length < 2 || reply.isPending} onClick={() => reply.mutate()}>
              <Send size={16} /> {visibility === 'public' ? 'Kirim ke pelapor' : 'Simpan catatan'}
            </button>
          </section>

          <section className="card card-pad">
            <div className="card-head">
              <h3>Riwayat</h3>
            </div>
            <Timeline report={r} staff upcoming={false} />
          </section>
        </>
      )}
    </Drawer>
  )
}

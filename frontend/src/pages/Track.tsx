import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Ban, CheckCircle2, Clock, MapPin, MessageCircle, Pause, RotateCcw, Search, Send, ThumbsUp, Users } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ProgressSteps, Timeline } from '../components/Timeline'
import { Empty, ErrorState, Modal, SkeletonList, SlaPill, Stars, StatusBadge, UrgencyBadge } from '../components/ui'
import { api, ApiError, errorMessage } from '../lib/api'
import { trackedCodes } from '../lib/drafts'
import { formatDateTime, STATUS_HINT, timeAgo } from '../lib/format'
import { useNow, useTitle } from '../lib/hooks'
import { useToast } from '../lib/toast'
import type { Report } from '../lib/types'

export default function Track() {
  const { code } = useParams()
  return code ? <TrackDetail code={code.toUpperCase()} /> : <TrackLookup />
}

function TrackLookup() {
  useTitle('Lacak laporan')
  const navigate = useNavigate()
  const [value, setValue] = useState('')
  const recent = trackedCodes()
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const v = value.trim().toUpperCase()
    if (v) navigate(`/lacak/${v}`)
  }
  return (
    <div className="page page-narrow">
      <div className="page-head">
        <div>
          <h1>Lacak laporan</h1>
          <p>Masukkan kode pelacakan dari slip laporanmu. Tidak perlu login.</p>
        </div>
      </div>
      <form className="card card-pad stack" onSubmit={submit}>
        <div className="field">
          <label className="label" htmlFor="code">
            Kode pelacakan
          </label>
          <input
            id="code"
            className="input mono"
            placeholder="Contoh: K7Q2-9XPA"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            autoCapitalize="characters"
            autoComplete="off"
            style={{ fontSize: '1.2rem', letterSpacing: '0.08em', minHeight: 54 }}
          />
        </div>
        <button className="btn btn-primary btn-lg" type="submit">
          <Search size={18} /> Lacak
        </button>
      </form>
      {recent.length > 0 && (
        <div className="stack-sm" style={{ marginTop: 22 }}>
          <span className="label">Pernah kamu lacak di perangkat ini</span>
          {recent.map((r) => (
            <Link key={r.code} to={`/lacak/${r.code}`} className="card-flat card-pad-sm row-between" style={{ textDecoration: 'none' }}>
              <span className="grow truncate">{r.title}</span>
              <span className="mono small muted">{r.code}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}

function TrackDetail({ code }: { code: string }) {
  useTitle(`Lacak ${code}`)
  const qc = useQueryClient()
  const toast = useToast()
  const now = useNow(15000)
  const [modal, setModal] = useState<null | 'confirm' | 'reopen' | 'appeal'>(null)
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState('')
  const [reason, setReason] = useState('')
  const [message, setMessage] = useState('')
  const [lastStatus, setLastStatus] = useState<string | null>(null)

  const q = useQuery({
    queryKey: ['track', code],
    queryFn: () => api<{ data: Report }>(`/track/${code}`).then((r) => r.data),
    refetchInterval: 12000,
    retry: false,
  })
  const report = q.data

  // Announce live status changes (the "parcel tracker" moment).
  useEffect(() => {
    if (!report) return
    if (lastStatus && lastStatus !== report.status) toast(`Status berubah: ${report.status_label}`)
    setLastStatus(report.status)
  }, [report, lastStatus, toast])

  const act = useMutation({
    mutationFn: ({ path, body }: { path: string; body: Record<string, unknown> }) => api<{ data: Report }>(`/track/${code}/${path}`, { body }),
    onSuccess: (res) => {
      qc.setQueryData(['track', code], res.data)
      setModal(null)
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  })

  if (q.isLoading) {
    return (
      <div className="page page-narrow">
        <SkeletonList rows={1} height={160} />
        <div style={{ height: 14 }} />
        <SkeletonList rows={4} height={60} />
      </div>
    )
  }
  if (q.isError) {
    const notFound = q.error instanceof ApiError && q.error.status === 404
    return (
      <div className="page page-narrow">
        {notFound ? (
          <Empty title="Kode pelacakan tidak ditemukan" icon={<Search size={28} />} action={<Link className="btn btn-primary" to="/lacak">Coba kode lain</Link>}>
            Periksa lagi kodenya ({code}). Kode terdiri dari 8 huruf/angka dengan tanda hubung.
          </Empty>
        ) : (
          <ErrorState message={errorMessage(q.error)} onRetry={() => void q.refetch()} />
        )}
      </div>
    )
  }
  if (!report) return null

  const parent = report.parent
  const shown = parent ?? report
  const photos = report.attachments?.filter((a) => a.kind === 'report') ?? []
  const proofs = (shown.attachments ?? []).filter((a) => a.kind === 'resolution_proof' && !a.url.includes('outcome-note'))

  return (
    <div className="page page-narrow">
      <div className="stack-lg">
        {/* Header card */}
        <div className="card card-pad stack reveal">
          <div className="row-between">
            <span className="cap">
              {report.code} · {code}
            </span>
            <SlaPill sla={shown.sla} now={now} />
          </div>
          <h1 style={{ fontSize: 'clamp(1.4rem, 4.5vw, 1.8rem)', fontFamily: 'var(--font-display)' }}>{report.title}</h1>
          <div className="row">
            <StatusBadge status={shown.status} />
            <UrgencyBadge urgency={report.urgency} />
            {shown.supporters_count > 0 && (
              <span className="badge badge-neutral">
                <Users size={12} /> {shown.supporters_count + 1} orang mengalami
              </span>
            )}
          </div>
          <ProgressSteps status={shown.status} />
          <p className="ink2">{STATUS_HINT[shown.status]}</p>
          <div className="row small muted">
            <MapPin size={15} /> {report.service?.name ?? report.location.label}
            {report.unit && <span>· ditangani {report.unit.name}</span>}
          </div>
        </div>

        {parent && (
          <div className="banner banner-info">
            <Users size={18} />
            <div>
              <strong>Laporanmu digabung dengan {parent.code}</strong>
              Masalah yang sama sudah dilaporkan. Status di bawah adalah perkembangan laporan induk.
            </div>
          </div>
        )}

        {/* Action needed from the reporter */}
        {report.status === 'resolved' && (
          <div className="card card-pad stack reveal" style={{ borderColor: 'var(--accent)', boxShadow: '0 0 0 3px var(--accent-soft)' }}>
            <div className="row">
              <CheckCircle2 size={22} color="var(--ok)" />
              <b style={{ fontSize: '1.05rem' }}>Petugas bilang sudah selesai. Benar begitu?</b>
            </div>
            {proofs.length > 0 && (
              <div className="photos" style={{ gridTemplateColumns: 'repeat(2, minmax(0,1fr))' }}>
                {proofs.map((p) => (
                  <figure key={p.id}>
                    <img src={p.url} alt="Foto bukti selesai" />
                  </figure>
                ))}
              </div>
            )}
            <p className="small muted">Laporan baru benar-benar tuntas setelah kamu setuju. Tanpa tanggapan, laporan ditutup otomatis dalam 72 jam (tidak dihitung sebagai kepuasan).</p>
            <div className="grid-2">
              <button className="btn btn-ok btn-lg" onClick={() => setModal('confirm')}>
                <ThumbsUp size={18} /> Sudah beres
              </button>
              <button className="btn btn-ghost btn-lg" onClick={() => setModal('reopen')}>
                <RotateCcw size={18} /> Belum beres
              </button>
            </div>
          </div>
        )}

        {report.status === 'waiting_budget' && (
          <div className="banner banner-neutral">
            <Pause size={18} />
            <div>
              <strong>Menunggu anggaran</strong>
              Pihak kampus sedang mengajukan dana perbaikan. Tenggat dijeda dan akan berjalan lagi setelah dana tersedia. Laporanmu tidak hilang.
            </div>
          </div>
        )}
        {report.status === 'rejected' && (
          <div className="banner banner-danger">
            <Ban size={18} />
            <div>
              <strong>Laporan tidak dapat diproses</strong>
              {report.rejection_reason}
              <div>
                <button className="btn btn-ghost btn-sm" onClick={() => setModal('appeal')}>
                  Ajukan banding
                </button>
              </div>
            </div>
          </div>
        )}
        {report.status === 'closed' && (
          <div className="banner banner-ok">
            <CheckCircle2 size={18} />
            <div>
              <strong>{report.auto_closed ? 'Ditutup otomatis' : 'Tuntas. Terima kasih sudah peduli!'}</strong>
              {report.rating ? `Nilai darimu: ${'★'.repeat(report.rating)}${'☆'.repeat(5 - report.rating)}` : report.auto_closed ? 'Tidak ada konfirmasi dari pelapor dalam 72 jam.' : ''}
            </div>
          </div>
        )}

        {/* Timeline */}
        <div className="card card-pad">
          <div className="card-head">
            <h2>Perjalanan laporan</h2>
            <span className="small muted">
              <Clock size={13} style={{ verticalAlign: -2 }} /> diperbarui {timeAgo(shown.updated_at, now)}
            </span>
          </div>
          <Timeline report={shown} />
        </div>

        {/* Thread */}
        {!['closed', 'duplicate'].includes(report.status) && (
          <form
            className="card card-pad stack-sm"
            onSubmit={(e) => {
              e.preventDefault()
              if (message.trim().length < 2) return
              act.mutate({ path: 'comment', body: { message } }, { onSuccess: () => { setMessage(''); toast('Pesan terkirim ke petugas.') } })
            }}
          >
            <label className="label" htmlFor="msg">
              <MessageCircle size={14} style={{ verticalAlign: -2 }} /> Tambah info atau tanya petugas
            </label>
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <input id="msg" className="input" placeholder={report.is_anonymous ? 'Tetap anonim. Tulis pesan...' : 'Tulis pesan...'} value={message} onChange={(e) => setMessage(e.target.value)} />
              <button className="btn btn-primary" disabled={act.isPending || message.trim().length < 2} aria-label="Kirim pesan">
                <Send size={17} />
              </button>
            </div>
          </form>
        )}

        {photos.length > 0 && (
          <div className="stack-sm">
            <span className="label">Foto laporan</span>
            <div className="photos">
              {photos.map((p) => (
                <figure key={p.id}>
                  <img src={p.url} alt="Foto laporan" loading="lazy" />
                </figure>
              ))}
            </div>
          </div>
        )}
        <p className="small muted center">Dibuat {formatDateTime(report.created_at)}{report.is_anonymous ? ' · dikirim anonim' : ''}</p>
      </div>

      {modal === 'confirm' && (
        <Modal
          title="Beri nilai penanganannya"
          onClose={() => setModal(null)}
          footer={
            <>
              <button className="btn btn-quiet" onClick={() => setModal(null)}>
                Batal
              </button>
              <button className="btn btn-ok" disabled={!rating || act.isPending} onClick={() => act.mutate({ path: 'confirm', body: { rating, comment } }, { onSuccess: () => toast('Terima kasih! Laporan ditandai tuntas.') })}>
                Konfirmasi tuntas
              </button>
            </>
          }
        >
          <p className="muted small">Nilaimu masuk ke papan akuntabilitas unit, tanpa namamu.</p>
          <Stars value={rating} onChange={setRating} />
          <textarea className="textarea" placeholder="Komentar (opsional)" value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} style={{ minHeight: 80 }} />
        </Modal>
      )}
      {modal === 'reopen' && (
        <Modal
          title="Apa yang belum beres?"
          onClose={() => setModal(null)}
          footer={
            <>
              <button className="btn btn-quiet" onClick={() => setModal(null)}>
                Batal
              </button>
              <button className="btn btn-primary" disabled={reason.trim().length < 3 || act.isPending} onClick={() => act.mutate({ path: 'reopen', body: { reason } }, { onSuccess: () => toast('Laporan dibuka kembali dan dikirim ke petugas.') })}>
                Buka kembali
              </button>
            </>
          }
        >
          <p className="muted small">Laporan akan kembali ke petugas dengan tenggat baru. Ceritakan singkat apa yang masih bermasalah.</p>
          <textarea className="textarea" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Contoh: AC masih meneteskan air setelah 1 jam dinyalakan." />
        </Modal>
      )}
      {modal === 'appeal' && (
        <Modal
          title="Ajukan banding"
          onClose={() => setModal(null)}
          footer={
            <>
              <button className="btn btn-quiet" onClick={() => setModal(null)}>
                Batal
              </button>
              <button className="btn btn-primary" disabled={reason.trim().length < 5 || act.isPending} onClick={() => act.mutate({ path: 'appeal', body: { reason } }, { onSuccess: () => toast('Banding terkirim ke kepala unit.') })}>
                Kirim banding
              </button>
            </>
          }
        >
          <p className="muted small">Banding dibaca kepala unit. Jelaskan mengapa laporan ini perlu ditinjau ulang.</p>
          <textarea className="textarea" value={reason} onChange={(e) => setReason(e.target.value)} />
        </Modal>
      )}
    </div>
  )
}

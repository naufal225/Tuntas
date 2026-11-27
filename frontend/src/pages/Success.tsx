import { useQuery } from '@tanstack/react-query'
import { Check, Clock, Copy, CloudOff, Search, Share2 } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { StatusBadge } from '../components/ui'
import { api } from '../lib/api'
import { formatDateTime } from '../lib/format'
import { useTitle } from '../lib/hooks'
import { useToast } from '../lib/toast'
import type { Report } from '../lib/types'

export default function Success() {
  useTitle('Laporan terkirim')
  const { tracking } = useParams()
  const state = (useLocation().state ?? {}) as { code?: string; title?: string; seconds?: number; location?: string; queued?: boolean }
  const toast = useToast()
  const queued = tracking === 'antre' || state.queued
  const url = `${window.location.origin}/lacak/${tracking}`

  const report = useQuery({
    queryKey: ['track', tracking],
    queryFn: () => api<{ data: Report }>(`/track/${tracking}`).then((r) => r.data),
    enabled: !queued,
  })
  const r = report.data

  if (queued) {
    return (
      <div className="page page-narrow">
        <div className="card card-pad stack center reveal" style={{ justifyItems: 'center' }}>
          <div className="empty-art" style={{ background: 'var(--warn-soft)', color: 'var(--warn)' }}>
            <CloudOff size={28} />
          </div>
          <h1 style={{ fontSize: '1.6rem' }}>Laporan disimpan di perangkat</h1>
          <p className="muted">"{state.title}" akan terkirim otomatis begitu kamu online lagi. Kode pelacakan muncul sebagai notifikasi saat itu.</p>
          <Link to="/" className="btn btn-primary">
            Ke beranda
          </Link>
        </div>
      </div>
    )
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(tracking ?? '')
      toast('Kode pelacakan disalin.')
    } catch {
      toast('Salin manual: ' + tracking)
    }
  }
  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Lacak laporan Tuntas', text: `Kode pelacakan ${tracking}`, url })
      } catch {
        /* cancelled */
      }
    } else void copy()
  }

  return (
    <div className="page page-narrow">
      <div className="stack-lg">
        <div className="center stack-sm reveal" style={{ justifyItems: 'center' }}>
          <div className="empty-art" style={{ background: 'var(--ok-soft)', color: 'var(--ok)', width: 72, height: 72 }}>
            <Check size={36} strokeWidth={2.4} />
          </div>
          <h1 style={{ fontSize: 'clamp(1.6rem, 5vw, 2.1rem)' }}>Laporanmu sudah kami terima</h1>
          <p className="muted" style={{ maxWidth: 440 }}>
            Laporan ini sekarang punya pemilik dan tenggat. Kamu akan melihat setiap langkahnya sampai selesai.
            {state.seconds ? ` Dikirim dalam ${state.seconds} detik.` : ''}
          </p>
        </div>

        <div className="reveal reveal-2">
          <div className="slip">
            <div className="slip-head">
              <span className="cap">Slip laporan · simpan kode ini</span>
              <span className="slip-code">{tracking}</span>
              {r ? <StatusBadge status={r.status} /> : <span className="skeleton" style={{ width: 90, height: 24, borderRadius: 99 }} />}
            </div>
            <div className="slip-rows">
              <div>
                <span>Nomor laporan</span>
                <b className="mono">{r?.code ?? state.code ?? '-'}</b>
              </div>
              <div>
                <span>Masalah</span>
                <b>{r?.title ?? state.title}</b>
              </div>
              <div>
                <span>{r?.type === 'admin_service' ? 'Layanan' : 'Lokasi'}</span>
                <b>{r?.service?.name ?? r?.location.label ?? state.location ?? '-'}</b>
              </div>
              <div>
                <span>Diteruskan ke</span>
                <b>{r?.unit?.name ?? '-'}</b>
              </div>
              <div>
                <span>
                  <Clock size={13} style={{ verticalAlign: -2 }} /> Target respons
                </span>
                <b className="mono">{formatDateTime(r?.sla.response_due_at)}</b>
              </div>
              <div>
                <span>Target selesai</span>
                <b className="mono">{formatDateTime(r?.sla.resolve_due_at)}</b>
              </div>
            </div>
            <div className="slip-foot">
              <p className="small muted" style={{ maxWidth: 200 }}>
                Pindai untuk melacak tanpa login, kapan saja.
              </p>
              <div className="qr-box">
                <QRCodeSVG value={url} size={92} fgColor="#16302b" level="M" />
              </div>
            </div>
          </div>
        </div>

        <div className="grid-2 reveal reveal-3">
          <button className="btn btn-ghost" onClick={() => void copy()}>
            <Copy size={17} /> Salin kode
          </button>
          <button className="btn btn-ghost" onClick={() => void share()}>
            <Share2 size={17} /> Bagikan tautan
          </button>
        </div>
        <Link to={`/lacak/${tracking}`} className="btn btn-primary btn-lg reveal reveal-4">
          <Search size={18} /> Lacak laporan ini
        </Link>
        <p className="small muted center">
          Laporan dianggap selesai hanya setelah <b>kamu</b> mengonfirmasi. Kalau belum beres, kamu bisa membukanya kembali.
        </p>
      </div>
    </div>
  )
}

import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Camera, Printer } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { useSearchParams } from 'react-router-dom'
import { PnjLogo } from '../../components/CampusCredit'
import { brand } from '../../config/brand'
import { Empty, ErrorState, Logo, SkeletonList } from '../../components/ui'
import { api, errorMessage } from '../../lib/api'
import { useMeta, useTitle } from '../../lib/hooks'
import './admin.css'

interface Tile {
  code: string
  kind: 'room' | 'asset'
  label: string
  sublabel: string
  url: string
}

const TYPES: Record<string, string> = { '': 'Semua jenis aset', ac: 'AC', projector: 'Proyektor', lamp: 'Lampu', wifi: 'WiFi AP', toilet: 'Toilet', lift: 'Lift' }

/** Printable A4 sheet of QR stickers: room and asset codes open the report wizard pre-filled. */
export default function QrSheet() {
  useTitle('Lembar QR')
  const [params, setParams] = useSearchParams()
  const buildingId = params.get('building_id') ?? ''
  const rooms = params.get('rooms') !== '0'
  const type = params.get('type') ?? ''
  const meta = useMeta()

  const sheet = useQuery({
    queryKey: ['qr-sheet', buildingId, rooms, type],
    queryFn: () => api<{ data: Tile[] }>(`/admin/assets/qr-sheet?building_id=${buildingId}&rooms=${rooms ? 1 : 0}&type=${type}`).then((r) => r.data),
  })

  const update = (k: string, v: string) => {
    const next = new URLSearchParams(params)
    if (v === '') next.delete(k)
    else next.set(k, v)
    setParams(next, { replace: true })
  }

  return (
    <div style={{ background: 'var(--bg)', minHeight: '100dvh' }}>
      <div className="qr-toolbar no-print">
        <a className="btn btn-quiet btn-sm" href="/admin/aset">
          <ArrowLeft size={16} /> Aset & QR
        </a>
        <select className="select" value={buildingId} onChange={(e) => update('building_id', e.target.value)} aria-label="Gedung">
          <option value="">Semua gedung</option>
          {meta.data?.buildings.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
        <select className="select" value={type} onChange={(e) => update('type', e.target.value)} aria-label="Jenis aset">
          {Object.entries(TYPES).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <label className="check" style={{ alignItems: 'center' }}>
          <input type="checkbox" checked={rooms} onChange={(e) => update('rooms', e.target.checked ? '' : '0')} />
          Sertakan QR ruang
        </label>
        <span className="grow" />
        {sheet.data && <span className="small muted">{sheet.data.length} stiker</span>}
        <button className="btn btn-primary btn-sm" onClick={() => window.print()} disabled={!sheet.data?.length}>
          <Printer size={16} /> Cetak
        </button>
      </div>

      <div className="qr-page">
        <div className="row-between no-print" style={{ marginBottom: 12 }}>
          <div>
            <h1 style={{ fontSize: '1.4rem' }}>Lembar QR siap cetak</h1>
          </div>
        </div>
        {sheet.isLoading ? (
          <SkeletonList rows={4} height={160} />
        ) : sheet.isError ? (
          <ErrorState message={errorMessage(sheet.error)} onRetry={() => sheet.refetch()} />
        ) : !sheet.data?.length ? (
          <Empty title="Tidak ada QR untuk filter ini">Ubah filter gedung atau jenis aset.</Empty>
        ) : (
          <div className="qr-sheet">
            {sheet.data.map((t) => (
              <div className="qr-tile" key={t.code}>
                <div className="row" style={{ gap: 6, justifyContent: 'center' }}>
                  <PnjLogo size={20} alt={`Logo ${brand.campus}`} />
                  <i className="qr-sep" aria-hidden="true" />
                  <Logo size={18} />
                  <b style={{ fontFamily: 'var(--font-display)', fontSize: '0.86rem' }}>Tuntas</b>
                </div>
                <QRCodeSVG value={t.url} size={120} level="M" />
                <span className="cta">
                  <Camera size={14} /> Scan untuk lapor
                </span>
                <b>{t.label}</b>
                <span>{t.sublabel}</span>
                <span style={{ fontFamily: 'var(--font-mono)' }}>Lapor ≤30 detik, tanpa login</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, Pencil, Plus, Printer, QrCode, Repeat } from 'lucide-react'
import { QRCodeCanvas, QRCodeSVG } from 'qrcode.react'
import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Drawer, Empty, ErrorState, Modal, SkeletonList, StatusBadge } from '../../components/ui'
import { api, ApiError, errorMessage } from '../../lib/api'
import { formatDate, formatDateTime } from '../../lib/format'
import { useMeta, useTitle } from '../../lib/hooks'
import { useToast } from '../../lib/toast'
import type { Status } from '../../lib/types'
import './admin.css'

interface AssetRow {
  id: number
  code: string
  name: string
  type: string
  room_id: number
  installed_at: string | null
  notes: string | null
  reports_60d: number
  room: { id: number; code: string; name: string; building: { id: number; name: string; code: string } }
}

interface AssetDetail {
  asset: AssetRow & { room: AssetRow['room'] & { floor: { name: string } } }
  qr_url: string
  history: { id: number; code: string; title: string; status: Status; created_at: string; resolved_at: string | null }[]
  root_cause: { count: number; avg_interval_days: number | null; recommendation: string } | null
}

const ASSET_TYPES: Record<string, string> = {
  ac: 'AC',
  projector: 'Proyektor',
  lamp: 'Lampu',
  wifi: 'WiFi AP',
  toilet: 'Toilet / kloset',
  lift: 'Lift',
  chair: 'Kursi / furnitur',
  other: 'Lainnya',
}

export default function Assets() {
  useTitle('Aset & QR')
  const [buildingId, setBuildingId] = useState('')
  const [q, setQ] = useState('')
  const [openId, setOpenId] = useState<number | null>(null)
  const [editing, setEditing] = useState<AssetRow | 'new' | null>(null)
  const meta = useMeta()

  const list = useQuery({
    queryKey: ['admin-assets', buildingId, q],
    queryFn: () => api<{ data: AssetRow[] }>(`/admin/assets?building_id=${buildingId}&q=${encodeURIComponent(q)}`).then((r) => r.data),
  })

  const repeat = list.data?.filter((a) => a.reports_60d >= 3).length ?? 0

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Aset & QR</h1>
          <p>Setiap ruang dan aset punya QR. Mahasiswa cukup memindai, lokasinya terisi otomatis.</p>
        </div>
        <div className="row">
          <Link className="btn btn-ghost" to={`/admin/aset/cetak${buildingId ? `?building_id=${buildingId}` : ''}`}>
            <Printer size={18} /> Cetak lembar QR
          </Link>
          <button className="btn btn-primary" onClick={() => setEditing('new')}>
            <Plus size={18} /> Tambah aset
          </button>
        </div>
      </div>

      {repeat > 0 && (
        <div className="banner banner-danger" style={{ marginBottom: 14 }}>
          <Repeat size={18} />
          <div>
            <strong>{repeat} aset rusak berulang dalam 60 hari</strong>
            Aset dengan 3 laporan atau lebih sebaiknya dipertimbangkan untuk diganti, bukan diperbaiki lagi.
          </div>
        </div>
      )}

      <div className="admin-toolbar">
        <select className="select" value={buildingId} onChange={(e) => setBuildingId(e.target.value)} aria-label="Filter gedung">
          <option value="">Semua gedung</option>
          {meta.data?.buildings.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
        <input className="input" placeholder="Cari kode atau nama aset" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Cari aset" />
        {list.data && <span className="small muted">{list.data.length} aset</span>}
      </div>

      <div className="card">
        {list.isLoading ? (
          <div className="card-pad">
            <SkeletonList rows={6} height={44} />
          </div>
        ) : list.isError ? (
          <ErrorState message={errorMessage(list.error)} onRetry={() => list.refetch()} />
        ) : !list.data?.length ? (
          <Empty title="Belum ada aset" action={<button className="btn btn-primary btn-sm" onClick={() => setEditing('new')}>Tambah aset</button>}>
            Tidak ada aset yang cocok dengan filter ini.
          </Empty>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Kode</th>
                  <th>Nama</th>
                  <th>Jenis</th>
                  <th>Lokasi</th>
                  <th>Dipasang</th>
                  <th>Laporan 60 hari</th>
                  <th aria-label="Aksi" />
                </tr>
              </thead>
              <tbody>
                {list.data.map((a) => (
                  <tr key={a.id} onClick={() => setOpenId(a.id)}>
                    <td className="mono">{a.code}</td>
                    <td>
                      <b>{a.name}</b>
                    </td>
                    <td>{ASSET_TYPES[a.type] ?? a.type}</td>
                    <td className="small">
                      {a.room.building.name}
                      <br />
                      <span className="muted">Ruang {a.room.name}</span>
                    </td>
                    <td className="small muted">{a.installed_at ? formatDate(a.installed_at) : '-'}</td>
                    <td>
                      {a.reports_60d >= 3 ? (
                        <span className="badge badge-danger">
                          <Repeat size={12} /> Rusak berulang · {a.reports_60d}×
                        </span>
                      ) : (
                        <span className="mono small">{a.reports_60d}</span>
                      )}
                    </td>
                    <td>
                      <button
                        className="icon-btn"
                        aria-label={`Ubah ${a.name}`}
                        onClick={(e) => {
                          e.stopPropagation()
                          setEditing(a)
                        }}
                      >
                        <Pencil size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {openId !== null && <AssetDrawer id={openId} onClose={() => setOpenId(null)} />}
      {editing && <AssetForm asset={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  )
}

function AssetDrawer({ id, onClose }: { id: number; onClose: () => void }) {
  const detail = useQuery({
    queryKey: ['admin-asset', id],
    queryFn: () => api<{ data: AssetDetail }>(`/admin/assets/${id}`).then((r) => r.data),
  })
  const canvasWrap = useRef<HTMLDivElement>(null)
  const d = detail.data

  const download = () => {
    const canvas = canvasWrap.current?.querySelector('canvas')
    if (!canvas || !d) return
    const a = document.createElement('a')
    a.href = canvas.toDataURL('image/png')
    a.download = `QR-${d.asset.code}.png`
    a.click()
  }

  return (
    <Drawer
      onClose={onClose}
      header={
        d ? (
          <div>
            <div className="cap">{d.asset.code}</div>
            <b>{d.asset.name}</b>
          </div>
        ) : (
          <b>Detail aset</b>
        )
      }
    >
      {detail.isLoading ? (
        <SkeletonList rows={3} />
      ) : detail.isError || !d ? (
        <ErrorState message={errorMessage(detail.error)} onRetry={() => detail.refetch()} />
      ) : (
        <>
          {d.root_cause && (
            <div className="banner banner-danger">
              <Repeat size={18} />
              <div>
                <strong>Analisis akar masalah</strong>
                {d.root_cause.recommendation}
              </div>
            </div>
          )}
          <div className="card card-pad">
            <div className="row" style={{ alignItems: 'flex-start', gap: 18 }}>
              <div className="qr-box">
                <QRCodeSVG value={d.qr_url} size={132} level="M" />
              </div>
              <div className="stack-sm grow">
                <div className="cap">Lokasi</div>
                <b>{d.asset.room.building.name}</b>
                <span className="small muted">
                  {d.asset.room.floor?.name} · Ruang {d.asset.room.name}
                </span>
                <span className="small muted">
                  {ASSET_TYPES[d.asset.type] ?? d.asset.type}
                  {d.asset.installed_at ? ` · dipasang ${formatDate(d.asset.installed_at)}` : ''}
                </span>
                <a className="small link" href={d.qr_url} target="_blank" rel="noreferrer">
                  {d.qr_url}
                </a>
                <div className="row">
                  <button className="btn btn-ghost btn-sm" onClick={download}>
                    <Download size={16} /> Unduh QR
                  </button>
                </div>
              </div>
            </div>
            <div ref={canvasWrap} style={{ display: 'none' }} aria-hidden="true">
              <QRCodeCanvas value={d.qr_url} size={720} level="M" marginSize={2} />
            </div>
          </div>

          <div className="card card-pad">
            <div className="card-head">
              <h3>Riwayat laporan</h3>
              <span className="badge badge-neutral">{d.history.length} laporan</span>
            </div>
            {d.history.length ? (
              <div className="history">
                {d.history.map((h) => (
                  <div key={h.id}>
                    <div className="grow">
                      <b style={{ fontSize: '0.88rem' }}>{h.title}</b>
                      <div className="small muted">
                        <span className="mono">{h.code}</span> · {formatDateTime(h.created_at)}
                      </div>
                    </div>
                    <StatusBadge status={h.status} />
                  </div>
                ))}
              </div>
            ) : (
              <Empty title="Belum pernah dilaporkan" icon={<QrCode size={26} />}>
                Aset ini belum pernah bermasalah.
              </Empty>
            )}
          </div>
        </>
      )}
    </Drawer>
  )
}

function AssetForm({ asset, onClose }: { asset: AssetRow | null; onClose: () => void }) {
  const meta = useMeta()
  const toast = useToast()
  const qc = useQueryClient()
  const [form, setForm] = useState({
    code: asset?.code ?? '',
    name: asset?.name ?? '',
    type: asset?.type ?? 'ac',
    room_id: asset?.room_id ? String(asset.room_id) : '',
    installed_at: asset?.installed_at?.slice(0, 10) ?? '',
  })
  const [error, setError] = useState<ApiError | null>(null)

  const save = useMutation({
    mutationFn: () =>
      api(asset ? `/admin/assets/${asset.id}` : '/admin/assets', {
        method: asset ? 'PUT' : 'POST',
        body: { ...form, room_id: Number(form.room_id), installed_at: form.installed_at || null },
      }),
    onSuccess: () => {
      toast(asset ? 'Aset diperbarui.' : 'Aset ditambahkan. QR-nya siap dicetak.')
      void qc.invalidateQueries({ queryKey: ['admin-assets'] })
      void qc.invalidateQueries({ queryKey: ['meta'] })
      onClose()
    },
    onError: (e) => {
      if (e instanceof ApiError) setError(e)
      toast(errorMessage(e), 'error')
    },
  })

  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }))

  return (
    <Modal
      title={asset ? 'Ubah aset' : 'Tambah aset'}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-quiet" onClick={onClose}>
            Batal
          </button>
          <button className="btn btn-primary" disabled={save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? 'Menyimpan...' : 'Simpan'}
          </button>
        </>
      }
    >
      <div className="admin-form">
        <div className="two">
          <div className="field">
            <label className="label" htmlFor="a-code">Kode aset (untuk QR)</label>
            <input id="a-code" className="input mono" value={form.code} onChange={set('code')} placeholder="AC-FT204-03" aria-invalid={Boolean(error?.field('code'))} />
            {error?.field('code') && <span className="field-error">{error.field('code')}</span>}
          </div>
          <div className="field">
            <label className="label" htmlFor="a-type">Jenis</label>
            <select id="a-type" className="select" value={form.type} onChange={set('type')}>
              {Object.entries(ASSET_TYPES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="field">
          <label className="label" htmlFor="a-name">Nama</label>
          <input id="a-name" className="input" value={form.name} onChange={set('name')} placeholder="AC Kelas 2.04 #3" aria-invalid={Boolean(error?.field('name'))} />
          {error?.field('name') && <span className="field-error">{error.field('name')}</span>}
        </div>
        <div className="two">
          <div className="field">
            <label className="label" htmlFor="a-room">Ruang</label>
            <select id="a-room" className="select" value={form.room_id} onChange={set('room_id')} aria-invalid={Boolean(error?.field('room_id'))}>
              <option value="">Pilih ruang</option>
              {meta.data?.buildings.map((b) => (
                <optgroup key={b.id} label={b.name}>
                  {b.floors.flatMap((f) =>
                    f.rooms.map((r) => (
                      <option key={r.id} value={r.id}>
                        {f.name} · {r.name}
                      </option>
                    )),
                  )}
                </optgroup>
              ))}
            </select>
            {error?.field('room_id') && <span className="field-error">{error.field('room_id')}</span>}
          </div>
          <div className="field">
            <label className="label" htmlFor="a-inst">Tanggal pasang</label>
            <input id="a-inst" type="date" className="input" value={form.installed_at} onChange={set('installed_at')} />
          </div>
        </div>
      </div>
    </Modal>
  )
}

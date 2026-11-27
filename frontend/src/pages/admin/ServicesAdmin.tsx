import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, FileText, Pencil, Plus, X } from 'lucide-react'
import { useState } from 'react'
import { Empty, ErrorState, Modal, SkeletonList } from '../../components/ui'
import { api, ApiError, errorMessage } from '../../lib/api'
import { useMeta, useTitle } from '../../lib/hooks'
import { useToast } from '../../lib/toast'
import './admin.css'

interface ServiceRow {
  id: number
  name: string
  slug: string
  category: string
  description: string
  sop: string[]
  required_documents: string[]
  estimate_working_days: number
  location_hint: string | null
  unit_id: number | null
  unit: { id: number; name: string } | null
}

export default function ServicesAdmin() {
  useTitle('Katalog layanan')
  const [editing, setEditing] = useState<ServiceRow | 'new' | null>(null)
  const list = useQuery({ queryKey: ['admin-services'], queryFn: () => api<{ data: ServiceRow[] }>('/admin/services').then((r) => r.data) })

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Katalog layanan administrasi</h1>
          <p>SOP, dokumen, dan estimasi yang jelas mengurangi tiket. Estimasi hari kerja juga menjadi tenggat SLA layanan.</p>
        </div>
        <button className="btn btn-primary" onClick={() => setEditing('new')}>
          <Plus size={18} /> Layanan baru
        </button>
      </div>

      {list.isLoading ? (
        <SkeletonList rows={4} height={110} />
      ) : list.isError ? (
        <ErrorState message={errorMessage(list.error)} onRetry={() => list.refetch()} />
      ) : !list.data?.length ? (
        <div className="card">
          <Empty title="Katalog masih kosong" icon={<FileText size={26} />} action={<button className="btn btn-primary btn-sm" onClick={() => setEditing('new')}>Tambah layanan</button>} />
        </div>
      ) : (
        <div className="grid-2">
          {list.data.map((s) => (
            <article key={s.id} className="card card-pad stack-sm">
              <div className="row-between" style={{ alignItems: 'flex-start' }}>
                <div className="grow">
                  <span className="cap">{s.category}</span>
                  <h3 style={{ fontSize: '1.02rem', marginTop: 2 }}>{s.name}</h3>
                </div>
                <span className="badge badge-ink">{s.estimate_working_days} hari kerja</span>
              </div>
              <p className="small ink2">{s.description}</p>
              <div className="row small muted">
                <span>{s.sop.length} langkah SOP</span>·<span>{s.required_documents.length} dokumen</span>
                {s.unit && (
                  <>
                    ·<span>{s.unit.name}</span>
                  </>
                )}
              </div>
              <div className="row" style={{ justifyContent: 'flex-end' }}>
                <button className="btn btn-quiet btn-sm" onClick={() => setEditing(s)}>
                  <Pencil size={15} /> Ubah
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {editing && <ServiceForm service={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  )
}

function ListEditor({ label, items, onChange, placeholder }: { label: string; items: string[]; onChange: (v: string[]) => void; placeholder: string }) {
  const move = (i: number, d: number) => {
    const next = [...items]
    const j = i + d
    if (j < 0 || j >= next.length) return
    ;[next[i], next[j]] = [next[j], next[i]]
    onChange(next)
  }
  return (
    <div className="field">
      <span className="label">{label}</span>
      <div className="list-editor">
        {items.map((item, i) => (
          <div className="item" key={i}>
            <span className="n">{i + 1}</span>
            <input className="input" value={item} placeholder={placeholder} onChange={(e) => onChange(items.map((x, k) => (k === i ? e.target.value : x)))} aria-label={`${label} ${i + 1}`} />
            <div style={{ display: 'grid' }}>
              <button type="button" className="icon-btn" style={{ width: 32, height: 22 }} onClick={() => move(i, -1)} aria-label="Naikkan">
                <ArrowUp size={13} />
              </button>
              <button type="button" className="icon-btn" style={{ width: 32, height: 22 }} onClick={() => move(i, 1)} aria-label="Turunkan">
                <ArrowDown size={13} />
              </button>
            </div>
            <button type="button" className="icon-btn" onClick={() => onChange(items.filter((_, k) => k !== i))} aria-label={`Hapus ${label.toLowerCase()} ${i + 1}`}>
              <X size={16} />
            </button>
          </div>
        ))}
        <button type="button" className="btn btn-ghost btn-sm" style={{ justifySelf: 'start' }} onClick={() => onChange([...items, ''])}>
          <Plus size={14} /> Tambah
        </button>
      </div>
    </div>
  )
}

function ServiceForm({ service, onClose }: { service: ServiceRow | null; onClose: () => void }) {
  const meta = useMeta()
  const toast = useToast()
  const qc = useQueryClient()
  const [form, setForm] = useState({
    name: service?.name ?? '',
    category: service?.category ?? meta.data?.categories.admin_service[0] ?? 'Layanan lainnya',
    description: service?.description ?? '',
    estimate_working_days: String(service?.estimate_working_days ?? 3),
    location_hint: service?.location_hint ?? '',
    unit_id: service?.unit_id ? String(service.unit_id) : String(meta.data?.units.find((u) => u.name === 'BAAK')?.id ?? ''),
  })
  const [sop, setSop] = useState<string[]>(service?.sop ?? [''])
  const [docs, setDocs] = useState<string[]>(service?.required_documents ?? [''])
  const [error, setError] = useState<ApiError | null>(null)

  const save = useMutation({
    mutationFn: () =>
      api(service ? `/admin/services/${service.id}` : '/admin/services', {
        method: service ? 'PUT' : 'POST',
        body: {
          ...form,
          estimate_working_days: Number(form.estimate_working_days),
          unit_id: form.unit_id ? Number(form.unit_id) : null,
          location_hint: form.location_hint || null,
          sop: sop.map((s) => s.trim()).filter(Boolean),
          required_documents: docs.map((s) => s.trim()).filter(Boolean),
        },
      }),
    onSuccess: () => {
      toast(service ? 'Layanan diperbarui.' : 'Layanan ditambahkan ke katalog.')
      void qc.invalidateQueries({ queryKey: ['admin-services'] })
      void qc.invalidateQueries({ queryKey: ['meta'] })
      void qc.invalidateQueries({ queryKey: ['services'] })
      onClose()
    },
    onError: (e) => {
      if (e instanceof ApiError) setError(e)
      toast(errorMessage(e), 'error')
    },
  })

  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const err = (k: string) => error?.field(k) && <span className="field-error">{error.field(k)}</span>

  return (
    <Modal
      title={service ? 'Ubah layanan' : 'Layanan baru'}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-quiet" onClick={onClose}>
            Batal
          </button>
          <button className="btn btn-primary" disabled={save.isPending} onClick={() => save.mutate()}>
            Simpan
          </button>
        </>
      }
    >
      <div className="admin-form">
        <div className="field">
          <label className="label" htmlFor="s-name">Nama layanan</label>
          <input id="s-name" className="input" value={form.name} onChange={set('name')} aria-invalid={Boolean(error?.field('name'))} />
          {err('name')}
        </div>
        <div className="two">
          <div className="field">
            <label className="label" htmlFor="s-cat">Kategori tiket</label>
            <select id="s-cat" className="select" value={form.category} onChange={set('category')}>
              {meta.data?.categories.admin_service.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label className="label" htmlFor="s-days">Estimasi (hari kerja)</label>
            <input id="s-days" className="input" type="number" min={1} max={60} value={form.estimate_working_days} onChange={set('estimate_working_days')} aria-invalid={Boolean(error?.field('estimate_working_days'))} />
            {err('estimate_working_days')}
          </div>
        </div>
        <div className="field">
          <label className="label" htmlFor="s-desc">Deskripsi</label>
          <textarea id="s-desc" className="textarea" style={{ minHeight: 80 }} value={form.description} onChange={set('description')} aria-invalid={Boolean(error?.field('description'))} />
          {err('description')}
        </div>
        <ListEditor label="Langkah SOP" items={sop} onChange={setSop} placeholder="Contoh: Isi formulir permohonan" />
        {err('sop')}
        <ListEditor label="Dokumen yang diperlukan" items={docs} onChange={setDocs} placeholder="Contoh: Fotokopi KTM" />
        {err('required_documents')}
        <div className="two">
          <div className="field">
            <label className="label" htmlFor="s-loc">Lokasi layanan</label>
            <input id="s-loc" className="input" value={form.location_hint} onChange={set('location_hint')} placeholder="Gedung Rektorat Lt.1, Loket 3" />
          </div>
          <div className="field">
            <label className="label" htmlFor="s-unit">Unit</label>
            <select id="s-unit" className="select" value={form.unit_id} onChange={set('unit_id')}>
              <option value="">-</option>
              {meta.data?.units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>
    </Modal>
  )
}

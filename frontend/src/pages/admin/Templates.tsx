import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { MessageSquareText, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Empty, ErrorState, Modal, SkeletonList } from '../../components/ui'
import { api, ApiError, errorMessage } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { useMeta, useTitle } from '../../lib/hooks'
import { useToast } from '../../lib/toast'
import './admin.css'

interface Template {
  id: number
  title: string
  body: string
  unit_id: number | null
  unit: { id: number; name: string } | null
}

export default function Templates() {
  useTitle('Template balasan')
  const { user } = useAuth()
  const toast = useToast()
  const qc = useQueryClient()
  const [editing, setEditing] = useState<Template | 'new' | null>(null)
  const [deleting, setDeleting] = useState<Template | null>(null)
  const list = useQuery({ queryKey: ['admin-templates'], queryFn: () => api<{ data: Template[] }>('/admin/master/templates').then((r) => r.data) })

  const remove = useMutation({
    mutationFn: (id: number) => api(`/admin/templates/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast('Template dihapus.')
      setDeleting(null)
      void qc.invalidateQueries({ queryKey: ['admin-templates'] })
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  })

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Template balasan</h1>
          <p>Balasan siap pakai supaya jawaban ke pelapor cepat, konsisten, dan tetap ramah.</p>
        </div>
        <button className="btn btn-primary" onClick={() => setEditing('new')}>
          <Plus size={18} /> Template baru
        </button>
      </div>

      {list.isLoading ? (
        <SkeletonList rows={4} height={96} />
      ) : list.isError ? (
        <ErrorState message={errorMessage(list.error)} onRetry={() => list.refetch()} />
      ) : !list.data?.length ? (
        <div className="card">
          <Empty title="Belum ada template" icon={<MessageSquareText size={26} />} action={<button className="btn btn-primary btn-sm" onClick={() => setEditing('new')}>Buat template</button>}>
            Template muncul sebagai pilihan cepat di kolom balasan inbox.
          </Empty>
        </div>
      ) : (
        <div className="grid-2">
          {list.data.map((t) => (
            <article key={t.id} className="card card-pad stack-sm">
              <div className="row-between">
                <b>{t.title}</b>
                <span className="badge badge-neutral">{t.unit?.name ?? 'Semua unit'}</span>
              </div>
              <p className="small ink2" style={{ whiteSpace: 'pre-wrap' }}>
                {t.body}
              </p>
              <div className="row" style={{ justifyContent: 'flex-end' }}>
                <button className="btn btn-quiet btn-sm" onClick={() => setEditing(t)}>
                  <Pencil size={15} /> Ubah
                </button>
                {user?.role === 'admin' && (
                  <button className="btn btn-quiet btn-sm" onClick={() => setDeleting(t)}>
                    <Trash2 size={15} /> Hapus
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {editing && <TemplateForm template={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {deleting && (
        <Modal
          title="Hapus template?"
          onClose={() => setDeleting(null)}
          footer={
            <>
              <button className="btn btn-quiet" onClick={() => setDeleting(null)}>
                Batal
              </button>
              <button className="btn btn-danger" disabled={remove.isPending} onClick={() => remove.mutate(deleting.id)}>
                Hapus
              </button>
            </>
          }
        >
          <p>
            Template <b>{deleting.title}</b> akan dihapus. Balasan yang sudah terkirim tidak berubah.
          </p>
        </Modal>
      )}
    </>
  )
}

function TemplateForm({ template, onClose }: { template: Template | null; onClose: () => void }) {
  const meta = useMeta()
  const toast = useToast()
  const qc = useQueryClient()
  const [title, setTitle] = useState(template?.title ?? '')
  const [body, setBody] = useState(template?.body ?? '')
  const [unitId, setUnitId] = useState(template?.unit_id ? String(template.unit_id) : '')
  const [error, setError] = useState<ApiError | null>(null)

  const save = useMutation({
    mutationFn: () =>
      api(template ? `/admin/templates/${template.id}` : '/admin/templates', {
        method: template ? 'PUT' : 'POST',
        body: { title, body, unit_id: unitId ? Number(unitId) : null },
      }),
    onSuccess: () => {
      toast(template ? 'Template diperbarui.' : 'Template dibuat.')
      void qc.invalidateQueries({ queryKey: ['admin-templates'] })
      void qc.invalidateQueries({ queryKey: ['templates'] })
      onClose()
    },
    onError: (e) => {
      if (e instanceof ApiError) setError(e)
      toast(errorMessage(e), 'error')
    },
  })

  return (
    <Modal
      title={template ? 'Ubah template' : 'Template baru'}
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
          <label className="label" htmlFor="t-title">Judul singkat</label>
          <input id="t-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Menunggu suku cadang" aria-invalid={Boolean(error?.field('title'))} />
          {error?.field('title') && <span className="field-error">{error.field('title')}</span>}
        </div>
        <div className="field">
          <label className="label" htmlFor="t-body">Isi balasan</label>
          <textarea id="t-body" className="textarea" value={body} onChange={(e) => setBody(e.target.value)} aria-invalid={Boolean(error?.field('body'))} />
          {error?.field('body') && <span className="field-error">{error.field('body')}</span>}
          <span className="field-hint">Tulis dengan nada ramah. Hindari menyebut nama petugas.</span>
        </div>
        <div className="field">
          <label className="label" htmlFor="t-unit">Unit</label>
          <select id="t-unit" className="select" value={unitId} onChange={(e) => setUnitId(e.target.value)}>
            <option value="">Semua unit</option>
            {meta.data?.units.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </div>
      </div>
    </Modal>
  )
}

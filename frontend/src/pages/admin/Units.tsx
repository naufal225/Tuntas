import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pause, Pencil, Save, Timer } from 'lucide-react'
import { useState } from 'react'
import { Empty, ErrorState, Modal, SkeletonList } from '../../components/ui'
import { api, ApiError, errorMessage } from '../../lib/api'
import { TYPE_LABEL, URGENCY_LABEL } from '../../lib/format'
import { useTitle } from '../../lib/hooks'
import { useToast } from '../../lib/toast'
import type { ReportType, Urgency } from '../../lib/types'
import './admin.css'

interface UnitRow {
  id: number
  name: string
  slug: string
  description: string | null
  head_user_id: number | null
  head: { id: number; name: string } | null
}

interface Policy {
  id: number
  type: ReportType | null
  urgency: Urgency
  response_hours: number
  resolve_hours: number
}

interface Staff {
  id: number
  name: string
  role: string
  unit: string | null
  unit_id: number | null
}

function hoursLabel(h: number): string {
  return h >= 48 && h % 24 === 0 ? `${h / 24} hari` : `${h} jam`
}

export default function Units() {
  useTitle('Unit & SLA')
  const [editing, setEditing] = useState<UnitRow | null>(null)
  const units = useQuery({ queryKey: ['admin-units'], queryFn: () => api<{ data: UnitRow[] }>('/admin/units').then((r) => r.data) })
  const policies = useQuery({ queryKey: ['admin-sla'], queryFn: () => api<{ data: Policy[] }>('/admin/sla-policies').then((r) => r.data) })

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Unit & SLA</h1>
          <p>Siapa pemilik laporan dan berapa lama tenggatnya. Semua angka di sini dipakai langsung oleh mesin eskalasi.</p>
        </div>
      </div>

      <div className="dash-grid">
        <section className="card card-pad">
          <div className="card-head">
            <h2>Kebijakan SLA</h2>
            <Timer size={18} className="muted" />
          </div>
          <div className="banner banner-neutral" style={{ marginBottom: 14 }}>
            <Pause size={18} />
            <div>
              <strong>Eskalasi berjenjang otomatis</strong>
              75% waktu terpakai: pengingat ke PIC · 100%: naik ke kepala unit · 150%: naik ke pimpinan. Status
              "Menunggu anggaran" dan "Ditolak" menjeda jam SLA.
            </div>
          </div>
          {policies.isLoading ? (
            <SkeletonList rows={5} height={44} />
          ) : policies.isError ? (
            <ErrorState message={errorMessage(policies.error)} onRetry={() => policies.refetch()} />
          ) : !policies.data?.length ? (
            <Empty title="Belum ada kebijakan SLA">Sistem memakai nilai bawaan.</Empty>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Berlaku untuk</th>
                    <th>Urgensi</th>
                    <th>Respons (jam)</th>
                    <th>Selesai (jam)</th>
                    <th aria-label="Simpan" />
                  </tr>
                </thead>
                <tbody>
                  {policies.data.map((p) => (
                    <PolicyRow key={p.id} policy={p} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="field-hint" style={{ marginTop: 10 }}>
            Layanan administrasi memakai estimasi hari kerja dari katalog layanan.
          </p>
        </section>

        <section className="card card-pad">
          <div className="card-head">
            <h2>Unit</h2>
          </div>
          {units.isLoading ? (
            <SkeletonList rows={5} height={60} />
          ) : units.isError ? (
            <ErrorState message={errorMessage(units.error)} onRetry={() => units.refetch()} />
          ) : !units.data?.length ? (
            <Empty title="Belum ada unit" />
          ) : (
            <div className="history">
              {units.data.map((u) => (
                <div key={u.id}>
                  <div className="grow">
                    <b>{u.name}</b>
                    <div className="small muted">{u.description || 'Tanpa deskripsi'}</div>
                    <div className="small">Kepala unit: {u.head?.name ?? <span className="muted">belum ditetapkan</span>}</div>
                  </div>
                  <button className="icon-btn" aria-label={`Ubah ${u.name}`} onClick={() => setEditing(u)}>
                    <Pencil size={16} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {editing && <UnitForm unit={editing} onClose={() => setEditing(null)} />}
    </>
  )
}

function PolicyRow({ policy }: { policy: Policy }) {
  const [resp, setResp] = useState(String(policy.response_hours))
  const [res, setRes] = useState(String(policy.resolve_hours))
  const toast = useToast()
  const qc = useQueryClient()
  const dirty = resp !== String(policy.response_hours) || res !== String(policy.resolve_hours)

  const save = useMutation({
    mutationFn: () =>
      api(`/admin/sla-policies/${policy.id}`, {
        method: 'PUT',
        body: { type: policy.type, urgency: policy.urgency, response_hours: Number(resp), resolve_hours: Number(res) },
      }),
    onSuccess: () => {
      toast('Kebijakan SLA disimpan. Berlaku untuk laporan baru.')
      void qc.invalidateQueries({ queryKey: ['admin-sla'] })
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  })

  return (
    <tr style={{ cursor: 'default' }}>
      <td>{policy.type ? TYPE_LABEL[policy.type] : 'Semua jenis'}</td>
      <td>
        <span className={`urg urg-${policy.urgency}`}>{URGENCY_LABEL[policy.urgency]}</span>
      </td>
      <td>
        <input className="input sla-input" type="number" min={1} value={resp} onChange={(e) => setResp(e.target.value)} aria-label="Jam respons" />
        <div className="field-hint">{hoursLabel(Number(resp) || 0)}</div>
      </td>
      <td>
        <input className="input sla-input" type="number" min={1} value={res} onChange={(e) => setRes(e.target.value)} aria-label="Jam selesai" />
        <div className="field-hint">{hoursLabel(Number(res) || 0)}</div>
      </td>
      <td>
        <button className="btn btn-primary btn-sm" disabled={!dirty || save.isPending} onClick={() => save.mutate()}>
          <Save size={15} /> Simpan
        </button>
      </td>
    </tr>
  )
}

function UnitForm({ unit, onClose }: { unit: UnitRow; onClose: () => void }) {
  const toast = useToast()
  const qc = useQueryClient()
  const [name, setName] = useState(unit.name)
  const [description, setDescription] = useState(unit.description ?? '')
  const [head, setHead] = useState(unit.head_user_id ? String(unit.head_user_id) : '')
  const [error, setError] = useState<ApiError | null>(null)
  const staff = useQuery({ queryKey: ['admin-staff'], queryFn: () => api<{ data: Staff[] }>('/admin/staff').then((r) => r.data) })

  const save = useMutation({
    mutationFn: () => api(`/admin/units/${unit.id}`, { method: 'PUT', body: { name, slug: unit.slug, description, head_user_id: head ? Number(head) : null } }),
    onSuccess: () => {
      toast('Unit diperbarui.')
      void qc.invalidateQueries({ queryKey: ['admin-units'] })
      onClose()
    },
    onError: (e) => {
      if (e instanceof ApiError) setError(e)
      toast(errorMessage(e), 'error')
    },
  })

  return (
    <Modal
      title={`Ubah ${unit.name}`}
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
          <label className="label" htmlFor="u-name">Nama unit</label>
          <input id="u-name" className="input" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={Boolean(error?.field('name'))} />
          {error?.field('name') && <span className="field-error">{error.field('name')}</span>}
        </div>
        <div className="field">
          <label className="label" htmlFor="u-desc">Deskripsi</label>
          <input id="u-desc" className="input" value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <div className="field">
          <label className="label" htmlFor="u-head">Kepala unit (menerima eskalasi level 2)</label>
          <select id="u-head" className="select" value={head} onChange={(e) => setHead(e.target.value)}>
            <option value="">Belum ditetapkan</option>
            {staff.data
              ?.filter((s) => s.unit_id === unit.id || s.role === 'unit_head')
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.unit ? ` · ${s.unit}` : ''}
                </option>
              ))}
          </select>
        </div>
      </div>
    </Modal>
  )
}

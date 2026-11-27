import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Camera, Check, Copy, EyeOff, GitMerge, Link2, MapPin, MessageSquare, RotateCcw, Send, TriangleAlert, UserRound } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { useRef, useState } from 'react'
import { Timeline } from '../../components/Timeline'
import { AiBadge, Drawer, ErrorState, Modal, SkeletonList, SlaPill, Spinner, StatusBadge, UrgencyBadge } from '../../components/ui'
import { api, errorMessage, toFormData } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { formatDateTime, ROLE_LABEL, STATUS_LABEL, timeAgo, TYPE_LABEL } from '../../lib/format'
import { useMeta, useNow } from '../../lib/hooks'
import { compressImage } from '../../lib/image'
import { useToast } from '../../lib/toast'
import type { DuplicateCandidate, Report, Status } from '../../lib/types'

interface Staff { id: number; name: string; role: string; unit: string | null; unit_id: number | null }
interface Template { id: number; title: string; body: string }
interface TaskLink { url: string; whatsapp_url: string; expires_at: string; message: string }

const ACTION_LABEL: Partial<Record<Status, string>> = {
  verified: 'Verifikasi',
  assigned: 'Tandai ditugaskan',
  in_progress: 'Mulai dikerjakan',
  resolved: 'Selesai + bukti',
  waiting_budget: 'Menunggu anggaran',
  rejected: 'Tolak',
  duplicate: 'Duplikat',
}

export function ReportDrawer({ id, onClose }: { id: number; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const now = useNow(15000)
  const meta = useMeta()
  const { user } = useAuth()
  const [modal, setModal] = useState<null | { kind: 'reason'; status: Status } | { kind: 'proof' } | { kind: 'merge' }>(null)
  const [reason, setReason] = useState('')
  const [reply, setReply] = useState('')
  const [visibility, setVisibility] = useState<'public' | 'internal'>('public')
  const [task, setTask] = useState<TaskLink | null>(null)
  const proofRef = useRef<HTMLInputElement>(null)

  const q = useQuery({
    queryKey: ['admin-report', id],
    queryFn: () => api<{ data: Report }>(`/admin/reports/${id}`).then((r) => r.data),
    refetchInterval: 12000,
  })
  const staff = useQuery({ queryKey: ['staff'], queryFn: () => api<{ data: Staff[] }>('/admin/staff').then((r) => r.data), staleTime: 300000 })
  const templates = useQuery({ queryKey: ['templates'], queryFn: () => api<{ data: Template[] }>('/admin/templates').then((r) => r.data), staleTime: 300000 })

  const done = (r: { data: Report }, message?: string) => {
    qc.setQueryData(['admin-report', id], r.data)
    void qc.invalidateQueries({ queryKey: ['inbox'] })
    if (message) toast(message)
  }

  const status = useMutation({
    mutationFn: (body: { status: Status; reason?: string; message?: string; proof?: File }) =>
      api<{ data: Report }>(`/admin/reports/${id}/status`, { body: body.proof ? toFormData(body) : body, method: body.proof ? 'POST' : 'PATCH' }),
    onSuccess: (r, v) => {
      done(r, `Status: ${STATUS_LABEL[v.status]}`)
      setModal(null)
      setReason('')
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  const assign = useMutation({
    mutationFn: (body: { assignee_id?: number; unit_id?: number }) => api<{ data: Report }>(`/admin/reports/${id}/assign`, { body }),
    onSuccess: (r) => done(r, 'Penugasan tersimpan.'),
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  const comment = useMutation({
    mutationFn: () => api<{ data: Report }>(`/admin/reports/${id}/comments`, { body: { message: reply, visibility } }),
    onSuccess: (r) => {
      done(r, visibility === 'public' ? 'Balasan terkirim ke pelapor.' : 'Catatan internal tersimpan.')
      setReply('')
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  const taskLink = useMutation({
    mutationFn: () => api<{ data: TaskLink }>(`/admin/reports/${id}/task-link`, { body: {} }),
    onSuccess: (r) => {
      setTask(r.data)
      void qc.invalidateQueries({ queryKey: ['admin-report', id] })
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  })

  const r = q.data
  const header = r ? (
    <div className="stack-sm" style={{ gap: 4 }}>
      <span className="cap">
        {r.code} · {TYPE_LABEL[r.type]} · {r.category}
      </span>
      <div className="row">
        <StatusBadge status={r.status} />
        <UrgencyBadge urgency={r.urgency} />
        <SlaPill sla={r.sla} now={now} />
        {r.escalation_level >= 2 && (
          <span className="badge badge-danger">
            <TriangleAlert size={12} /> Eskalasi L{r.escalation_level}
          </span>
        )}
      </div>
    </div>
  ) : (
    <span className="skeleton" style={{ display: 'block', height: 40 }} />
  )

  return (
    <Drawer onClose={onClose} header={header}>
      {q.isLoading && <SkeletonList rows={4} height={90} />}
      {q.isError && <ErrorState message={errorMessage(q.error)} onRetry={() => void q.refetch()} />}
      {r && (
        <>
          <div className="card card-pad stack">
            <h2 style={{ fontSize: '1.4rem' }}>{r.title}</h2>
            {r.description && <p className="ink2">{r.description}</p>}
            <div className="row small muted">
              <MapPin size={15} /> {r.service?.name ?? r.location.label}
              <span>· {timeAgo(r.created_at, now)}</span>
              <span>· via {r.channel === 'qr' ? 'QR' : r.channel === 'telegram' ? 'Telegram' : 'web'}</span>
              {r.supporters_count > 0 && <span className="badge badge-warn">+{r.supporters_count} mengalami juga</span>}
            </div>
            <div className="row small">
              {r.reporter ? (
                <span className="badge badge-neutral">
                  <UserRound size={12} /> {r.reporter.name} {r.reporter.nim ? `· ${r.reporter.nim}` : ''}
                </span>
              ) : (
                <span className="badge badge-ink">
                  <EyeOff size={12} /> {r.is_anonymous ? 'Pelapor anonim · identitas dilindungi' : 'Pelapor tamu'}
                </span>
              )}
              {r.reopen_count > 0 && (
                <span className="badge badge-danger">
                  <RotateCcw size={12} /> Dibuka ulang {r.reopen_count}×
                </span>
              )}
            </div>
            {r.documents_checklist && r.documents_checklist.length > 0 && (
              <div className="small">
                <span className="label">Dokumen yang disiapkan pelapor:</span> {r.documents_checklist.join(', ')}
              </div>
            )}
            {(r.attachments ?? []).length > 0 && (
              <div className="photos">
                {r.attachments!.filter((a) => !a.url.includes('outcome-note')).map((a) => (
                  <figure key={a.id} title={a.kind === 'resolution_proof' ? 'Bukti selesai' : 'Foto laporan'}>
                    <img src={a.url} alt={a.kind === 'resolution_proof' ? 'Bukti selesai' : 'Foto laporan'} />
                    {a.kind === 'resolution_proof' && (
                      <span className="badge badge-ok" style={{ position: 'absolute', left: 6, bottom: 6 }}>
                        Bukti
                      </span>
                    )}
                  </figure>
                ))}
              </div>
            )}
          </div>

          {r.asset_recommendation && (
            <div className="banner banner-danger">
              <RotateCcw size={18} />
              <div>
                <strong>Akar masalah: {r.location.asset?.code}</strong>
                {r.asset_recommendation}
              </div>
            </div>
          )}

          {r.ai && (
            <div className="ai-card">
              <div className="ai-top">
                <AiBadge source={r.ai.source} />
                <span className="small muted">
                  {r.ai.accepted === true ? 'Saran diterima pelapor' : r.ai.accepted === false ? 'Diubah oleh pelapor' : ''}
                  {r.ai.confidence !== null ? ` · keyakinan ${r.ai.confidence.toFixed(2)}` : ''}
                </span>
              </div>
              <div className="ai-body" style={{ gap: 6 }}>
                <span className="small">
                  {r.ai.category} · <UrgencyBadge urgency={r.ai.urgency} /> · {r.ai.unit}
                </span>
                {r.ai.summary && <span className="small muted">{r.ai.summary}</span>}
                {r.ai.safety_risk && (
                  <span className="badge badge-danger" style={{ justifySelf: 'start' }}>
                    <TriangleAlert size={12} /> Risiko keselamatan
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Actions */}
          {user?.role !== 'leadership' && (
            <div className="card card-pad stack">
              <div className="card-head" style={{ marginBottom: 0 }}>
                <h3>Tindak lanjut</h3>
              </div>
              <div className="row">
                {(r.next_statuses ?? [])
                  .filter((s) => s !== 'closed' && s !== 'reopened' && s !== 'duplicate')
                  .map((s) => (
                    <button
                      key={s}
                      className={`btn btn-sm ${s === 'resolved' ? 'btn-ok' : s === 'rejected' ? 'btn-ghost' : s === 'in_progress' || s === 'verified' ? 'btn-primary' : 'btn-ghost'}`}
                      disabled={status.isPending}
                      onClick={() => {
                        if (s === 'rejected' || s === 'waiting_budget') setModal({ kind: 'reason', status: s })
                        else if (s === 'resolved') setModal({ kind: 'proof' })
                        else status.mutate({ status: s })
                      }}
                    >
                      {s === 'resolved' && <Camera size={15} />}
                      {ACTION_LABEL[s] ?? STATUS_LABEL[s]}
                    </button>
                  ))}
                {r.status !== 'duplicate' && r.status !== 'closed' && (
                  <button className="btn btn-quiet btn-sm" onClick={() => setModal({ kind: 'merge' })}>
                    <GitMerge size={15} /> Gabungkan
                  </button>
                )}
                {r.status === 'resolved' && <span className="small muted">Menunggu konfirmasi pelapor (otomatis tutup 72 jam).</span>}
              </div>

              <div className="grid-2" style={{ gap: 10 }}>
                <div className="field">
                  <label className="label" htmlFor="assignee">Penanggung jawab</label>
                  <select id="assignee" className="select" value={r.assignee?.id ?? ''} onChange={(e) => e.target.value && assign.mutate({ assignee_id: Number(e.target.value) })} disabled={assign.isPending}>
                    <option value="">Belum ditugaskan</option>
                    {staff.data?.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} · {ROLE_LABEL[s.role]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label className="label" htmlFor="unit">Unit</label>
                  <select id="unit" className="select" value={r.unit?.id ?? ''} onChange={(e) => assign.mutate({ unit_id: Number(e.target.value) })} disabled={assign.isPending || !user || !['admin', 'pic', 'unit_head'].includes(user.role)}>
                    {meta.data?.units.filter((u) => u.name !== 'Satgas PPKPT').map((u) => (
                      <option key={u.id} value={u.id}>{u.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              {!['closed', 'duplicate', 'resolved'].includes(r.status) && (
                <div className="stack-sm">
                  {!task ? (
                    <button className="btn btn-ghost" onClick={() => taskLink.mutate()} disabled={taskLink.isPending}>
                      {taskLink.isPending ? <Spinner /> : <Link2 size={17} />} Buat tautan petugas (tanpa login)
                    </button>
                  ) : (
                    <div className="card-flat card-pad-sm row" style={{ alignItems: 'flex-start', background: 'var(--surface-2)' }}>
                      <div className="qr-box">
                        <QRCodeSVG value={task.url} size={84} fgColor="#16302b" />
                      </div>
                      <div className="grow stack-sm">
                        <b className="small">Tautan petugas siap</b>
                        <span className="mono small truncate" title={task.url}>{task.url}</span>
                        <span className="small muted">Berlaku sampai {formatDateTime(task.expires_at)} · sekali pakai untuk "Selesai"</span>
                        <div className="row">
                          <a className="btn btn-sm" style={{ background: '#25D366', color: '#0b3d1f' }} href={task.whatsapp_url} target="_blank" rel="noreferrer">
                            <MessageSquare size={15} /> Bagikan via WhatsApp
                          </a>
                          <button
                            className="btn btn-ghost btn-sm"
                            onClick={() => void navigator.clipboard.writeText(task.url).then(() => toast('Tautan disalin.'), () => toast(task.url))}
                          >
                            <Copy size={15} /> Salin
                          </button>
                          <a className="btn btn-quiet btn-sm" href={task.url} target="_blank" rel="noreferrer">
                            Buka
                          </a>
                        </div>
                      </div>
                    </div>
                  )}
                  {!task && (r.task_links?.length ?? 0) > 0 && (
                    <span className="small muted">
                      Tautan terakhir: {r.task_links![0].used_at ? 'sudah dipakai' : r.task_links![0].started_at ? 'petugas sudah mulai' : 'belum dibuka'} · <a className="link" href={r.task_links![0].url} target="_blank" rel="noreferrer">buka</a>
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Reply */}
          {user?.role !== 'leadership' && r.status !== 'duplicate' && (
            <form
              className="card card-pad stack-sm"
              onSubmit={(e) => {
                e.preventDefault()
                if (reply.trim().length >= 2) comment.mutate()
              }}
            >
              <div className="row-between">
                <div className="segmented" role="group" aria-label="Jenis pesan">
                  <button type="button" aria-pressed={visibility === 'public'} onClick={() => setVisibility('public')}>Balasan ke pelapor</button>
                  <button type="button" aria-pressed={visibility === 'internal'} onClick={() => setVisibility('internal')}>Catatan internal</button>
                </div>
                {templates.data && templates.data.length > 0 && (
                  <select className="select" style={{ width: 'auto', minHeight: 36 }} value="" onChange={(e) => setReply(templates.data!.find((t) => t.id === Number(e.target.value))?.body ?? reply)} aria-label="Pakai template">
                    <option value="">Pakai template...</option>
                    {templates.data.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
                  </select>
                )}
              </div>
              <textarea className="textarea" style={{ minHeight: 80 }} value={reply} onChange={(e) => setReply(e.target.value)} placeholder={visibility === 'public' ? 'Pesan ini terlihat oleh pelapor di halaman pelacakan.' : 'Hanya terlihat oleh petugas.'} />
              <div className="row" style={{ justifyContent: 'flex-end' }}>
                <button className="btn btn-primary btn-sm" disabled={comment.isPending || reply.trim().length < 2}>
                  <Send size={15} /> Kirim
                </button>
              </div>
            </form>
          )}

          <div className="card card-pad">
            <div className="card-head">
              <h3>Timeline</h3>
              <span className="small muted">{r.assignee ? `Penanggung jawab: ${r.assignee.name}` : 'Belum ada penanggung jawab'}</span>
            </div>
            <Timeline report={r} staff upcoming={false} />
          </div>
        </>
      )}

      {modal?.kind === 'reason' && (
        <Modal
          title={modal.status === 'rejected' ? 'Tolak laporan' : 'Menunggu anggaran'}
          onClose={() => setModal(null)}
          footer={
            <>
              <button className="btn btn-quiet" onClick={() => setModal(null)}>Batal</button>
              <button
                className={`btn ${modal.status === 'rejected' ? 'btn-danger' : 'btn-primary'}`}
                disabled={status.isPending || (modal.status === 'rejected' && reason.trim().length < 5)}
                onClick={() => status.mutate(modal.status === 'rejected' ? { status: 'rejected', reason } : { status: 'waiting_budget', message: reason || undefined })}
              >
                {modal.status === 'rejected' ? 'Tolak dengan alasan' : 'Jeda tenggat'}
              </button>
            </>
          }
        >
          <p className="small muted">
            {modal.status === 'rejected'
              ? 'Alasan wajib dan akan dibaca pelapor. Pelapor boleh mengajukan banding. Tenggat dijeda.'
              : 'Tenggat SLA dijeda sampai status diubah lagi. Jelaskan ke pelapor apa yang sedang diurus.'}
          </p>
          <textarea className="textarea" value={reason} onChange={(e) => setReason(e.target.value)} placeholder={modal.status === 'rejected' ? 'Contoh: Ini termasuk rencana pembangunan, bukan perbaikan. Usulan sudah diteruskan ke Biro Perencanaan.' : 'Contoh: Perlu penggantian unit AC. Pengajuan dana sudah dikirim ke Biro Keuangan.'} />
        </Modal>
      )}

      {modal?.kind === 'proof' && (
        <Modal title="Tandai selesai" onClose={() => setModal(null)}>
          <p className="small muted">Unggah foto bukti hasil perbaikan. Pelapor akan diminta mengonfirmasi; tanpa konfirmasi laporan ditutup otomatis setelah 72 jam.</p>
          <textarea className="textarea" style={{ minHeight: 70 }} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Catatan untuk pelapor (opsional)" />
          <button className="btn btn-ok btn-lg" disabled={status.isPending} onClick={() => proofRef.current?.click()}>
            {status.isPending ? <Spinner label="Mengunggah..." /> : (<><Camera size={18} /> Pilih foto bukti & selesaikan</>)}
          </button>
          <input
            ref={proofRef}
            type="file"
            accept="image/*"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (!f) return
              status.mutate({ status: 'resolved', proof: await compressImage(f), message: reason || undefined })
            }}
          />
        </Modal>
      )}

      {modal?.kind === 'merge' && r && <MergeModal report={r} onClose={() => setModal(null)} onMerged={(rep) => done({ data: rep }, 'Laporan digabung.')} />}
    </Drawer>
  )
}

function MergeModal({ report, onClose, onMerged }: { report: Report; onClose: () => void; onMerged: (r: Report) => void }) {
  const toast = useToast()
  const candidates = useQuery({
    queryKey: ['merge-candidates', report.id],
    queryFn: () =>
      api<{ data: DuplicateCandidate[] }>('/reports/check-duplicates', {
        body: { description: `${report.title} ${report.description ?? ''}`, category: report.category, building_id: report.location.building?.id, room_id: report.location.room?.id, asset_id: report.location.asset?.id },
      }).then((r) => r.data.filter((d) => d.id !== report.id)),
  })
  const merge = useMutation({
    mutationFn: (parentId: number) => api<{ data: Report }>(`/admin/reports/${report.id}/merge`, { body: { parent_id: parentId } }),
    onSuccess: (r) => {
      onMerged(r.data)
      onClose()
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  return (
    <Modal title="Gabungkan sebagai duplikat" onClose={onClose}>
      <p className="small muted">Pelapor laporan ini tetap mendapat kabar dari laporan induk. Dukungan dihitung ke laporan induk.</p>
      {candidates.isLoading && <SkeletonList rows={2} height={60} />}
      {candidates.data?.length === 0 && <p className="muted">Tidak ada laporan terbuka yang mirip.</p>}
      <div className="list">
        {candidates.data?.map((c) => (
          <button key={c.id} className="dup-item" style={{ border: '1px solid var(--line)', cursor: 'pointer', textAlign: 'left' }} onClick={() => merge.mutate(c.id)} disabled={merge.isPending}>
            <div className="grow">
              <b>{c.title}</b>
              <span className="small muted">{c.code} · {c.location}</span>
            </div>
            <span className="match">{Math.round(c.score * 100)}%</span>
            <Check size={16} />
          </button>
        ))}
      </div>
    </Modal>
  )
}

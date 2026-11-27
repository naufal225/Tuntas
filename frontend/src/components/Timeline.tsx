import { AlertTriangle, Ban, Check, CircleDot, FileCheck2, Inbox, Lock, MessageCircle, Pause, RotateCcw, Star, Users, Wrench } from 'lucide-react'
import type { ReactNode } from 'react'
import { formatDateTime, STATUS_LABEL } from '../lib/format'
import type { Report, ReportEvent, Status } from '../lib/types'

/** Five big steps shown above the timeline, like a parcel tracker. */
const STEPS: { key: string; label: string; reached: Status[] }[] = [
  { key: 'in', label: 'Diterima', reached: ['submitted', 'verified', 'assigned', 'in_progress', 'resolved', 'closed', 'waiting_budget', 'reopened', 'rejected', 'duplicate'] },
  { key: 'owner', label: 'Ada pemilik', reached: ['assigned', 'in_progress', 'resolved', 'closed', 'waiting_budget', 'reopened'] },
  { key: 'work', label: 'Dikerjakan', reached: ['in_progress', 'resolved', 'closed'] },
  { key: 'done', label: 'Bukti selesai', reached: ['resolved', 'closed'] },
  { key: 'closed', label: 'Kamu setuju', reached: ['closed'] },
]

export function ProgressSteps({ status }: { status: Status }) {
  const reachedIdx = STEPS.reduce((acc, s, i) => (s.reached.includes(status) ? i : acc), 0)
  return (
    <div className="steps" aria-label={`Tahap: ${STATUS_LABEL[status]}`}>
      {STEPS.map((s, i) => {
        const state = i < reachedIdx || status === 'closed' ? 'done' : i === reachedIdx ? 'now' : ''
        return (
          <div key={s.key} className={state}>
            <i />
            <span>{s.label}</span>
          </div>
        )
      })}
    </div>
  )
}

function iconFor(e: ReportEvent): ReactNode {
  if (e.type === 'escalated' || e.type === 'reminder') return <AlertTriangle size={17} />
  if (e.type === 'comment') return <MessageCircle size={17} />
  if (e.type === 'supporter_added' || e.type === 'merged') return <Users size={17} />
  if (e.type === 'reopened') return <RotateCcw size={17} />
  if (e.type === 'rated') return <Star size={17} />
  if (e.type === 'ai_triage') return <CircleDot size={17} />
  if (e.type === 'task_link') return <Wrench size={17} />
  switch (e.to_status) {
    case 'submitted':
      return <Inbox size={17} />
    case 'in_progress':
      return <Wrench size={17} />
    case 'resolved':
      return <FileCheck2 size={17} />
    case 'waiting_budget':
      return <Pause size={17} />
    case 'rejected':
      return <Ban size={17} />
    case 'closed':
      return <Lock size={17} />
    default:
      return <Check size={17} />
  }
}

function titleFor(e: ReportEvent): string {
  switch (e.type) {
    case 'created':
      return 'Laporan diterima'
    case 'comment':
      return e.actor === 'Pelapor' ? 'Pesan dari pelapor' : `Balasan dari ${e.actor ?? 'petugas'}`
    case 'escalated':
      return Number(e.meta?.level) >= 3 ? 'Dieskalasi ke pimpinan' : 'Tenggat terlewati, naik ke kepala unit'
    case 'reminder':
      return 'Pengingat 75% tenggat'
    case 'supporter_added':
      return 'Mahasiswa lain juga mengalami'
    case 'merged':
      return 'Laporan serupa digabung'
    case 'reopened':
      return 'Dibuka kembali oleh pelapor'
    case 'rated':
      return 'Penilaian pelapor'
    case 'auto_closed':
      return 'Ditutup otomatis'
    case 'ai_triage':
      return 'Triase otomatis'
    case 'task_link':
      return 'Tautan petugas dibuat'
    case 'assigned':
      return 'Penugasan'
    default:
      return e.to_status ? STATUS_LABEL[e.to_status] : 'Pembaruan'
  }
}

export function Timeline({ report, staff = false, upcoming = true }: { report: Report; staff?: boolean; upcoming?: boolean }) {
  const events = report.events ?? []
  const lastStatusIdx = events.reduce((acc, e, i) => (e.to_status ? i : acc), -1)
  const open = !['closed', 'rejected', 'duplicate'].includes(report.status)

  const todo: { title: string; icon: ReactNode }[] = []
  if (upcoming && open && report.status !== 'waiting_budget') {
    if (!['in_progress', 'resolved'].includes(report.status)) todo.push({ title: 'Petugas mengerjakan', icon: <Wrench size={17} /> })
    if (report.status !== 'resolved') todo.push({ title: 'Selesai + foto bukti', icon: <FileCheck2 size={17} /> })
    todo.push({ title: 'Kamu konfirmasi & beri nilai', icon: <Star size={17} /> })
  }

  return (
    <ol className="tl">
      {events.map((e, i) => {
        const isEsc = e.type === 'escalated' || e.type === 'reminder'
        const isNow = i === lastStatusIdx && open && report.status !== 'waiting_budget'
        const cls = isEsc ? 'warn' : e.to_status === 'waiting_budget' ? 'paused' : isNow ? 'now' : 'done'
        const isComment = e.type === 'comment'
        return (
          <li key={e.id} className={cls} style={{ animationDelay: `${Math.min(i, 10) * 40}ms` }}>
            <span className="tl-dot">{iconFor(e)}</span>
            <div>
              <h4>
                {titleFor(e)}
                {staff && e.visibility === 'internal' && <span className="badge badge-neutral" style={{ marginLeft: 8 }}>Internal</span>}
              </h4>
              <time dateTime={e.created_at}>
                {formatDateTime(e.created_at)}
                {e.actor && !isComment ? ` · ${e.actor}` : ''}
                {staff && e.actor_name ? ` (${e.actor_name})` : ''}
              </time>
              {isComment && e.message ? (
                <div className={`bubble ${e.actor === 'Pelapor' ? 'mine' : ''} ${e.visibility === 'internal' ? 'internal' : ''}`}>{e.message}</div>
              ) : isEsc ? (
                e.message && <div className="esc">{e.message}</div>
              ) : (
                e.message && <p>{e.message}</p>
              )}
            </div>
          </li>
        )
      })}
      {todo.map((t) => (
        <li key={t.title} className="todo">
          <span className="tl-dot">{t.icon}</span>
          <div>
            <h4>{t.title}</h4>
          </div>
        </li>
      ))}
    </ol>
  )
}

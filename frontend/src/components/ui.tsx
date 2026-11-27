import { CircleAlert, Clock, Inbox, Pause, Star, TriangleAlert, X, Zap } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { formatDuration, STATUS_LABEL, URGENCY_LABEL } from '../lib/format'
import type { Sla, Status, Urgency } from '../lib/types'

export function Logo({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <circle cx="16" cy="16" r="15" fill="#16302b" />
      <path d="M19.59 6.13A10.5 10.5 0 1 0 25.87 12.41" fill="none" stroke="#f2b705" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M11.2 16.1l3.5 3.5 9.6-10.2" fill="none" stroke="#f2b705" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function StatusBadge({ status, label }: { status: Status; label?: string }) {
  return (
    <span className="st" data-status={status} style={{ ['--st-c' as string]: `var(--st-${status})`, ['--st-bg' as string]: `var(--st-${status}-soft)` }}>
      {label ?? STATUS_LABEL[status]}
    </span>
  )
}

export function UrgencyBadge({ urgency }: { urgency: Urgency }) {
  return (
    <span className={`urg urg-${urgency}`}>
      {urgency === 'critical' && <Zap size={12} strokeWidth={2.4} />}
      {URGENCY_LABEL[urgency]}
    </span>
  )
}

/** Live SLA countdown. Colour: green <75%, amber 75-100%, red breached, brown paused. */
export function SlaPill({ sla, now, compact = false }: { sla: Sla; now?: number; compact?: boolean }) {
  if (sla.state === 'done') return compact ? null : <span className="sla sla-done">Selesai</span>
  if (sla.state === 'paused') {
    return (
      <span className="sla sla-paused" title="SLA dijeda">
        <Pause size={13} /> Dijeda
      </span>
    )
  }
  const due = sla.target === 'response' ? sla.response_due_at : sla.resolve_due_at
  const remaining = due ? (new Date(due).getTime() - (now ?? Date.now())) / 1000 : sla.remaining_seconds ?? 0
  const state = remaining < 0 ? 'breached' : sla.state === 'breached' ? 'warning' : sla.state
  const label = remaining < 0 ? `Lewat ${formatDuration(-remaining)}` : formatDuration(remaining)
  return (
    <span className={`sla sla-${state}`} title={`Tenggat ${sla.target === 'response' ? 'respons' : 'penyelesaian'}`}>
      {remaining < 0 ? <TriangleAlert size={13} /> : <Clock size={13} />}
      {!compact && <span className="sr-only">{sla.target === 'response' ? 'Respons' : 'Selesai'}:</span>}
      {label}
    </span>
  )
}

export function Spinner({ label }: { label?: string }) {
  return (
    <span className="row" role="status">
      <span className="spinner" aria-hidden="true" />
      {label && <span>{label}</span>}
    </span>
  )
}

export function Empty({ title, children, icon, action }: { title: string; children?: ReactNode; icon?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-art">{icon ?? <Inbox size={28} />}</div>
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  )
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="empty" role="alert">
      <div className="empty-art" style={{ background: 'var(--danger-soft)', color: 'var(--danger)' }}>
        <CircleAlert size={28} />
      </div>
      <h3>Halaman belum bisa dimuat</h3>
      <p>{message}</p>
      {onRetry && (
        <button className="btn btn-ghost btn-sm" onClick={onRetry}>
          Coba lagi
        </button>
      )}
    </div>
  )
}

export function SkeletonList({ rows = 4, height = 72 }: { rows?: number; height?: number }) {
  return (
    <div className="list" aria-busy="true" aria-label="Memuat">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="skeleton" style={{ height, borderRadius: 18 }} />
      ))}
    </div>
  )
}

function useEscape(onClose: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
}

export function Modal({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  useEscape(onClose)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('input, textarea, select, button:not([data-close])')?.focus()
  }, [])
  return (
    <>
      <div className="overlay" onClick={onClose} />
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Tutup" data-close>
            <X size={20} />
          </button>
        </div>
        <div className="modal-body">
          {children}
          {footer && <div className="modal-actions">{footer}</div>}
        </div>
      </div>
    </>
  )
}

export function Drawer({ onClose, header, children }: { onClose: () => void; header: ReactNode; children: ReactNode }) {
  useEscape(onClose)
  return (
    <>
      <div className="overlay" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-modal="true">
        <div className="drawer-head">
          <button className="icon-btn" onClick={onClose} aria-label="Tutup detail">
            <X size={20} />
          </button>
          <div className="grow">{header}</div>
        </div>
        <div className="drawer-body">{children}</div>
      </aside>
    </>
  )
}

export function Stars({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const labels = ['Sangat buruk', 'Buruk', 'Cukup', 'Baik', 'Sangat baik']
  return (
    <div className="stars" role="radiogroup" aria-label="Penilaian">
      {labels.map((l, i) => (
        <button key={l} type="button" aria-pressed={value >= i + 1} aria-label={`${i + 1} - ${l}`} onClick={() => onChange(i + 1)}>
          <Star size={24} fill={value >= i + 1 ? 'currentColor' : 'none'} />
        </button>
      ))}
    </div>
  )
}

export function AiBadge({ source }: { source: 'ai' | 'rules' }) {
  return source === 'ai' ? (
    <span className="ai-badge ai">✦ Saran AI</span>
  ) : (
    <span className="ai-badge rules">Saran otomatis (aturan)</span>
  )
}

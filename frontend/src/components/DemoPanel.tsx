import { useQueryClient } from '@tanstack/react-query'
import { FastForward, Plus, RotateCcw, UserRound, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, errorMessage } from '../lib/api'
import { homeFor, useAuth } from '../lib/auth'
import { useMeta } from '../lib/hooks'
import { useToast } from '../lib/toast'
import type { Role } from '../lib/types'

const ROLES: { role: Role; label: string }[] = [
  { role: 'student', label: 'Mahasiswa' },
  { role: 'pic', label: 'PIC Sarpras' },
  { role: 'technician', label: 'Teknisi' },
  { role: 'unit_head', label: 'Kepala unit' },
  { role: 'leadership', label: 'Pimpinan' },
  { role: 'satgas', label: 'Satgas' },
  { role: 'admin', label: 'Admin' },
]

/** Hidden demo controls (Ctrl+Shift+D). Only rendered when the API says DEMO_MODE=true. */
export function DemoPanel() {
  const meta = useMeta()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [hours, setHours] = useState(6)
  const qc = useQueryClient()
  const toast = useToast()
  const { loginAs } = useAuth()
  const navigate = useNavigate()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && (e.key === 'D' || e.key === 'd')) {
        e.preventDefault()
        setOpen((o) => !o)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  if (!meta.data?.demo_mode) return null

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key)
    try {
      await fn()
    } catch (e) {
      toast(errorMessage(e), 'error')
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      {!open && (
        <button className="demo-fab no-print" onClick={() => setOpen(true)} title="Panel demo (Ctrl+Shift+D)">
          DEMO · Ctrl+Shift+D
        </button>
      )}
      {open && (
        <div className="demo-panel no-print" role="dialog" aria-label="Panel demo">
          <div className="row-between">
            <span className="cap">Mode demo</span>
            <button className="icon-btn" style={{ color: '#fffdf8' }} onClick={() => setOpen(false)} aria-label="Tutup panel demo">
              <X size={18} />
            </button>
          </div>
          <div className="stack-sm">
            <b>Maju waktu</b>
            <p>Menggeser jam SLA semua laporan terbuka lalu menjalankan eskalasi saat ini juga.</p>
            <div className="row">
              {[1, 6, 24, 72].map((h) => (
                <button key={h} className="chip" aria-pressed={hours === h} onClick={() => setHours(h)} style={{ minHeight: 32 }}>
                  {h} jam
                </button>
              ))}
            </div>
            <button
              className="btn btn-accent"
              disabled={busy !== null}
              onClick={() =>
                run('advance', async () => {
                  const r = await api<{ data: { reminders: number; escalated: number; auto_closed: number } }>('/demo/advance-time', { body: { hours } })
                  await qc.invalidateQueries()
                  toast(`Maju ${hours} jam: ${r.data.reminders} pengingat, ${r.data.escalated} eskalasi, ${r.data.auto_closed} ditutup otomatis.`)
                })
              }
            >
              <FastForward size={18} /> {busy === 'advance' ? 'Memproses...' : `Maju ${hours} jam`}
            </button>
          </div>
          <button
            className="btn btn-ghost"
            disabled={busy !== null}
            onClick={() =>
              run('spawn', async () => {
                const r = await api<{ data: { code: string; title: string } }>('/demo/spawn-report', { method: 'POST' })
                await qc.invalidateQueries()
                toast(`Laporan masuk: ${r.data.code} · ${r.data.title}`)
              })
            }
          >
            <Plus size={18} /> Buat laporan masuk (live)
          </button>
          <div className="stack-sm">
            <b>Masuk sebagai</b>
            <div className="row" style={{ gap: 6 }}>
              {ROLES.map((r) => (
                <button
                  key={r.role}
                  className="chip"
                  style={{ minHeight: 32, background: 'transparent', color: '#fffdf8', borderColor: 'rgba(255,253,248,.3)' }}
                  disabled={busy !== null}
                  onClick={() =>
                    run('login', async () => {
                      const u = await loginAs(r.role)
                      navigate(homeFor(u.role))
                    })
                  }
                >
                  <UserRound size={14} /> {r.label}
                </button>
              ))}
            </div>
          </div>
          <button
            className="btn btn-ghost btn-sm"
            disabled={busy !== null}
            onClick={() =>
              run('reset', async () => {
                if (!window.confirm('Reset semua data demo ke kondisi awal?')) return
                await api('/demo/reset', { method: 'POST' })
                await qc.invalidateQueries()
                toast('Data demo sudah direset. Silakan masuk lagi.')
                navigate('/masuk')
              })
            }
          >
            <RotateCcw size={16} /> {busy === 'reset' ? 'Mereset (±15 detik)...' : 'Reset data demo'}
          </button>
        </div>
      )}
    </>
  )
}

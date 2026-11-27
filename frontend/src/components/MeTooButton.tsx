import { useQueryClient } from '@tanstack/react-query'
import { Users } from 'lucide-react'
import { useState } from 'react'
import { api, errorMessage } from '../lib/api'
import { useToast } from '../lib/toast'

/** "Saya juga mengalami ini": adds a supporter, which raises the report's priority. */
export function MeTooButton({ reportId, count, label = 'Saya juga', className = 'btn btn-ghost btn-sm', onDone }: {
  reportId: number
  count: number
  label?: string
  className?: string
  onDone?: (count: number) => void
}) {
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [current, setCurrent] = useState(count)
  const toast = useToast()
  const qc = useQueryClient()

  return (
    <button
      type="button"
      className={className}
      disabled={busy || done}
      aria-pressed={done}
      onClick={async (e) => {
        e.preventDefault()
        e.stopPropagation()
        setBusy(true)
        try {
          const r = await api<{ data: { supporters_count: number; already: boolean } }>(`/reports/${reportId}/me-too`, { method: 'POST' })
          setCurrent(r.data.supporters_count)
          setDone(true)
          onDone?.(r.data.supporters_count)
          toast(r.data.already ? 'Kamu sudah mendukung laporan ini.' : 'Terima kasih! Dukunganmu menaikkan prioritas laporan ini.')
          void qc.invalidateQueries({ queryKey: ['public'] })
        } catch (err) {
          toast(errorMessage(err), 'error')
        } finally {
          setBusy(false)
        }
      }}
    >
      <Users size={16} />
      {done ? 'Didukung' : label}
      {current > 0 && <span className="mono small">· {current + 1}</span>}
    </button>
  )
}

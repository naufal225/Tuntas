import { Contrast, Monitor, Moon, Sun, Type } from 'lucide-react'
import { StatusBadge, UrgencyBadge } from '../components/ui'
import { useTitle } from '../lib/hooks'
import { usePrefs } from '../lib/prefs'

const SIZES = [
  { value: 0.9, label: '90%' },
  { value: 1, label: '100%' },
  { value: 1.15, label: '115%' },
  { value: 1.3, label: '130%' },
]

export default function Settings() {
  useTitle('Tampilan & aksesibilitas')
  const [prefs, update] = usePrefs()

  return (
    <div className="page page-narrow stack-lg">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h1>Tampilan & aksesibilitas</h1>
          <p>Atur supaya Tuntas nyaman dibaca. Pilihan ini tersimpan di perangkat ini saja.</p>
        </div>
      </div>

      <section className="card card-pad stack">
        <div className="field">
          <span className="label">Tema</span>
          <div className="segmented block" role="group" aria-label="Tema">
            <button aria-pressed={prefs.theme === 'system'} onClick={() => update({ theme: 'system' })}>
              <Monitor size={16} /> Sistem
            </button>
            <button aria-pressed={prefs.theme === 'light'} onClick={() => update({ theme: 'light' })}>
              <Sun size={16} /> Terang
            </button>
            <button aria-pressed={prefs.theme === 'dark'} onClick={() => update({ theme: 'dark' })}>
              <Moon size={16} /> Gelap
            </button>
          </div>
        </div>

        <label className="switch-row">
          <span className="row" style={{ gap: 10 }}>
            <Contrast size={18} />
            <span>
              <b>Kontras tinggi</b>
              <div className="small muted">Garis dan teks sekunder dibuat lebih tegas.</div>
            </span>
          </span>
          <input type="checkbox" checked={prefs.contrast} onChange={(e) => update({ contrast: e.target.checked })} />
        </label>

        <div className="field">
          <span className="label row" style={{ gap: 6 }}>
            <Type size={16} /> Ukuran teks
          </span>
          <div className="segmented block" role="group" aria-label="Ukuran teks">
            {SIZES.map((s) => (
              <button key={s.value} aria-pressed={prefs.textScale === s.value} onClick={() => update({ textScale: s.value })}>
                {s.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="stack-sm" aria-label="Pratinjau">
        <span className="cap">Pratinjau</span>
        <div className="card card-pad stack-sm">
          <div className="row-between">
            <b>AC bocor di Ruang 2.04</b>
            <StatusBadge status="in_progress" />
          </div>
          <p className="ink2 small">Air menetes dari unit AC ke meja barisan depan. Petugas sedang menangani di lokasi.</p>
          <div className="row">
            <UrgencyBadge urgency="high" />
            <span className="mono small muted">TNT-2611-0042</span>
          </div>
          <button className="btn btn-primary btn-sm" style={{ justifySelf: 'start' }}>
            Contoh tombol
          </button>
        </div>
      </section>
    </div>
  )
}

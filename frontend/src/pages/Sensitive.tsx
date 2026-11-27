import { Copy, EyeOff, HeartHandshake, Lock, Phone, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Spinner } from '../components/ui'
import { api, ApiError, errorMessage, toFormData } from '../lib/api'
import { useAuth } from '../lib/auth'
import { rememberTracking } from '../lib/drafts'
import { useMeta, useTitle } from '../lib/hooks'
import { useToast } from '../lib/toast'
import './admin/admin.css'

const RIGHTS = [
  { icon: <EyeOff size={18} />, title: 'Boleh anonim', text: 'Namamu tidak perlu dicantumkan. Bila kamu masuk dengan akun, identitasmu tetap disembunyikan dari petugas.' },
  { icon: <Lock size={18} />, title: 'Rahasia dan terenkripsi', text: 'Isi laporan disimpan terenkripsi dan hanya dibaca Satgas PPKPT. Tidak masuk dasbor, peta, papan publik, maupun statistik.' },
  { icon: <ShieldCheck size={18} />, title: 'Bebas dari pembalasan', text: 'Kampus wajib melindungi pelapor dan saksi dari ancaman atau pembalasan, sesuai Permendikbudristek No. 55 Tahun 2024.' },
  { icon: <HeartHandshake size={18} />, title: 'Kamu yang menentukan', text: 'Kamu boleh berhenti kapan saja, meminta pendampingan psikologis atau hukum, dan memilih langkah berikutnya.' },
]

export default function Sensitive() {
  useTitle('Jalur rahasia')
  const meta = useMeta()
  const { user } = useAuth()
  const toast = useToast()
  const [category, setCategory] = useState('')
  const [story, setStory] = useState('')
  const [whenWhere, setWhenWhere] = useState('')
  const [anonymous, setAnonymous] = useState(true)
  const [consent, setConsent] = useState(false)
  const [remember, setRemember] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)
  const [result, setResult] = useState<{ code: string; tracking_code: string } | null>(null)

  const contacts = meta.data?.campus.emergency_contacts ?? []
  const categories = meta.data?.categories.sensitive ?? []

  const submit = async () => {
    setSending(true)
    setError(null)
    try {
      const description = whenWhere.trim() ? `${story.trim()}\n\nKapan & di mana: ${whenWhere.trim()}` : story.trim()
      const res = await api<{ data: { code: string; tracking_code: string } }>('/reports', {
        body: toFormData({
          type: 'sensitive',
          category,
          title: `${category} (rahasia)`,
          description,
          urgency: 'high',
          is_anonymous: user ? anonymous : true,
          channel: 'web',
          consent: 1,
        }),
      })
      setResult(res.data)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (e) {
      if (e instanceof ApiError) setError(e)
      toast(errorMessage(e), 'error')
    } finally {
      setSending(false)
    }
  }

  if (result) {
    return (
      <div className="page page-narrow stack-lg">
        <div className="sensitive-hero reveal">
          <span className="cap" style={{ color: '#f2b705' }}>
            Laporan rahasia diterima
          </span>
          <h1 style={{ fontSize: '1.7rem' }}>Terima kasih sudah berani bercerita.</h1>
          <p>Tim Satgas PPKPT akan membaca laporanmu dan membalas melalui halaman pelacakan. Kamu tidak sendirian.</p>
        </div>
        <div className="card card-pad stack">
          <span className="label">Kode pelacakan</span>
          <div className="track-code-big">{result.tracking_code}</div>
          <p className="small ink2">
            <b>Simpan kode ini.</b> Hanya kode ini yang bisa membuka laporanmu. Kami tidak bisa memulihkannya bila hilang.
          </p>
          <label className="check">
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => {
                setRemember(e.target.checked)
                if (e.target.checked) rememberTracking(result.tracking_code, 'Laporan rahasia')
              }}
            />
            Simpan di perangkat ini (jangan centang bila perangkat dipakai bersama)
          </label>
          <div className="row">
            <button
              className="btn btn-ghost"
              onClick={() => {
                void navigator.clipboard?.writeText(result.tracking_code).then(() => toast('Kode disalin.'))
              }}
            >
              <Copy size={16} /> Salin kode
            </button>
            <Link className="btn btn-primary" to={`/lacak/${result.tracking_code}`}>
              Buka halaman pelacakan
            </Link>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="page page-narrow stack-lg">
      <section className="sensitive-hero">
        <span className="cap" style={{ color: '#f2b705' }}>
          Jalur aman & rahasia
        </span>
        <h1 style={{ fontSize: 'clamp(1.6rem, 4vw, 2.2rem)' }}>Kamu aman untuk bercerita di sini.</h1>
        <p>
          Untuk perundungan, pelecehan, kekerasan, diskriminasi, atau ancaman. Laporan ini terpisah dari laporan fasilitas dan langsung dirujuk ke Satgas Pencegahan dan Penanganan Kekerasan
          (PPKPT).
        </p>
      </section>

      <section className="stack-sm" aria-labelledby="darurat">
        <h2 id="darurat" style={{ fontSize: '1.15rem' }}>
          Dalam bahaya sekarang?
        </h2>
        <p className="small muted">Hubungi kontak ini dulu. Laporan tertulis bisa menyusul.</p>
        {contacts.map((c) => (
          <div className="contact" key={c.label}>
            <div className="grow">
              <b>{c.label}</b>
              <div className="small muted">{c.note}</div>
            </div>
            <a href={`tel:${c.value.replace(/[^0-9+]/g, '')}`}>
              <Phone size={14} style={{ verticalAlign: -2, marginRight: 6 }} />
              {c.value}
            </a>
          </div>
        ))}
      </section>

      <section className="grid-2">
        {RIGHTS.map((r) => (
          <div key={r.title} className="card-flat card-pad-sm stack-sm">
            <span className="row" style={{ gap: 8 }}>
              {r.icon}
              <b>{r.title}</b>
            </span>
            <p className="small ink2">{r.text}</p>
          </div>
        ))}
      </section>

      <section className="card card-pad stack" aria-labelledby="form-title">
        <div>
          <h2 id="form-title" style={{ fontSize: '1.2rem' }}>
            Laporkan secara rahasia
          </h2>
          <p className="small muted">Tulis sebanyak atau sesedikit yang kamu nyaman. Tidak ada jawaban yang salah.</p>
        </div>

        <div className="field">
          <span className="label">Apa yang terjadi?</span>
          <div className="option-grid">
            {categories.map((c) => (
              <button key={c} type="button" className="option" aria-pressed={category === c} onClick={() => setCategory(c)}>
                <b>{c}</b>
              </button>
            ))}
          </div>
          {error?.field('category') && <span className="field-error">{error.field('category')}</span>}
        </div>

        <div className="field">
          <label className="label" htmlFor="story">
            Ceritakan yang terjadi
          </label>
          <textarea id="story" className="textarea" style={{ minHeight: 150 }} value={story} onChange={(e) => setStory(e.target.value)} aria-invalid={Boolean(error?.field('description'))} />
          {error?.field('description') && <span className="field-error">{error.field('description')}</span>}
          <span className="field-hint">Kamu tidak wajib menyebut nama siapa pun.</span>
        </div>

        <div className="field">
          <label className="label" htmlFor="ww">
            Kapan & di mana (opsional)
          </label>
          <input id="ww" className="input" value={whenWhere} onChange={(e) => setWhenWhere(e.target.value)} placeholder="Contoh: Selasa malam, dekat perpustakaan" />
        </div>

        {user ? (
          <label className="switch-row">
            <span>
              <b>Kirim sebagai anonim</b>
              <div className="small muted">Bila dimatikan, Satgas dapat menghubungimu lewat akun. Identitas tetap tidak tampil ke unit lain.</div>
            </span>
            <input type="checkbox" checked={anonymous} onChange={(e) => setAnonymous(e.target.checked)} />
          </label>
        ) : (
          <div className="banner banner-neutral">
            <EyeOff size={18} />
            <div>
              <strong>Kamu mengirim tanpa akun</strong>
              Laporan otomatis anonim. Kamu akan mendapat kode pelacakan untuk membaca balasan Satgas.
            </div>
          </div>
        )}

        <label className="check">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          <span>
            Saya setuju laporan ini diproses oleh Satgas PPKPT sesuai <Link to="/privasi">kebijakan privasi</Link>.
          </span>
        </label>
        {error?.field('consent') && <span className="field-error">{error.field('consent')}</span>}

        <button className="btn btn-primary btn-lg" disabled={!category || story.trim().length < 5 || !consent || sending} onClick={submit}>
          {sending ? <Spinner label="Mengirim dengan aman..." /> : (
            <>
              <Lock size={18} /> Kirim secara rahasia
            </>
          )}
        </button>
      </section>
    </div>
  )
}

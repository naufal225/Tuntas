import { BarChart3, ClipboardList, GraduationCap, LogIn, Shield, UserPlus, Wrench } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Spinner } from '../components/ui'
import { ApiError, errorMessage } from '../lib/api'
import { homeFor, useAuth } from '../lib/auth'
import { useMeta, useTitle } from '../lib/hooks'
import { useToast } from '../lib/toast'
import type { Role } from '../lib/types'

const DEMO: { role: Role; label: string; hint: string; icon: typeof GraduationCap }[] = [
  { role: 'student', label: 'Mahasiswa', hint: 'Lapor & lacak', icon: GraduationCap },
  { role: 'pic', label: 'PIC Sarpras', hint: 'Inbox & penugasan', icon: ClipboardList },
  { role: 'technician', label: 'Teknisi', hint: 'Tugas lapangan', icon: Wrench },
  { role: 'leadership', label: 'Pimpinan', hint: 'Dasbor eksekutif', icon: BarChart3 },
  { role: 'satgas', label: 'Satgas PPKPT', hint: 'Laporan rahasia', icon: Shield },
]

export default function Login({ mode = 'login' }: { mode?: 'login' | 'register' }) {
  useTitle(mode === 'login' ? 'Masuk' : 'Daftar')
  const { login, register, loginAs } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const toast = useToast()
  const meta = useMeta()
  const [form, setForm] = useState({ name: '', email: '', password: '', nim: '' })
  const [busy, setBusy] = useState<string | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const next = params.get('next')

  const go = (role: Role) => navigate(next && next.startsWith('/') ? next : homeFor(role), { replace: true })

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy('form')
    setErrors({})
    try {
      const u = mode === 'login' ? await login(form.email, form.password) : await register(form)
      toast(`Halo, ${u.name.split(' ')[0]}!`)
      go(u.role)
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.errors).length) {
        setErrors(Object.fromEntries(Object.entries(err.errors).map(([k, v]) => [k, v[0]])))
      } else toast(errorMessage(err), 'error')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="page" style={{ maxWidth: 980 }}>
      <div className="grid-2" style={{ alignItems: 'start', gap: 24 }}>
        <form className="card card-pad stack" onSubmit={submit} noValidate>
          <div>
            <h1 style={{ fontSize: '1.8rem' }}>{mode === 'login' ? 'Masuk' : 'Buat akun mahasiswa'}</h1>
            <p className="muted">{mode === 'login' ? 'Laporan dan notifikasimu tersimpan di akun.' : 'Opsional. Kamu tetap bisa melapor tanpa akun memakai kode pelacakan.'}</p>
          </div>
          {mode === 'register' && (
            <>
              <div className="field">
                <label className="label" htmlFor="name">Nama</label>
                <input id="name" className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} aria-invalid={Boolean(errors.name)} autoComplete="name" />
                {errors.name && <span className="field-error">{errors.name}</span>}
              </div>
              <div className="field">
                <label className="label" htmlFor="nim">NIM (opsional)</label>
                <input id="nim" className="input" value={form.nim} onChange={(e) => setForm({ ...form, nim: e.target.value })} inputMode="numeric" />
              </div>
            </>
          )}
          <div className="field">
            <label className="label" htmlFor="email">Email</label>
            <input id="email" type="email" className="input" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} aria-invalid={Boolean(errors.email)} autoComplete="email" />
            {errors.email && <span className="field-error">{errors.email}</span>}
          </div>
          <div className="field">
            <label className="label" htmlFor="pw">Kata sandi</label>
            <input id="pw" type="password" className="input" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} aria-invalid={Boolean(errors.password)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
            {errors.password && <span className="field-error">{errors.password}</span>}
          </div>
          <button className="btn btn-primary btn-lg" disabled={busy !== null}>
            {busy === 'form' ? <Spinner /> : mode === 'login' ? <LogIn size={18} /> : <UserPlus size={18} />}
            {mode === 'login' ? 'Masuk' : 'Daftar'}
          </button>
          <p className="small muted center">
            {mode === 'login' ? (
              <>Belum punya akun? <Link className="link" to="/daftar">Daftar</Link></>
            ) : (
              <>Sudah punya akun? <Link className="link" to="/masuk">Masuk</Link></>
            )}
          </p>
        </form>

        {meta.data?.demo_mode && (
          <div className="card card-pad stack" style={{ background: '#16302b', color: '#fffdf8', borderColor: '#16302b' }}>
            <div>
              <span className="cap" style={{ color: '#f2b705' }}>Mode demo</span>
              <h2 style={{ fontSize: '1.4rem', marginTop: 4 }}>Masuk sebagai...</h2>
              <p style={{ color: '#c9d4cf', fontSize: '0.875rem' }}>Akun contoh untuk juri. Semua kata sandi: <span className="mono">password</span></p>
            </div>
            <div className="stack-sm">
              {DEMO.map((d) => (
                <button
                  key={d.role}
                  type="button"
                  className="btn btn-ghost"
                  style={{ justifyContent: 'flex-start', background: 'rgba(255,255,255,.06)', borderColor: 'rgba(255,253,248,.18)', color: '#fffdf8', minHeight: 52 }}
                  disabled={busy !== null}
                  onClick={async () => {
                    setBusy(d.role)
                    try {
                      const u = await loginAs(d.role)
                      go(u.role)
                    } catch (e) {
                      toast(errorMessage(e), 'error')
                    } finally {
                      setBusy(null)
                    }
                  }}
                >
                  {busy === d.role ? <Spinner /> : <d.icon size={19} color="#f2b705" />}
                  <span style={{ textAlign: 'left' }}>
                    <b style={{ display: 'block' }}>{d.label}</b>
                    <span style={{ fontSize: '0.75rem', color: '#c9d4cf', fontWeight: 500 }}>{d.hint}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

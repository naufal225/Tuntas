import { useQuery } from '@tanstack/react-query'
import { Bell, Camera, FileText, Home, LayoutDashboard, LogIn, MapPin, Search, WifiOff } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { api } from '../lib/api'
import { homeFor, useAuth } from '../lib/auth'
import { flushQueue, getQueue } from '../lib/drafts'
import { useOnline } from '../lib/hooks'
import { useToast } from '../lib/toast'
import { CampusCredit } from './CampusCredit'
import { Logo } from './ui'

export function PublicShell({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const online = useOnline()
  const toast = useToast()
  const location = useLocation()
  const [queued, setQueued] = useState(0)

  useEffect(() => {
    const refresh = () => void getQueue().then((q) => setQueued(q.length))
    refresh()
    window.addEventListener('tuntas-outbox', refresh)
    return () => window.removeEventListener('tuntas-outbox', refresh)
  }, [])

  useEffect(() => {
    if (!online) return
    void flushQueue().then((sent) => {
      sent.forEach((s) => toast(`Laporan offline terkirim: ${s.code}. Kode pelacakan ${s.tracking_code}`))
    })
  }, [online, toast])

  const notif = useQuery({
    queryKey: ['notifications'],
    queryFn: () => api<{ data: unknown[]; meta: { unread: number } }>('/notifications'),
    enabled: Boolean(user),
    refetchInterval: 20000,
  })

  const staffHome = user && user.role !== 'student' ? homeFor(user.role) : null
  const isWizard = location.pathname.startsWith('/lapor') || location.pathname.startsWith('/q/')

  return (
    <div className="app">
      {(!online || queued > 0) && (
        <div className="offline-bar" role="status">
          <WifiOff size={16} />
          {!online ? 'Kamu sedang offline. Laporan tetap bisa dibuat dan akan terkirim otomatis.' : `${queued} laporan menunggu dikirim...`}
        </div>
      )}
      <header className="topbar">
        <div className="topbar-inner">
          <Link to="/" className="brand" aria-label="Tuntas, beranda">
            <Logo size={30} />
            Tuntas
          </Link>
          <nav className="top-nav" aria-label="Navigasi utama">
            <NavLink to="/lapor">Lapor</NavLink>
            <NavLink to="/lacak">Lacak</NavLink>
            <NavLink to="/sekitar">Di sekitar</NavLink>
            <NavLink to="/layanan">Layanan admin</NavLink>
            <NavLink to="/akuntabilitas">Akuntabilitas</NavLink>
          </nav>
          <div className="row" style={{ gap: 4 }}>
            {user ? (
              <>
                {staffHome && (
                  <Link to={staffHome} className="btn btn-ghost btn-sm">
                    <LayoutDashboard size={16} /> Dasbor
                  </Link>
                )}
                <Link to="/saya" className="icon-btn" aria-label="Laporan saya dan notifikasi">
                  <Bell size={20} />
                  {(notif.data?.meta.unread ?? 0) > 0 && <span className="dot-badge">{notif.data?.meta.unread}</span>}
                </Link>
              </>
            ) : (
              <Link to="/masuk" className="btn btn-ghost btn-sm">
                <LogIn size={16} /> Masuk
              </Link>
            )}
          </div>
        </div>
      </header>

      <main id="main">{children}</main>

      {!isWizard && (
        <footer className="footer">
          <CampusCredit />
          <div className="footer-inner">
            <span>Tuntas · Laporan tidak boleh hilang.</span>
            <span className="row" style={{ gap: 14 }}>
              <Link to="/sensitif">Jalur rahasia</Link>
              <Link to="/privasi">Privasi</Link>
              <Link to="/pengaturan">Tampilan & aksesibilitas</Link>
            </span>
          </div>
        </footer>
      )}

      {!isWizard && (<nav className="bottom-nav" aria-label="Navigasi bawah">
        <NavLink to="/" end>
          <Home size={22} />
          Beranda
        </NavLink>
        <NavLink to="/lacak">
          <Search size={22} />
          Lacak
        </NavLink>
        <NavLink to="/lapor" aria-label="Lapor sekarang">
          <span className="fab">
            <Camera size={26} strokeWidth={2.2} />
          </span>
          Lapor
        </NavLink>
        <NavLink to="/sekitar">
          <MapPin size={22} />
          Sekitar
        </NavLink>
        <NavLink to={user ? '/saya' : '/layanan'}>
          {user ? <FileText size={22} /> : <FileText size={22} />}
          {user ? 'Saya' : 'Layanan'}
        </NavLink>
      </nav>)}
    </div>
  )
}

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { BarChart3, Bell, Building2, ClipboardList, ExternalLink, FileText, LogOut, Menu, MessageSquareText, Printer, QrCode, Settings, Shield, Timer } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { initials, ROLE_LABEL, timeAgo } from '../lib/format'
import { CampusCredit } from './CampusCredit'
import { Logo, Modal } from './ui'

interface Notification {
  id: number
  kind: string
  title: string
  body: string | null
  report_id: number | null
  report_type: string | null
  read: boolean
  created_at: string
}

export function StaffShell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [menuOpen, setMenuOpen] = useState(false)
  const [notifOpen, setNotifOpen] = useState(false)
  const role = user?.role

  const notif = useQuery({
    queryKey: ['notifications'],
    queryFn: () => api<{ data: Notification[]; meta: { unread: number } }>('/notifications'),
    refetchInterval: 15000,
  })
  const unread = notif.data?.meta.unread ?? 0

  const ops = role && ['pic', 'unit_head', 'technician', 'admin', 'leadership'].includes(role)
  const leader = role && ['leadership', 'admin', 'unit_head'].includes(role)
  const master = role && ['admin', 'pic', 'unit_head'].includes(role)

  const nav = (
    <>
      <Link to="/" className="brand">
        <Logo size={30} />
        Tuntas
      </Link>
      {ops && (
        <>
          <div className="nav-section">Kerja</div>
          <NavLink className="nav-link" to="/admin" end>
            <ClipboardList size={19} /> Inbox laporan
          </NavLink>
        </>
      )}
      {master && (
        <>
          <NavLink className="nav-link" to="/admin/aset">
            <QrCode size={19} /> Aset & QR
          </NavLink>
          <NavLink className="nav-link" to="/admin/unit">
            <Timer size={19} /> Unit & SLA
          </NavLink>
          <NavLink className="nav-link" to="/admin/template">
            <MessageSquareText size={19} /> Template balasan
          </NavLink>
          <NavLink className="nav-link" to="/admin/layanan">
            <FileText size={19} /> Katalog layanan
          </NavLink>
        </>
      )}
      {leader && (
        <>
          <div className="nav-section">Pimpinan</div>
          <NavLink className="nav-link" to="/pimpinan" end>
            <BarChart3 size={19} /> Dasbor eksekutif
          </NavLink>
          <NavLink className="nav-link" to="/pimpinan/cetak">
            <Printer size={19} /> Ringkasan cetak
          </NavLink>
        </>
      )}
      {role === 'satgas' && (
        <>
          <div className="nav-section">Satgas PPKPT</div>
          <NavLink className="nav-link" to="/satgas">
            <Shield size={19} /> Laporan rahasia
          </NavLink>
        </>
      )}
      <div className="nav-section">Publik</div>
      <NavLink className="nav-link" to="/akuntabilitas">
        <Building2 size={19} /> Papan akuntabilitas <ExternalLink size={13} style={{ marginLeft: 'auto', opacity: 0.6 }} />
      </NavLink>
      <NavLink className="nav-link" to="/pengaturan">
        <Settings size={19} /> Tampilan
      </NavLink>
      <div className="sidebar-foot">
        <CampusCredit compact />
        <div className="user-chip">
          <span className="avatar">{initials(user?.name ?? '?')}</span>
          <div>
            <strong>{user?.name}</strong>
            <span>
              {ROLE_LABEL[user?.role ?? 'student']}
              {user?.unit_name ? ` · ${user.unit_name}` : ''}
            </span>
          </div>
        </div>
        <button
          className="btn btn-quiet btn-sm"
          style={{ justifyContent: 'flex-start' }}
          onClick={async () => {
            await logout()
            navigate('/masuk')
          }}
        >
          <LogOut size={16} /> Keluar
        </button>
      </div>
    </>
  )

  const bell = (
    <button className="icon-btn" aria-label={`Notifikasi, ${unread} belum dibaca`} onClick={() => setNotifOpen(true)}>
      <Bell size={20} />
      {unread > 0 && <span className="dot-badge">{unread > 9 ? '9+' : unread}</span>}
    </button>
  )

  return (
    <div className="shell">
      <aside className={`sidebar ${menuOpen ? 'open' : ''}`} onClick={() => setMenuOpen(false)}>
        {nav}
      </aside>
      {menuOpen && <div className="overlay" style={{ zIndex: 110 }} onClick={() => setMenuOpen(false)} />}
      <div>
        <div className="staff-top">
          <button className="icon-btn" onClick={() => setMenuOpen(true)} aria-label="Buka menu">
            <Menu size={22} />
          </button>
          <Link to="/" className="brand" style={{ fontSize: '1.15rem' }}>
            <Logo size={26} /> Tuntas
          </Link>
          {bell}
        </div>
        <div className="main">
          <div className="row no-print" style={{ justifyContent: 'flex-end', marginTop: -10, marginBottom: 4 }}>
            <span className="hide-mobile">{bell}</span>
          </div>
          {children}
        </div>
      </div>

      {notifOpen && (
        <Modal
          title="Notifikasi"
          onClose={() => {
            setNotifOpen(false)
            if (unread) void api('/notifications/read', { method: 'POST' }).then(() => qc.invalidateQueries({ queryKey: ['notifications'] }))
          }}
        >
          {notif.data?.data.length ? (
            <div className="list">
              {notif.data.data.map((n) => (
                <button
                  key={n.id}
                  className="card-flat card-pad-sm"
                  style={{ textAlign: 'left', cursor: 'pointer', borderColor: n.read ? 'var(--line)' : 'var(--accent)' }}
                  onClick={() => {
                    setNotifOpen(false)
                    if (n.report_id) navigate(n.report_type === 'sensitive' ? `/satgas?r=${n.report_id}` : `/admin?r=${n.report_id}`)
                  }}
                >
                  <div className="row-between">
                    <b style={{ fontSize: '0.9rem' }}>{n.title}</b>
                    <span className="small muted">{timeAgo(n.created_at)}</span>
                  </div>
                  {n.body && <p className="small muted">{n.body}</p>}
                </button>
              ))}
            </div>
          ) : (
            <p className="muted">Belum ada notifikasi.</p>
          )}
        </Modal>
      )}
    </div>
  )
}

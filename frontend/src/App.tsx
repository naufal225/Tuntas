import { lazy, Suspense, type ReactNode } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { DemoPanel } from './components/DemoPanel'
import { PublicShell } from './components/PublicShell'
import { StaffShell } from './components/StaffShell'
import { SkeletonList } from './components/ui'
import { useAuth } from './lib/auth'
import type { Role } from './lib/types'

const Landing = lazy(() => import('./pages/Landing'))
const Wizard = lazy(() => import('./pages/Wizard'))
const Success = lazy(() => import('./pages/Success'))
const Track = lazy(() => import('./pages/Track'))
const MyReports = lazy(() => import('./pages/MyReports'))
const PublicReport = lazy(() => import('./pages/PublicReport'))
const Nearby = lazy(() => import('./pages/Nearby'))
const Services = lazy(() => import('./pages/Services'))
const Sensitive = lazy(() => import('./pages/Sensitive'))
const Accountability = lazy(() => import('./pages/Accountability'))
const Login = lazy(() => import('./pages/Login'))
const Task = lazy(() => import('./pages/Task'))
const Privacy = lazy(() => import('./pages/Privacy'))
const Settings = lazy(() => import('./pages/Settings'))
const Inbox = lazy(() => import('./pages/admin/Inbox'))
const Assets = lazy(() => import('./pages/admin/Assets'))
const QrSheet = lazy(() => import('./pages/admin/QrSheet'))
const Units = lazy(() => import('./pages/admin/Units'))
const Templates = lazy(() => import('./pages/admin/Templates'))
const ServicesAdmin = lazy(() => import('./pages/admin/ServicesAdmin'))
const Dashboard = lazy(() => import('./pages/leader/Dashboard'))
const PrintSummary = lazy(() => import('./pages/leader/PrintSummary'))
const SatgasInbox = lazy(() => import('./pages/satgas/SatgasInbox'))

function Loading() {
  return (
    <div className="page page-narrow">
      <SkeletonList rows={4} />
    </div>
  )
}

function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading) return <Loading />
  if (!user) return <Navigate to={`/masuk?next=${encodeURIComponent(location.pathname + location.search)}`} replace />
  if (!roles.includes(user.role)) {
    return (
      <div className="page page-narrow">
        <div className="card card-pad stack">
          <h1 style={{ fontSize: '1.5rem' }}>Halaman ini untuk peran lain</h1>
          <p className="muted">Akunmu tidak punya akses ke halaman ini. Masuk dengan akun yang sesuai, atau kembali ke beranda.</p>
          <a className="btn btn-primary" href="/">
            Ke beranda
          </a>
        </div>
      </div>
    )
  }
  return <>{children}</>
}

const OPS: Role[] = ['pic', 'unit_head', 'technician', 'admin', 'leadership']
const MASTER: Role[] = ['admin', 'pic', 'unit_head']
const LEAD: Role[] = ['leadership', 'admin', 'unit_head']

function Staff({ roles, children }: { roles: Role[]; children: ReactNode }) {
  return (
    <RequireRole roles={roles}>
      <StaffShell>
        <Suspense fallback={<SkeletonList rows={5} />}>{children}</Suspense>
      </StaffShell>
    </RequireRole>
  )
}

function Pub({ children }: { children: ReactNode }) {
  return (
    <PublicShell>
      <Suspense fallback={<Loading />}>{children}</Suspense>
    </PublicShell>
  )
}

export default function App() {
  return (
    <>
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/" element={<Pub><Landing /></Pub>} />
          <Route path="/lapor" element={<Pub><Wizard /></Pub>} />
          <Route path="/q/:code" element={<Pub><Wizard /></Pub>} />
          <Route path="/sukses/:tracking" element={<Pub><Success /></Pub>} />
          <Route path="/lacak" element={<Pub><Track /></Pub>} />
          <Route path="/lacak/:code" element={<Pub><Track /></Pub>} />
          <Route path="/saya" element={<Pub><RequireRole roles={['student', ...OPS, 'satgas']}><MyReports /></RequireRole></Pub>} />
          <Route path="/laporan/:id" element={<Pub><PublicReport /></Pub>} />
          <Route path="/sekitar" element={<Pub><Nearby /></Pub>} />
          <Route path="/layanan" element={<Pub><Services /></Pub>} />
          <Route path="/sensitif" element={<Pub><Sensitive /></Pub>} />
          <Route path="/akuntabilitas" element={<Pub><Accountability /></Pub>} />
          <Route path="/masuk" element={<Pub><Login /></Pub>} />
          <Route path="/daftar" element={<Pub><Login mode="register" /></Pub>} />
          <Route path="/privasi" element={<Pub><Privacy /></Pub>} />
          <Route path="/pengaturan" element={<Pub><Settings /></Pub>} />
          <Route path="/t/:token" element={<Suspense fallback={<Loading />}><Task /></Suspense>} />

          <Route path="/admin" element={<Staff roles={OPS}><Inbox /></Staff>} />
          <Route path="/admin/aset" element={<Staff roles={MASTER}><Assets /></Staff>} />
          <Route path="/admin/aset/cetak" element={<RequireRole roles={MASTER}><QrSheet /></RequireRole>} />
          <Route path="/admin/unit" element={<Staff roles={MASTER}><Units /></Staff>} />
          <Route path="/admin/template" element={<Staff roles={MASTER}><Templates /></Staff>} />
          <Route path="/admin/layanan" element={<Staff roles={MASTER}><ServicesAdmin /></Staff>} />
          <Route path="/pimpinan" element={<Staff roles={LEAD}><Dashboard /></Staff>} />
          <Route path="/pimpinan/cetak" element={<RequireRole roles={LEAD}><PrintSummary /></RequireRole>} />
          <Route path="/satgas" element={<Staff roles={['satgas']}><SatgasInbox /></Staff>} />
          <Route path="*" element={<Pub><NotFound /></Pub>} />
        </Routes>
      </Suspense>
      <DemoPanel />
    </>
  )
}

function NotFound() {
  return (
    <div className="page page-narrow">
      <div className="card card-pad stack center" style={{ justifyItems: 'center' }}>
        <h1 style={{ fontSize: '1.6rem' }}>Halaman tidak ditemukan</h1>
        <p className="muted">Tautannya mungkin salah ketik atau sudah tidak berlaku.</p>
        <a className="btn btn-primary" href="/">
          Ke beranda
        </a>
      </div>
    </div>
  )
}

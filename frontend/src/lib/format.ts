import type { ReportType, Status, Urgency } from './types'

export const STATUS_LABEL: Record<Status, string> = {
  submitted: 'Diterima',
  verified: 'Terverifikasi',
  assigned: 'Ditugaskan',
  in_progress: 'Dikerjakan',
  resolved: 'Selesai, cek dulu',
  closed: 'Tuntas',
  waiting_budget: 'Menunggu anggaran',
  rejected: 'Ditolak',
  reopened: 'Dibuka kembali',
  duplicate: 'Digabung',
}

/** What each status means for the reporter, in plain words. */
export const STATUS_HINT: Record<Status, string> = {
  submitted: 'Laporanmu sudah kami terima dan menunggu dicek petugas.',
  verified: 'Petugas memastikan laporan valid dan unit tujuannya benar.',
  assigned: 'Sudah ada orang yang bertanggung jawab atas laporan ini.',
  in_progress: 'Petugas sedang menangani masalah ini.',
  resolved: 'Petugas menandai selesai dengan foto bukti. Tinggal konfirmasimu.',
  closed: 'Laporan ini benar-benar selesai.',
  waiting_budget: 'Pihak kampus sedang mengajukan dana perbaikan. Tenggat dijeda sementara.',
  rejected: 'Laporan tidak dapat diproses. Alasannya tertulis di bawah dan kamu boleh banding.',
  reopened: 'Kamu bilang belum beres, jadi laporan kembali ke petugas.',
  duplicate: 'Masalah yang sama sudah dilaporkan. Kamu tetap mendapat kabar.',
}

export const URGENCY_LABEL: Record<Urgency, string> = { low: 'Rendah', medium: 'Sedang', high: 'Tinggi', critical: 'Kritis' }

export const TYPE_LABEL: Record<ReportType, string> = {
  facility: 'Fasilitas rusak',
  cleanliness: 'Kebersihan',
  admin_service: 'Layanan administrasi',
  sensitive: 'Jalur rahasia',
}

export const ROLE_LABEL: Record<string, string> = {
  student: 'Mahasiswa',
  pic: 'Penanggung jawab unit',
  unit_head: 'Kepala unit',
  technician: 'Petugas lapangan',
  leadership: 'Pimpinan',
  satgas: 'Satgas PPKPT',
  admin: 'Admin kampus',
}

const dateFmt = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const dayFmt = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '-'
  return dateFmt.format(new Date(iso)).replace('.', ':')
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '-'
  return dayFmt.format(new Date(iso))
}

/** "3 menit lalu", "2 jam lalu", "4 hari lalu". */
export function timeAgo(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return '-'
  const s = Math.round((now - new Date(iso).getTime()) / 1000)
  if (s < 45) return 'baru saja'
  if (s < 3600) return `${Math.round(s / 60)} menit lalu`
  if (s < 86400) return `${Math.round(s / 3600)} jam lalu`
  if (s < 86400 * 30) return `${Math.round(s / 86400)} hari lalu`
  return formatDate(iso)
}

/** Compact duration: 45m, 3j 20m, 2h 4j. */
export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || Number.isNaN(seconds)) return '-'
  const s = Math.abs(Math.round(seconds))
  const d = Math.floor(s / 86400)
  const h = Math.floor((s % 86400) / 3600)
  const m = Math.floor((s % 3600) / 60)
  if (d > 0) return `${d}h ${h}j`
  if (h > 0) return `${h}j ${String(m).padStart(2, '0')}m`
  return `${m}m`
}

/** Human duration for KPIs: "2,4 jam", "3,1 hari". */
export function humanDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return '-'
  const h = seconds / 3600
  if (h < 1) return `${Math.round(seconds / 60)} menit`
  if (h < 48) return `${h.toLocaleString('id-ID', { maximumFractionDigits: 1 })} jam`
  return `${(h / 24).toLocaleString('id-ID', { maximumFractionDigits: 1 })} hari`
}

export function pct(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined) return '-'
  return `${(value * 100).toLocaleString('id-ID', { maximumFractionDigits: digits })}%`
}

export function initials(name: string): string {
  return name.replace(/\(.*?\)|[^\p{L}\s]/gu, ' ').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('')
}

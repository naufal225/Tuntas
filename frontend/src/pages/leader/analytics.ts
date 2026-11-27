import { useQuery } from '@tanstack/react-query'
import { api, API_URL, getToken } from '../../lib/api'
import type { Report, Status } from '../../lib/types'

export interface PeriodStats {
  total: number
  median_response_seconds: number | null
  median_resolve_seconds: number | null
  on_time_rate: number | null
  avg_rating: number | null
  rating_count: number
  reopen_rate: number | null
  ai_accuracy: number | null
  auto_closed: number
}

export interface Summary extends PeriodStats {
  open: number
  escalations_active: number
  waiting_budget: number
  previous: PeriodStats
  days: number
}

export interface UnitPerf {
  unit: { id: number; name: string }
  total: number
  open: number
  resolved: number
  on_time_rate: number | null
  median_response_seconds: number | null
  median_resolve_seconds: number | null
  avg_rating: number | null
  breaching_now: number
}

export interface RepeatAsset {
  asset: { id: number; code: string; name: string; type: string; age_years: number | null }
  room: { id: number; name: string } | null
  building: { id: number; name: string } | null
  count: number
  first_at: string
  last_at: string
  avg_interval_days: number | null
  recommendation: string
}

export interface Hotspot {
  building: { id: number; name: string; code: string }
  lat: number
  lng: number
  open: number
  total_90d: number
  escalated: number
}

export interface InsightData {
  id: number
  source: 'ai' | 'rules'
  model: string | null
  period_start: string
  period_end: string
  findings: { title: string; detail: string; recommendation: string }[]
  digest: { kode: string; judul: string; unit: string | null; status: Status; umur_hari: number }[] | null
  created_at: string
}

const get = <T,>(path: string) => api<{ data: T }>(path).then((r) => r.data)

export function useAnalytics() {
  const live = { refetchInterval: 15000 }
  return {
    summary: useQuery({ queryKey: ['analytics', 'summary'], queryFn: () => get<Summary>('/analytics/summary?days=30'), ...live }),
    trend: useQuery({ queryKey: ['analytics', 'trend'], queryFn: () => get<{ week: string; created: number; resolved: number }[]>('/analytics/trend?weeks=12') }),
    categories: useQuery({ queryKey: ['analytics', 'categories'], queryFn: () => get<{ category: string; type: string; count: number }[]>('/analytics/categories') }),
    hotspots: useQuery({ queryKey: ['analytics', 'hotspots'], queryFn: () => get<Hotspot[]>('/analytics/hotspots'), ...live }),
    units: useQuery({ queryKey: ['analytics', 'units'], queryFn: () => get<UnitPerf[]>('/analytics/units'), ...live }),
    repeat: useQuery({ queryKey: ['analytics', 'repeat'], queryFn: () => get<RepeatAsset[]>('/analytics/repeat-assets') }),
    escalations: useQuery({ queryKey: ['analytics', 'escalations'], queryFn: () => get<Report[]>('/analytics/escalations'), ...live }),
    oldest: useQuery({ queryKey: ['analytics', 'oldest'], queryFn: () => get<Report[]>('/analytics/oldest'), ...live }),
    insight: useQuery({ queryKey: ['analytics', 'insight'], queryFn: () => get<InsightData | null>('/analytics/insights') }),
  }
}

/** CSV export needs the Bearer token, so download as a blob instead of a plain link. */
export async function downloadCsv(kind: 'reports' | 'kpi'): Promise<void> {
  const res = await fetch(`${API_URL}/analytics/export.csv?kind=${kind}`, {
    headers: { Authorization: `Bearer ${getToken() ?? ''}`, Accept: 'text/csv' },
  })
  if (!res.ok) throw new Error('Ekspor gagal. Coba lagi.')
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `tuntas-${kind}-${new Date().toISOString().slice(0, 10)}.csv`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

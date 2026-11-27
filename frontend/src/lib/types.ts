export type Role = 'student' | 'pic' | 'unit_head' | 'technician' | 'leadership' | 'satgas' | 'admin'
export type ReportType = 'facility' | 'cleanliness' | 'admin_service' | 'sensitive'
export type Urgency = 'low' | 'medium' | 'high' | 'critical'
export type Status =
  | 'submitted' | 'verified' | 'assigned' | 'in_progress' | 'resolved'
  | 'closed' | 'waiting_budget' | 'rejected' | 'reopened' | 'duplicate'
export type SlaState = 'ok' | 'warning' | 'breached' | 'paused' | 'done'

export interface User {
  id: number
  name: string
  email: string
  role: Role
  unit_id: number | null
  unit_name: string | null
  nim: string | null
  telegram_linked: boolean
  badges: { key: string; label: string; detail: string }[]
}

export interface Asset { id: number; code: string; name: string; type: string }
export interface Room { id: number; code: string; name: string; kind: string; assets: Asset[] }
export interface Floor { id: number; name: string; level: number; rooms: Room[] }
export interface Building { id: number; code: string; name: string; lat: number | null; lng: number | null; floors: Floor[] }
export interface Unit { id: number; name: string; slug: string; description: string | null }
export interface Service {
  id: number; name: string; slug: string; category: string; description: string
  sop: string[]; required_documents: string[]; estimate_working_days: number
  location_hint: string | null; unit: string | null
}

export interface Meta {
  app: string
  campus: { name: string; center: { lat: number; lng: number }; zoom: number; emergency_contacts: { label: string; value: string; note: string }[] }
  demo_mode: boolean
  ai_enabled: boolean
  telegram_enabled: boolean
  buildings: Building[]
  units: Unit[]
  categories: Record<ReportType, string[]>
  services: Service[]
}

export interface Sla {
  response_due_at: string | null
  resolve_due_at: string | null
  target: 'response' | 'resolve'
  state: SlaState
  remaining_seconds: number | null
  progress: number
  paused: boolean
}

export interface ReportEvent {
  id: number
  type: string
  from_status: Status | null
  to_status: Status | null
  message: string | null
  visibility?: 'public' | 'internal'
  actor: string | null
  actor_name?: string | null
  meta?: Record<string, unknown> | null
  created_at: string
}

export interface Report {
  id: number
  code: string
  tracking_code?: string | null
  type: ReportType
  category: string
  title: string
  description: string | null
  status: Status
  status_label: string
  urgency: Urgency
  channel: 'web' | 'qr' | 'telegram'
  is_anonymous: boolean
  safety_risk: boolean
  supporters_count: number
  reopen_count: number
  escalation_level: number
  unit: { id: number; name: string } | null
  location: {
    label: string
    note: string | null
    building: { id: number; name: string; lat: number | null; lng: number | null } | null
    floor: { id: number; name: string } | null
    room: { id: number; name: string; code: string } | null
    asset: { id: number; code: string; name: string; type: string } | null
  }
  sla: Sla
  rating: number | null
  rating_comment?: string | null
  auto_closed: boolean
  rejection_reason?: string | null
  confirmed_at?: string | null
  service?: { id: number; name: string; estimate_working_days: number } | null
  documents_checklist?: string[] | null
  created_at: string
  first_response_at: string | null
  resolved_at: string | null
  closed_at: string | null
  updated_at: string
  photo?: string | null
  proof?: string | null
  attachments?: { id: number; kind: 'report' | 'resolution_proof'; url: string }[]
  events?: ReportEvent[]
  // staff only
  priority_score?: number
  reporter?: { id: number; name: string; nim: string | null } | null
  assignee?: { id: number; name: string; role: Role } | null
  duplicate_of?: { id: number; code: string; title: string } | null
  ai?: {
    source: 'ai' | 'rules'; category: string; urgency: Urgency; unit: string; summary: string | null
    confidence: number | null; safety_risk: boolean; accepted: boolean | null
  } | null
  next_statuses?: Status[]
  task_links?: { url: string; expires_at: string; started_at: string | null; used_at: string | null }[]
  asset_history_count?: number
  asset_recommendation?: string | null
  parent?: Report
  relation?: 'reporter' | 'supporter'
}

export interface Triage {
  source: 'ai' | 'rules'
  model: string | null
  type: ReportType
  category: string
  urgency: Urgency
  unit: string
  unit_id: number | null
  title: string
  summary: string
  safety_risk: boolean
  confidence: number
}

export interface DuplicateCandidate {
  id: number
  code: string
  title: string
  status: Status
  status_label: string
  supporters_count: number
  location: string
  score: number
  created_at: string
}

export interface Paginated<T> {
  data: T[]
  meta: { current_page: number; last_page: number; per_page: number; total: number; status_counts?: Record<string, number> }
}

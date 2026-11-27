# Tuntas API Contract

Base URL: `VITE_API_URL` (default `http://localhost:8000/api`). JSON only. Auth: `Authorization: Bearer <token>` (Sanctum personal access token).

## Conventions

- Success: `{ "data": ..., "meta": {...}? }`. Lists are paginated: `meta = { current_page, last_page, per_page, total }`.
- Error: `{ "message": "Pesan manusiawi", "errors": { "field": ["..."] }? }` with HTTP 401/403/404/409/422/429/500.
- Dates are ISO-8601 strings with an offset. Durations are given in seconds.
- Optional auth means a token is used when present and anonymous access works otherwise.

## Enums

| Enum | Values |
|---|---|
| role | `student, pic, unit_head, technician, leadership, satgas, admin` |
| report.type | `facility, cleanliness, admin_service, sensitive` |
| report.urgency | `low, medium, high, critical` |
| report.status | `submitted, verified, assigned, in_progress, resolved, closed, waiting_budget, rejected, reopened, duplicate` |
| report.channel | `web, qr, telegram` |
| event.visibility | `public, internal` |
| event.type | `created, status_changed, assigned, comment, escalated, reminder, merged, supporter_added, task_link, confirmed, auto_closed, rated, reopened, ai_triage` |
| sla_state | `ok, warning, breached, paused, done` |

## Status machine

```
submitted -> verified | rejected | duplicate | assigned
verified  -> assigned | rejected | duplicate | waiting_budget
assigned  -> in_progress | waiting_budget | rejected
in_progress -> resolved | waiting_budget
waiting_budget -> assigned | in_progress
reopened  -> assigned | in_progress
resolved  -> closed (reporter confirm / auto 72h) | reopened (reporter)
rejected  -> verified (appeal accepted)
```
- `rejected` requires `reason`. `waiting_budget` pauses the SLA clock. `resolved` requires a proof photo, either already uploaded or sent in the same request.

## Report object (staff view)

```json
{
  "id": 12, "code": "TNT-2611-0012", "tracking_code": "K7Q2-9XPA",
  "type": "facility", "category": "AC / pendingin", "title": "AC bocor", "description": "...",
  "status": "in_progress", "urgency": "high", "priority_score": 74.5, "channel": "qr",
  "is_anonymous": true, "reporter": null,
  "unit": {"id":1,"name":"Sarpras"}, "assignee": {"id":5,"name":"Teknisi Budi"},
  "location": {"building":{"id":1,"name":"Gedung Rektorat"},"floor":{"id":3,"name":"Lantai 2"},"room":{"id":9,"name":"2.04"},"asset":{"id":4,"code":"AC-R204-01","name":"AC Ruang 2.04"}},
  "sla": {"response_due_at":"...","resolve_due_at":"...","state":"warning","remaining_seconds":3600,"progress":0.82,"paused":false},
  "escalation_level": 1, "supporters_count": 3, "reopen_count": 0, "rating": null,
  "ai": {"source":"ai|rules","category":"...","urgency":"high","unit":"Sarpras","summary":"...","confidence":0.86,"safety_risk":true,"accepted":true},
  "attachments": [{"id":1,"kind":"report","url":"http://.../storage/..."}],
  "events": [{"id":1,"type":"status_changed","from_status":"assigned","to_status":"in_progress","message":"...","visibility":"public","actor":"Sarpras","created_at":"..."}],
  "service": null, "duplicate_of": null,
  "created_at": "...", "first_response_at": "...", "resolved_at": null, "confirmed_at": null
}
```
The public/reporter view (`/track/*`, `/public/reports`) never includes `reporter`, internal events, assignee names, or the description of `sensitive` reports.

## Endpoints

### Auth
- `POST /auth/register` `{name,email,password,nim?}` -> `{data:{token,user}}`
- `POST /auth/login` `{email,password}` -> `{data:{token,user}}`
- `POST /auth/logout` (auth)
- `GET /me` (auth) -> `{data:user}`. The user object is `{id,name,email,role,unit_id,unit_name,nim,badges:[...]}`
- `POST /demo/login-as` `{role}` or `{email}` (DEMO_MODE only) -> `{data:{token,user}}`

### Meta and public
- `GET /meta` -> `{data:{app,campus,demo_mode,ai_enabled,telegram_enabled,buildings:[{id,name,code,lat,lng,floors:[{id,name,level,rooms:[{id,name,code,assets:[{id,code,name,type}]}]}]}],units:[...],categories:{facility:[...],cleanliness:[...],admin_service:[...],sensitive:[...]},services:[...]}}`
- `GET /resolve/{code}` -> `{data:{kind:"asset"|"room", building, floor, room, asset?, open_reports:[{code,title,status}]}}`
- `GET /services` -> `{data:[{id,name,slug,description,sop:[...],required_documents:[...],estimate_working_days,unit}]}`
- `GET /public/reports?building_id=&page=` -> paginated public report cards (no sensitive reports)
- `GET /public/accountability` -> `{data:{units:[{unit,median_response_seconds,on_time_rate,avg_rating,open_count,oldest_open:{code,title,age_seconds,status},fastest:bool}],buildings:[{building,open_count,total_90d}],totals:{...}}}`
- `GET /public/map` -> `{data:[{building,lat,lng,open_count,total_90d}]}`

### Reports
- `POST /reports/triage` `{description? (required without photo), photo?(file), building_id?, room_id?, asset_id?, location_note?}` -> `{data:{source:"ai"|"rules",type,category,urgency,unit,unit_id,title,summary,safety_risk,confidence}}`
- `POST /reports/check-duplicates` `{description, category?, building_id?, room_id?, asset_id?}` -> `{data:[{id,code,title,status,supporters_count,score,created_at}]}`
- `POST /reports` multipart (optional auth): `type, category, title, description? (required without photos), location_note? (required for facility/cleanliness when the building has no rooms), urgency, building_id?, floor_id?, room_id?, asset_id?, service_id?, is_anonymous, channel, photos[]?, ai_payload?(json string), ai_accepted?, consent=1` -> `201 {data:{code,tracking_code,status,sla}}`
- `GET /me/reports` (auth) -> paginated reporter view
- `GET /track/{tracking_code}` -> reporter view (tracking code only; the sequential report code is never a key)
- `GET /public/reports/{id}` -> public detail (status history only, no thread, never sensitive)
- `POST /track/{tracking_code}/comment` `{message}`
- `POST /track/{tracking_code}/confirm` `{rating(1-5), comment?}` -> closes the report
- `POST /track/{tracking_code}/reopen` `{reason}` -> sets status to `reopened`
- `POST /track/{tracking_code}/rate` `{rating, comment?}`
- `POST /track/{tracking_code}/appeal` `{reason}` (when rejected)
- `POST /reports/{id}/me-too` (optional auth, rate-limited) -> `{data:{supporters_count, tracking_code}}`

### Admin / PIC (auth: pic, unit_head, admin, leadership)
- `GET /admin/reports?status=&unit_id=&type=&category=&building_id=&sla=ok|warning|breached&q=&sort=priority|created|sla&page=&per_page=`
- `GET /admin/reports/{id}`
- `PATCH /admin/reports/{id}/status` `{status, reason?, message?}`, or multipart with `proof` when moving to resolved
- `POST /admin/reports/{id}/assign` `{assignee_id?, unit_id?}`
- `POST /admin/reports/{id}/comments` `{message, visibility}`
- `POST /admin/reports/{id}/proof` multipart `{photo}`
- `POST /admin/reports/{id}/task-link` -> `{data:{token,url,expires_at,whatsapp_url}}`
- `POST /admin/reports/{id}/merge` `{parent_id}`
- `POST /admin/reports/bulk` `{ids:[], action:"verify"|"assign", assignee_id?}`
- `GET /admin/staff` -> staff list for assignment
- `GET /admin/templates`
- CRUD `GET|POST /admin/{assets|rooms|buildings|units|sla-policies|templates|services}`, `PUT|DELETE /admin/{resource}/{id}`
- `GET /admin/assets/qr-sheet?building_id=` -> `{data:[{code,label,sublabel,url}]}`
- `GET /admin/assets/{id}` -> asset plus its report history and root-cause recommendation
- `GET /notifications`, `POST /notifications/read`

### Task link (no login, rate-limited)
- `GET /task/{token}` -> `{data:{report:{code,title,description,location,urgency,status,photos,sla}, can_start, can_finish, expires_at}}`
- `POST /task/{token}/start`
- `POST /task/{token}/finish` multipart `{photo, note?}`. The token becomes used after this call.

### Analytics (leadership, admin, unit_head)
- `GET /analytics/summary?days=30` -> `{total,open,median_response_seconds,median_resolve_seconds,on_time_rate,avg_rating,reopen_rate,ai_accuracy,escalations_active}`
- `GET /analytics/trend?weeks=12` -> `[{week,created,resolved}]`
- `GET /analytics/categories` -> `[{category,count}]`
- `GET /analytics/hotspots` -> `[{building,open,total,lat,lng}]`
- `GET /analytics/units` -> `[{unit,total,open,on_time_rate,median_response_seconds,avg_rating}]`
- `GET /analytics/repeat-assets` -> `[{asset,room,building,count,first_at,last_at,avg_interval_days,recommendation}]`
- `GET /analytics/escalations` -> active escalated reports
- `GET /analytics/oldest` -> top 5 oldest open reports
- `GET /analytics/insights` -> latest insight
- `POST /analytics/insights/generate` -> new insight `{id,source,model,findings:[{title,detail,recommendation}],period,created_at}`
- `GET /analytics/export.csv?kind=reports|kpi` (text/csv)

### Satgas (role satgas)
- `GET /satgas/reports`, `GET /satgas/reports/{id}`, `PATCH /satgas/reports/{id}` `{status, message?}`

### Demo (DEMO_MODE only)
- `POST /demo/advance-time` `{hours}` shifts the SLA clocks of open reports back by N hours and runs escalation -> `{data:{escalated:n, reminders:n}}`
- `POST /demo/reset` -> re-runs the seeder (takes about 10 s)
- `POST /demo/spawn-report` -> creates a realistic incoming report

### Telegram
- `POST /telegram/webhook` (header `X-Telegram-Bot-Api-Secret-Token`)

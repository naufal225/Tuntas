<?php

namespace App\Http\Resources;

use App\Models\Report;
use App\Models\ReportEvent;
use App\Services\ReportStatusMachine;
use App\Services\SlaService;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;
use Illuminate\Support\Str;

/**
 * One resource, four audiences. Privacy is enforced here, never in the client:
 * - staff:    no reporter identity when anonymous, no sensitive text
 * - satgas:   sensitive text, still no identity when anonymous
 * - reporter: own report, public events only, no staff names
 * - public:   anonymised card, no description of people, no sensitive reports
 *
 * @mixin Report
 */
class ReportResource extends JsonResource
{
    public string $mode = 'staff';

    public bool $withDetail = true;

    public static function as(Report $report, string $mode, bool $detail = true): self
    {
        $resource = new self($report);
        $resource->mode = $mode;
        $resource->withDetail = $detail;

        return $resource;
    }

    public function toArray(Request $request): array
    {
        /** @var Report $r */
        $r = $this->resource;
        $staff = in_array($this->mode, ['staff', 'satgas'], true);
        $sla = app(SlaService::class)->snapshot($r);

        $data = [
            'id' => $r->id,
            'code' => $r->code,
            'type' => $r->type,
            'category' => $r->category,
            'title' => $r->title,
            'status' => $r->status,
            'status_label' => ReportStatusMachine::LABELS[$r->status] ?? $r->status,
            'urgency' => $r->urgency,
            'channel' => $r->channel,
            'is_anonymous' => $r->is_anonymous,
            'safety_risk' => $r->safety_risk,
            'supporters_count' => $r->supporters_count,
            'reopen_count' => $r->reopen_count,
            'escalation_level' => $r->escalation_level,
            'unit' => $r->unit ? ['id' => $r->unit->id, 'name' => $r->unit->name] : null,
            'location' => [
                'label' => $r->locationLabel(),
                'note' => $r->location_note,
                'building' => $r->building ? ['id' => $r->building->id, 'name' => $r->building->name, 'lat' => $r->building->lat, 'lng' => $r->building->lng] : null,
                'floor' => $r->floor ? ['id' => $r->floor->id, 'name' => $r->floor->name] : null,
                'room' => $r->room ? ['id' => $r->room->id, 'name' => $r->room->name, 'code' => $r->room->code] : null,
                'asset' => $r->asset ? ['id' => $r->asset->id, 'code' => $r->asset->code, 'name' => $r->asset->name, 'type' => $r->asset->type] : null,
            ],
            'sla' => $sla,
            'rating' => $r->rating,
            'auto_closed' => $r->auto_closed,
            'created_at' => $r->created_at?->toIso8601String(),
            'first_response_at' => $r->first_response_at?->toIso8601String(),
            'resolved_at' => $r->resolved_at?->toIso8601String(),
            'closed_at' => $r->closed_at?->toIso8601String(),
            'updated_at' => $r->updated_at?->toIso8601String(),
        ];

        if ($this->mode !== 'public') {
            $data['description'] = $r->isSensitive()
                ? ($this->mode === 'satgas' || $this->mode === 'reporter' ? $r->sensitive_description : null)
                : $r->description;
            $data['rejection_reason'] = $r->rejection_reason;
            $data['rating_comment'] = $r->rating_comment;
            $data['confirmed_at'] = $r->confirmed_at?->toIso8601String();
            $data['service'] = $r->service ? ['id' => $r->service->id, 'name' => $r->service->name, 'estimate_working_days' => $r->service->estimate_working_days] : null;
            $data['documents_checklist'] = $r->documents_checklist;
        } else {
            $data['description'] = $r->isSensitive() ? null : Str::limit((string) $r->description, 180);
        }

        if ($this->mode === 'reporter' || $this->mode === 'public') {
            $data['tracking_code'] = $this->mode === 'reporter' ? $r->tracking_code : null;
        }

        if ($staff) {
            $data['tracking_code'] = null;
            $data['priority_score'] = $r->priority_score;
            $data['reporter'] = (! $r->is_anonymous && $r->reporter)
                ? ['id' => $r->reporter->id, 'name' => $r->reporter->name, 'nim' => $r->reporter->nim]
                : null;
            $data['assignee'] = $r->assignee ? ['id' => $r->assignee->id, 'name' => $r->assignee->name, 'role' => $r->assignee->role] : null;
            $data['duplicate_of'] = $r->duplicateOf ? ['id' => $r->duplicateOf->id, 'code' => $r->duplicateOf->code, 'title' => $r->duplicateOf->title] : null;
            $data['ai'] = $r->ai_source && ! $r->isSensitive() ? [
                'source' => $r->ai_source,
                'category' => $r->ai_category,
                'urgency' => $r->ai_urgency,
                'unit' => $r->ai_unit,
                'summary' => $r->ai_summary,
                'confidence' => $r->ai_confidence,
                'safety_risk' => (bool) ($r->ai_raw['safety_risk'] ?? false),
                'accepted' => $r->ai_accepted,
            ] : null;
            $data['next_statuses'] = app(ReportStatusMachine::class)->nextStatuses($r);
        }

        if ($this->withDetail && $this->mode !== 'public') {
            $data['attachments'] = $r->attachments->reject(fn ($a) => $a->path === 'satgas/outcome-note')->map(fn ($a) => ['id' => $a->id, 'kind' => $a->kind, 'url' => $a->url()])->values();
            $events = $r->events;
            if (! $staff) {
                $events = $events->where('visibility', 'public');
            }
            $data['events'] = $events->map(fn (ReportEvent $e) => [
                'id' => $e->id,
                'type' => $e->type,
                'from_status' => $e->from_status,
                'to_status' => $e->to_status,
                'message' => $e->message,
                'visibility' => $e->visibility,
                'actor' => $e->actor_label,
                'actor_name' => $staff && $e->actor && $e->actor_id !== $r->reporter_id ? $e->actor->name : null,
                'meta' => $staff ? $e->meta : array_intersect_key((array) $e->meta, array_flip(['level', 'target'])),
                'created_at' => $e->created_at?->toIso8601String(),
            ])->values();
        } elseif ($this->mode === 'public') {
            $data['photo'] = $r->attachments->firstWhere('kind', 'report')?->url();
        } else {
            $data['photo'] = $r->attachments->firstWhere('kind', 'report')?->url();
        }

        return $data;
    }
}

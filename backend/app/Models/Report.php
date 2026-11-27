<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Unguarded;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Unguarded]
class Report extends Model
{
    public const TYPES = ['facility', 'cleanliness', 'admin_service', 'sensitive'];

    public const URGENCIES = ['low', 'medium', 'high', 'critical'];

    public const STATUSES = ['submitted', 'verified', 'assigned', 'in_progress', 'resolved', 'closed', 'waiting_budget', 'rejected', 'reopened', 'duplicate'];

    /** Statuses in which the report still needs work from the campus. */
    public const OPEN_STATUSES = ['submitted', 'verified', 'assigned', 'in_progress', 'waiting_budget', 'reopened'];

    /** Statuses that stop the SLA clock. */
    public const PAUSED_STATUSES = ['waiting_budget', 'rejected'];

    public const DONE_STATUSES = ['resolved', 'closed', 'duplicate'];

    protected function casts(): array
    {
        return [
            'is_anonymous' => 'boolean',
            'is_public' => 'boolean',
            'auto_closed' => 'boolean',
            'safety_risk' => 'boolean',
            'ai_accepted' => 'boolean',
            'ai_raw' => 'array',
            'documents_checklist' => 'array',
            'sensitive_description' => 'encrypted',
            'priority_score' => 'float',
            'ai_confidence' => 'float',
            'lat' => 'float',
            'lng' => 'float',
            'sla_response_due_at' => 'datetime',
            'sla_resolve_due_at' => 'datetime',
            'sla_paused_at' => 'datetime',
            'first_response_at' => 'datetime',
            'resolved_at' => 'datetime',
            'confirmed_at' => 'datetime',
            'closed_at' => 'datetime',
        ];
    }

    public function reporter(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reporter_id');
    }

    public function unit(): BelongsTo
    {
        return $this->belongsTo(Unit::class);
    }

    public function assignee(): BelongsTo
    {
        return $this->belongsTo(User::class, 'assigned_to');
    }

    public function building(): BelongsTo
    {
        return $this->belongsTo(Building::class);
    }

    public function floor(): BelongsTo
    {
        return $this->belongsTo(Floor::class);
    }

    public function room(): BelongsTo
    {
        return $this->belongsTo(Room::class);
    }

    public function asset(): BelongsTo
    {
        return $this->belongsTo(Asset::class);
    }

    public function service(): BelongsTo
    {
        return $this->belongsTo(AdminService::class, 'service_id');
    }

    public function duplicateOf(): BelongsTo
    {
        return $this->belongsTo(Report::class, 'duplicate_of_id');
    }

    public function duplicates(): HasMany
    {
        return $this->hasMany(Report::class, 'duplicate_of_id');
    }

    public function attachments(): HasMany
    {
        return $this->hasMany(ReportAttachment::class);
    }

    public function events(): HasMany
    {
        return $this->hasMany(ReportEvent::class)->orderBy('created_at')->orderBy('id');
    }

    public function supporters(): HasMany
    {
        return $this->hasMany(ReportSupporter::class);
    }

    public function taskTokens(): HasMany
    {
        return $this->hasMany(TaskToken::class);
    }

    public function isOpen(): bool
    {
        return in_array($this->status, self::OPEN_STATUSES, true);
    }

    public function isSensitive(): bool
    {
        return $this->type === 'sensitive';
    }

    /** Everything except the sensitive channel, which only Satgas may see. */
    public function scopeNonSensitive(Builder $query): Builder
    {
        return $query->where('type', '!=', 'sensitive');
    }

    public function scopeOpen(Builder $query): Builder
    {
        return $query->whereIn('status', self::OPEN_STATUSES);
    }

    public function locationLabel(): string
    {
        $parts = array_filter([
            $this->building?->name,
            $this->room ? 'Ruang '.$this->room->name : null,
            $this->location_note,
            $this->asset?->name,
        ]);

        if (! $parts && $this->service_id && $this->service) {
            return 'Layanan: '.$this->service->name;
        }

        return $parts ? implode(' · ', $parts) : 'Lokasi tidak disebutkan';
    }
}

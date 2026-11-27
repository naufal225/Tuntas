<?php

namespace App\Services;

use App\Models\Report;
use App\Models\ReportEvent;
use App\Models\User;

/** Writes timeline events. Every visible change to a report goes through here. */
class ReportTimeline
{
    /**
     * @param  array<string, mixed>  $meta
     */
    public function record(
        Report $report,
        string $type,
        ?string $message = null,
        ?User $actor = null,
        string $visibility = 'public',
        ?string $from = null,
        ?string $to = null,
        array $meta = [],
        ?string $actorLabel = null,
    ): ReportEvent {
        return $report->events()->create([
            'type' => $type,
            'from_status' => $from,
            'to_status' => $to,
            'actor_id' => $actor?->id,
            'actor_label' => $actorLabel ?? $this->labelFor($actor, $report),
            'message' => $message,
            'visibility' => $visibility,
            'meta' => $meta ?: null,
            'created_at' => now(),
        ]);
    }

    /** Public label: staff show as their unit, never by name; reporters as "Pelapor". */
    public function labelFor(?User $actor, Report $report): string
    {
        if ($actor === null) {
            return 'Sistem';
        }
        if ($actor->id === $report->reporter_id) {
            return 'Pelapor';
        }
        if ($actor->unit) {
            return $actor->unit->name;
        }

        return match ($actor->role) {
            'leadership' => 'Pimpinan',
            'admin' => 'Admin kampus',
            'satgas' => 'Satgas PPKPT',
            default => 'Petugas',
        };
    }
}

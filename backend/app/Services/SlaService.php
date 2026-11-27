<?php

namespace App\Services;

use App\Models\Report;
use App\Models\SlaPolicy;
use Carbon\CarbonInterface;
use Illuminate\Support\Carbon;

/**
 * Owns every SLA calculation: deadlines, pausing and the state shown to users.
 *
 * The active deadline is the response deadline until a staff member first
 * responds, then the resolve deadline. Pauses push both deadlines forward.
 */
class SlaService
{
    /** @var array<string, array{response_hours:int, resolve_hours:int}> */
    private array $cache = [];

    /** @return array{response_hours:int, resolve_hours:int} */
    public function policyFor(Report $report): array
    {
        if ($report->type === 'admin_service' && $report->service) {
            $days = max(1, (int) $report->service->estimate_working_days);

            return ['response_hours' => 8, 'resolve_hours' => $days * 24];
        }

        $key = $report->type.':'.$report->urgency;
        if (! isset($this->cache[$key])) {
            $policy = SlaPolicy::where('urgency', $report->urgency)
                ->where(fn ($q) => $q->where('type', $report->type)->orWhereNull('type'))
                ->orderByRaw('type is null')
                ->first();

            $defaults = [
                'critical' => [1, 8],
                'high' => [4, 24],
                'medium' => [8, 72],
                'low' => [24, 168],
            ][$report->urgency] ?? [8, 72];

            $this->cache[$key] = [
                'response_hours' => $policy?->response_hours ?? $defaults[0],
                'resolve_hours' => $policy?->resolve_hours ?? $defaults[1],
            ];
        }

        return $this->cache[$key];
    }

    public function initialize(Report $report, ?CarbonInterface $from = null): void
    {
        $from = Carbon::instance($from ?? now());
        $policy = $this->policyFor($report);
        $report->sla_response_due_at = $from->copy()->addHours($policy['response_hours']);
        $report->sla_resolve_due_at = $from->copy()->addHours($policy['resolve_hours']);
    }

    public function pause(Report $report, ?CarbonInterface $at = null): void
    {
        if ($report->sla_paused_at === null) {
            $report->sla_paused_at = $at ?? now();
        }
    }

    public function resume(Report $report, ?CarbonInterface $at = null): void
    {
        if ($report->sla_paused_at === null) {
            return;
        }
        $at = $at ?? now();
        $seconds = max(0, (int) $report->sla_paused_at->diffInSeconds($at));
        $report->sla_paused_total_seconds += $seconds;
        $report->sla_response_due_at = $report->sla_response_due_at?->copy()->addSeconds($seconds);
        $report->sla_resolve_due_at = $report->sla_resolve_due_at?->copy()->addSeconds($seconds);
        $report->sla_paused_at = null;
    }

    public function activeDeadline(Report $report): ?Carbon
    {
        return $report->first_response_at === null
            ? $report->sla_response_due_at
            : $report->sla_resolve_due_at;
    }

    /** Fraction of the active SLA window already used (can exceed 1). */
    public function progress(Report $report, ?CarbonInterface $now = null): float
    {
        $deadline = $this->activeDeadline($report);
        if ($deadline === null || $report->created_at === null) {
            return 0.0;
        }
        $now = $report->sla_paused_at ?? $now ?? now();
        $paused = $report->sla_paused_total_seconds;
        $window = $report->created_at->diffInSeconds($deadline, false) - $paused;
        $elapsed = $report->created_at->diffInSeconds($now, false) - $paused;

        return $window <= 0 ? 1.0 : max(0.0, $elapsed / $window);
    }

    /**
     * @return array{response_due_at:?string, resolve_due_at:?string, target:string, state:string, remaining_seconds:?int, progress:float, paused:bool}
     */
    public function snapshot(Report $report): array
    {
        $deadline = $this->activeDeadline($report);
        $paused = $report->sla_paused_at !== null || in_array($report->status, Report::PAUSED_STATUSES, true);
        $done = in_array($report->status, Report::DONE_STATUSES, true);
        $progress = round($this->progress($report), 3);

        $state = match (true) {
            $done => 'done',
            $paused => 'paused',
            $progress >= 1 => 'breached',
            $progress >= 0.75 => 'warning',
            default => 'ok',
        };

        $reference = $report->sla_paused_at ?? now();

        return [
            'response_due_at' => $report->sla_response_due_at?->toIso8601String(),
            'resolve_due_at' => $report->sla_resolve_due_at?->toIso8601String(),
            'target' => $report->first_response_at === null ? 'response' : 'resolve',
            'state' => $state,
            'remaining_seconds' => $deadline ? (int) $reference->diffInSeconds($deadline, false) : null,
            'progress' => $progress,
            'paused' => $paused,
        ];
    }

    /** Whether the report met its resolve SLA (used by analytics). */
    public function metResolveSla(Report $report): ?bool
    {
        if ($report->resolved_at === null || $report->sla_resolve_due_at === null) {
            return null;
        }

        return $report->resolved_at->lessThanOrEqualTo($report->sla_resolve_due_at);
    }
}

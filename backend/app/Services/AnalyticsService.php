<?php

namespace App\Services;

use App\Models\Asset;
use App\Models\Building;
use App\Models\Report;
use App\Models\Unit;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Every number on the dashboards and the public board. Sensitive reports are
 * excluded from every query here by design.
 */
class AnalyticsService
{
    public function __construct(private SlaService $sla) {}

    private function base(): Builder
    {
        return Report::query()->nonSensitive()->whereNull('duplicate_of_id');
    }

    /**
     * Median of (end - start) in seconds, grouped by an optional column.
     * Uses percentile_cont on PostgreSQL; computes in PHP elsewhere.
     *
     * @return array<string|int, float|null>
     */
    public function medians(Builder $query, string $start, string $end, ?string $groupBy = null): array
    {
        $query = (clone $query)->whereNotNull($end)->whereNotNull($start);

        if (DB::getDriverName() === 'pgsql') {
            $select = "percentile_cont(0.5) within group (order by extract(epoch from ($end - $start))) as median";
            if ($groupBy) {
                return $query->toBase()->selectRaw("$groupBy as grp, $select")->groupBy($groupBy)->pluck('median', 'grp')
                    ->map(fn ($v) => $v === null ? null : (float) $v)->all();
            }

            $value = $query->toBase()->selectRaw($select)->value('median');

            return ['all' => $value === null ? null : (float) $value];
        }

        $rows = $query->get([$start, $end, ...($groupBy ? [$groupBy] : [])]);
        $grouped = $groupBy ? $rows->groupBy($groupBy) : collect(['all' => $rows]);

        return $grouped->map(function (Collection $items) use ($start, $end) {
            $values = $items->map(fn ($r) => Carbon::parse($r->$start)->diffInSeconds(Carbon::parse($r->$end)))->sort()->values();
            if ($values->isEmpty()) {
                return null;
            }
            $mid = intdiv($values->count(), 2);

            return $values->count() % 2 ? (float) $values[$mid] : ($values[$mid - 1] + $values[$mid]) / 2;
        })->all();
    }

    /** @return array<string, mixed> */
    public function summary(int $days = 30): array
    {
        $current = $this->periodStats(now()->subDays($days), now());
        $previous = $this->periodStats(now()->subDays($days * 2), now()->subDays($days));

        return $current + [
            'open' => $this->base()->open()->count(),
            'escalations_active' => $this->base()->open()->where('escalation_level', '>=', 2)->count(),
            'waiting_budget' => $this->base()->where('status', 'waiting_budget')->count(),
            'previous' => $previous,
            'days' => $days,
        ];
    }

    /** @return array<string, mixed> */
    private function periodStats(Carbon $from, Carbon $to): array
    {
        $period = $this->base()->whereBetween('created_at', [$from, $to]);
        $resolved = (clone $period)->whereNotNull('resolved_at');
        $resolvedCount = (clone $resolved)->count();
        $onTime = (clone $resolved)->whereColumn('resolved_at', '<=', 'sla_resolve_due_at')->count();
        $rated = (clone $period)->whereNotNull('rating')->where('auto_closed', false);
        $aiJudged = (clone $period)->whereNotNull('ai_accepted');

        return [
            'total' => (clone $period)->count(),
            'median_response_seconds' => $this->medians($period, 'created_at', 'first_response_at')['all'] ?? null,
            'median_resolve_seconds' => $this->medians($period, 'created_at', 'resolved_at')['all'] ?? null,
            'on_time_rate' => $resolvedCount ? round($onTime / $resolvedCount, 3) : null,
            'avg_rating' => ($avg = (clone $rated)->avg('rating')) ? round((float) $avg, 2) : null,
            'rating_count' => (clone $rated)->count(),
            'reopen_rate' => $resolvedCount ? round((clone $period)->where('reopen_count', '>', 0)->count() / $resolvedCount, 3) : null,
            'ai_accuracy' => ($judged = (clone $aiJudged)->count()) ? round((clone $aiJudged)->where('ai_accepted', true)->count() / $judged, 3) : null,
            'auto_closed' => (clone $period)->where('auto_closed', true)->count(),
        ];
    }

    /** @return list<array{week:string, created:int, resolved:int}> */
    public function trend(int $weeks = 12): array
    {
        $start = now()->startOfWeek()->subWeeks($weeks - 1);
        $buckets = [];
        for ($i = 0; $i < $weeks; $i++) {
            $buckets[$start->copy()->addWeeks($i)->format('Y-m-d')] = ['created' => 0, 'resolved' => 0];
        }
        $this->base()->where(fn ($q) => $q->where('created_at', '>=', $start)->orWhere('resolved_at', '>=', $start))
            ->get(['created_at', 'resolved_at'])
            ->each(function ($r) use (&$buckets) {
                $c = $r->created_at->copy()->startOfWeek()->format('Y-m-d');
                if (isset($buckets[$c])) {
                    $buckets[$c]['created']++;
                }
                if ($r->resolved_at) {
                    $w = $r->resolved_at->copy()->startOfWeek()->format('Y-m-d');
                    if (isset($buckets[$w])) {
                        $buckets[$w]['resolved']++;
                    }
                }
            });

        return collect($buckets)->map(fn ($v, $k) => ['week' => $k] + $v)->values()->all();
    }

    /** @return list<array{category:string, type:string, count:int}> */
    public function categories(int $days = 90): array
    {
        return $this->base()->where('created_at', '>=', now()->subDays($days))
            ->toBase()->selectRaw('category, type, count(*) as count')->groupBy('category', 'type')
            ->orderByDesc('count')->limit(10)->get()
            ->map(fn ($r) => ['category' => $r->category, 'type' => $r->type, 'count' => (int) $r->count])->all();
    }

    /** @return list<array<string, mixed>> */
    public function hotspots(): array
    {
        $open = $this->base()->open()->toBase()->selectRaw('building_id, count(*) as c')->groupBy('building_id')->pluck('c', 'building_id');
        $total = $this->base()->where('created_at', '>=', now()->subDays(90))->toBase()->selectRaw('building_id, count(*) as c')->groupBy('building_id')->pluck('c', 'building_id');
        $breached = $this->base()->open()->where('escalation_level', '>=', 2)->toBase()->selectRaw('building_id, count(*) as c')->groupBy('building_id')->pluck('c', 'building_id');

        return Building::orderBy('name')->get()->map(fn (Building $b) => [
            'building' => ['id' => $b->id, 'name' => $b->name, 'code' => $b->code],
            'lat' => $b->lat,
            'lng' => $b->lng,
            'open' => (int) ($open[$b->id] ?? 0),
            'total_90d' => (int) ($total[$b->id] ?? 0),
            'escalated' => (int) ($breached[$b->id] ?? 0),
        ])->sortByDesc('open')->values()->all();
    }

    /** @return list<array<string, mixed>> */
    public function units(int $days = 90): array
    {
        $period = $this->base()->where('created_at', '>=', now()->subDays($days));
        $medianResponse = $this->medians($period, 'created_at', 'first_response_at', 'unit_id');
        $medianResolve = $this->medians($period, 'created_at', 'resolved_at', 'unit_id');

        return Unit::where('name', '!=', 'Satgas PPKPT')->orderBy('name')->get()->map(function (Unit $unit) use ($period, $medianResponse, $medianResolve) {
            $q = (clone $period)->where('unit_id', $unit->id);
            $resolved = (clone $q)->whereNotNull('resolved_at')->count();
            $onTime = (clone $q)->whereNotNull('resolved_at')->whereColumn('resolved_at', '<=', 'sla_resolve_due_at')->count();
            $rating = (clone $q)->whereNotNull('rating')->where('auto_closed', false)->avg('rating');

            return [
                'unit' => ['id' => $unit->id, 'name' => $unit->name],
                'total' => (clone $q)->count(),
                'open' => $this->base()->open()->where('unit_id', $unit->id)->count(),
                'resolved' => $resolved,
                'on_time_rate' => $resolved ? round($onTime / $resolved, 3) : null,
                'median_response_seconds' => $medianResponse[$unit->id] ?? null,
                'median_resolve_seconds' => $medianResolve[$unit->id] ?? null,
                'avg_rating' => $rating ? round((float) $rating, 2) : null,
                'breaching_now' => $this->base()->open()->where('unit_id', $unit->id)->where('escalation_level', '>=', 2)->count(),
            ];
        })->values()->all();
    }

    /**
     * Root-cause signal: assets with 3+ reports in 60 days should be replaced, not repaired again.
     *
     * @return list<array<string, mixed>>
     */
    public function repeatAssets(int $days = 60, int $min = 3): array
    {
        $counts = $this->base()->whereNotNull('asset_id')->where('created_at', '>=', now()->subDays($days))
            ->toBase()->selectRaw('asset_id, count(*) as c, min(created_at) as first_at, max(created_at) as last_at')
            ->groupBy('asset_id')->havingRaw('count(*) >= ?', [$min])->orderByDesc('c')->get();

        $assets = Asset::with('room.building')->whereIn('id', $counts->pluck('asset_id'))->get()->keyBy('id');

        return $counts->map(function ($row) use ($assets) {
            $asset = $assets[$row->asset_id] ?? null;

            return $asset ? $this->repeatRow($asset, (int) $row->c, Carbon::parse($row->first_at), Carbon::parse($row->last_at)) : null;
        })->filter()->values()->all();
    }

    /** @return array<string, mixed> */
    public function repeatRow(Asset $asset, int $count, Carbon $first, Carbon $last): array
    {
        $interval = $count > 1 ? round($first->diffInDays($last) / ($count - 1), 1) : null;
        $age = $asset->installed_at ? round($asset->installed_at->diffInYears(now()), 1) : null;

        return [
            'asset' => ['id' => $asset->id, 'code' => $asset->code, 'name' => $asset->name, 'type' => $asset->type, 'age_years' => $age],
            'room' => $asset->room ? ['id' => $asset->room->id, 'name' => $asset->room->name] : null,
            'building' => $asset->room?->building ? ['id' => $asset->room->building->id, 'name' => $asset->room->building->name] : null,
            'count' => $count,
            'first_at' => $first->toIso8601String(),
            'last_at' => $last->toIso8601String(),
            'avg_interval_days' => $interval,
            'recommendation' => "Rusak {$count}× dalam 60 hari".($interval ? ", rata-rata tiap {$interval} hari" : '').'. Pertimbangkan penggantian, bukan perbaikan ke-'.($count + 1).'.',
        ];
    }

    /** @return Collection<int, Report> */
    public function escalations(): Collection
    {
        return $this->base()->open()->where('escalation_level', '>=', 2)
            ->with(['unit', 'building', 'room', 'asset', 'assignee'])
            ->orderByDesc('escalation_level')->orderBy('sla_resolve_due_at')->limit(12)->get();
    }

    /** @return Collection<int, Report> */
    public function oldest(int $limit = 5): Collection
    {
        return $this->base()->open()->with(['unit', 'building', 'room', 'asset'])->orderBy('created_at')->limit($limit)->get();
    }

    /** Public board: per unit, no staff names, no sensitive reports. */
    public function accountability(): array
    {
        $units = collect($this->units(90));
        $fastest = $units->filter(fn ($u) => $u['median_response_seconds'] !== null && $u['total'] >= 5)->sortBy('median_response_seconds')->first();
        $mostReliable = $units->filter(fn ($u) => $u['on_time_rate'] !== null && $u['resolved'] >= 5)->sortByDesc('on_time_rate')->first();

        $rows = $units->map(function ($u) use ($fastest, $mostReliable) {
            $oldest = $this->base()->open()->where('unit_id', $u['unit']['id'])->where('is_public', true)->with('building')->orderBy('created_at')->first();

            return $u + [
                'oldest_open' => $oldest ? [
                    'code' => $oldest->code,
                    'title' => $oldest->title,
                    'status' => $oldest->status,
                    'building' => $oldest->building?->name,
                    'age_seconds' => (int) $oldest->created_at->diffInSeconds(now()),
                ] : null,
                'badges' => array_values(array_filter([
                    $fastest && $fastest['unit']['id'] === $u['unit']['id'] ? 'Respons tercepat' : null,
                    $mostReliable && $mostReliable['unit']['id'] === $u['unit']['id'] ? 'Paling tepat waktu' : null,
                ])),
            ];
        })->values();

        $summary = $this->summary(30);

        return [
            'units' => $rows,
            'buildings' => collect($this->hotspots())->map(fn ($b) => ['building' => $b['building'], 'open' => $b['open'], 'total_90d' => $b['total_90d']])->values(),
            'totals' => [
                'total_30d' => $summary['total'],
                'open' => $summary['open'],
                'on_time_rate' => $summary['on_time_rate'],
                'median_response_seconds' => $summary['median_response_seconds'],
                'avg_rating' => $summary['avg_rating'],
                'closed_by_reporter_30d' => $this->base()->where('status', 'closed')->where('auto_closed', false)->where('closed_at', '>=', now()->subDays(30))->count(),
            ],
            'generated_at' => now()->toIso8601String(),
        ];
    }

    /** Aggregates fed to the weekly AI insight. No personal data. */
    public function insightInput(): array
    {
        $summary = $this->summary(7);

        return [
            'periode' => now()->subDays(7)->toDateString().' s.d. '.now()->toDateString(),
            'ringkasan_7_hari' => $summary,
            'tren_mingguan' => array_slice($this->trend(6), -6),
            'kategori_teratas_30_hari' => array_slice($this->categories(30), 0, 6),
            'gedung' => array_slice($this->hotspots(), 0, 6),
            'unit' => $this->units(30),
            'aset_berulang' => array_slice($this->repeatAssets(), 0, 5),
            'laporan_terbuka_tertua' => $this->oldest()->map(fn (Report $r) => [
                'kode' => $r->code, 'judul' => $r->title, 'unit' => $r->unit?->name, 'status' => $r->status,
                'umur_hari' => round($r->created_at->diffInHours(now()) / 24, 1),
            ])->all(),
        ];
    }
}

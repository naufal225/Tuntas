<?php

namespace App\Services;

use App\Models\Report;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Finds open reports that look like the one being written.
 * Driver "pgsql" scores text with pg_trgm similarity(); "generic" uses a PHP
 * token overlap so the feature still works on SQLite or without the extension.
 * Location and category matches add to the score in both drivers.
 */
class DuplicateDetector
{
    /**
     * @param  array{description:string, category?:?string, building_id?:?int, room_id?:?int, asset_id?:?int, exclude_id?:?int}  $input
     * @return Collection<int, array{report:Report, score:float, text_score:float}>
     */
    public function find(array $input, int $limit = 3): Collection
    {
        $query = Report::query()
            ->nonSensitive()
            ->whereIn('status', Report::OPEN_STATUSES)
            ->whereNull('duplicate_of_id')
            ->where('created_at', '>=', now()->subDays(config('tuntas.duplicates.window_days')))
            ->when($input['exclude_id'] ?? null, fn ($q, $id) => $q->where('id', '!=', $id))
            ->when($input['building_id'] ?? null, fn ($q, $id) => $q->where('building_id', $id));

        $text = Str::lower(trim($input['description']));
        $usePg = $this->driver() === 'pgsql';

        if ($usePg) {
            $query->select('reports.*')
                ->selectRaw("similarity(lower(title || ' ' || coalesce(description, '')), ?) as text_score", [$text])
                ->orderByDesc('text_score');
        } else {
            $query->latest();
        }

        $candidates = $query->with('room', 'asset')->limit(60)->get();

        return $candidates
            ->map(function (Report $report) use ($input, $text, $usePg) {
                $textScore = $usePg
                    ? (float) $report->getAttribute('text_score')
                    : $this->tokenSimilarity($text, Str::lower($report->title.' '.$report->description));
                $score = $textScore * 0.6;
                if (! empty($input['asset_id']) && $report->asset_id === (int) $input['asset_id']) {
                    $score += 0.3;
                } elseif (! empty($input['room_id']) && $report->room_id === (int) $input['room_id']) {
                    $score += 0.2;
                } elseif (! empty($input['building_id']) && $report->building_id === (int) $input['building_id']) {
                    $score += 0.05;
                }
                if (! empty($input['category']) && $report->category === $input['category']) {
                    $score += 0.15;
                }

                return ['report' => $report, 'score' => round(min(1, $score), 3), 'text_score' => round($textScore, 3)];
            })
            ->filter(fn ($row) => $row['score'] >= config('tuntas.duplicates.threshold'))
            ->sortByDesc('score')
            ->take($limit)
            ->values();
    }

    public function driver(): string
    {
        $configured = config('tuntas.duplicates.driver');
        if ($configured !== 'auto') {
            return $configured;
        }

        return DB::getDriverName() === 'pgsql' ? 'pgsql' : 'generic';
    }

    private function tokenSimilarity(string $a, string $b): float
    {
        $tokens = fn (string $s) => collect(preg_split('/[^a-z0-9]+/u', $s))
            ->filter(fn ($t) => mb_strlen($t) > 2)
            ->unique();
        $ta = $tokens($a);
        $tb = $tokens($b);
        if ($ta->isEmpty() || $tb->isEmpty()) {
            return 0.0;
        }

        return $ta->intersect($tb)->count() / $ta->merge($tb)->unique()->count();
    }
}

<?php

namespace App\Services;

use App\Models\Report;

/**
 * Inbox ordering: urgency + crowd signal + age + impact.
 * Kept deliberately explainable so a PIC can see why something is on top.
 */
class PriorityScorer
{
    private const URGENCY = ['low' => 10, 'medium' => 25, 'high' => 45, 'critical' => 70];

    private const HIGH_IMPACT_CATEGORIES = [
        'Listrik & lampu', 'Bangunan (atap, dinding, lantai)', 'Lift & aksesibilitas',
        'Keamanan (CCTV, kunci, pagar)', 'Toilet & air', 'Genangan & drainase',
    ];

    public function score(Report $report): float
    {
        $score = self::URGENCY[$report->urgency] ?? 25;
        $score += 8 * log(1 + max(0, $report->supporters_count));
        $ageHours = $report->created_at ? $report->created_at->diffInHours(now()) : 0;
        $score += min(15, $ageHours / 24 * 2);
        if (in_array($report->category, self::HIGH_IMPACT_CATEGORIES, true)) {
            $score += 5;
        }
        if ($report->safety_risk) {
            $score += 10;
        }
        if ($report->room?->is_public_area) {
            $score += 4;
        }
        $score += 5 * $report->escalation_level;
        $score += 3 * min(3, $report->reopen_count);

        return round($score, 2);
    }

    public function refresh(Report $report): void
    {
        $report->priority_score = $this->score($report);
    }
}

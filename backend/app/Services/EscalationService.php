<?php

namespace App\Services;

use App\Models\Report;

/**
 * Runs every minute from the scheduler (and on demand from the demo panel).
 * 75% of the window: reminder to PIC. 100%: breach, unit head. 150%: leadership.
 */
class EscalationService
{
    private const LEVEL_TEXT = [
        1 => ['Pengingat: 75% waktu SLA terpakai', 'Pengingat otomatis dikirim ke penanggung jawab unit.'],
        2 => ['SLA terlewati, dieskalasi ke kepala unit', 'Tenggat terlewati. Laporan naik ke kepala unit.'],
        3 => ['Eskalasi ke pimpinan', 'Laporan melewati 150% tenggat dan kini dipantau pimpinan.'],
    ];

    public function __construct(
        private SlaService $sla,
        private ReportTimeline $timeline,
        private Notifier $notifier,
        private PriorityScorer $priority,
        private ReportStatusMachine $machine,
    ) {}

    /** @return array{reminders:int, escalated:int, auto_closed:int} */
    public function run(): array
    {
        $result = ['reminders' => 0, 'escalated' => 0, 'auto_closed' => 0];
        $thresholds = config('tuntas.escalation');

        Report::query()
            ->with(['unit.head', 'reporter', 'room', 'assignee'])
            ->whereIn('status', array_diff(Report::OPEN_STATUSES, Report::PAUSED_STATUSES))
            ->whereNull('sla_paused_at')
            ->chunkById(200, function ($reports) use (&$result, $thresholds) {
                foreach ($reports as $report) {
                    $progress = $this->sla->progress($report);
                    $target = 0;
                    foreach ($thresholds as $level => $threshold) {
                        if ($progress >= $threshold) {
                            $target = $level;
                        }
                    }
                    if ($target > $report->escalation_level) {
                        for ($level = $report->escalation_level + 1; $level <= $target; $level++) {
                            $this->escalate($report, $level);
                            $level === 1 ? $result['reminders']++ : $result['escalated']++;
                        }
                        $report->escalation_level = $target;
                    }
                    $this->priority->refresh($report);
                    $report->saveQuietly();
                }
            });

        $cutoff = now()->subHours(config('tuntas.auto_close_hours'));
        Report::where('status', 'resolved')->where('resolved_at', '<=', $cutoff)->get()
            ->each(function (Report $report) use (&$result) {
                $this->machine->transition($report, 'closed', null, auto: true);
                $result['auto_closed']++;
            });

        return $result;
    }

    private function escalate(Report $report, int $level): void
    {
        [$title, $message] = self::LEVEL_TEXT[$level];
        $target = $report->first_response_at === null ? 'respons' : 'penyelesaian';

        $this->timeline->record(
            $report,
            $level === 1 ? 'reminder' : 'escalated',
            $message.' (tenggat '.$target.')',
            null,
            $level === 1 ? 'internal' : 'public',
            meta: ['level' => $level, 'target' => $target],
        );

        $recipients = match ($level) {
            1 => $this->notifier->unitPics($report)->push($report->assignee),
            2 => $this->notifier->unitHeads($report)->merge($this->notifier->unitPics($report)),
            default => $this->notifier->leadership()->merge($this->notifier->unitHeads($report)),
        };
        $this->notifier->notify($recipients->filter(), $report, 'escalation', $title, $report->code.' · '.$report->title);
    }
}

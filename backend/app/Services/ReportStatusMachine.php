<?php

namespace App\Services;

use App\Models\Report;
use App\Models\User;
use Illuminate\Validation\ValidationException;

/**
 * The single place that decides which status changes are allowed and what
 * each one does to SLA clocks, timestamps and the timeline.
 */
class ReportStatusMachine
{
    /** @var array<string, list<string>> */
    public const TRANSITIONS = [
        'submitted' => ['verified', 'assigned', 'rejected', 'duplicate', 'in_progress'],
        'verified' => ['assigned', 'in_progress', 'rejected', 'duplicate', 'waiting_budget'],
        'assigned' => ['in_progress', 'waiting_budget', 'rejected', 'resolved', 'duplicate'],
        'in_progress' => ['resolved', 'waiting_budget', 'assigned'],
        'waiting_budget' => ['assigned', 'in_progress'],
        'reopened' => ['assigned', 'in_progress', 'waiting_budget'],
        'resolved' => ['closed', 'reopened'],
        'rejected' => ['verified'],
        'closed' => [],
        'duplicate' => [],
    ];

    public const LABELS = [
        'submitted' => 'Diterima',
        'verified' => 'Terverifikasi',
        'assigned' => 'Ditugaskan',
        'in_progress' => 'Sedang dikerjakan',
        'resolved' => 'Selesai, menunggu konfirmasimu',
        'closed' => 'Tuntas',
        'waiting_budget' => 'Menunggu anggaran',
        'rejected' => 'Ditolak',
        'reopened' => 'Dibuka kembali',
        'duplicate' => 'Digabung dengan laporan lain',
    ];

    private const DEFAULT_MESSAGES = [
        'verified' => 'Laporan sudah dicek dan valid.',
        'assigned' => 'Laporan sudah punya penanggung jawab.',
        'in_progress' => 'Petugas sedang menangani masalah ini.',
        'resolved' => 'Petugas menandai selesai dengan foto bukti. Mohon cek dan konfirmasi.',
        'waiting_budget' => 'Pihak kampus sedang mengajukan dana perbaikan. Tenggat dijeda sementara.',
        'closed' => 'Pelapor mengonfirmasi masalah sudah beres.',
    ];

    public function __construct(
        private SlaService $sla,
        private ReportTimeline $timeline,
        private PriorityScorer $priority,
        private Notifier $notifier,
    ) {}

    public function canTransition(string $from, string $to): bool
    {
        return in_array($to, self::TRANSITIONS[$from] ?? [], true);
    }

    /** @return list<string> */
    public function nextStatuses(Report $report): array
    {
        return self::TRANSITIONS[$report->status] ?? [];
    }

    /**
     * @param  array<string, mixed>  $meta
     */
    public function transition(
        Report $report,
        string $to,
        ?User $actor = null,
        ?string $reason = null,
        ?string $message = null,
        array $meta = [],
        bool $auto = false,
        ?string $actorLabel = null,
    ): Report {
        $from = $report->status;
        if (! $this->canTransition($from, $to)) {
            throw ValidationException::withMessages([
                'status' => 'Status tidak bisa diubah dari "'.(self::LABELS[$from] ?? $from).'" ke "'.(self::LABELS[$to] ?? $to).'".',
            ]);
        }
        if ($to === 'rejected' && blank($reason)) {
            throw ValidationException::withMessages(['reason' => 'Penolakan wajib disertai alasan yang bisa dibaca pelapor.']);
        }
        if ($to === 'resolved' && ! $report->attachments()->where('kind', 'resolution_proof')->exists()) {
            throw ValidationException::withMessages(['proof' => 'Unggah foto bukti selesai sebelum menandai laporan selesai.']);
        }

        $now = now();
        $wasPaused = in_array($from, Report::PAUSED_STATUSES, true);
        $willPause = in_array($to, Report::PAUSED_STATUSES, true);
        if ($wasPaused && ! $willPause) {
            $this->sla->resume($report, $now);
        }
        if ($willPause) {
            $this->sla->pause($report, $now);
        }

        $staffActing = $actor && $actor->id !== $report->reporter_id && $actor->role !== 'student';
        if ($report->first_response_at === null && ($staffActing || $auto) && in_array($to, ['verified', 'assigned', 'in_progress', 'rejected', 'waiting_budget', 'duplicate', 'resolved'], true)) {
            $report->first_response_at = $now;
            $report->escalation_level = 0;
        }

        switch ($to) {
            case 'rejected':
                $report->rejection_reason = $reason;
                break;
            case 'resolved':
                $report->resolved_at = $now;
                break;
            case 'closed':
                $report->closed_at = $now;
                $report->auto_closed = $auto;
                if (! $auto) {
                    $report->confirmed_at = $now;
                }
                break;
            case 'reopened':
                $report->reopen_count++;
                $report->resolved_at = null;
                $report->escalation_level = 0;
                $policy = $this->sla->policyFor($report);
                $report->sla_resolve_due_at = $now->copy()->addHours(max(4, (int) ceil($policy['resolve_hours'] / 2)));
                break;
            case 'verified':
                if ($from === 'rejected') {
                    $report->rejection_reason = null;
                }
                break;
        }

        $report->status = $to;
        $this->priority->refresh($report);
        $report->save();

        $text = $message ?: ($to === 'rejected' ? $reason : (self::DEFAULT_MESSAGES[$to] ?? null));
        if ($auto && $to === 'closed') {
            $text = 'Ditutup otomatis setelah 72 jam tanpa tanggapan pelapor. Tidak dihitung sebagai kepuasan.';
        }

        $this->timeline->record(
            $report,
            $auto && $to === 'closed' ? 'auto_closed' : ($to === 'reopened' ? 'reopened' : 'status_changed'),
            $text,
            $actor,
            'public',
            $from,
            $to,
            array_filter(['reason' => $reason] + $meta),
            $actorLabel,
        );

        if ($actorLabel !== 'Pelapor' && ! ($actor && $actor->id === $report->reporter_id)) {
            $this->notifier->reporter($report, 'Status laporan: '.(self::LABELS[$to] ?? $to), $text);
        }

        return $report;
    }
}

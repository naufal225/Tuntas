<?php

namespace App\Http\Controllers;

use App\Models\TaskToken;
use App\Services\ImageStore;
use App\Services\ReportStatusMachine;
use App\Services\ReportTimeline;
use App\Services\SlaService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Technician page without login: the token is the credential. */
class TaskController extends Controller
{
    private function load(string $token): TaskToken
    {
        $task = TaskToken::with(['report.building', 'report.room', 'report.asset', 'report.attachments', 'report.unit', 'report.floor'])->where('token', $token)->first();
        abort_unless($task, 404, 'Tautan tugas tidak ditemukan.');
        abort_if($task->report->isSensitive(), 404, 'Tautan tugas tidak ditemukan.');

        return $task;
    }

    public function show(string $token, SlaService $sla): JsonResponse
    {
        $task = $this->load($token);

        return response()->json(['data' => $this->present($task, $sla)]);
    }

    public function start(string $token, ReportStatusMachine $machine, ReportTimeline $timeline, SlaService $sla): JsonResponse
    {
        $task = $this->load($token);
        $this->guard($task);
        $report = $task->report;
        if ($report->status !== 'in_progress') {
            if (in_array($report->status, ['submitted', 'reopened'], true) && $machine->canTransition($report->status, 'assigned')) {
                $machine->transition($report, 'assigned', null, message: 'Petugas lapangan menerima tugas.', actorLabel: $report->unit?->name ?? 'Petugas', auto: true);
            }
            $machine->transition($report, 'in_progress', null, message: 'Petugas sudah di lokasi dan mulai mengerjakan.', actorLabel: $report->unit?->name ?? 'Petugas', auto: true);
        }
        $task->update(['started_at' => $task->started_at ?? now()]);

        return response()->json(['data' => $this->present($task->fresh(['report.building', 'report.room', 'report.asset', 'report.attachments', 'report.unit', 'report.floor']), $sla)]);
    }

    public function finish(Request $request, string $token, ReportStatusMachine $machine, ImageStore $images, SlaService $sla): JsonResponse
    {
        $task = $this->load($token);
        $this->guard($task);
        $data = $request->validate([
            'photo' => ['required', 'image', 'mimes:jpg,jpeg,png,webp', 'max:5120'],
            'note' => ['nullable', 'string', 'max:1000'],
        ], ['photo.required' => 'Foto bukti wajib diunggah.']);

        $report = $task->report;
        $report->attachments()->create(['kind' => 'resolution_proof'] + $images->storeUpload($request->file('photo'), 'proofs'));
        if ($report->status !== 'in_progress' && $machine->canTransition($report->status, 'in_progress')) {
            $machine->transition($report, 'in_progress', null, actorLabel: $report->unit?->name ?? 'Petugas', auto: true);
        }
        $message = 'Petugas menandai selesai dengan foto bukti.'.(! empty($data['note']) ? ' Catatan: '.$data['note'] : '').' Mohon cek dan konfirmasi.';
        $machine->transition($report, 'resolved', null, message: $message, actorLabel: $report->unit?->name ?? 'Petugas', auto: true);
        $task->update(['used_at' => now(), 'started_at' => $task->started_at ?? now()]);

        return response()->json(['data' => $this->present($task->fresh(['report.building', 'report.room', 'report.asset', 'report.attachments', 'report.unit', 'report.floor']), $sla)]);
    }

    private function guard(TaskToken $task): void
    {
        abort_if($task->used_at !== null, 410, 'Tugas ini sudah ditandai selesai. Terima kasih!');
        abort_if($task->isExpired(), 410, 'Tautan sudah kedaluwarsa. Minta tautan baru ke admin.');
    }

    private function present(TaskToken $task, SlaService $sla): array
    {
        $r = $task->report;

        return [
            'report' => [
                'code' => $r->code,
                'title' => $r->title,
                'description' => $r->description,
                'category' => $r->category,
                'urgency' => $r->urgency,
                'status' => $r->status,
                'status_label' => ReportStatusMachine::LABELS[$r->status],
                'safety_risk' => $r->safety_risk,
                'location' => $r->locationLabel(),
                'floor' => $r->floor?->name,
                'unit' => $r->unit?->name,
                'photos' => $r->attachments->where('kind', 'report')->map(fn ($a) => $a->url())->values(),
                'proofs' => $r->attachments->where('kind', 'resolution_proof')->map(fn ($a) => $a->url())->values(),
                'sla' => $sla->snapshot($r),
            ],
            'assignee_label' => $task->assignee_label,
            'started_at' => $task->started_at?->toIso8601String(),
            'used_at' => $task->used_at?->toIso8601String(),
            'expires_at' => $task->expires_at->toIso8601String(),
            'can_start' => ! $task->used_at && ! $task->isExpired() && ! in_array($r->status, ['in_progress', 'resolved', 'closed', 'rejected', 'duplicate'], true),
            'can_finish' => ! $task->used_at && ! $task->isExpired() && ! in_array($r->status, ['resolved', 'closed', 'duplicate', 'rejected'], true),
        ];
    }
}

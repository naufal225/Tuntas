<?php

namespace App\Http\Controllers;

use App\Http\Resources\ReportResource;
use App\Models\AuditLog;
use App\Models\Report;
use App\Services\ReportStatusMachine;
use App\Services\ReportTimeline;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Safe intake for sensitive reports. Every read is audited. */
class SatgasController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $page = Report::where('type', 'sensitive')
            ->with(['unit', 'building', 'room', 'attachments'])
            ->when($request->query('status') === 'open', fn ($q) => $q->open())
            ->latest()->paginate(30);

        return response()->json([
            'data' => collect($page->items())->map(fn ($r) => ReportResource::as($r, 'satgas', false)->resolve()),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'per_page' => $page->perPage(), 'total' => $page->total()],
        ]);
    }

    public function show(Request $request, Report $report): JsonResponse
    {
        abort_unless($report->isSensitive(), 404);
        AuditLog::create(['user_id' => $request->user()->id, 'action' => 'satgas.view', 'subject_type' => 'report', 'subject_id' => $report->id, 'ip' => $request->ip()]);

        return response()->json(['data' => ReportResource::as($report->load(ReportController::DETAIL), 'satgas')->resolve()]);
    }

    public function update(Request $request, Report $report, ReportStatusMachine $machine, ReportTimeline $timeline): JsonResponse
    {
        abort_unless($report->isSensitive(), 404);
        $data = $request->validate([
            'status' => ['nullable', Rule::in(Report::STATUSES)],
            'message' => ['nullable', 'string', 'max:2000'],
            'visibility' => ['nullable', Rule::in(['public', 'internal'])],
            'reason' => ['nullable', 'string', 'max:1000'],
        ]);
        if (! empty($data['status']) && $data['status'] !== $report->status) {
            if ($data['status'] === 'resolved') {
                // Sensitive cases close with a written outcome instead of a photo.
                $report->attachments()->firstOrCreate(['kind' => 'resolution_proof', 'path' => 'satgas/outcome-note'], ['mime' => 'text/plain', 'size' => 0]);
            }
            $machine->transition($report, $data['status'], $request->user(), $data['reason'] ?? null, $data['message'] ?? null);
        } elseif (! empty($data['message'])) {
            $timeline->record($report, 'comment', $data['message'], $request->user(), $data['visibility'] ?? 'public');
            if ($report->first_response_at === null && ($data['visibility'] ?? 'public') === 'public') {
                $report->update(['first_response_at' => now(), 'escalation_level' => 0]);
            }
        }
        AuditLog::create(['user_id' => $request->user()->id, 'action' => 'satgas.update', 'subject_type' => 'report', 'subject_id' => $report->id, 'ip' => $request->ip(), 'meta' => ['status' => $data['status'] ?? null]]);

        return response()->json(['data' => ReportResource::as($report->refresh()->load(ReportController::DETAIL), 'satgas')->resolve()]);
    }
}

<?php

namespace App\Http\Controllers;

use App\Http\Resources\ReportResource;
use App\Models\ReplyTemplate;
use App\Models\Report;
use App\Models\TaskToken;
use App\Models\User;
use App\Services\ImageStore;
use App\Services\Notifier;
use App\Services\PriorityScorer;
use App\Services\ReportStatusMachine;
use App\Services\ReportTimeline;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class AdminReportController extends Controller
{
    private function scoped(Request $request): Builder
    {
        $user = $request->user();

        return Report::query()->nonSensitive()
            ->when(! $user->seesAllUnits(), function (Builder $q) use ($user) {
                $user->role === 'technician'
                    ? $q->where('assigned_to', $user->id)
                    : $q->where(fn ($w) => $w->where('unit_id', $user->unit_id)->orWhereNull('unit_id'));
            });
    }

    public function index(Request $request): JsonResponse
    {
        $q = $this->scoped($request)->with(['unit', 'building', 'floor', 'room', 'asset', 'assignee', 'reporter', 'attachments']);

        $status = $request->query('status');
        if ($status === 'open' || $status === null || $status === '') {
            $q->open();
        } elseif ($status !== 'all') {
            $q->whereIn('status', explode(',', $status));
        }
        $q->when($request->integer('unit_id'), fn ($w, $v) => $w->where('unit_id', $v))
            ->when($request->query('type'), fn ($w, $v) => $w->where('type', $v))
            ->when($request->query('category'), fn ($w, $v) => $w->where('category', $v))
            ->when($request->query('urgency'), fn ($w, $v) => $w->where('urgency', $v))
            ->when($request->integer('building_id'), fn ($w, $v) => $w->where('building_id', $v))
            ->when($request->query('assigned') === 'me', fn ($w) => $w->where('assigned_to', $request->user()->id))
            ->when($request->query('q'), function ($w, $v) {
                $like = '%'.mb_strtolower($v).'%';
                $w->where(fn ($s) => $s->whereRaw('lower(title) like ?', [$like])->orWhereRaw('lower(code) like ?', [$like])->orWhereRaw('lower(coalesce(description, \'\')) like ?', [$like]));
            });

        match ($request->query('sla')) {
            'breached' => $q->where('escalation_level', '>=', 2),
            'warning' => $q->where('escalation_level', 1),
            'ok' => $q->where('escalation_level', 0),
            default => null,
        };

        match ($request->query('sort', 'priority')) {
            'created' => $q->orderByDesc('created_at'),
            'sla' => $q->orderBy('sla_resolve_due_at'),
            default => $q->orderByDesc('priority_score')->orderBy('created_at'),
        };

        $page = $q->paginate(min(100, $request->integer('per_page', 50)));
        $counts = $this->scoped($request)->toBase()->selectRaw('status, count(*) as c')->groupBy('status')->pluck('c', 'status');

        return response()->json([
            'data' => collect($page->items())->map(fn ($r) => ReportResource::as($r, 'staff', false)->resolve()),
            'meta' => [
                'current_page' => $page->currentPage(), 'last_page' => $page->lastPage(),
                'per_page' => $page->perPage(), 'total' => $page->total(),
                'status_counts' => $counts,
            ],
        ]);
    }

    public function show(Report $report): JsonResponse
    {
        Gate::authorize('view', $report);

        return $this->detail($report);
    }

    public function updateStatus(Request $request, Report $report, ReportStatusMachine $machine, ImageStore $images): JsonResponse
    {
        Gate::authorize('update', $report);
        $data = $request->validate([
            'status' => ['required', Rule::in(Report::STATUSES)],
            'reason' => ['nullable', 'string', 'max:1000'],
            'message' => ['nullable', 'string', 'max:2000'],
            'proof' => ['nullable', 'image', 'mimes:jpg,jpeg,png,webp', 'max:5120'],
        ]);
        if ($request->hasFile('proof')) {
            $report->attachments()->create(['kind' => 'resolution_proof'] + $images->storeUpload($request->file('proof'), 'proofs'));
        }
        if ($data['status'] === 'assigned' && ! $report->assigned_to && $request->user()->role !== 'technician') {
            $report->assigned_to = $request->user()->id;
        }
        $machine->transition($report, $data['status'], $request->user(), $data['reason'] ?? null, $data['message'] ?? null);

        return $this->detail($report);
    }

    public function assign(Request $request, Report $report, ReportTimeline $timeline, ReportStatusMachine $machine, Notifier $notifier): JsonResponse
    {
        Gate::authorize('update', $report);
        $data = $request->validate([
            'assignee_id' => ['nullable', 'integer', 'exists:users,id'],
            'unit_id' => ['nullable', 'integer', 'exists:units,id'],
        ]);

        DB::transaction(function () use ($data, $report, $request, $timeline, $machine, $notifier) {
            if (! empty($data['unit_id']) && (int) $data['unit_id'] !== $report->unit_id) {
                $report->unit_id = $data['unit_id'];
                $report->save();
                $timeline->record($report->load('unit'), 'assigned', 'Laporan dialihkan ke '.$report->unit->name.'.', $request->user(), 'public');
            }
            if (! empty($data['assignee_id'])) {
                $assignee = User::findOrFail($data['assignee_id']);
                $report->assigned_to = $assignee->id;
                $report->save();
                $timeline->record($report, 'assigned', 'Ditugaskan ke '.$assignee->name.'.', $request->user(), 'internal', meta: ['assignee_id' => $assignee->id]);
                $notifier->notify([$assignee], $report, 'assigned', 'Tugas baru untukmu', $report->code.' · '.$report->title);
                if (in_array($report->status, ['submitted', 'verified', 'reopened'], true)) {
                    $machine->transition($report, 'assigned', $request->user(), message: 'Laporan sudah punya penanggung jawab dari '.($assignee->unit?->name ?? 'unit terkait').'.');
                }
            }
        });

        return $this->detail($report);
    }

    public function comment(Request $request, Report $report, ReportTimeline $timeline, Notifier $notifier): JsonResponse
    {
        Gate::authorize('update', $report);
        $data = $request->validate([
            'message' => ['required', 'string', 'min:2', 'max:2000'],
            'visibility' => ['required', Rule::in(['public', 'internal'])],
        ]);
        $timeline->record($report, 'comment', $data['message'], $request->user(), $data['visibility']);
        if ($data['visibility'] === 'public') {
            if ($report->first_response_at === null) {
                $report->update(['first_response_at' => now(), 'escalation_level' => 0]);
            }
            $notifier->reporter($report, 'Balasan baru dari '.($request->user()->unit?->name ?? 'petugas'), $data['message']);
        }

        return $this->detail($report);
    }

    public function proof(Request $request, Report $report, ImageStore $images, ReportTimeline $timeline): JsonResponse
    {
        Gate::authorize('update', $report);
        $request->validate(['photo' => ['required', 'image', 'mimes:jpg,jpeg,png,webp', 'max:5120']]);
        $report->attachments()->create(['kind' => 'resolution_proof'] + $images->storeUpload($request->file('photo'), 'proofs'));
        $timeline->record($report, 'comment', 'Foto bukti penyelesaian diunggah.', $request->user(), 'internal');

        return $this->detail($report);
    }

    public function taskLink(Request $request, Report $report, ReportTimeline $timeline): JsonResponse
    {
        Gate::authorize('update', $report);
        $data = $request->validate(['assignee_label' => ['nullable', 'string', 'max:80']]);

        $token = TaskToken::create([
            'report_id' => $report->id,
            'token' => Str::random(40),
            'created_by' => $request->user()->id,
            'assignee_label' => $data['assignee_label'] ?? $report->assignee?->name,
            'expires_at' => now()->addHours(config('tuntas.task_link_hours')),
        ]);
        $url = config('tuntas.frontend_url').'/t/'.$token->token;
        $report->loadMissing('building', 'room', 'asset');
        $text = "Tugas Tuntas {$report->code}\n{$report->title}\nLokasi: {$report->locationLabel()}\nUrgensi: ".(['low' => 'Rendah', 'medium' => 'Sedang', 'high' => 'Tinggi', 'critical' => 'KRITIS'][$report->urgency] ?? $report->urgency)."\n\nBuka, tekan Mulai, lalu Selesai + foto bukti:\n{$url}";
        $timeline->record($report, 'task_link', 'Tautan petugas dibuat (berlaku '.config('tuntas.task_link_hours').' jam).', $request->user(), 'internal');

        return response()->json(['data' => [
            'token' => $token->token,
            'url' => $url,
            'expires_at' => $token->expires_at->toIso8601String(),
            'whatsapp_url' => 'https://wa.me/?text='.rawurlencode($text),
            'message' => $text,
        ]]);
    }

    public function merge(Request $request, Report $report, ReportTimeline $timeline, ReportStatusMachine $machine, PriorityScorer $priority): JsonResponse
    {
        Gate::authorize('update', $report);
        $data = $request->validate(['parent_id' => ['required', 'integer', 'exists:reports,id', Rule::notIn([$report->id])]]);
        $parent = Report::findOrFail($data['parent_id']);
        Gate::authorize('update', $parent);
        abort_if($parent->duplicate_of_id, 422, 'Laporan induk sendiri adalah duplikat. Pilih laporan induk aslinya.');

        DB::transaction(function () use ($report, $parent, $request, $timeline, $machine, $priority) {
            $report->duplicate_of_id = $parent->id;
            $machine->transition($report, 'duplicate', $request->user(), message: "Masalah yang sama sudah dilaporkan ({$parent->code}). Kamu tetap mendapat kabar dari laporan tersebut.");
            $parent->increment('supporters_count', 1 + $report->supporters_count);
            $parent->refresh();
            $priority->refresh($parent);
            $parent->save();
            $timeline->record($parent, 'merged', "Laporan {$report->code} digabung ke sini.", $request->user(), 'public', meta: ['child_id' => $report->id]);
        });

        return $this->detail($report);
    }

    public function bulk(Request $request, ReportStatusMachine $machine): JsonResponse
    {
        $data = $request->validate([
            'ids' => ['required', 'array', 'max:100'],
            'ids.*' => ['integer'],
            'action' => ['required', Rule::in(['verify', 'assign_me'])],
        ]);
        $done = 0;
        $skipped = 0;
        foreach (Report::whereIn('id', $data['ids'])->get() as $report) {
            if (! Gate::allows('update', $report)) {
                $skipped++;

                continue;
            }
            $target = $data['action'] === 'verify' ? 'verified' : 'assigned';
            if (! $machine->canTransition($report->status, $target)) {
                $skipped++;

                continue;
            }
            if ($target === 'assigned') {
                $report->assigned_to = $request->user()->id;
            }
            $machine->transition($report, $target, $request->user());
            $done++;
        }

        return response()->json(['data' => ['done' => $done, 'skipped' => $skipped]]);
    }

    public function staff(Request $request): JsonResponse
    {
        $user = $request->user();
        $staff = User::with('unit')->whereIn('role', ['pic', 'technician', 'unit_head'])
            ->when(! $user->seesAllUnits(), fn ($q) => $q->where('unit_id', $user->unit_id))
            ->orderBy('role')->orderBy('name')->get()
            ->map(fn (User $u) => ['id' => $u->id, 'name' => $u->name, 'role' => $u->role, 'unit' => $u->unit?->name, 'unit_id' => $u->unit_id, 'phone' => $u->phone]);

        return response()->json(['data' => $staff]);
    }

    public function templates(Request $request): JsonResponse
    {
        $user = $request->user();

        return response()->json(['data' => ReplyTemplate::query()
            ->when(! $user->seesAllUnits(), fn ($q) => $q->where(fn ($w) => $w->whereNull('unit_id')->orWhere('unit_id', $user->unit_id)))
            ->orderBy('title')->get(['id', 'title', 'body', 'unit_id'])]);
    }

    private function detail(Report $report): JsonResponse
    {
        $report->refresh()->load(ReportController::DETAIL);
        $data = ReportResource::as($report, 'staff')->resolve();
        $data['task_links'] = $report->taskTokens()->latest()->limit(3)->get()->map(fn (TaskToken $t) => [
            'url' => config('tuntas.frontend_url').'/t/'.$t->token,
            'expires_at' => $t->expires_at->toIso8601String(),
            'started_at' => $t->started_at?->toIso8601String(),
            'used_at' => $t->used_at?->toIso8601String(),
        ]);
        if ($report->asset_id) {
            $count = Report::where('asset_id', $report->asset_id)->where('created_at', '>=', now()->subDays(60))->whereNull('duplicate_of_id')->count();
            $data['asset_history_count'] = $count;
            $data['asset_recommendation'] = $count >= 3 ? "Aset ini sudah dilaporkan {$count}× dalam 60 hari. Pertimbangkan penggantian, bukan perbaikan ke-".($count + 1).'.' : null;
        }

        return response()->json(['data' => $data]);
    }
}

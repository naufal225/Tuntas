<?php

namespace App\Http\Controllers;

use App\Http\Resources\ReportResource;
use App\Models\Asset;
use App\Models\Building;
use App\Models\Report;
use App\Models\ReportSupporter;
use App\Models\Room;
use App\Models\User;
use App\Services\Ai\TriageService;
use App\Services\DuplicateDetector;
use App\Services\Notifier;
use App\Services\PriorityScorer;
use App\Services\ReportCreator;
use App\Services\ReportStatusMachine;
use App\Services\ReportTimeline;
use App\Services\SlaService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class ReportController extends Controller
{
    public const DETAIL = ['unit', 'building', 'floor', 'room', 'asset', 'attachments', 'events.actor', 'service', 'reporter', 'assignee', 'duplicateOf'];

    public function triage(Request $request, TriageService $triage): JsonResponse
    {
        $data = $request->validate([
            'description' => ['required_without:photo', 'nullable', 'string', 'max:3000'],
            'photo' => ['nullable', 'image', 'mimes:jpg,jpeg,png,webp', 'max:5120'],
            'building_id' => ['nullable', 'integer'],
            'location_note' => ['nullable', 'string', 'max:160'],
            'room_id' => ['nullable', 'integer'],
            'asset_id' => ['nullable', 'integer'],
        ]);
        $asset = ! empty($data['asset_id']) ? Asset::with('room.building')->find($data['asset_id']) : null;
        $room = $asset?->room ?? (! empty($data['room_id']) ? Room::with('building')->find($data['room_id']) : null);
        $building = $room?->building ?? (! empty($data['building_id']) ? Building::find($data['building_id']) : null);
        $label = implode(', ', array_filter([$building?->name, $room ? 'ruang '.$room->name : null, $data['location_note'] ?? null]));
        $context = ['asset' => $asset, 'location_label' => $label ?: null];

        return response()->json(['data' => $triage->triage((string) ($data['description'] ?? ''), $request->file('photo'), $context)]);
    }

    public function checkDuplicates(Request $request, DuplicateDetector $detector): JsonResponse
    {
        $data = $request->validate([
            'description' => ['required', 'string', 'min:3', 'max:3000'],
            'category' => ['nullable', 'string'],
            'building_id' => ['nullable', 'integer'],
            'room_id' => ['nullable', 'integer'],
            'asset_id' => ['nullable', 'integer'],
        ]);

        $matches = $detector->find($data)->map(fn ($m) => [
            'id' => $m['report']->id,
            'code' => $m['report']->code,
            'title' => $m['report']->title,
            'status' => $m['report']->status,
            'status_label' => ReportStatusMachine::LABELS[$m['report']->status],
            'supporters_count' => $m['report']->supporters_count,
            'location' => $m['report']->locationLabel(),
            'score' => $m['score'],
            'created_at' => $m['report']->created_at->toIso8601String(),
        ]);

        return response()->json(['data' => $matches, 'meta' => ['driver' => $detector->driver()]]);
    }

    public function store(Request $request, ReportCreator $creator): JsonResponse
    {
        $data = $request->validate([
            'type' => ['required', Rule::in(Report::TYPES)],
            'category' => ['required', 'string', 'max:120'],
            'title' => ['required', 'string', 'min:3', 'max:120'],
            'description' => ['required_without:photos', 'nullable', 'string', 'min:5', 'max:5000'],
            'location_note' => ['nullable', 'string', 'max:160'],
            'urgency' => ['required', Rule::in(Report::URGENCIES)],
            'building_id' => ['nullable', 'integer', 'exists:buildings,id'],
            'floor_id' => ['nullable', 'integer', 'exists:floors,id'],
            'room_id' => ['nullable', 'integer', 'exists:rooms,id'],
            'asset_id' => ['nullable', 'integer', 'exists:assets,id'],
            'service_id' => ['nullable', 'integer', 'exists:admin_services,id'],
            'documents_checklist' => ['nullable', 'array'],
            'documents_checklist.*' => ['string', 'max:200'],
            'is_anonymous' => ['nullable', 'boolean'],
            'channel' => ['nullable', Rule::in(['web', 'qr'])],
            'photos' => ['nullable', 'array', 'max:3'],
            'photos.*' => ['image', 'mimes:jpg,jpeg,png,webp', 'max:5120'],
            'ai_payload' => ['nullable', 'string', 'max:5000'],
            'consent' => ['accepted'],
        ], [
            'consent.accepted' => 'Centang persetujuan pemrosesan data terlebih dahulu.',
            'description.required_without' => 'Lampirkan foto atau tulis keterangan.',
        ]);

        $allowed = collect(config('tuntas.categories.'.$data['type']))->pluck('name');
        if (! $allowed->contains($data['category'])) {
            throw ValidationException::withMessages(['category' => 'Kategori tidak cocok dengan jenis laporan.']);
        }

        $needsRoomNote = in_array($data['type'], ['facility', 'cleanliness'], true)
            && ! empty($data['building_id'])
            && empty($data['room_id'])
            && blank($data['location_note'] ?? null)
            && ! Room::where('building_id', $data['building_id'])->exists();
        if ($needsRoomNote) {
            throw ValidationException::withMessages(['location_note' => 'Tulis nama ruangan atau lantainya.']);
        }

        $ai = null;
        if (! empty($data['ai_payload'])) {
            $decoded = json_decode($data['ai_payload'], true);
            if (is_array($decoded) && isset($decoded['category'], $decoded['source'])) {
                $ai = array_intersect_key($decoded, array_flip(['source', 'type', 'category', 'urgency', 'unit', 'summary', 'confidence', 'safety_risk', 'model']));
            }
        }

        $report = $creator->create(
            $data + ['ai' => $ai],
            $request->file('photos', []),
            auth('sanctum')->user(),
        );

        return response()->json(['data' => [
            'id' => $report->id,
            'code' => $report->code,
            'tracking_code' => $report->tracking_code,
            'status' => $report->status,
            'type' => $report->type,
            'sla' => app(SlaService::class)->snapshot($report),
        ]], 201);
    }

    public function myReports(Request $request): JsonResponse
    {
        $userId = $request->user()->id;
        $page = Report::where('reporter_id', $userId)
            ->with(['unit', 'building', 'floor', 'room', 'asset', 'attachments'])
            ->latest()->paginate(30);

        $supported = Report::whereIn('id', ReportSupporter::where('user_id', $userId)->pluck('report_id'))
            ->with(['unit', 'building', 'floor', 'room', 'asset', 'attachments'])->latest()->limit(20)->get();

        return response()->json([
            'data' => collect($page->items())->map(fn ($r) => ReportResource::as($r, 'reporter', false)->resolve() + ['relation' => 'reporter']),
            'supported' => $supported->map(fn ($r) => ReportResource::as($r, 'public', false)->resolve() + ['relation' => 'supporter']),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'per_page' => $page->perPage(), 'total' => $page->total()],
        ]);
    }

    public function track(string $code): JsonResponse
    {
        $report = $this->findByTracking($code);
        $data = ReportResource::as($report, 'reporter')->resolve();
        if ($report->duplicateOf) {
            $parent = $report->duplicateOf->load(self::DETAIL);
            $data['parent'] = ReportResource::as($parent, 'reporter')->resolve();
            $data['parent']['tracking_code'] = null;
        }

        return response()->json(['data' => $data]);
    }

    public function comment(Request $request, string $code, ReportTimeline $timeline, Notifier $notifier): JsonResponse
    {
        $data = $request->validate(['message' => ['required', 'string', 'min:2', 'max:2000']]);
        $report = $this->findByTracking($code);
        $timeline->record($report, 'comment', $data['message'], null, 'public', actorLabel: 'Pelapor');
        $notifier->notify($report->assignee ? collect([$report->assignee])->merge($notifier->unitPics($report)) : $notifier->unitPics($report), $report, 'comment', 'Pelapor membalas', $report->code);

        return $this->track($code);
    }

    public function confirm(Request $request, string $code, ReportStatusMachine $machine): JsonResponse
    {
        $data = $request->validate(['rating' => ['required', 'integer', 'between:1,5'], 'comment' => ['nullable', 'string', 'max:500']]);
        $report = $this->findByTracking($code);
        $report->rating = $data['rating'];
        $report->rating_comment = $data['comment'] ?? null;
        $machine->transition($report, 'closed', $report->reporter, message: 'Pelapor mengonfirmasi masalah sudah beres dan memberi nilai '.$data['rating'].'/5.', meta: ['rating' => $data['rating']], actorLabel: 'Pelapor');

        return $this->track($code);
    }

    public function reopen(Request $request, string $code, ReportStatusMachine $machine): JsonResponse
    {
        $data = $request->validate(['reason' => ['required', 'string', 'min:3', 'max:1000']]);
        $report = $this->findByTracking($code);
        $machine->transition($report, 'reopened', $report->reporter, message: 'Pelapor menyatakan belum beres: '.$data['reason'], actorLabel: 'Pelapor');
        app(Notifier::class)->notify(app(Notifier::class)->unitPics($report)->push($report->assignee)->filter(), $report, 'reopened', 'Laporan dibuka kembali oleh pelapor', $report->code);

        return $this->track($code);
    }

    public function rate(Request $request, string $code, ReportTimeline $timeline): JsonResponse
    {
        $data = $request->validate(['rating' => ['required', 'integer', 'between:1,5'], 'comment' => ['nullable', 'string', 'max:500']]);
        $report = $this->findByTracking($code);
        abort_unless(in_array($report->status, ['closed', 'resolved'], true), 422, 'Rating bisa diberikan setelah laporan selesai.');
        $report->update(['rating' => $data['rating'], 'rating_comment' => $data['comment'] ?? null]);
        $timeline->record($report, 'rated', 'Pelapor memberi nilai '.$data['rating'].'/5.', null, 'public', actorLabel: 'Pelapor');

        return $this->track($code);
    }

    public function appeal(Request $request, string $code, ReportTimeline $timeline, Notifier $notifier): JsonResponse
    {
        $data = $request->validate(['reason' => ['required', 'string', 'min:5', 'max:1000']]);
        $report = $this->findByTracking($code);
        abort_unless($report->status === 'rejected', 422, 'Banding hanya untuk laporan yang ditolak.');
        $timeline->record($report, 'comment', 'Banding dari pelapor: '.$data['reason'], null, 'public', actorLabel: 'Pelapor', meta: ['appeal' => true]);
        $notifier->notify($notifier->unitHeads($report)->merge($notifier->unitPics($report)), $report, 'appeal', 'Banding atas laporan yang ditolak', $report->code);

        return $this->track($code);
    }

    public function meToo(Request $request, Report $report, ReportTimeline $timeline, PriorityScorer $priority): JsonResponse
    {
        abort_if($report->isSensitive() || ! $report->isOpen(), 422, 'Laporan ini tidak bisa didukung.');
        /** @var User|null $user */
        $user = auth('sanctum')->user();
        $fingerprint = $user ? null : hash('sha256', $request->ip().'|'.$request->userAgent().'|'.$report->id);

        $exists = ReportSupporter::where('report_id', $report->id)
            ->where(fn ($q) => $user ? $q->where('user_id', $user->id) : $q->where('fingerprint', $fingerprint))
            ->exists();
        if (! $exists && ! ($user && $user->id === $report->reporter_id)) {
            ReportSupporter::create(['report_id' => $report->id, 'user_id' => $user?->id, 'fingerprint' => $fingerprint]);
            $report->increment('supporters_count');
            $report->refresh()->load('room');
            $priority->refresh($report);
            $report->saveQuietly();
            $timeline->record($report, 'supporter_added', 'Satu orang lagi mengalami masalah yang sama. Total '.($report->supporters_count + 1).' orang.', $user, 'public', actorLabel: 'Mahasiswa lain');
        }

        return response()->json(['data' => [
            'id' => $report->id,
            'code' => $report->code,
            'supporters_count' => $report->supporters_count,
            'already' => $exists,
        ]]);
    }

    private function findByTracking(string $code): Report
    {
        $report = Report::with(self::DETAIL)->where('tracking_code', strtoupper(trim($code)))->first();
        abort_unless($report, 404, 'Kode pelacakan tidak ditemukan. Periksa lagi kodenya, ya.');

        return $report;
    }
}

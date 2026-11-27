<?php

namespace App\Http\Controllers;

use App\Http\Resources\ReportResource;
use App\Models\AdminService;
use App\Models\Asset;
use App\Models\Building;
use App\Models\Report;
use App\Models\Room;
use App\Models\Unit;
use App\Services\Ai\AiClient;
use App\Services\AnalyticsService;
use App\Services\TelegramService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class MetaController extends Controller
{
    public function meta(AiClient $ai, TelegramService $telegram): JsonResponse
    {
        $buildings = Building::with(['floors.rooms.assets'])->orderBy('name')->get()->map(fn (Building $b) => [
            'id' => $b->id, 'code' => $b->code, 'name' => $b->name, 'lat' => $b->lat, 'lng' => $b->lng,
            'floors' => $b->floors->map(fn ($f) => [
                'id' => $f->id, 'name' => $f->name, 'level' => $f->level,
                'rooms' => $f->rooms->map(fn ($r) => [
                    'id' => $r->id, 'code' => $r->code, 'name' => $r->name, 'kind' => $r->kind,
                    'assets' => $r->assets->map(fn ($a) => ['id' => $a->id, 'code' => $a->code, 'name' => $a->name, 'type' => $a->type])->values(),
                ])->values(),
            ])->values(),
        ]);

        return response()->json(['data' => [
            'app' => config('app.name'),
            'campus' => ['name' => config('campus.name'), 'center' => config('campus.center'), 'zoom' => config('campus.zoom'), 'emergency_contacts' => config('campus.emergency_contacts')],
            'demo_mode' => config('tuntas.demo_mode'),
            'ai_enabled' => $ai->enabled(),
            'telegram_enabled' => $telegram->enabled(),
            'buildings' => $buildings,
            'units' => Unit::orderBy('name')->get(['id', 'name', 'slug', 'description']),
            'categories' => collect(config('tuntas.categories'))->map(fn ($list) => collect($list)->pluck('name')),
            'services' => $this->servicesList(),
        ]]);
    }

    public function resolve(string $code): JsonResponse
    {
        $asset = Asset::with('room.floor.building')->where('code', $code)->first();
        $room = $asset?->room ?? Room::with('floor.building')->where('code', $code)->first();
        abort_unless($room, 404, 'Kode QR tidak dikenal. Kamu tetap bisa melapor dengan memilih lokasi manual.');

        $open = Report::nonSensitive()->open()
            ->where('room_id', $room->id)
            ->when($asset, fn ($q) => $q->orderByRaw('asset_id = ? desc', [$asset->id]))
            ->latest()->limit(5)->get(['id', 'code', 'title', 'status', 'supporters_count', 'created_at']);

        return response()->json(['data' => [
            'kind' => $asset ? 'asset' : 'room',
            'building' => ['id' => $room->floor->building->id, 'name' => $room->floor->building->name],
            'floor' => ['id' => $room->floor->id, 'name' => $room->floor->name],
            'room' => ['id' => $room->id, 'name' => $room->name, 'code' => $room->code],
            'asset' => $asset ? ['id' => $asset->id, 'code' => $asset->code, 'name' => $asset->name, 'type' => $asset->type] : null,
            'open_reports' => $open,
        ]]);
    }

    public function services(): JsonResponse
    {
        return response()->json(['data' => $this->servicesList()]);
    }

    private function servicesList(): array
    {
        return AdminService::with('unit')->orderBy('name')->get()->map(fn (AdminService $s) => [
            'id' => $s->id, 'name' => $s->name, 'slug' => $s->slug, 'category' => $s->category,
            'description' => $s->description, 'sop' => $s->sop, 'required_documents' => $s->required_documents,
            'estimate_working_days' => $s->estimate_working_days, 'location_hint' => $s->location_hint,
            'unit' => $s->unit?->name,
        ])->all();
    }

    public function publicReports(Request $request): JsonResponse
    {
        $page = Report::query()->nonSensitive()->where('is_public', true)->whereNull('duplicate_of_id')
            ->with(['unit', 'building', 'floor', 'room', 'asset', 'attachments'])
            ->when($request->integer('building_id'), fn ($q, $id) => $q->where('building_id', $id))
            ->when($request->query('status') === 'open', fn ($q) => $q->open())
            ->when($request->query('status') === 'done', fn ($q) => $q->whereIn('status', ['resolved', 'closed']))
            ->orderByRaw("case when status in ('submitted','verified','assigned','in_progress','waiting_budget','reopened') then 0 else 1 end")
            ->orderByDesc('created_at')
            ->paginate(min(30, $request->integer('per_page', 12)));

        return response()->json([
            'data' => collect($page->items())->map(fn ($r) => ReportResource::as($r, 'public', false)->resolve()),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'per_page' => $page->perPage(), 'total' => $page->total()],
        ]);
    }

    public function accountability(AnalyticsService $analytics): JsonResponse
    {
        return response()->json(['data' => $analytics->accountability()]);
    }

    public function map(AnalyticsService $analytics): JsonResponse
    {
        return response()->json(['data' => $analytics->hotspots()]);
    }

    /** Public detail: status and status-change history only, no thread messages. */
    public function publicReport(Report $report): JsonResponse
    {
        abort_if($report->isSensitive() || ! $report->is_public, 404, 'Laporan tidak ditemukan.');
        $report->load(['unit', 'building', 'floor', 'room', 'asset', 'attachments', 'events']);
        $data = ReportResource::as($report, 'public', false)->resolve();
        $data['events'] = $report->events
            ->where('visibility', 'public')
            ->whereIn('type', ['created', 'status_changed', 'escalated', 'merged', 'supporter_added', 'auto_closed', 'reopened'])
            ->map(fn ($e) => ['id' => $e->id, 'type' => $e->type, 'from_status' => $e->from_status, 'to_status' => $e->to_status, 'message' => $e->type === 'status_changed' && $e->to_status === 'rejected' ? $e->message : ($e->type === 'status_changed' ? null : $e->message), 'actor' => $e->actor_label === 'Pelapor' ? 'Pelapor' : ($e->actor_label ?? 'Sistem'), 'created_at' => $e->created_at?->toIso8601String()])
            ->values();
        $data['proof'] = $report->attachments->firstWhere('kind', 'resolution_proof')?->url();

        return response()->json(['data' => $data]);
    }
}

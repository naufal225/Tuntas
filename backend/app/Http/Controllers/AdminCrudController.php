<?php

namespace App\Http\Controllers;

use App\Models\AdminService;
use App\Models\Asset;
use App\Models\Building;
use App\Models\ReplyTemplate;
use App\Models\Report;
use App\Models\Room;
use App\Models\SlaPolicy;
use App\Models\Unit;
use App\Services\AnalyticsService;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/** Small generic CRUD for master data. Validation rules live per resource below. */
class AdminCrudController extends Controller
{
    /** @return array{model:class-string<Model>, rules:array<string, mixed>, with?:list<string>, order?:string} */
    private function config(string $resource, ?Model $existing = null): array
    {
        $id = $existing?->getKey();

        return match ($resource) {
            'assets' => ['model' => Asset::class, 'with' => ['room.building'], 'order' => 'code', 'rules' => [
                'code' => ['required', 'string', 'max:40', Rule::unique('assets', 'code')->ignore($id)],
                'name' => ['required', 'string', 'max:120'],
                'type' => ['required', 'string', 'max:30'],
                'room_id' => ['required', 'integer', 'exists:rooms,id'],
                'installed_at' => ['nullable', 'date'],
                'notes' => ['nullable', 'string', 'max:255'],
            ]],
            'rooms' => ['model' => Room::class, 'with' => ['building', 'floor'], 'order' => 'code', 'rules' => [
                'code' => ['required', 'string', 'max:40', Rule::unique('rooms', 'code')->ignore($id)],
                'name' => ['required', 'string', 'max:120'],
                'kind' => ['nullable', 'string', 'max:40'],
                'floor_id' => ['required', 'integer', 'exists:floors,id'],
                'building_id' => ['required', 'integer', 'exists:buildings,id'],
                'is_public_area' => ['nullable', 'boolean'],
            ]],
            'buildings' => ['model' => Building::class, 'order' => 'name', 'rules' => [
                'code' => ['required', 'string', 'max:20', Rule::unique('buildings', 'code')->ignore($id)],
                'name' => ['required', 'string', 'max:120'],
                'lat' => ['nullable', 'numeric'],
                'lng' => ['nullable', 'numeric'],
            ]],
            'units' => ['model' => Unit::class, 'with' => ['head'], 'order' => 'name', 'rules' => [
                'name' => ['required', 'string', 'max:120', Rule::unique('units', 'name')->ignore($id)],
                'slug' => ['nullable', 'string', 'max:120'],
                'description' => ['nullable', 'string', 'max:255'],
                'head_user_id' => ['nullable', 'integer', 'exists:users,id'],
            ]],
            'sla-policies' => ['model' => SlaPolicy::class, 'order' => 'id', 'rules' => [
                'type' => ['nullable', Rule::in(Report::TYPES)],
                'urgency' => ['required', Rule::in(Report::URGENCIES)],
                'response_hours' => ['required', 'integer', 'min:1', 'max:720'],
                'resolve_hours' => ['required', 'integer', 'min:1', 'max:2160'],
            ]],
            'templates' => ['model' => ReplyTemplate::class, 'with' => ['unit'], 'order' => 'title', 'rules' => [
                'title' => ['required', 'string', 'max:120'],
                'body' => ['required', 'string', 'max:2000'],
                'unit_id' => ['nullable', 'integer', 'exists:units,id'],
            ]],
            'services' => ['model' => AdminService::class, 'with' => ['unit'], 'order' => 'name', 'rules' => [
                'name' => ['required', 'string', 'max:120'],
                'category' => ['required', 'string', 'max:120'],
                'description' => ['required', 'string', 'max:2000'],
                'sop' => ['required', 'array'],
                'sop.*' => ['string', 'max:300'],
                'required_documents' => ['required', 'array'],
                'required_documents.*' => ['string', 'max:200'],
                'estimate_working_days' => ['required', 'integer', 'min:1', 'max:60'],
                'location_hint' => ['nullable', 'string', 'max:200'],
                'unit_id' => ['nullable', 'integer', 'exists:units,id'],
            ]],
            default => abort(404),
        };
    }

    public function index(Request $request, string $resource): JsonResponse
    {
        $config = $this->config($resource);
        $query = $config['model']::query()->with($config['with'] ?? [])->orderBy($config['order'] ?? 'id');
        if ($resource === 'assets') {
            $query->withCount(['reports as reports_60d' => fn ($q) => $q->where('created_at', '>=', now()->subDays(60))->whereNull('duplicate_of_id')])
                ->when($request->integer('building_id'), fn ($q, $id) => $q->whereHas('room', fn ($r) => $r->where('building_id', $id)))
                ->when($request->query('q'), fn ($q, $s) => $q->where(fn ($w) => $w->whereRaw('lower(code) like ?', ['%'.mb_strtolower($s).'%'])->orWhereRaw('lower(name) like ?', ['%'.mb_strtolower($s).'%'])));
        }

        return response()->json(['data' => $query->limit(500)->get()]);
    }

    public function store(Request $request, string $resource): JsonResponse
    {
        abort_unless($request->user()->hasRole('admin', 'pic', 'unit_head'), 403, 'Hanya admin yang dapat mengubah data master.');
        $config = $this->config($resource);
        $data = $request->validate($config['rules']);
        if ($resource === 'units' || $resource === 'services') {
            $data['slug'] = $data['slug'] ?? Str::slug($data['name']);
        }

        return response()->json(['data' => $config['model']::create($data)->load($config['with'] ?? [])], 201);
    }

    public function update(Request $request, string $resource, int $id): JsonResponse
    {
        abort_unless($request->user()->hasRole('admin', 'pic', 'unit_head'), 403, 'Hanya admin yang dapat mengubah data master.');
        $config = $this->config($resource);
        $model = $config['model']::findOrFail($id);
        $config = $this->config($resource, $model);
        $model->update($request->validate($config['rules']));

        return response()->json(['data' => $model->fresh($config['with'] ?? [])]);
    }

    public function destroy(Request $request, string $resource, int $id): JsonResponse
    {
        abort_unless($request->user()->hasRole('admin'), 403, 'Hanya admin yang dapat menghapus data master.');
        $config = $this->config($resource);
        $config['model']::findOrFail($id)->delete();

        return response()->json(['data' => true]);
    }

    public function qrSheet(Request $request): JsonResponse
    {
        $front = config('tuntas.frontend_url');
        $buildingId = $request->integer('building_id');
        $includeRooms = $request->boolean('rooms', true);

        $rooms = $includeRooms ? Room::with('building', 'floor')
            ->when($buildingId, fn ($q) => $q->where('building_id', $buildingId))
            ->orderBy('code')->get()
            ->map(fn (Room $r) => ['code' => $r->code, 'kind' => 'room', 'label' => 'Ruang '.$r->name, 'sublabel' => $r->building->name.' · '.$r->floor->name, 'url' => $front.'/q/'.$r->code]) : collect();

        $assets = Asset::with('room.building')
            ->when($buildingId, fn ($q) => $q->whereHas('room', fn ($r) => $r->where('building_id', $buildingId)))
            ->when($request->query('type'), fn ($q, $t) => $q->where('type', $t))
            ->orderBy('code')->get()
            ->map(fn (Asset $a) => ['code' => $a->code, 'kind' => 'asset', 'label' => $a->name, 'sublabel' => $a->room->building->name.' · Ruang '.$a->room->name.' · '.$a->code, 'url' => $front.'/q/'.$a->code]);

        return response()->json(['data' => $rooms->concat($assets)->values()]);
    }

    public function assetDetail(int $id, AnalyticsService $analytics): JsonResponse
    {
        $asset = Asset::with('room.building', 'room.floor')->findOrFail($id);
        $reports = Report::nonSensitive()->where('asset_id', $asset->id)->with('unit')->latest()->limit(30)->get();
        $recent = $reports->filter(fn ($r) => $r->created_at >= now()->subDays(60) && ! $r->duplicate_of_id);

        return response()->json(['data' => [
            'asset' => $asset,
            'qr_url' => config('tuntas.frontend_url').'/q/'.$asset->code,
            'history' => $reports->map(fn ($r) => [
                'id' => $r->id, 'code' => $r->code, 'title' => $r->title, 'status' => $r->status,
                'created_at' => $r->created_at->toIso8601String(), 'resolved_at' => $r->resolved_at?->toIso8601String(),
            ]),
            'root_cause' => $recent->count() >= 3
                ? $analytics->repeatRow($asset, $recent->count(), Carbon::parse($recent->min('created_at')), Carbon::parse($recent->max('created_at')))
                : null,
        ]]);
    }
}

<?php

namespace App\Http\Controllers;

use App\Models\Asset;
use App\Models\Report;
use App\Models\ReportEvent;
use App\Models\TaskToken;
use App\Services\Ai\TriageService;
use App\Services\EscalationService;
use App\Services\ReportCreator;
use Database\Seeders\Support\PlaceholderImage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;

/** Demo-only controls (DEMO_MODE=true). Never mounted otherwise. */
class DemoController extends Controller
{
    /**
     * "Maju waktu": moves every open report N hours into the past (created,
     * deadlines, events) and runs escalation right away so jurors watch it live.
     */
    public function advanceTime(Request $request, EscalationService $escalation): JsonResponse
    {
        $hours = $request->validate(['hours' => ['required', 'integer', 'between:1,240']])['hours'];
        $seconds = $hours * 3600;
        $ids = Report::whereIn('status', [...Report::OPEN_STATUSES, 'resolved'])->pluck('id');

        DB::transaction(function () use ($ids, $hours) {
            foreach (['created_at', 'sla_response_due_at', 'sla_resolve_due_at', 'first_response_at', 'resolved_at', 'sla_paused_at'] as $column) {
                Report::whereIn('id', $ids)->whereNotNull($column)->update([$column => DB::raw($this->shift($column, $hours))]);
            }
            ReportEvent::whereIn('report_id', $ids)->update(['created_at' => DB::raw($this->shift('created_at', $hours))]);
            TaskToken::whereIn('report_id', $ids)->update(['expires_at' => DB::raw($this->shift('expires_at', $hours, true))]);
        });

        $result = $escalation->run();

        return response()->json(['data' => $result + ['hours' => $hours, 'shifted' => $ids->count(), 'seconds' => $seconds]]);
    }

    private function shift(string $column, int $hours, bool $forward = false): string
    {
        $sign = $forward ? '+' : '-';

        return DB::getDriverName() === 'pgsql'
            ? "$column $sign interval '$hours hours'"
            : "datetime($column, '{$sign}{$hours} hours')";
    }

    public function reset(): JsonResponse
    {
        Artisan::call('migrate:fresh', ['--seed' => true, '--force' => true]);

        return response()->json(['data' => ['reset' => true]]);
    }

    public function spawn(ReportCreator $creator, TriageService $triage): JsonResponse
    {
        $samples = [
            ['AC tidak dingin dan meneteskan air ke meja dosen. Kuliah jadi terganggu.', 'ac'],
            ['Proyektor berkedip lalu mati sendiri saat presentasi, sudah coba ganti kabel HDMI.', 'projector'],
            ['WiFi di ruangan ini putus-putus sejak pagi, tidak bisa akses e-learning untuk kuis.', 'wifi'],
            ['Lampu di depan kelas mati dua, ruangan gelap saat sore.', 'lamp'],
            ['Kloset di toilet ini mampet dan air meluap ke lantai, licin sekali.', 'toilet'],
        ];
        [$text, $type] = $samples[array_rand($samples)];
        $asset = Asset::with('room.building')->where('type', $type)->inRandomOrder()->first();
        $ai = $triage->triage($text, null, ['asset' => $asset, 'location_label' => $asset ? $asset->room->building->name.', ruang '.$asset->room->name : null]);

        $report = $creator->create([
            'type' => $ai['type'] === 'sensitive' ? 'facility' : $ai['type'],
            'category' => $ai['category'],
            'title' => $ai['title'],
            'description' => $text,
            'urgency' => $ai['urgency'],
            'asset_id' => $asset?->id,
            'room_id' => $asset?->room_id,
            'channel' => 'qr',
            'is_anonymous' => (bool) random_int(0, 1),
            'ai' => $ai,
            'accepted' => true,
        ], [PlaceholderImage::make($type, $asset?->code ?? 'LAPOR')]);

        return response()->json(['data' => ['code' => $report->code, 'tracking_code' => $report->tracking_code, 'title' => $report->title]], 201);
    }
}

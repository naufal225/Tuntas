<?php

namespace App\Http\Controllers;

use App\Http\Resources\ReportResource;
use App\Models\Insight;
use App\Models\Report;
use App\Services\AnalyticsService;
use App\Services\InsightService;
use App\Services\ReportStatusMachine;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\StreamedResponse;

class AnalyticsController extends Controller
{
    public function __construct(private AnalyticsService $analytics) {}

    public function summary(Request $request): JsonResponse
    {
        return response()->json(['data' => $this->analytics->summary(max(7, min(180, $request->integer('days', 30))))]);
    }

    public function trend(Request $request): JsonResponse
    {
        return response()->json(['data' => $this->analytics->trend(max(4, min(26, $request->integer('weeks', 12))))]);
    }

    public function categories(): JsonResponse
    {
        return response()->json(['data' => $this->analytics->categories()]);
    }

    public function hotspots(): JsonResponse
    {
        return response()->json(['data' => $this->analytics->hotspots()]);
    }

    public function units(): JsonResponse
    {
        return response()->json(['data' => $this->analytics->units()]);
    }

    public function repeatAssets(): JsonResponse
    {
        return response()->json(['data' => $this->analytics->repeatAssets()]);
    }

    public function escalations(): JsonResponse
    {
        return response()->json(['data' => $this->analytics->escalations()->map(fn ($r) => ReportResource::as($r, 'staff', false)->resolve())]);
    }

    public function oldest(): JsonResponse
    {
        return response()->json(['data' => $this->analytics->oldest()->map(fn ($r) => ReportResource::as($r, 'staff', false)->resolve())]);
    }

    public function insights(): JsonResponse
    {
        $insight = Insight::latest()->first();

        return response()->json(['data' => $insight ? $this->presentInsight($insight) : null]);
    }

    public function generateInsight(InsightService $service): JsonResponse
    {
        return response()->json(['data' => $this->presentInsight($service->generate())], 201);
    }

    private function presentInsight(Insight $insight): array
    {
        return [
            'id' => $insight->id,
            'source' => $insight->source,
            'model' => $insight->model,
            'period_start' => $insight->period_start->toDateString(),
            'period_end' => $insight->period_end->toDateString(),
            'findings' => $insight->findings,
            'digest' => $insight->digest,
            'created_at' => $insight->created_at->toIso8601String(),
        ];
    }

    public function export(Request $request): StreamedResponse
    {
        $kind = $request->query('kind') === 'kpi' ? 'kpi' : 'reports';
        $filename = 'tuntas-'.$kind.'-'.now()->format('Ymd-His').'.csv';

        return response()->streamDownload(function () use ($kind) {
            $out = fopen('php://output', 'w');
            fwrite($out, "\xEF\xBB\xBF");
            if ($kind === 'kpi') {
                fputcsv($out, ['Unit', 'Total 90 hari', 'Terbuka', 'Selesai', 'Tepat SLA (%)', 'Median respons (jam)', 'Median selesai (jam)', 'Rating', 'Tereskalasi sekarang']);
                foreach ($this->analytics->units() as $u) {
                    fputcsv($out, [
                        $u['unit']['name'], $u['total'], $u['open'], $u['resolved'],
                        $u['on_time_rate'] === null ? '' : round($u['on_time_rate'] * 100),
                        $u['median_response_seconds'] === null ? '' : round($u['median_response_seconds'] / 3600, 1),
                        $u['median_resolve_seconds'] === null ? '' : round($u['median_resolve_seconds'] / 3600, 1),
                        $u['avg_rating'] ?? '', $u['breaching_now'],
                    ]);
                }
            } else {
                fputcsv($out, ['Kode', 'Dibuat', 'Jenis', 'Kategori', 'Judul', 'Gedung', 'Ruang', 'Detail lokasi', 'Aset', 'Unit', 'Urgensi', 'Status', 'Respons pertama', 'Selesai', 'Tenggat selesai', 'Tepat SLA', 'Eskalasi', 'Dukungan', 'Buka ulang', 'Rating', 'Kanal', 'Anonim']);
                Report::nonSensitive()->with(['building', 'room', 'asset', 'unit'])->orderByDesc('created_at')->chunk(200, function ($rows) use ($out) {
                    foreach ($rows as $r) {
                        fputcsv($out, [
                            $r->code, $r->created_at->format('Y-m-d H:i'), $r->type, $r->category, $r->title,
                            $r->building?->name, $r->room?->name, $r->location_note, $r->asset?->code, $r->unit?->name, $r->urgency,
                            ReportStatusMachine::LABELS[$r->status] ?? $r->status,
                            $r->first_response_at?->format('Y-m-d H:i'), $r->resolved_at?->format('Y-m-d H:i'),
                            $r->sla_resolve_due_at?->format('Y-m-d H:i'),
                            $r->resolved_at ? ($r->resolved_at <= $r->sla_resolve_due_at ? 'ya' : 'tidak') : '',
                            $r->escalation_level, $r->supporters_count, $r->reopen_count, $r->rating, $r->channel,
                            $r->is_anonymous ? 'ya' : 'tidak',
                        ]);
                    }
                });
            }
            fclose($out);
        }, $filename, ['Content-Type' => 'text/csv; charset=UTF-8']);
    }
}

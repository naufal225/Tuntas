<?php

namespace App\Services;

use App\Models\AdminService;
use App\Models\Asset;
use App\Models\Report;
use App\Models\Room;
use App\Models\Unit;
use App\Models\User;
use Carbon\CarbonInterface;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Creates a report from any channel (web, QR, Telegram, demo spawner). */
class ReportCreator
{
    public function __construct(
        private SlaService $sla,
        private PriorityScorer $priority,
        private ReportTimeline $timeline,
        private Notifier $notifier,
        private ImageStore $images,
    ) {}

    /**
     * @param  array<string, mixed>  $data
     * @param  list<UploadedFile|string>  $photos  uploaded files or raw image bytes
     */
    public function create(array $data, array $photos = [], ?User $reporter = null, ?CarbonInterface $at = null): Report
    {
        return DB::transaction(function () use ($data, $photos, $reporter, $at) {
            $at ??= now();
            $type = $data['type'];
            $isSensitive = $type === 'sensitive';

            $room = ! empty($data['room_id']) ? Room::with('floor')->find($data['room_id']) : null;
            $asset = ! empty($data['asset_id']) ? Asset::with('room.floor')->find($data['asset_id']) : null;
            if ($asset && ! $room) {
                $room = $asset->room;
            }
            $service = ! empty($data['service_id']) ? AdminService::find($data['service_id']) : null;

            $unitId = $data['unit_id'] ?? null;
            if (! $unitId) {
                $unitName = $isSensitive
                    ? 'Satgas PPKPT'
                    : (collect(config("tuntas.categories.$type"))->firstWhere('name', $data['category'])['unit'] ?? null);
                $unitId = $service?->unit_id ?? Unit::where('name', $unitName ?? 'Sarpras')->value('id');
            }

            $ai = $data['ai'] ?? null;
            $description = trim((string) ($data['description'] ?? ''));

            $report = new Report([
                'code' => $this->nextCode($at),
                'tracking_code' => $this->trackingCode(),
                // Anonymous sensitive reports are not linked to the account at all.
                'reporter_id' => $isSensitive && ($data['is_anonymous'] ?? true) ? null : $reporter?->id,
                'is_anonymous' => $isSensitive ? (bool) ($data['is_anonymous'] ?? true) : (bool) ($data['is_anonymous'] ?? false),
                'channel' => $data['channel'] ?? 'web',
                'type' => $type,
                'category' => $data['category'],
                'title' => Str::limit(trim((string) $data['title']), 120, ''),
                'description' => $isSensitive ? null : $description,
                'sensitive_description' => $isSensitive ? $description : null,
                'building_id' => $data['building_id'] ?? $room?->building_id,
                'floor_id' => $data['floor_id'] ?? $room?->floor_id,
                'room_id' => $room?->id,
                'asset_id' => $asset?->id,
                'location_note' => $isSensitive ? null : (trim((string) ($data['location_note'] ?? '')) ?: null),
                'urgency' => $data['urgency'] ?? 'medium',
                'status' => 'submitted',
                'unit_id' => $unitId,
                'service_id' => $service?->id,
                'documents_checklist' => $data['documents_checklist'] ?? null,
                'is_public' => ! $isSensitive && $type !== 'admin_service',
                'safety_risk' => (bool) ($data['safety_risk'] ?? ($ai['safety_risk'] ?? false)),
                'reporter_chat_id' => $data['reporter_chat_id'] ?? null,
            ]);

            if ($ai) {
                $report->fill([
                    'ai_source' => $ai['source'] ?? null,
                    'ai_category' => $ai['category'] ?? null,
                    'ai_urgency' => $ai['urgency'] ?? null,
                    'ai_unit' => $ai['unit'] ?? null,
                    'ai_summary' => $isSensitive ? null : ($ai['summary'] ?? null),
                    'ai_confidence' => $ai['confidence'] ?? null,
                    'ai_raw' => $isSensitive ? null : $ai,
                    'ai_accepted' => array_key_exists('accepted', $data) ? (bool) $data['accepted'] : (($ai['category'] ?? null) === $data['category'] && ($ai['urgency'] ?? null) === ($data['urgency'] ?? null)),
                ]);
            }

            $report->created_at = $at;
            $report->updated_at = $at;
            $report->setRelation('service', $service);
            $report->setRelation('room', $room);
            $this->sla->initialize($report, $at);
            $this->priority->refresh($report);
            $report->save();

            foreach ($photos as $photo) {
                $stored = $photo instanceof UploadedFile ? $this->images->storeUpload($photo) : $this->images->storeBytes($photo);
                $report->attachments()->create(['kind' => 'report'] + $stored);
            }

            $channelText = ['qr' => 'lewat QR di lokasi', 'telegram' => 'lewat Telegram', 'web' => 'lewat aplikasi'][$report->channel] ?? '';
            $event = $this->timeline->record($report, 'created', trim("Laporan diterima {$channelText}."), $reporter, 'public', null, 'submitted', actorLabel: 'Pelapor');
            $event->update(['created_at' => $at]);

            if ($ai && ! $isSensitive) {
                $this->timeline->record($report, 'ai_triage', ($ai['source'] === 'ai' ? 'Saran AI' : 'Saran aturan').": {$ai['category']} · urgensi {$ai['urgency']} · {$ai['unit']}", null, 'internal', meta: ['confidence' => $ai['confidence'] ?? null, 'accepted' => $report->ai_accepted])
                    ->update(['created_at' => $at]);
            }

            if ($isSensitive) {
                $this->notifier->notify(User::where('role', 'satgas')->get(), $report, 'sensitive', 'Laporan rahasia baru', $report->code);
            } else {
                $this->notifier->notify($this->notifier->unitPics($report), $report, 'new', 'Laporan baru: '.$report->title, $report->code.' · '.$report->urgency);
            }

            return $report;
        });
    }

    public function nextCode(CarbonInterface $at): string
    {
        $prefix = 'TNT-'.$at->format('ym').'-';
        $last = Report::where('code', 'like', $prefix.'%')->orderByDesc('code')->value('code');
        $next = $last ? ((int) substr($last, -4)) + 1 : 1;

        return $prefix.str_pad((string) $next, 4, '0', STR_PAD_LEFT);
    }

    public function trackingCode(): string
    {
        $alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        do {
            $raw = '';
            for ($i = 0; $i < 8; $i++) {
                $raw .= $alphabet[random_int(0, strlen($alphabet) - 1)];
            }
            $code = substr($raw, 0, 4).'-'.substr($raw, 4);
        } while (Report::where('tracking_code', $code)->exists());

        return $code;
    }
}

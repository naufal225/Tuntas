<?php

namespace App\Services\Ai;

use App\Models\Asset;
use App\Models\Unit;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Log;
use Throwable;

/** Suggests type, category, urgency and unit. The UI shows this as an editable suggestion. */
class TriageService
{
    public function __construct(private AiClient $ai, private RuleBasedTriage $rules) {}

    /**
     * @param  array{asset?:?Asset, location_label?:?string}  $context
     * @return array<string, mixed>
     */
    public function triage(string $description, ?UploadedFile $photo = null, array $context = [], ?string $photoBytes = null, ?string $photoMime = null): array
    {
        $result = null;
        $source = 'rules';

        if ($this->ai->enabled()) {
            try {
                $result = $this->validate($this->askModel($description, $photo, $context, $photoBytes, $photoMime));
                $source = 'ai';
            } catch (Throwable $e) {
                Log::info('AI triage fell back to rules', ['reason' => $e->getMessage()]);
            }
        }

        $result ??= $this->rules->triage($description, $context);
        if ($result['safety_risk'] && in_array($result['urgency'], ['low', 'medium'], true)) {
            $result['urgency'] = 'high';
        }
        $result['source'] = $source;
        $result['model'] = $source === 'ai' ? config('tuntas.ai.model') : null;
        $result['unit_id'] = Unit::where('name', $result['unit'])->value('id');

        return $result;
    }

    /**
     * @param  array{asset?:?Asset, location_label?:?string}  $context
     * @return array<string, mixed>
     */
    private function askModel(string $description, ?UploadedFile $photo, array $context, ?string $photoBytes, ?string $photoMime): array
    {
        $categories = collect(config('tuntas.categories'))
            ->map(fn ($list, $type) => $type.': '.collect($list)->pluck('name')->implode(' | '))
            ->implode("\n");
        $units = Unit::pluck('name')->implode(', ');

        $system = <<<TXT
Kamu adalah petugas triase laporan kampus "Tuntas". Tugasmu mengklasifikasi laporan mahasiswa.
Aturan:
- Jawab HANYA satu objek JSON, tanpa teks lain.
- Pilih "type" dari: facility, cleanliness, admin_service, sensitive.
- Pilih "category" persis dari daftar kategori untuk type tersebut.
- Pilih "urgency" dari: low, medium, high, critical.
- Pilih "unit" persis dari daftar unit yang diberikan. Jangan mengarang unit baru.
- Tandai type "sensitive" bila ada indikasi kekerasan, pelecehan, perundungan, atau ancaman terhadap orang.
- "safety_risk" true bila ada bahaya fisik (arus listrik, api/asap, atap/plafon runtuh, lantai sangat licin, struktur rusak).
- "title" maksimal 60 karakter, "summary" 1-2 kalimat. Bahasa Indonesia. Jangan menambah fakta yang tidak ada di laporan/foto.
- "confidence" 0.0-1.0.
Skema: {"type":"","category":"","urgency":"","unit":"","title":"","summary":"","safety_risk":false,"confidence":0.0}

Daftar kategori:
$categories

Daftar unit: $units
TXT;

        $content = [];
        $bytes = $photoBytes ?? ($photo ? @file_get_contents($photo->getRealPath()) : null);
        $mime = $photoMime ?? $photo?->getMimeType();
        if ($bytes && in_array($mime, ['image/jpeg', 'image/png', 'image/webp', 'image/gif'], true) && strlen($bytes) < 4_500_000) {
            $content[] = ['type' => 'image', 'source' => ['type' => 'base64', 'media_type' => $mime, 'data' => base64_encode($bytes)]];
        }
        $asset = $context['asset'] ?? null;
        $contextText = trim(($context['location_label'] ?? '').($asset ? "\nAset: {$asset->name} (tipe {$asset->type})" : ''));
        $content[] = ['type' => 'text', 'text' => "Laporan mahasiswa:\n\"\"\"\n{$description}\n\"\"\"\n".($contextText ? "Konteks lokasi: {$contextText}" : '')];

        return $this->ai->json(config('tuntas.ai.model'), $system, $content, 600);
    }

    /**
     * Strict schema check: anything outside the allowed enums falls back to rules.
     *
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function validate(array $data): array
    {
        $types = array_keys(config('tuntas.categories'));
        $type = $data['type'] ?? null;
        if (! in_array($type, $types, true)) {
            throw new AiException('invalid type');
        }
        $category = collect(config("tuntas.categories.$type"))->firstWhere('name', $data['category'] ?? null);
        if (! $category) {
            throw new AiException('invalid category');
        }
        if (! in_array($data['urgency'] ?? null, ['low', 'medium', 'high', 'critical'], true)) {
            throw new AiException('invalid urgency');
        }
        $unit = Unit::where('name', $data['unit'] ?? '')->exists() ? $data['unit'] : $category['unit'];
        if ($type === 'sensitive') {
            $unit = 'Satgas PPKPT';
        }

        return [
            'type' => $type,
            'category' => $category['name'],
            'urgency' => $data['urgency'],
            'unit' => $unit,
            'title' => mb_substr((string) ($data['title'] ?? $category['name']), 0, 80),
            'summary' => mb_substr((string) ($data['summary'] ?? ''), 0, 400),
            'safety_risk' => (bool) ($data['safety_risk'] ?? false),
            'confidence' => max(0, min(1, (float) ($data['confidence'] ?? 0.5))),
        ];
    }
}

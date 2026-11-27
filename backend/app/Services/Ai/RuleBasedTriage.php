<?php

namespace App\Services\Ai;

use App\Models\Asset;
use Illuminate\Support\Str;

/**
 * Keyword + location fallback used when the AI key is missing or the call fails.
 * Honest about itself: the UI labels its output "Saran otomatis (aturan)".
 */
class RuleBasedTriage
{
    /** @var array<string, array{type:string, words:list<string>}> */
    private const RULES = [
        'Pelecehan seksual' => ['type' => 'sensitive', 'words' => ['pelecehan', 'dilecehkan', 'cabul', 'meraba', 'seksual', 'grooming']],
        'Perundungan' => ['type' => 'sensitive', 'words' => ['bully', 'dirundung', 'perundungan', 'diejek terus', 'dikucilkan', 'intimidasi']],
        'Kekerasan' => ['type' => 'sensitive', 'words' => ['dipukul', 'kekerasan', 'ditampar', 'dianiaya', 'berkelahi']],
        'Ancaman keamanan' => ['type' => 'sensitive', 'words' => ['diancam', 'ancaman', 'menguntit', 'stalking', 'diikuti orang']],
        'AC / pendingin' => ['type' => 'facility', 'words' => ['ac ', ' ac', 'pendingin', 'air conditioner', 'freon', 'panas sekali']],
        'Proyektor & AV' => ['type' => 'facility', 'words' => ['proyektor', 'projector', 'infokus', 'lcd', 'hdmi', 'speaker', 'mic ', 'mikrofon']],
        'Jaringan & WiFi' => ['type' => 'facility', 'words' => ['wifi', 'wi-fi', 'internet', 'sinyal', 'jaringan', 'hotspot']],
        'Listrik & lampu' => ['type' => 'facility', 'words' => ['lampu', 'listrik', 'stop kontak', 'stopkontak', 'colokan', 'korslet', 'konslet', 'mati lampu', 'kabel']],
        'Toilet & air' => ['type' => 'facility', 'words' => ['keran', 'kran', 'wastafel', 'flush', 'pipa', 'air mati', 'bocor air', 'closet', 'kloset']],
        'Lift & aksesibilitas' => ['type' => 'facility', 'words' => ['lift', 'elevator', 'kursi roda', 'ramp', 'disabilitas']],
        'Bangunan (atap, dinding, lantai)' => ['type' => 'facility', 'words' => ['atap', 'plafon', 'dinding retak', 'retak', 'lantai rusak', 'keramik', 'genteng', 'bocor dari atas', 'rembes']],
        'Furnitur' => ['type' => 'facility', 'words' => ['kursi', 'meja', 'papan tulis', 'whiteboard', 'lemari', 'pintu']],
        'Keamanan (CCTV, kunci, pagar)' => ['type' => 'facility', 'words' => ['cctv', 'kunci', 'gembok', 'pagar', 'maling', 'pencurian']],
        'Toilet kotor' => ['type' => 'cleanliness', 'words' => ['toilet kotor', 'wc kotor', 'bau pesing', 'toilet bau', 'kamar mandi kotor']],
        'Sampah menumpuk' => ['type' => 'cleanliness', 'words' => ['sampah', 'tong sampah', 'menumpuk', 'berserakan']],
        'Hama (tikus, kecoa)' => ['type' => 'cleanliness', 'words' => ['tikus', 'kecoa', 'semut', 'nyamuk', 'rayap', 'hama']],
        'Genangan & drainase' => ['type' => 'cleanliness', 'words' => ['genangan', 'banjir', 'got', 'selokan', 'drainase', 'tergenang']],
        'Ruang kelas kotor' => ['type' => 'cleanliness', 'words' => ['kotor', 'debu', 'berdebu', 'jorok', 'lengket']],
        'Legalisir' => ['type' => 'admin_service', 'words' => ['legalisir', 'legalisasi']],
        'Surat keterangan' => ['type' => 'admin_service', 'words' => ['surat keterangan', 'surat aktif', 'sk aktif']],
        'KRS / perwalian' => ['type' => 'admin_service', 'words' => ['krs', 'perwalian', 'dosen wali']],
        'Nilai / KHS' => ['type' => 'admin_service', 'words' => ['nilai', 'khs', 'transkrip']],
        'Beasiswa' => ['type' => 'admin_service', 'words' => ['beasiswa', 'kip']],
        'UKT / pembayaran' => ['type' => 'admin_service', 'words' => ['ukt', 'bayar', 'pembayaran', 'tagihan', 'cicilan']],
    ];

    private const ASSET_CATEGORY = [
        'ac' => 'AC / pendingin',
        'projector' => 'Proyektor & AV',
        'wifi' => 'Jaringan & WiFi',
        'lamp' => 'Listrik & lampu',
        'toilet' => 'Toilet & air',
        'chair' => 'Furnitur',
    ];

    private const SAFETY_WORDS = ['setrum', 'kesetrum', 'korslet', 'konslet', 'percikan', 'asap', 'terbakar', 'api', 'roboh', 'runtuh', 'ambruk', 'licin', 'jatuh', 'kabel terkelupas', 'gas', 'banjir', 'terkunci di lift'];

    private const CRITICAL_WORDS = ['terbakar', 'api', 'runtuh', 'ambruk', 'kesetrum', 'asap'];

    private const HIGH_WORDS = ['bocor', 'mati total', 'tidak bisa dipakai', 'parah', 'darurat', 'segera', 'seluruh', 'satu lantai', 'licin'];

    /**
     * @param  array{asset?:?Asset, location_label?:?string}  $context
     * @return array<string, mixed>
     */
    public function triage(string $description, array $context = []): array
    {
        $text = ' '.Str::lower($description).' ';
        $category = null;
        $type = 'facility';
        $hits = 0;

        foreach (self::RULES as $name => $rule) {
            foreach ($rule['words'] as $word) {
                if (str_contains($text, $word)) {
                    $category = $name;
                    $type = $rule['type'];
                    $hits++;
                    break 2;
                }
            }
        }

        $asset = $context['asset'] ?? null;
        if ($category === null && $asset && isset(self::ASSET_CATEGORY[$asset->type])) {
            $category = self::ASSET_CATEGORY[$asset->type];
            $type = 'facility';
        }
        $category ??= 'Bangunan (atap, dinding, lantai)';

        $safety = collect(self::SAFETY_WORDS)->contains(fn ($w) => str_contains($text, $w));
        // Water near electricity is a hazard even if no single keyword says so.
        $wet = collect(['bocor', 'netes', 'menetes', 'air', 'basah', 'rembes'])->contains(fn ($w) => str_contains($text, $w));
        $power = collect(['stop kontak', 'stopkontak', 'colokan', 'listrik', 'kabel', 'terminal'])->contains(fn ($w) => str_contains($text, $w));
        $safety = $safety || ($wet && $power);
        $urgency = match (true) {
            $type === 'sensitive' => 'high',
            collect(self::CRITICAL_WORDS)->contains(fn ($w) => str_contains($text, $w)) => 'critical',
            $safety, collect(self::HIGH_WORDS)->contains(fn ($w) => str_contains($text, $w)) => 'high',
            $type === 'admin_service' => 'medium',
            default => 'medium',
        };

        $unit = collect(config("tuntas.categories.$type"))->firstWhere('name', $category)['unit'] ?? 'Sarpras';
        $title = Str::ucfirst(Str::limit(trim(preg_split('/[.!?\n]/', $description)[0] ?? $description), 60, ''));

        return [
            'type' => $type,
            'category' => $category,
            'urgency' => $urgency,
            'unit' => $unit,
            'title' => $title !== '' ? $title : $category,
            'summary' => Str::limit(trim($description), 160),
            'safety_risk' => $safety,
            'confidence' => $hits > 0 ? 0.55 : ($asset ? 0.45 : 0.25),
        ];
    }
}

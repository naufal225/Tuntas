<?php

namespace App\Services;

use App\Models\Insight;
use App\Models\User;
use App\Services\Ai\AiClient;
use Illuminate\Support\Facades\Log;
use Throwable;

/** Weekly leadership insight: AI when a key is set, rule-based template otherwise. */
class InsightService
{
    public function __construct(
        private AnalyticsService $analytics,
        private AiClient $ai,
        private TelegramService $telegram,
    ) {}

    public function generate(): Insight
    {
        $input = $this->analytics->insightInput();
        $findings = null;
        $source = 'rules';

        if ($this->ai->enabled()) {
            try {
                $findings = $this->fromAi($input);
                $source = 'ai';
            } catch (Throwable $e) {
                Log::info('AI insight fell back to rules', ['reason' => $e->getMessage()]);
            }
        }
        $findings ??= $this->fromRules($input);

        $insight = Insight::create([
            'source' => $source,
            'model' => $source === 'ai' ? config('tuntas.ai.insight_model') : null,
            'period_start' => now()->subDays(7)->toDateString(),
            'period_end' => now()->toDateString(),
            'input' => $input,
            'findings' => $findings,
            'digest' => $input['laporan_terbuka_tertua'],
        ]);

        $this->sendDigest($insight);

        return $insight;
    }

    /** @return list<array{title:string, detail:string, recommendation:string}> */
    private function fromAi(array $input): array
    {
        $system = <<<'TXT'
Kamu analis layanan kampus. Dari data agregat JSON yang diberikan, tulis 3-5 temuan untuk pimpinan kampus.
Aturan ketat:
- Gunakan HANYA angka yang ada di data. Jangan mengarang angka, nama, atau kejadian.
- Detik dikonversi ke jam/hari bila perlu. Rasio 0.87 ditulis 87%.
- Setiap temuan punya rekomendasi tindakan yang konkret dan bisa dilakukan minggu ini.
- Bahasa Indonesia yang jelas dan sopan.
Jawab HANYA JSON: {"findings":[{"title":"","detail":"","recommendation":""}]}
TXT;
        $data = $this->ai->json(
            config('tuntas.ai.insight_model'),
            $system,
            [['type' => 'text', 'text' => json_encode($input, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT)]],
            1500,
        );

        $findings = collect($data['findings'] ?? [])
            ->filter(fn ($f) => is_array($f) && filled($f['title'] ?? null))
            ->map(fn ($f) => [
                'title' => mb_substr((string) $f['title'], 0, 140),
                'detail' => mb_substr((string) ($f['detail'] ?? ''), 0, 600),
                'recommendation' => mb_substr((string) ($f['recommendation'] ?? ''), 0, 400),
            ])->take(5)->values()->all();

        if (count($findings) < 2) {
            throw new \RuntimeException('too few findings');
        }

        return $findings;
    }

    /** @return list<array{title:string, detail:string, recommendation:string}> */
    public function fromRules(array $input): array
    {
        $findings = [];
        $s = $input['ringkasan_7_hari'];
        $prev = $s['previous'] ?? [];

        $total = $s['total'];
        $prevTotal = $prev['total'] ?? 0;
        $change = $prevTotal ? round(($total - $prevTotal) / $prevTotal * 100) : null;
        $findings[] = [
            'title' => "{$total} laporan masuk dalam 7 hari".($change !== null ? ' ('.($change >= 0 ? '+' : '').$change.'% dari minggu sebelumnya)' : ''),
            'detail' => "Saat ini {$s['open']} laporan masih terbuka dan {$s['escalations_active']} di antaranya sudah melewati tenggat.",
            'recommendation' => $s['escalations_active'] > 0 ? 'Minta kepala unit meninjau laporan yang tereskalasi dalam rapat koordinasi minggu ini.' : 'Pertahankan ritme penanganan saat ini.',
        ];

        $units = collect($input['unit'])->filter(fn ($u) => $u['on_time_rate'] !== null);
        if ($worst = $units->sortBy('on_time_rate')->first()) {
            $best = $units->sortByDesc('on_time_rate')->first();
            $findings[] = [
                'title' => "{$worst['unit']['name']} paling sering melewati tenggat",
                'detail' => "Tepat waktu {$this->pct($worst['on_time_rate'])}, dibanding {$best['unit']['name']} {$this->pct($best['on_time_rate'])}. Saat ini {$worst['breaching_now']} laporannya sedang tereskalasi.",
                'recommendation' => "Tinjau beban kerja dan jadwal piket {$worst['unit']['name']}; pertimbangkan pembagian tugas lewat tautan petugas agar teknisi lapangan langsung menerima tugas.",
            ];
        }

        if ($asset = $input['aset_berulang'][0] ?? null) {
            $findings[] = [
                'title' => "{$asset['asset']['name']} rusak {$asset['count']}× dalam 60 hari",
                'detail' => "Lokasi: {$asset['building']['name']}, ruang {$asset['room']['name']}. ".(count($input['aset_berulang']) > 1 ? 'Ada '.count($input['aset_berulang']).' aset lain dengan pola serupa.' : ''),
                'recommendation' => 'Ajukan penggantian unit ini daripada perbaikan berulang; masukkan ke usulan anggaran berikutnya.',
            ];
        }

        if ($top = $input['kategori_teratas_30_hari'][0] ?? null) {
            $building = $input['gedung'][0] ?? null;
            $findings[] = [
                'title' => "Kategori terbanyak: {$top['category']} ({$top['count']} laporan dalam 30 hari)",
                'detail' => $building ? "Gedung dengan laporan terbuka terbanyak: {$building['building']['name']} ({$building['open']} terbuka)." : '',
                'recommendation' => 'Jadwalkan inspeksi preventif untuk kategori ini di gedung tersebut.',
            ];
        }

        if (($s['avg_rating'] ?? null) !== null) {
            $findings[] = [
                'title' => 'Kepuasan pelapor rata-rata '.number_format($s['avg_rating'], 1).' dari 5',
                'detail' => 'Dihitung dari '.$s['rating_count'].' laporan yang dikonfirmasi pelapor. Laporan yang ditutup otomatis tidak dihitung.',
                'recommendation' => ($s['reopen_rate'] ?? 0) > 0.1 ? 'Tingkat buka-ulang '.$this->pct($s['reopen_rate']).'; wajibkan foto bukti yang jelas sebelum menandai selesai.' : 'Bagikan praktik baik unit dengan rating tertinggi ke unit lain.',
            ];
        }

        return array_slice($findings, 0, 5);
    }

    private function pct(?float $value): string
    {
        return $value === null ? '-' : round($value * 100).'%';
    }

    private function sendDigest(Insight $insight): void
    {
        if (! $this->telegram->enabled()) {
            return;
        }
        $lines = collect($insight->digest)->map(fn ($r) => "• {$r['kode']} {$r['judul']} ({$r['umur_hari']} hari, {$r['unit']})")->implode("\n");
        $text = "*Digest mingguan Tuntas*\n5 laporan terlama yang belum selesai:\n{$lines}";
        User::where('role', 'leadership')->whereNotNull('telegram_chat_id')->get()
            ->each(fn (User $u) => $this->telegram->sendMessage($u->telegram_chat_id, $text));
    }
}

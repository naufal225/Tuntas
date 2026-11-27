<?php

namespace App\Services;

use App\Models\Building;
use App\Models\Report;
use App\Models\Room;
use App\Models\TelegramSession;
use App\Services\Ai\TriageService;
use Illuminate\Support\Str;

/**
 * Conversation: send a photo with a caption (or just text) -> AI triage ->
 * pick building and room from inline keyboards -> report created with a
 * tracking code. Status changes are pushed back to the same chat.
 */
class TelegramBot
{
    public function __construct(
        private TelegramService $telegram,
        private TriageService $triage,
        private ReportCreator $creator,
    ) {}

    /** @param array<string, mixed> $update */
    public function handle(array $update): void
    {
        if (isset($update['callback_query'])) {
            $this->handleCallback($update['callback_query']);

            return;
        }
        $message = $update['message'] ?? null;
        if (! $message) {
            return;
        }
        $chatId = (string) $message['chat']['id'];
        $text = trim((string) ($message['text'] ?? $message['caption'] ?? ''));

        if (Str::startsWith($text, '/lacak')) {
            $this->track($chatId, trim(Str::after($text, '/lacak')));

            return;
        }
        if (Str::startsWith($text, '/start') || Str::startsWith($text, '/bantuan')) {
            $this->telegram->sendMessage($chatId, "Halo! Ini bot *Tuntas*.\n\nKirim *foto + keterangan* masalah di kampus (contoh: \"AC bocor di kelas\"). Aku bantu kategorikan, lalu kamu pilih lokasinya.\n\nCek status: `/lacak KODE-PELACAKAN`\n\nUntuk kasus kekerasan/pelecehan, gunakan jalur rahasia di aplikasi web.");

            return;
        }

        $photoId = isset($message['photo']) ? end($message['photo'])['file_id'] : null;
        if (mb_strlen($text) < 5) {
            $this->telegram->sendMessage($chatId, 'Tambahkan keterangan singkat ya, misalnya "lampu kelas mati" atau "toilet mampet". Foto boleh dikirim bersama keterangan.');

            return;
        }

        $bytes = $photoId ? $this->telegram->downloadFile($photoId) : null;
        $ai = $this->triage->triage($text, null, [], $bytes, $bytes ? 'image/jpeg' : null);
        if ($ai['type'] === 'sensitive') {
            $this->telegram->sendMessage($chatId, 'Sepertinya ini menyangkut keselamatan atau perlakuan terhadap seseorang. Demi keamananmu, laporkan lewat *jalur rahasia* di aplikasi web: '.config('tuntas.frontend_url')."/sensitif\nKontak darurat kampus tersedia di halaman tersebut.");

            return;
        }

        TelegramSession::updateOrCreate(['chat_id' => $chatId], [
            'state' => 'pick_building',
            'data' => ['text' => $text, 'photo_id' => $photoId, 'ai' => $ai],
        ]);

        $keyboard = Building::orderBy('name')->get()->map(fn ($b) => [['text' => $b->name, 'callback_data' => 'b:'.$b->id]])->all();
        $keyboard[] = [['text' => 'Lewati, lokasi tidak spesifik', 'callback_data' => 'r:0']];
        $label = $ai['source'] === 'ai' ? 'Saran AI' : 'Saran otomatis';
        $this->telegram->sendMessage(
            $chatId,
            "*{$label}*: {$ai['category']} · urgensi *{$ai['urgency']}* · diteruskan ke *{$ai['unit']}*".($ai['safety_risk'] ? "\n⚠️ Ada risiko keselamatan, jauhi area tersebut." : '')."\n\nDi gedung mana?",
            ['inline_keyboard' => $keyboard],
        );
    }

    /** @param array<string, mixed> $callback */
    private function handleCallback(array $callback): void
    {
        $chatId = (string) $callback['message']['chat']['id'];
        $data = (string) ($callback['data'] ?? '');
        $this->telegram->call('answerCallbackQuery', ['callback_query_id' => $callback['id']]);
        $session = TelegramSession::where('chat_id', $chatId)->first();
        if (! $session || $session->state === 'idle') {
            $this->telegram->sendMessage($chatId, 'Sesi sudah berakhir. Kirim ulang foto dan keterangan masalahnya, ya.');

            return;
        }

        if (Str::startsWith($data, 'b:')) {
            $building = Building::find((int) Str::after($data, 'b:'));
            $rooms = Room::where('building_id', $building?->id)->orderBy('code')->limit(24)->get();
            $rows = $rooms->chunk(3)->map(fn ($chunk) => $chunk->map(fn ($r) => ['text' => $r->name, 'callback_data' => 'r:'.$r->id])->values()->all())->values()->all();
            $rows[] = [['text' => 'Ruang tidak ada di daftar', 'callback_data' => 'g:'.$building?->id]];
            $session->update(['state' => 'pick_room']);
            $this->telegram->sendMessage($chatId, "Ruang mana di *{$building?->name}*?", ['inline_keyboard' => $rows]);

            return;
        }

        $roomId = Str::startsWith($data, 'r:') ? (int) Str::after($data, 'r:') : 0;
        $buildingId = Str::startsWith($data, 'g:') ? (int) Str::after($data, 'g:') : null;
        $payload = $session->data;
        $ai = $payload['ai'];
        $photos = [];
        if (! empty($payload['photo_id']) && ($bytes = $this->telegram->downloadFile($payload['photo_id']))) {
            $photos[] = $bytes;
        }

        $report = $this->creator->create([
            'type' => $ai['type'],
            'category' => $ai['category'],
            'title' => $ai['title'],
            'description' => $payload['text'],
            'urgency' => $ai['urgency'],
            'room_id' => $roomId ?: null,
            'building_id' => $buildingId,
            'channel' => 'telegram',
            'ai' => $ai,
            'accepted' => true,
            'reporter_chat_id' => $chatId,
        ], $photos);
        $session->update(['state' => 'idle', 'data' => null]);

        $url = config('tuntas.frontend_url').'/lacak/'.$report->tracking_code;
        $this->telegram->sendMessage($chatId, "Laporanmu sudah kami terima. ✅\nKode laporan: *{$report->code}*\nKode pelacakan: `{$report->tracking_code}`\n\nPantau di: {$url}\nKabar perubahan status akan dikirim ke chat ini.");
    }

    private function track(string $chatId, string $code): void
    {
        $report = Report::where('tracking_code', strtoupper($code))->first();
        if (! $report) {
            $this->telegram->sendMessage($chatId, 'Kode pelacakan tidak ditemukan. Contoh: `/lacak K7Q2-9XPA`');

            return;
        }
        $label = ReportStatusMachine::LABELS[$report->status];
        $this->telegram->sendMessage($chatId, "*{$report->code}* · {$report->title}\nStatus: *{$label}*\n".config('tuntas.frontend_url').'/lacak/'.$report->tracking_code);
    }
}

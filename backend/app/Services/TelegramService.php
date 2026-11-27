<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Throwable;

/** Thin Telegram Bot API client. Every call is a silent no-op without a token. */
class TelegramService
{
    public function enabled(): bool
    {
        return filled(config('tuntas.telegram.token'));
    }

    /**
     * @param  array<string, mixed>  $params
     * @return array<string, mixed>|null
     */
    public function call(string $method, array $params = [], int $timeout = 10): ?array
    {
        if (! $this->enabled()) {
            return null;
        }
        try {
            $response = Http::timeout($timeout)
                ->post('https://api.telegram.org/bot'.config('tuntas.telegram.token').'/'.$method, $params);

            return $response->json();
        } catch (Throwable $e) {
            Log::warning('telegram call failed', ['method' => $method, 'error' => $e->getMessage()]);

            return null;
        }
    }

    /**
     * @param  array<string, mixed>|null  $replyMarkup
     */
    public function sendMessage(string $chatId, string $text, ?array $replyMarkup = null): void
    {
        $params = ['chat_id' => $chatId, 'text' => $text, 'parse_mode' => 'Markdown'];
        if ($replyMarkup) {
            $params['reply_markup'] = $replyMarkup;
        }
        $this->call('sendMessage', $params);
    }

    /** Downloads a file sent to the bot; returns raw bytes or null. */
    public function downloadFile(string $fileId): ?string
    {
        $file = $this->call('getFile', ['file_id' => $fileId]);
        $path = $file['result']['file_path'] ?? null;
        if (! $path) {
            return null;
        }
        try {
            return Http::timeout(15)->get('https://api.telegram.org/file/bot'.config('tuntas.telegram.token').'/'.$path)->body();
        } catch (Throwable) {
            return null;
        }
    }
}

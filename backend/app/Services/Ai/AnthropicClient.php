<?php

namespace App\Services\Ai;

use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * Calls the Anthropic Messages API directly over HTTP. Asks for a single JSON
 * object, strips any code fence, and retries once when the JSON is broken.
 */
class AnthropicClient implements AiClient
{
    public function enabled(): bool
    {
        return filled(config('tuntas.ai.api_key'));
    }

    public function json(string $model, string $system, array $content, int $maxTokens = 800): array
    {
        if (! $this->enabled()) {
            throw new AiException('AI key not configured');
        }

        $messages = [['role' => 'user', 'content' => $content]];
        $lastText = '';
        for ($attempt = 0; $attempt < 2; $attempt++) {
            $lastText = $this->send($model, $system, $messages, $maxTokens);
            $decoded = $this->decode($lastText);
            if ($decoded !== null) {
                return $decoded;
            }
            $messages[] = ['role' => 'assistant', 'content' => $lastText];
            $messages[] = ['role' => 'user', 'content' => 'Balasanmu bukan JSON valid. Kirim ulang HANYA satu objek JSON valid sesuai skema, tanpa teks lain.'];
        }

        throw new AiException('Model did not return valid JSON');
    }

    /**
     * @param  list<array<string, mixed>>  $messages
     */
    private function send(string $model, string $system, array $messages, int $maxTokens): string
    {
        try {
            $response = Http::timeout(config('tuntas.ai.timeout'))
                ->withHeaders([
                    'x-api-key' => config('tuntas.ai.api_key'),
                    'anthropic-version' => '2023-06-01',
                ])
                ->post(config('tuntas.ai.endpoint'), [
                    'model' => $model,
                    'max_tokens' => $maxTokens,
                    'system' => $system,
                    'messages' => $messages,
                ]);
        } catch (Throwable $e) {
            throw new AiException('AI request failed: '.$e->getMessage(), 0, $e);
        }

        if (! $response->successful()) {
            throw new AiException('AI HTTP '.$response->status());
        }

        $text = collect($response->json('content', []))
            ->where('type', 'text')
            ->pluck('text')
            ->implode('');

        if ($text === '') {
            throw new AiException('AI returned no text');
        }

        return $text;
    }

    /** @return array<string, mixed>|null */
    private function decode(string $text): ?array
    {
        $text = trim($text);
        if (preg_match('/```(?:json)?\s*(.*?)```/s', $text, $m)) {
            $text = trim($m[1]);
        }
        $start = strpos($text, '{');
        $end = strrpos($text, '}');
        if ($start === false || $end === false) {
            return null;
        }
        $decoded = json_decode(substr($text, $start, $end - $start + 1), true);

        return is_array($decoded) ? $decoded : null;
    }
}

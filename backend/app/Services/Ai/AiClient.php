<?php

namespace App\Services\Ai;

interface AiClient
{
    public function enabled(): bool;

    /**
     * Sends one user turn and returns the decoded JSON object the model replied with.
     *
     * @param  list<array<string, mixed>>  $content  Anthropic content blocks (text / image)
     * @return array<string, mixed>
     *
     * @throws AiException
     */
    public function json(string $model, string $system, array $content, int $maxTokens = 800): array;
}

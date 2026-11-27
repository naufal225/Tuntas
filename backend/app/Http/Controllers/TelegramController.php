<?php

namespace App\Http\Controllers;

use App\Services\TelegramBot;
use App\Services\TelegramService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Throwable;

class TelegramController extends Controller
{
    public function webhook(Request $request, TelegramService $telegram, TelegramBot $bot): JsonResponse
    {
        abort_unless($telegram->enabled(), 404);
        $secret = config('tuntas.telegram.webhook_secret');
        abort_if(blank($secret) || ! hash_equals($secret, (string) $request->header('X-Telegram-Bot-Api-Secret-Token')), 403);

        try {
            $bot->handle($request->all());
        } catch (Throwable $e) {
            Log::warning('telegram update failed', ['error' => $e->getMessage()]);
        }

        return response()->json(['ok' => true]);
    }
}

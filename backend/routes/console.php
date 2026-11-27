<?php

use App\Services\EscalationService;
use App\Services\InsightService;
use App\Services\TelegramBot;
use App\Services\TelegramService;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Schedule;

Artisan::command('tuntas:escalate', function (EscalationService $escalation) {
    $result = $escalation->run();
    $this->info("Pengingat: {$result['reminders']} · Eskalasi: {$result['escalated']} · Tutup otomatis: {$result['auto_closed']}");
})->purpose('Run SLA reminders, escalations and 72h auto-close');

Artisan::command('tuntas:insights', function (InsightService $insights) {
    $insight = $insights->generate();
    $this->info("Insight #{$insight->id} dibuat ({$insight->source}).");
})->purpose('Generate the weekly leadership insight and digest');

Artisan::command('telegram:poll {--once : Process one batch and exit}', function (TelegramService $telegram, TelegramBot $bot) {
    if (! $telegram->enabled()) {
        $this->warn('TELEGRAM_BOT_TOKEN kosong. Bot tidak aktif.');

        return 0;
    }
    $telegram->call('deleteWebhook');
    $this->info('Polling Telegram... (Ctrl+C untuk berhenti)');
    do {
        $offset = (int) Cache::get('telegram:offset', 0);
        $response = $telegram->call('getUpdates', ['offset' => $offset, 'timeout' => 25], 35);
        foreach ($response['result'] ?? [] as $update) {
            Cache::forever('telegram:offset', $update['update_id'] + 1);
            try {
                $bot->handle($update);
            } catch (Throwable $e) {
                $this->error($e->getMessage());
            }
        }
    } while (! $this->option('once'));

    return 0;
})->purpose('Long-poll Telegram updates for local development (no public URL needed)');

Schedule::command('tuntas:escalate')->everyMinute()->withoutOverlapping();
Schedule::command('tuntas:insights')->weeklyOn(1, '07:00');

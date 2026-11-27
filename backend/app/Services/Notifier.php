<?php

namespace App\Services;

use App\Models\AppNotification;
use App\Models\Report;
use App\Models\User;
use Illuminate\Support\Collection;

/** In-app notifications, plus a Telegram copy for reporters who linked a chat. */
class Notifier
{
    public function __construct(private TelegramService $telegram) {}

    /**
     * @param  iterable<User>  $users
     */
    public function notify(iterable $users, Report $report, string $kind, string $title, ?string $body = null): void
    {
        $seen = [];
        foreach ($users as $user) {
            if (! $user || isset($seen[$user->id])) {
                continue;
            }
            $seen[$user->id] = true;
            AppNotification::create([
                'user_id' => $user->id,
                'report_id' => $report->id,
                'kind' => $kind,
                'title' => $title,
                'body' => $body,
            ]);
        }
    }

    /** @return Collection<int, User> */
    public function unitPics(Report $report): Collection
    {
        if (! $report->unit_id) {
            return User::where('role', 'admin')->get();
        }

        return User::where('unit_id', $report->unit_id)->whereIn('role', ['pic', 'admin'])->get();
    }

    /** @return Collection<int, User> */
    public function unitHeads(Report $report): Collection
    {
        $heads = User::where('unit_id', $report->unit_id)->where('role', 'unit_head')->get();
        if ($report->unit?->head) {
            $heads->push($report->unit->head);
        }

        return $heads;
    }

    /** @return Collection<int, User> */
    public function leadership(): Collection
    {
        return User::where('role', 'leadership')->get();
    }

    /** Tells the reporter about a public change (in-app and Telegram if linked). */
    public function reporter(Report $report, string $title, ?string $body = null): void
    {
        if ($report->reporter) {
            $this->notify([$report->reporter], $report, 'status', $title, $body);
        }
        $chatId = $report->reporter_chat_id ?: $report->reporter?->telegram_chat_id;
        if ($chatId) {
            $this->telegram->sendMessage($chatId, "*{$report->code}*\n{$title}".($body ? "\n{$body}" : ''));
        }
    }
}

<?php

namespace App\Providers;

use App\Services\Ai\AiClient;
use App\Services\Ai\AnthropicClient;
use App\Services\SlaService;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(AiClient::class, AnthropicClient::class);
        $this->app->singleton(SlaService::class);
    }

    public function boot(): void
    {
        $key = fn (Request $request) => $request->user()?->id ?: $request->ip();

        RateLimiter::for('auth', fn (Request $r) => Limit::perMinute(10)->by($r->ip()));
        RateLimiter::for('public', fn (Request $r) => Limit::perMinute(120)->by($key($r)));
        RateLimiter::for('reporting', fn (Request $r) => Limit::perMinute(30)->by($key($r)));
        RateLimiter::for('tracking', fn (Request $r) => Limit::perMinute(60)->by($r->ip()));
    }
}

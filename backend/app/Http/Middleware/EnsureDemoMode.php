<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureDemoMode
{
    public function handle(Request $request, Closure $next): Response
    {
        if (! config('tuntas.demo_mode')) {
            return response()->json(['message' => 'Mode demo tidak aktif.'], 404);
        }

        return $next($request);
    }
}

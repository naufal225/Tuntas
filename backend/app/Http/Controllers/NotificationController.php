<?php

namespace App\Http\Controllers;

use App\Models\AppNotification;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class NotificationController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $items = AppNotification::where('user_id', $request->user()->id)
            ->with('report:id,code,tracking_code,reporter_id,type')
            ->latest()->limit(30)->get()
            ->map(fn (AppNotification $n) => [
                'id' => $n->id,
                'kind' => $n->kind,
                'title' => $n->title,
                'body' => $n->body,
                'report_id' => $n->report_id,
                'report_code' => $n->report?->code,
                'tracking_code' => $n->report && $n->report->reporter_id === $request->user()->id ? $n->report->tracking_code : null,
                'report_type' => $n->report?->type,
                'read' => $n->read_at !== null,
                'created_at' => $n->created_at->toIso8601String(),
            ]);

        return response()->json([
            'data' => $items,
            'meta' => ['unread' => AppNotification::where('user_id', $request->user()->id)->whereNull('read_at')->count()],
        ]);
    }

    public function read(Request $request): JsonResponse
    {
        AppNotification::where('user_id', $request->user()->id)->whereNull('read_at')->update(['read_at' => now()]);

        return response()->json(['data' => true]);
    }
}

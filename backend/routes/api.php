<?php

use App\Http\Controllers\AdminCrudController;
use App\Http\Controllers\AdminReportController;
use App\Http\Controllers\AnalyticsController;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\DemoController;
use App\Http\Controllers\MetaController;
use App\Http\Controllers\NotificationController;
use App\Http\Controllers\ReportController;
use App\Http\Controllers\SatgasController;
use App\Http\Controllers\TaskController;
use App\Http\Controllers\TelegramController;
use Illuminate\Support\Facades\Route;

// Auth
Route::post('/auth/register', [AuthController::class, 'register'])->middleware('throttle:auth');
Route::post('/auth/login', [AuthController::class, 'login'])->middleware('throttle:auth');

// Public meta
Route::get('/meta', [MetaController::class, 'meta']);
Route::get('/resolve/{code}', [MetaController::class, 'resolve'])->middleware('throttle:public');
Route::get('/services', [MetaController::class, 'services']);
Route::get('/public/reports', [MetaController::class, 'publicReports'])->middleware('throttle:public');
Route::get('/public/reports/{report}', [MetaController::class, 'publicReport'])->middleware('throttle:public');
Route::get('/public/accountability', [MetaController::class, 'accountability'])->middleware('throttle:public');
Route::get('/public/map', [MetaController::class, 'map'])->middleware('throttle:public');

// Reporting (auth optional; token is read when present)
Route::middleware('throttle:reporting')->group(function () {
    Route::post('/reports/triage', [ReportController::class, 'triage']);
    Route::post('/reports/check-duplicates', [ReportController::class, 'checkDuplicates']);
    Route::post('/reports', [ReportController::class, 'store']);
    Route::post('/reports/{report}/me-too', [ReportController::class, 'meToo']);
});

// Tracking by code (no login)
Route::middleware('throttle:tracking')->prefix('track/{code}')->group(function () {
    Route::get('/', [ReportController::class, 'track']);
    Route::post('/comment', [ReportController::class, 'comment']);
    Route::post('/confirm', [ReportController::class, 'confirm']);
    Route::post('/reopen', [ReportController::class, 'reopen']);
    Route::post('/rate', [ReportController::class, 'rate']);
    Route::post('/appeal', [ReportController::class, 'appeal']);
});

// Technician task link (no login)
Route::middleware('throttle:tracking')->prefix('task/{token}')->group(function () {
    Route::get('/', [TaskController::class, 'show']);
    Route::post('/start', [TaskController::class, 'start']);
    Route::post('/finish', [TaskController::class, 'finish']);
});

Route::post('/telegram/webhook', [TelegramController::class, 'webhook'])->middleware('throttle:120,1');

// Demo controls
Route::middleware('demo')->prefix('demo')->group(function () {
    Route::post('/login-as', [AuthController::class, 'demoLoginAs']);
    Route::post('/advance-time', [DemoController::class, 'advanceTime']);
    Route::post('/reset', [DemoController::class, 'reset']);
    Route::post('/spawn-report', [DemoController::class, 'spawn']);
});

Route::middleware('auth:sanctum')->group(function () {
    Route::post('/auth/logout', [AuthController::class, 'logout']);
    Route::get('/me', [AuthController::class, 'me']);
    Route::get('/me/reports', [ReportController::class, 'myReports']);
    Route::get('/notifications', [NotificationController::class, 'index']);
    Route::post('/notifications/read', [NotificationController::class, 'read']);

    Route::middleware('role:pic,unit_head,technician,admin,leadership')->prefix('admin')->group(function () {
        Route::get('/reports', [AdminReportController::class, 'index']);
        Route::post('/reports/bulk', [AdminReportController::class, 'bulk']);
        Route::get('/reports/{report}', [AdminReportController::class, 'show']);
        Route::patch('/reports/{report}/status', [AdminReportController::class, 'updateStatus']);
        Route::post('/reports/{report}/status', [AdminReportController::class, 'updateStatus']);
        Route::post('/reports/{report}/assign', [AdminReportController::class, 'assign']);
        Route::post('/reports/{report}/comments', [AdminReportController::class, 'comment']);
        Route::post('/reports/{report}/proof', [AdminReportController::class, 'proof']);
        Route::post('/reports/{report}/task-link', [AdminReportController::class, 'taskLink']);
        Route::post('/reports/{report}/merge', [AdminReportController::class, 'merge']);
        Route::get('/staff', [AdminReportController::class, 'staff']);
        Route::get('/templates', [AdminReportController::class, 'templates']);
        Route::get('/assets/qr-sheet', [AdminCrudController::class, 'qrSheet']);
        Route::get('/assets/{id}', [AdminCrudController::class, 'assetDetail'])->whereNumber('id');
        Route::get('/{resource}', [AdminCrudController::class, 'index'])->whereIn('resource', ['assets', 'rooms', 'buildings', 'units', 'sla-policies', 'services']);
        Route::get('/master/templates', [AdminCrudController::class, 'index'])->defaults('resource', 'templates');
        Route::post('/{resource}', [AdminCrudController::class, 'store'])->whereIn('resource', ['assets', 'rooms', 'buildings', 'units', 'sla-policies', 'templates', 'services']);
        Route::put('/{resource}/{id}', [AdminCrudController::class, 'update'])->whereIn('resource', ['assets', 'rooms', 'buildings', 'units', 'sla-policies', 'templates', 'services']);
        Route::delete('/{resource}/{id}', [AdminCrudController::class, 'destroy'])->whereIn('resource', ['assets', 'rooms', 'buildings', 'units', 'sla-policies', 'templates', 'services']);
    });

    Route::middleware('role:leadership,admin,unit_head')->prefix('analytics')->group(function () {
        Route::get('/summary', [AnalyticsController::class, 'summary']);
        Route::get('/trend', [AnalyticsController::class, 'trend']);
        Route::get('/categories', [AnalyticsController::class, 'categories']);
        Route::get('/hotspots', [AnalyticsController::class, 'hotspots']);
        Route::get('/units', [AnalyticsController::class, 'units']);
        Route::get('/repeat-assets', [AnalyticsController::class, 'repeatAssets']);
        Route::get('/escalations', [AnalyticsController::class, 'escalations']);
        Route::get('/oldest', [AnalyticsController::class, 'oldest']);
        Route::get('/insights', [AnalyticsController::class, 'insights']);
        Route::post('/insights/generate', [AnalyticsController::class, 'generateInsight'])->middleware('throttle:10,1');
        Route::get('/export.csv', [AnalyticsController::class, 'export']);
    });

    Route::middleware('role:satgas')->prefix('satgas')->group(function () {
        Route::get('/reports', [SatgasController::class, 'index']);
        Route::get('/reports/{report}', [SatgasController::class, 'show']);
        Route::patch('/reports/{report}', [SatgasController::class, 'update']);
    });
});

<?php

namespace Tests\Feature;

use App\Models\AppNotification;
use App\Models\Report;
use App\Models\ReportEvent;
use App\Services\EscalationService;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;

class ReportLifecycleTest extends TuntasTestCase
{
    public function test_guest_can_create_report_with_sla_and_tracking_code(): void
    {
        $report = $this->submitReport();

        $this->assertSame('submitted', $report->status);
        $this->assertSame('Sarpras', $report->unit->name);
        $this->assertMatchesRegularExpression('/^TNT-\d{4}-\d{4}$/', $report->code);
        $this->assertMatchesRegularExpression('/^[A-Z2-9]{4}-[A-Z2-9]{4}$/', $report->tracking_code);
        // high urgency: 4h response, 24h resolve
        $this->assertEqualsWithDelta(4 * 3600, $report->created_at->diffInSeconds($report->sla_response_due_at), 5);
        $this->assertEqualsWithDelta(24 * 3600, $report->created_at->diffInSeconds($report->sla_resolve_due_at), 5);

        $this->getJson("/api/track/{$report->tracking_code}")
            ->assertOk()
            ->assertJsonPath('data.status', 'submitted')
            ->assertJsonPath('data.events.0.type', 'created');
    }

    public function test_report_requires_consent_and_matching_category(): void
    {
        $this->postJson('/api/reports', ['type' => 'facility', 'category' => 'AC / pendingin', 'title' => 'AC', 'description' => 'AC bocor parah', 'urgency' => 'low'])
            ->assertStatus(422)->assertJsonValidationErrors('consent');

        $this->postJson('/api/reports', ['type' => 'facility', 'category' => 'Legalisir', 'title' => 'Salah', 'description' => 'Kategori salah', 'urgency' => 'low', 'consent' => '1'])
            ->assertStatus(422)->assertJsonValidationErrors('category');
    }

    public function test_invalid_transitions_are_rejected(): void
    {
        $report = $this->submitReport();

        $this->staff()->patchJson("/api/admin/reports/{$report->id}/status", ['status' => 'closed'])
            ->assertStatus(422)->assertJsonValidationErrors('status');

        $this->staff()->patchJson("/api/admin/reports/{$report->id}/status", ['status' => 'rejected'])
            ->assertStatus(422)->assertJsonValidationErrors('reason');

        $this->staff()->patchJson("/api/admin/reports/{$report->id}/status", ['status' => 'verified'])->assertOk();
        $this->staff()->patchJson("/api/admin/reports/{$report->id}/status", ['status' => 'in_progress'])->assertOk();

        // Resolving needs a proof photo.
        $this->staff()->patchJson("/api/admin/reports/{$report->id}/status", ['status' => 'resolved'])
            ->assertStatus(422)->assertJsonValidationErrors('proof');

        $this->staff()->post("/api/admin/reports/{$report->id}/status", ['status' => 'resolved', 'proof' => UploadedFile::fake()->image('bukti.jpg')], ['Accept' => 'application/json'])
            ->assertOk()->assertJsonPath('data.status', 'resolved');

        $this->assertNotNull($report->fresh()->first_response_at);
        $this->assertSame(4, ReportEvent::where('report_id', $report->id)->where('type', 'status_changed')->count() + 1); // + created
    }

    public function test_reporter_confirms_or_reopens_and_auto_close_is_not_satisfaction(): void
    {
        $report = $this->submitReport();
        $report->attachments()->create(['kind' => 'resolution_proof', 'path' => 'x.jpg']);
        $report->update(['status' => 'in_progress']);

        $this->staff()->patchJson("/api/admin/reports/{$report->id}/status", ['status' => 'resolved'])->assertOk();
        $this->postJson("/api/track/{$report->tracking_code}/reopen", ['reason' => 'Masih menetes'])
            ->assertOk()->assertJsonPath('data.status', 'reopened');
        $this->assertSame(1, $report->fresh()->reopen_count);

        $this->staff()->patchJson("/api/admin/reports/{$report->id}/status", ['status' => 'in_progress'])->assertOk();
        $this->staff()->patchJson("/api/admin/reports/{$report->id}/status", ['status' => 'resolved'])->assertOk();
        $this->postJson("/api/track/{$report->tracking_code}/confirm", ['rating' => 5])
            ->assertOk()->assertJsonPath('data.status', 'closed')->assertJsonPath('data.rating', 5);
        $this->assertFalse($report->fresh()->auto_closed);

        // A second report resolved and ignored for 72h closes automatically.
        $other = $this->submitReport(['title' => 'Lampu mati', 'category' => 'Listrik & lampu', 'description' => 'Lampu kelas mati semua']);
        $other->attachments()->create(['kind' => 'resolution_proof', 'path' => 'y.jpg']);
        $other->update(['status' => 'resolved', 'resolved_at' => now()->subHours(73)]);
        app(EscalationService::class)->run();
        $other->refresh();
        $this->assertSame('closed', $other->status);
        $this->assertTrue($other->auto_closed);
        $this->assertNull($other->rating);
    }

    public function test_escalation_levels_follow_the_sla_clock(): void
    {
        $report = $this->submitReport(); // high: response due in 4h
        $escalation = app(EscalationService::class);

        Carbon::setTestNow(now()->addHours(3)->addMinutes(5)); // 77% of 4h
        $escalation->run();
        $this->assertSame(1, $report->fresh()->escalation_level);

        Carbon::setTestNow(now()->addHour()); // > 100%
        $escalation->run();
        $this->assertSame(2, $report->fresh()->escalation_level);

        Carbon::setTestNow(now()->addHours(2)); // > 150%
        $escalation->run();
        $this->assertSame(3, $report->fresh()->escalation_level);

        $this->assertSame(1, $report->events()->where('type', 'reminder')->count());
        $this->assertSame(2, $report->events()->where('type', 'escalated')->count());
        $this->assertGreaterThan(0, $this->users['leadership']->id ? AppNotification::where('user_id', $this->users['leadership']->id)->count() : 0);
        Carbon::setTestNow();
    }

    public function test_waiting_budget_pauses_the_sla_clock(): void
    {
        $report = $this->submitReport();
        $this->staff()->patchJson("/api/admin/reports/{$report->id}/status", ['status' => 'verified'])->assertOk();
        $due = $report->fresh()->sla_resolve_due_at;

        $this->staff()->patchJson("/api/admin/reports/{$report->id}/status", ['status' => 'waiting_budget', 'message' => 'Pengajuan dana'])->assertOk();
        Carbon::setTestNow(now()->addHours(48));
        app(EscalationService::class)->run();
        $this->assertSame(0, $report->fresh()->escalation_level, 'Paused reports must not escalate');

        $this->staff()->patchJson("/api/admin/reports/{$report->id}/status", ['status' => 'assigned'])->assertOk();
        $resumed = $report->fresh();
        $this->assertNull($resumed->sla_paused_at);
        $this->assertEqualsWithDelta(48 * 3600, $due->diffInSeconds($resumed->sla_resolve_due_at), 10);
        Carbon::setTestNow();
    }
}

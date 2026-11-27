<?php

namespace Tests\Feature;

use App\Models\Report;
use Illuminate\Http\UploadedFile;

class PrivacyAndAccessTest extends TuntasTestCase
{
    public function test_staff_never_see_anonymous_reporter_identity(): void
    {
        $anon = $this->submitReport(['is_anonymous' => true], $this->users['student']);
        $named = $this->submitReport(['is_anonymous' => false, 'title' => 'Lampu mati', 'category' => 'Listrik & lampu', 'description' => 'Lampu di kelas mati'], $this->users['student']);

        $this->staff()->getJson("/api/admin/reports/{$anon->id}")->assertOk()->assertJsonPath('data.reporter', null);
        $this->staff()->getJson("/api/admin/reports/{$named->id}")->assertOk()->assertJsonPath('data.reporter.name', 'Student Test');

        $list = $this->staff()->getJson('/api/admin/reports')->assertOk()->json('data');
        $row = collect($list)->firstWhere('id', $anon->id);
        $this->assertNull($row['reporter']);
        $this->assertStringNotContainsString('Student Test', json_encode($row));
        // Staff never get the tracking code (it is the reporter's key).
        $this->assertNull($row['tracking_code']);
    }

    public function test_sensitive_reports_are_only_visible_to_satgas(): void
    {
        $report = $this->submitReport([
            'type' => 'sensitive', 'category' => 'Perundungan', 'title' => 'Perundungan', 'urgency' => 'high',
            'description' => 'Saya dirundung di grup angkatan', 'room_id' => null, 'asset_id' => null, 'is_anonymous' => true,
        ], $this->users['student']);

        $this->assertNull($report->reporter_id, 'Anonymous sensitive reports are not linked to the account');
        $this->assertNull($report->description);
        $this->assertNotSame('Saya dirundung di grup angkatan', $report->getRawOriginal('sensitive_description'), 'Stored encrypted');
        $this->assertSame('Satgas PPKPT', $report->unit->name);

        foreach (['pic', 'admin', 'leadership'] as $role) {
            $this->staff($role)->getJson("/api/admin/reports/{$report->id}")->assertForbidden();
            $ids = collect($this->staff($role)->getJson('/api/admin/reports?status=all')->json('data'))->pluck('id');
            $this->assertNotContains($report->id, $ids);
        }
        $this->staff('pic')->getJson('/api/satgas/reports')->assertForbidden();

        $this->getJson('/api/public/reports')->assertOk();
        $this->assertNotContains($report->id, collect($this->getJson('/api/public/reports')->json('data'))->pluck('id'));
        $this->getJson("/api/public/reports/{$report->id}")->assertNotFound();

        $this->staff('satgas')->getJson("/api/satgas/reports/{$report->id}")
            ->assertOk()->assertJsonPath('data.description', 'Saya dirundung di grup angkatan')->assertJsonPath('data.reporter', null);
        $this->staff('leadership')->getJson('/api/analytics/summary')->assertOk()->assertJsonPath('data.total', 0);
    }

    public function test_technician_task_link_without_login(): void
    {
        $report = $this->submitReport();
        $link = $this->staff()->postJson("/api/admin/reports/{$report->id}/task-link")->assertOk();
        $token = $link->json('data.token');
        $this->assertStringStartsWith('https://wa.me/?text=', $link->json('data.whatsapp_url'));

        $this->getJson("/api/task/{$token}")->assertOk()->assertJsonPath('data.can_start', true);
        $this->postJson("/api/task/{$token}/start")->assertOk()->assertJsonPath('data.report.status', 'in_progress');
        $this->postJson("/api/task/{$token}/finish")->assertStatus(422);
        $this->post("/api/task/{$token}/finish", ['photo' => UploadedFile::fake()->image('ok.jpg')], ['Accept' => 'application/json'])
            ->assertOk()->assertJsonPath('data.report.status', 'resolved');

        // Single use.
        $this->postJson("/api/task/{$token}/start")->assertStatus(410);
        $this->assertSame('resolved', Report::find($report->id)->status);
        $this->getJson('/api/task/not-a-token')->assertNotFound();
    }

    public function test_duplicate_detection_and_me_too(): void
    {
        $original = $this->submitReport();

        $matches = $this->postJson('/api/reports/check-duplicates', [
            'description' => 'AC bocor menetes ke meja', 'category' => 'AC / pendingin', 'room_id' => $this->room->id, 'asset_id' => $this->asset->id,
        ])->assertOk()->json('data');
        $this->assertSame($original->id, $matches[0]['id']);
        $this->assertGreaterThanOrEqual(0.35, $matches[0]['score']);

        $this->postJson("/api/reports/{$original->id}/me-too")->assertOk()->assertJsonPath('data.supporters_count', 1);
        $this->postJson("/api/reports/{$original->id}/me-too")->assertOk()->assertJsonPath('data.already', true)->assertJsonPath('data.supporters_count', 1);

        $unrelated = $this->postJson('/api/reports/check-duplicates', ['description' => 'Legalisir ijazah belum jadi'])->json('data');
        $this->assertEmpty($unrelated);
    }

    public function test_triage_falls_back_to_rules_without_api_key(): void
    {
        $this->postJson('/api/reports/triage', ['description' => 'Stop kontak berasap dan bau gosong di lab'])
            ->assertOk()
            ->assertJsonPath('data.source', 'rules')
            ->assertJsonPath('data.safety_risk', true)
            ->assertJsonPath('data.urgency', 'critical')
            ->assertJsonPath('data.unit', 'Sarpras');

        $this->postJson('/api/reports/triage', ['description' => 'Saya dilecehkan oleh senior di sekretariat'])
            ->assertOk()->assertJsonPath('data.type', 'sensitive')->assertJsonPath('data.unit', 'Satgas PPKPT');
    }

    public function test_public_accountability_board_is_open_and_excludes_sensitive(): void
    {
        $this->submitReport();
        $this->getJson('/api/public/accountability')->assertOk()
            ->assertJsonStructure(['data' => ['units' => [['unit', 'on_time_rate', 'median_response_seconds', 'avg_rating', 'open', 'oldest_open', 'badges']], 'buildings', 'totals']]);
        $names = collect($this->getJson('/api/public/accountability')->json('data.units'))->pluck('unit.name');
        $this->assertNotContains('Satgas PPKPT', $names);
    }
}

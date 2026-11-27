<?php

namespace Tests\Feature;

use App\Models\Building;
use App\Models\Report;
use Database\Seeders\CampusBuildingsSeeder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;

class PhotoAndLocationTest extends TuntasTestCase
{
    /** @param array<string, mixed> $overrides */
    private function postReport(array $overrides): TestResponse
    {
        return $this->post('/api/reports', array_merge([
            'type' => 'facility', 'category' => 'Listrik & lampu', 'title' => 'Lampu mati', 'urgency' => 'medium', 'consent' => '1',
        ], $overrides), ['Accept' => 'application/json']);
    }

    public function test_report_can_be_sent_with_photos_and_no_text(): void
    {
        $this->postReport([
            'room_id' => $this->room->id,
            'photos' => [UploadedFile::fake()->image('satu.jpg', 2400, 1800), UploadedFile::fake()->image('dua.png')],
        ])->assertCreated();

        $report = Report::with('attachments')->latest('id')->first();
        $this->assertCount(2, $report->attachments);
        $report->attachments->each(fn ($a) => Storage::disk('public')->assertExists($a->path));
    }

    public function test_report_needs_a_photo_or_a_description(): void
    {
        $this->postReport(['room_id' => $this->room->id])->assertStatus(422)->assertJsonValidationErrors('description');
        $this->postJson('/api/reports/triage', [])->assertStatus(422)->assertJsonValidationErrors('description');
        $this->post('/api/reports/triage', ['photo' => UploadedFile::fake()->image('a.jpg')], ['Accept' => 'application/json'])->assertOk();
    }

    public function test_reporter_types_the_room_for_buildings_without_registered_rooms(): void
    {
        $building = Building::create(['code' => 'GDA', 'name' => 'Gedung A']);

        $this->postReport(['building_id' => $building->id, 'description' => 'Lampu kelas mati'])
            ->assertStatus(422)->assertJsonValidationErrors('location_note');

        $this->postReport(['building_id' => $building->id, 'description' => 'Lampu kelas mati', 'location_note' => 'Lab Metrologi, lantai 2'])
            ->assertCreated();

        $report = Report::latest('id')->first();
        $this->assertSame('Gedung A · Lab Metrologi, lantai 2', $report->locationLabel());
        $this->getJson("/api/track/{$report->tracking_code}")->assertOk()->assertJsonPath('data.location.note', 'Lab Metrologi, lantai 2');
    }

    public function test_building_seeder_only_adds_what_is_missing(): void
    {
        $this->seed(CampusBuildingsSeeder::class);
        $count = Building::count();
        $this->seed(CampusBuildingsSeeder::class);

        $this->assertSame($count, Building::count());
        $this->assertSame('Gedung Fakultas Teknik', Building::where('code', 'FT')->value('name'));
        $this->assertSame(4, Building::where('code', 'PUT')->first()->floors()->count());
        $this->assertSame(0, Building::where('code', 'GDQ')->first()->floors()->count());
    }
}

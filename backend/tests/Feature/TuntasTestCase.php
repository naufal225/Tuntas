<?php

namespace Tests\Feature;

use App\Models\Asset;
use App\Models\Building;
use App\Models\Floor;
use App\Models\Report;
use App\Models\Room;
use App\Models\SlaPolicy;
use App\Models\Unit;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** Small fixture: one building, one room, one AC, units and one user per role. */
abstract class TuntasTestCase extends TestCase
{
    use RefreshDatabase;

    protected Room $room;

    protected Asset $asset;

    /** @var array<string, User> */
    protected array $users = [];

    /** @var array<string, Unit> */
    protected array $units = [];

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');

        foreach (['Sarpras', 'Kebersihan', 'BAAK', 'UPT TIK', 'Keamanan', 'Satgas PPKPT'] as $name) {
            $this->units[$name] = Unit::create(['name' => $name, 'slug' => str($name)->slug()]);
        }
        foreach ([['critical', 1, 8], ['high', 4, 24], ['medium', 8, 72], ['low', 24, 168]] as [$u, $resp, $res]) {
            SlaPolicy::create(['urgency' => $u, 'response_hours' => $resp, 'resolve_hours' => $res]);
        }

        $building = Building::create(['code' => 'FT', 'name' => 'Gedung Fakultas Teknik', 'lat' => -6.36, 'lng' => 106.82]);
        $floor = Floor::create(['building_id' => $building->id, 'name' => 'Lantai 2', 'level' => 2]);
        $this->room = Room::create(['building_id' => $building->id, 'floor_id' => $floor->id, 'code' => 'FT-204', 'name' => 'Kelas 2.04']);
        $this->asset = Asset::create(['code' => 'AC-FT204-01', 'name' => 'AC Kelas 2.04', 'type' => 'ac', 'room_id' => $this->room->id]);

        $make = fn (string $role, ?string $unit = null) => User::create([
            'name' => ucfirst($role).' Test', 'email' => "$role@test.local", 'password' => 'password',
            'role' => $role, 'unit_id' => $unit ? $this->units[$unit]->id : null,
        ]);
        $this->users = [
            'student' => $make('student'),
            'pic' => $make('pic', 'Sarpras'),
            'unit_head' => $make('unit_head', 'Sarpras'),
            'technician' => $make('technician', 'Sarpras'),
            'leadership' => $make('leadership'),
            'satgas' => $make('satgas', 'Satgas PPKPT'),
            'admin' => $make('admin'),
        ];
    }

    /** @param array<string, mixed> $overrides */
    protected function submitReport(array $overrides = [], ?User $as = null): Report
    {
        $request = $as ? $this->actingAs($as, 'sanctum') : $this;
        $response = $request->postJson('/api/reports', array_merge([
            'type' => 'facility',
            'category' => 'AC / pendingin',
            'title' => 'AC bocor',
            'description' => 'AC bocor, air menetes ke meja depan.',
            'urgency' => 'high',
            'room_id' => $this->room->id,
            'asset_id' => $this->asset->id,
            'consent' => '1',
        ], $overrides));
        $response->assertCreated();

        return Report::where('code', $response->json('data.code'))->firstOrFail();
    }

    protected function staff(string $role = 'pic'): static
    {
        return $this->actingAs($this->users[$role], 'sanctum');
    }
}

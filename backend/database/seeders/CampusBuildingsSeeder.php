<?php

namespace Database\Seeders;

use App\Models\Building;
use App\Models\Floor;
use Illuminate\Database\Seeder;

/**
 * Adds the buildings in config/campus.php that are not in the database yet.
 * Safe on a live database: it never updates or deletes existing rows.
 *
 *   php artisan db:seed --class=CampusBuildingsSeeder
 */
class CampusBuildingsSeeder extends Seeder
{
    public function run(): void
    {
        foreach (config('campus.buildings') as $data) {
            $building = Building::firstOrCreate(
                ['code' => $data['code']],
                ['name' => $data['name'], 'lat' => $data['lat'] ?? null, 'lng' => $data['lng'] ?? null],
            );

            for ($level = 1; $level <= ($data['floors'] ?? 0); $level++) {
                Floor::firstOrCreate(
                    ['building_id' => $building->id, 'level' => $level],
                    ['name' => 'Lantai '.$level],
                );
            }
        }
    }
}

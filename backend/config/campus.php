<?php

// Fictional campus used by the seeder. Replace freely; coordinates are
// placed around an arbitrary point so the map has something to draw.
return [
    'name' => env('CAMPUS_NAME', 'Kampus Contoh'),
    // Centre of the PNJ campus (OpenStreetMap: "Politeknik Negeri Jakarta").
    'center' => ['lat' => -6.371685, 'lng' => 106.824590],
    'zoom' => 18,

    'emergency_contacts' => [
        ['label' => 'Satgas PPKPT', 'value' => '0812-0000-1111', 'note' => 'Senin-Jumat 08.00-16.00'],
        ['label' => 'Pos Keamanan Kampus (24 jam)', 'value' => '0812-0000-2222', 'note' => 'Darurat fisik di area kampus'],
        ['label' => 'SAPA 129 (KemenPPPA)', 'value' => '129', 'note' => 'Layanan pengaduan kekerasan, nasional'],
        ['label' => 'Polisi', 'value' => '110', 'note' => 'Bila ada bahaya langsung'],
    ],

    // Politeknik Negeri Jakarta. Coordinates: building centroids from OpenStreetMap
    // (contributors, ODbL). 'floors' => 0 means the floor count is not known; rooms
    // of those buildings are typed by the reporter.
    'buildings' => [
        ['code' => 'PUT', 'name' => 'Gedung Pusat Unggulan Teknologi (PUT)', 'lat' => -6.372712, 'lng' => 106.826119, 'floors' => 4],
        ['code' => 'GDA', 'name' => 'Gedung A', 'lat' => -6.371372, 'lng' => 106.823566, 'floors' => 0],
        ['code' => 'GDY', 'name' => 'Gedung Y', 'lat' => null, 'lng' => null, 'floors' => 0],
        ['code' => 'GDK', 'name' => 'Gedung K', 'lat' => -6.371843, 'lng' => 106.825113, 'floors' => 0],
        ['code' => 'GDL', 'name' => 'Gedung L', 'lat' => -6.372177, 'lng' => 106.825059, 'floors' => 0],
        ['code' => 'GDM', 'name' => 'Gedung M', 'lat' => -6.372484, 'lng' => 106.824917, 'floors' => 0],
        ['code' => 'GDQ', 'name' => 'Gedung Q', 'lat' => -6.370863, 'lng' => 106.824617, 'floors' => 0],
        ['code' => 'GSG', 'name' => 'Gedung Serba Guna', 'lat' => -6.370503, 'lng' => 106.823607, 'floors' => 2],
        // OpenStreetMap labels this building "Gedung Y, Perpustakaan".
        ['code' => 'PERP', 'name' => 'Perpustakaan Pusat', 'lat' => -6.372038, 'lng' => 106.826102, 'floors' => 0],
        ['code' => 'MSJ', 'name' => "Masjid Darul 'Ilmi", 'lat' => -6.371778, 'lng' => 106.822971, 'floors' => 2],
        ['code' => 'PKR', 'name' => 'Gedung Parkir & Poliklinik', 'lat' => -6.371374, 'lng' => 106.824861, 'floors' => 0],
        ['code' => 'PGW', 'name' => 'Pusat Kegiatan Mahasiswa (Pusgiwa)', 'lat' => -6.371099, 'lng' => 106.822767, 'floors' => 0],
    ],
];

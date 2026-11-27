<?php

// Fictional campus used by the seeder. Replace freely; coordinates are
// placed around an arbitrary point so the map has something to draw.
return [
    'name' => env('CAMPUS_NAME', 'Kampus Contoh'),
    'center' => ['lat' => -6.3612, 'lng' => 106.8270],
    'zoom' => 17,

    'emergency_contacts' => [
        ['label' => 'Satgas PPKPT', 'value' => '0812-0000-1111', 'note' => 'Senin-Jumat 08.00-16.00'],
        ['label' => 'Pos Keamanan Kampus (24 jam)', 'value' => '0812-0000-2222', 'note' => 'Darurat fisik di area kampus'],
        ['label' => 'SAPA 129 (KemenPPPA)', 'value' => '129', 'note' => 'Layanan pengaduan kekerasan, nasional'],
        ['label' => 'Polisi', 'value' => '110', 'note' => 'Bila ada bahaya langsung'],
    ],

    'buildings' => [
        ['code' => 'REK', 'name' => 'Gedung Rektorat', 'lat' => -6.3605, 'lng' => 106.8262, 'floors' => 4],
        ['code' => 'FT', 'name' => 'Gedung Fakultas Teknik', 'lat' => -6.3618, 'lng' => 106.8248, 'floors' => 4],
        ['code' => 'FEB', 'name' => 'Gedung Ekonomi & Bisnis', 'lat' => -6.3627, 'lng' => 106.8281, 'floors' => 3],
        ['code' => 'PERP', 'name' => 'Perpustakaan Pusat', 'lat' => -6.3599, 'lng' => 106.8284, 'floors' => 3],
        ['code' => 'GSG', 'name' => 'Gedung Serba Guna', 'lat' => -6.3622, 'lng' => 106.8298, 'floors' => 2],
        ['code' => 'ASR', 'name' => 'Asrama Mahasiswa', 'lat' => -6.3636, 'lng' => 106.8259, 'floors' => 3],
    ],
];

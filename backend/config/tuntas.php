<?php

return [
    'frontend_url' => rtrim(env('FRONTEND_URL', 'http://localhost:5173'), '/'),
    'demo_mode' => (bool) env('DEMO_MODE', false),

    'ai' => [
        'api_key' => env('ANTHROPIC_API_KEY'),
        'model' => env('AI_MODEL', 'claude-haiku-5-5'),
        'insight_model' => env('AI_INSIGHT_MODEL', 'claude-sonnet-5-5'),
        'timeout' => (int) env('AI_TIMEOUT', 12),
        'endpoint' => env('AI_ENDPOINT', 'https://api.anthropic.com/v1/messages'),
    ],

    'telegram' => [
        'token' => env('TELEGRAM_BOT_TOKEN'),
        'webhook_secret' => env('TELEGRAM_WEBHOOK_SECRET'),
    ],

    // Duplicate detection: "pgsql" uses pg_trgm similarity(); "generic" is a PHP fallback.
    'duplicates' => [
        'driver' => env('DUPLICATE_DRIVER', 'auto'),
        'threshold' => 0.35,
        'window_days' => 30,
    ],

    'auto_close_hours' => 72,
    'task_link_hours' => 48,

    // Escalation thresholds as a fraction of the active SLA window.
    'escalation' => [
        1 => 0.75, // reminder to PIC
        2 => 1.00, // breach: unit head
        3 => 1.50, // leadership
    ],

    'categories' => [
        'facility' => [
            ['name' => 'AC / pendingin', 'unit' => 'Sarpras'],
            ['name' => 'Listrik & lampu', 'unit' => 'Sarpras'],
            ['name' => 'Proyektor & AV', 'unit' => 'UPT TIK'],
            ['name' => 'Jaringan & WiFi', 'unit' => 'UPT TIK'],
            ['name' => 'Toilet & air', 'unit' => 'Sarpras'],
            ['name' => 'Furnitur', 'unit' => 'Sarpras'],
            ['name' => 'Bangunan (atap, dinding, lantai)', 'unit' => 'Sarpras'],
            ['name' => 'Lift & aksesibilitas', 'unit' => 'Sarpras'],
            ['name' => 'Keamanan (CCTV, kunci, pagar)', 'unit' => 'Keamanan'],
        ],
        'cleanliness' => [
            ['name' => 'Sampah menumpuk', 'unit' => 'Kebersihan'],
            ['name' => 'Toilet kotor', 'unit' => 'Kebersihan'],
            ['name' => 'Ruang kelas kotor', 'unit' => 'Kebersihan'],
            ['name' => 'Hama (tikus, kecoa)', 'unit' => 'Kebersihan'],
            ['name' => 'Genangan & drainase', 'unit' => 'Kebersihan'],
        ],
        'admin_service' => [
            ['name' => 'Legalisir', 'unit' => 'BAAK'],
            ['name' => 'Surat keterangan', 'unit' => 'BAAK'],
            ['name' => 'KRS / perwalian', 'unit' => 'BAAK'],
            ['name' => 'Nilai / KHS', 'unit' => 'BAAK'],
            ['name' => 'Beasiswa', 'unit' => 'BAAK'],
            ['name' => 'UKT / pembayaran', 'unit' => 'BAAK'],
            ['name' => 'Layanan lainnya', 'unit' => 'BAAK'],
        ],
        'sensitive' => [
            ['name' => 'Perundungan', 'unit' => 'Satgas PPKPT'],
            ['name' => 'Pelecehan seksual', 'unit' => 'Satgas PPKPT'],
            ['name' => 'Kekerasan', 'unit' => 'Satgas PPKPT'],
            ['name' => 'Ancaman keamanan', 'unit' => 'Satgas PPKPT'],
            ['name' => 'Diskriminasi', 'unit' => 'Satgas PPKPT'],
        ],
    ],
];

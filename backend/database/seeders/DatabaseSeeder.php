<?php

namespace Database\Seeders;

use App\Models\AdminService;
use App\Models\Asset;
use App\Models\Building;
use App\Models\ReplyTemplate;
use App\Models\Report;
use App\Models\ReportEvent;
use App\Models\Room;
use App\Models\SlaPolicy;
use App\Models\Unit;
use App\Models\User;
use App\Services\EscalationService;
use App\Services\InsightService;
use App\Services\PriorityScorer;
use Database\Seeders\Support\PlaceholderImage;
use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * Fictional, deliberately dramatic campus data (90 days):
 * - FT and the dormitory are hotspots; AC-PUT204-01 breaks again and again
 * - UPT TIK is fast and reliable; Kebersihan often breaches its SLA
 * - waiting_budget, rejected (with reasons), reopened, duplicates, auto-closed
 * - several reports escalated right now
 */
class DatabaseSeeder extends Seeder
{
    /** @var array<string, Unit> */
    private array $units = [];

    /** @var array<string, User> */
    private array $staff = [];

    /** @var list<User> */
    private array $students = [];

    /** @var array<string, string> type => stored path */
    private array $images = [];

    private int $seq = 0;

    /** Per-unit behaviour: response speed factor, breach probability, rating mean. */
    private const PROFILE = [
        'UPT TIK' => ['speed' => 0.3, 'breach' => 0.05, 'rating' => 4.6],
        'Sarpras' => ['speed' => 0.6, 'breach' => 0.22, 'rating' => 4.0],
        'Kebersihan' => ['speed' => 1.4, 'breach' => 0.5, 'rating' => 3.1],
        'BAAK' => ['speed' => 0.7, 'breach' => 0.15, 'rating' => 3.9],
        'Keamanan' => ['speed' => 0.4, 'breach' => 0.1, 'rating' => 4.3],
        'Satgas PPKPT' => ['speed' => 0.3, 'breach' => 0.05, 'rating' => 4.5],
    ];

    public function run(): void
    {
        mt_srand(20261127);
        $this->seedUnitsAndUsers();
        $this->seedCampus();
        $this->seedPolicies();
        $this->seedServices();
        $this->seedTemplates();
        $this->seedImages();
        $this->seedReports();
        // Settle the clock once (auto-close stale resolved reports, top up escalation levels).
        app(EscalationService::class)->run();
        app(InsightService::class)->generate();
    }

    private function seedUnitsAndUsers(): void
    {
        foreach ([
            ['Sarpras', 'Sarana & prasarana: bangunan, listrik, AC, toilet, furnitur'],
            ['Kebersihan', 'Kebersihan gedung dan lingkungan kampus'],
            ['BAAK', 'Biro Administrasi Akademik & Kemahasiswaan'],
            ['UPT TIK', 'Jaringan, WiFi, proyektor, dan perangkat AV'],
            ['Keamanan', 'Keamanan kampus, CCTV, akses gedung'],
            ['Satgas PPKPT', 'Satuan Tugas Pencegahan dan Penanganan Kekerasan di Perguruan Tinggi'],
        ] as [$name, $desc]) {
            $this->units[$name] = Unit::create(['name' => $name, 'slug' => Str::slug($name), 'description' => $desc]);
        }

        $make = fn (string $key, string $name, string $email, string $role, ?string $unit = null, ?string $phone = null) => $this->staff[$key] = User::create([
            'name' => $name, 'email' => $email, 'password' => 'password', 'role' => $role,
            'unit_id' => $unit ? $this->units[$unit]->id : null, 'phone' => $phone,
        ]);

        $this->students[] = User::create(['name' => 'Nadia Putri', 'email' => 'mahasiswa@tuntas.test', 'password' => 'password', 'role' => 'student', 'nim' => '2207411023']);
        $make('pic_sarpras', 'Bagas (PIC Sarpras)', 'pic.sarpras@tuntas.test', 'pic', 'Sarpras', '081200000101');
        $make('pic_kebersihan', 'Wulan (PIC Kebersihan)', 'pic.kebersihan@tuntas.test', 'pic', 'Kebersihan', '081200000102');
        $make('pic_baak', 'Sari (Admin BAAK)', 'admin.baak@tuntas.test', 'pic', 'BAAK', '081200000103');
        $make('pic_tik', 'Yoga (PIC UPT TIK)', 'pic.tik@tuntas.test', 'pic', 'UPT TIK', '081200000104');
        $make('pic_keamanan', 'Hendra (PIC Keamanan)', 'pic.keamanan@tuntas.test', 'pic', 'Keamanan', '081200000105');
        $make('head_sarpras', 'Ir. Rahmat (Kepala Sarpras)', 'kepala.unit@tuntas.test', 'unit_head', 'Sarpras');
        $make('head_kebersihan', 'Dewi (Kepala Kebersihan)', 'kepala.kebersihan@tuntas.test', 'unit_head', 'Kebersihan');
        $make('tech', 'Pak Joko (Teknisi AC & Listrik)', 'teknisi@tuntas.test', 'technician', 'Sarpras', '081200000201');
        $make('tech2', 'Pak Udin (Teknisi Bangunan)', 'teknisi2@tuntas.test', 'technician', 'Sarpras', '081200000202');
        $make('tech_clean', 'Bu Tini (Petugas Kebersihan)', 'petugas.kebersihan@tuntas.test', 'technician', 'Kebersihan', '081200000203');
        $make('tech_tik', 'Rizky (Teknisi Jaringan)', 'teknisi.tik@tuntas.test', 'technician', 'UPT TIK', '081200000204');
        $make('leader', 'Prof. Hartono (Wakil Rektor II)', 'pimpinan@tuntas.test', 'leadership');
        $make('satgas', 'Tim Satgas PPKPT', 'satgas@tuntas.test', 'satgas', 'Satgas PPKPT');
        $make('admin', 'Admin Kampus', 'admin@tuntas.test', 'admin');

        $this->units['Sarpras']->update(['head_user_id' => $this->staff['head_sarpras']->id]);
        $this->units['Kebersihan']->update(['head_user_id' => $this->staff['head_kebersihan']->id]);

        $names = ['Raka Aditya', 'Salsa Ramadhani', 'Fajar Nugroho', 'Intan Permata', 'Bima Saputra', 'Citra Lestari', 'Gilang Ramadhan', 'Tasya Maharani', 'Yusuf Hidayat', 'Ayu Kartika', 'Rendi Kurniawan', 'Melati Anggraini', 'Arif Wicaksono', 'Putri Amelia'];
        foreach ($names as $i => $name) {
            $this->students[] = User::create([
                'name' => $name, 'email' => 'mhs'.($i + 1).'@tuntas.test', 'password' => 'password',
                'role' => 'student', 'nim' => '22074'.str_pad((string) (11100 + $i * 7), 5, '0', STR_PAD_LEFT),
            ]);
        }
    }

    private function seedCampus(): void
    {
        // Demo rooms (fictional) inside buildings whose floor count is known. Other
        // buildings have no registered rooms: reporters type the room themselves.
        $roomPlan = [
            'PUT' => [[1, '101', 'Lab Komputer 1', 'lab', false], [1, '102', 'Lab Elektronika', 'lab', false], [1, 'T1', 'Toilet Lt.1', 'toilet', true], [1, 'KAN', 'Kantin PUT', 'kantin', true], [2, '201', 'Kelas 2.01', 'kelas', false], [2, '204', 'Kelas 2.04', 'kelas', false], [2, '205', 'Kelas 2.05', 'kelas', false], [2, 'T2', 'Toilet Lt.2', 'toilet', true], [2, 'KOR', 'Koridor Lt.2', 'koridor', true], [3, '301', 'Kelas 3.01', 'kelas', false], [3, '302', 'Lab Multimedia', 'lab', false], [3, 'T3', 'Toilet Lt.3', 'toilet', true], [4, '401', 'Ruang Kuliah Umum', 'aula', true], [4, '402', 'Ruang Dosen', 'dosen', false]],
            'GSG' => [[1, 'AULA', 'Aula Utama', 'aula', true], [1, 'KOP', 'Koperasi Karyawan', 'layanan', true], [1, 'T1', 'Toilet Lt.1', 'toilet', true], [2, 'LAB', 'Lab Komputer', 'lab', false], [2, 'UKM', 'Sekretariat UKM', 'ukm', false], [2, 'T2', 'Toilet Lt.2', 'toilet', true]],
            'MSJ' => [[1, 'UTM', 'Ruang Salat Utama', 'ibadah', true], [1, 'WPA', 'Tempat Wudu Putra', 'toilet', true], [1, 'WPI', 'Tempat Wudu Putri', 'toilet', true], [2, 'ATS', 'Ruang Salat Lt.2', 'ibadah', true]],
        ];

        $this->call(CampusBuildingsSeeder::class);

        foreach (Building::with('floors')->orderBy('id')->get() as $building) {
            $floors = $building->floors->keyBy('level');
            foreach ($roomPlan[$building->code] ?? [] as [$level, $suffix, $name, $kind, $public]) {
                $room = Room::create([
                    'building_id' => $building->id, 'floor_id' => $floors[$level]->id,
                    'code' => $building->code.'-'.$suffix, 'name' => $name, 'kind' => $kind, 'is_public_area' => $public,
                ]);
                $this->seedAssetsFor($room, $building->code.$suffix);
            }
        }
    }

    private function seedAssetsFor(Room $room, string $tag): void
    {
        $plan = match ($room->kind) {
            'kelas', 'rapat' => [['ac', 'AC', 2], ['projector', 'Proyektor', 1], ['lamp', 'Lampu', 1]],
            'lab', 'diskusi', 'dosen', 'aula', 'baca', 'belajar', 'studio' => [['ac', 'AC', 1], ['projector', 'Proyektor', in_array($room->kind, ['lab', 'aula', 'diskusi'], true) ? 1 : 0], ['wifi', 'WiFi AP', 1]],
            'toilet' => [['toilet', 'Kloset', 2], ['lamp', 'Lampu', 1]],
            'koridor', 'layanan', 'kantin' => [['wifi', 'WiFi AP', 1], ['lamp', 'Lampu', 1]],
            'lift' => [['lift', 'Lift', 1]],
            'ukm', 'ibadah', 'olahraga', 'dapur' => [['lamp', 'Lampu', 1], ['ac', 'AC', $room->kind === 'ibadah' ? 1 : 0]],
            default => [['lamp', 'Lampu', 1]],
        };
        $prefix = ['ac' => 'AC', 'projector' => 'PRJ', 'lamp' => 'LMP', 'wifi' => 'AP', 'toilet' => 'WC', 'lift' => 'LFT'];
        foreach ($plan as [$type, $label, $count]) {
            for ($i = 1; $i <= $count; $i++) {
                Asset::create([
                    'code' => $prefix[$type].'-'.$tag.'-'.str_pad((string) $i, 2, '0', STR_PAD_LEFT),
                    'name' => (str_starts_with($room->name, $label) ? $room->name : $label.' '.$room->name).($count > 1 ? ' #'.$i : ''),
                    'type' => $type,
                    'room_id' => $room->id,
                    'installed_at' => now()->subYears(mt_rand(1, 9))->subDays(mt_rand(0, 300))->toDateString(),
                ]);
            }
        }
    }

    private function seedPolicies(): void
    {
        foreach ([['critical', 1, 8], ['high', 4, 24], ['medium', 8, 72], ['low', 24, 168]] as [$u, $resp, $res]) {
            SlaPolicy::create(['type' => null, 'urgency' => $u, 'response_hours' => $resp, 'resolve_hours' => $res, 'escalation' => [0.75, 1.0, 1.5]]);
        }
        // Cleanliness is expected to be handled faster than repairs.
        SlaPolicy::create(['type' => 'cleanliness', 'urgency' => 'medium', 'response_hours' => 4, 'resolve_hours' => 24, 'escalation' => [0.75, 1.0, 1.5]]);
        SlaPolicy::create(['type' => 'cleanliness', 'urgency' => 'high', 'response_hours' => 2, 'resolve_hours' => 8, 'escalation' => [0.75, 1.0, 1.5]]);
        SlaPolicy::create(['type' => 'sensitive', 'urgency' => 'high', 'response_hours' => 2, 'resolve_hours' => 72, 'escalation' => [0.75, 1.0, 1.5]]);
    }

    private function seedServices(): void
    {
        $baak = $this->units['BAAK']->id;
        $services = [
            ['Legalisir Ijazah & Transkrip', 'Legalisir', 'Pengesahan salinan ijazah dan transkrip untuk keperluan kerja atau studi lanjut.', ['Ajukan lewat loket BAAK atau formulir online.', 'Bayar biaya legalisir di bank mitra.', 'Serahkan bukti bayar dan salinan dokumen.', 'Ambil dokumen sesuai estimasi.'], ['Fotokopi ijazah (maks. 10 lembar)', 'Fotokopi transkrip', 'Bukti pembayaran', 'KTM atau KTP'], 3, 'Gedung Rektorat Lt.1, Loket 3'],
            ['Surat Keterangan Aktif Kuliah', 'Surat keterangan', 'Surat resmi bahwa kamu terdaftar aktif pada semester berjalan (tunjangan orang tua, beasiswa, dll.).', ['Pastikan status KRS semester ini sudah disetujui.', 'Isi formulir permohonan.', 'Surat ditandatangani Wakil Dekan.', 'Unduh atau ambil di loket.'], ['KTM', 'Bukti KRS semester berjalan', 'Bukti lunas UKT'], 2, 'Layanan Terpadu, Gedung Rektorat Lt.1'],
            ['Perubahan KRS / Perwalian', 'KRS / perwalian', 'Bantuan saat KRS tidak bisa disimpan, kelas penuh, atau dosen wali belum menyetujui.', ['Cek jadwal perubahan KRS di kalender akademik.', 'Hubungi dosen wali lewat sistem akademik.', 'Bila tetap gagal, ajukan tiket dengan tangkapan layar.'], ['Tangkapan layar error', 'Nama dosen wali', 'Daftar mata kuliah yang ingin diubah'], 2, 'BAAK Fakultas masing-masing'],
            ['Koreksi Nilai / KHS', 'Nilai / KHS', 'Nilai belum muncul atau berbeda dari yang diumumkan dosen.', ['Konfirmasi dulu ke dosen pengampu.', 'Dosen mengajukan koreksi ke prodi.', 'BAAK memperbarui KHS setelah persetujuan prodi.'], ['KHS terbaru', 'Bukti nilai dari dosen (bila ada)'], 5, 'BAAK Fakultas'],
            ['Pengajuan & Pencairan Beasiswa', 'Beasiswa', 'Informasi syarat, status seleksi, dan kendala pencairan beasiswa kampus maupun KIP-K.', ['Cek pengumuman beasiswa di portal.', 'Lengkapi berkas di sistem beasiswa.', 'Pantau status verifikasi.', 'Ajukan tiket bila dana belum cair 14 hari setelah pengumuman.'], ['KTM', 'Nomor rekening atas nama sendiri', 'Bukti penerimaan beasiswa', 'Surat keterangan tidak mampu (bila disyaratkan)'], 7, 'Bagian Kemahasiswaan, Gedung Rektorat Lt.2'],
            ['Keringanan & Cicilan UKT', 'UKT / pembayaran', 'Pengajuan penurunan golongan UKT, cicilan, atau penundaan pembayaran.', ['Unduh formulir keringanan UKT.', 'Lengkapi dokumen ekonomi keluarga.', 'Verifikasi dan wawancara oleh tim.', 'Hasil diumumkan di portal.'], ['Formulir keringanan', 'Slip gaji / surat keterangan penghasilan orang tua', 'Kartu Keluarga', 'Foto rumah', 'Tagihan listrik 3 bulan terakhir'], 10, 'Bagian Keuangan, Gedung Rektorat Lt.2'],
            ['Kartu Tanda Mahasiswa (KTM) Hilang/Rusak', 'Layanan lainnya', 'Penggantian KTM yang hilang atau rusak.', ['Lapor kehilangan ke pos keamanan (untuk KTM hilang).', 'Bayar biaya cetak ulang.', 'Ajukan cetak ulang di loket.'], ['Surat kehilangan', 'Pas foto terbaru', 'Bukti pembayaran'], 5, 'Layanan Terpadu, Gedung Rektorat Lt.1'],
            ['Surat Pengantar Magang / Penelitian', 'Surat keterangan', 'Surat pengantar resmi ke instansi tujuan magang atau penelitian.', ['Dapatkan persetujuan dosen pembimbing.', 'Isi data instansi tujuan.', 'Surat ditandatangani pimpinan fakultas.'], ['Proposal singkat', 'Persetujuan dosen pembimbing', 'Alamat lengkap instansi'], 3, 'BAAK Fakultas'],
        ];
        foreach ($services as [$name, $category, $desc, $sop, $docs, $days, $loc]) {
            AdminService::create([
                'name' => $name, 'slug' => Str::slug($name), 'category' => $category, 'description' => $desc,
                'sop' => $sop, 'required_documents' => $docs, 'estimate_working_days' => $days,
                'location_hint' => $loc, 'unit_id' => $baak,
            ]);
        }
    }

    private function seedTemplates(): void
    {
        $t = [
            [null, 'Diterima, segera dicek', 'Terima kasih sudah melapor. Laporanmu sudah kami terima dan petugas akan mengecek lokasi hari ini.'],
            [null, 'Butuh info tambahan', 'Terima kasih. Boleh bantu kirim foto yang lebih jelas atau keterangan waktu kejadian? Supaya petugas tidak salah lokasi.'],
            ['Sarpras', 'Menunggu suku cadang', 'Petugas sudah mengecek. Kerusakan butuh suku cadang yang sedang dipesan, perkiraan tiba 3-5 hari kerja. Kami kabari lagi.'],
            ['Sarpras', 'Menunggu anggaran', 'Perbaikan memerlukan pengadaan. Pengajuan anggaran sudah kami kirim dan statusnya akan kami perbarui di sini.'],
            ['Kebersihan', 'Dijadwalkan pembersihan', 'Area ini sudah masuk jadwal pembersihan hari ini. Terima kasih sudah peduli.'],
            ['BAAK', 'Dokumen kurang', 'Berkasmu hampir lengkap. Mohon lengkapi dokumen yang belum dicentang, lalu balas di sini.'],
            ['UPT TIK', 'Gangguan jaringan diketahui', 'Gangguan di area ini sudah terdeteksi dan sedang ditangani tim jaringan. Estimasi pulih dalam 2 jam.'],
        ];
        foreach ($t as [$unit, $title, $body]) {
            ReplyTemplate::create(['unit_id' => $unit ? $this->units[$unit]->id : null, 'title' => $title, 'body' => $body]);
        }
    }

    private function seedImages(): void
    {
        Storage::disk('public')->deleteDirectory('seed');
        foreach (['ac', 'projector', 'wifi', 'lamp', 'toilet', 'chair', 'trash', 'building', 'proof', 'doc'] as $type) {
            $path = "seed/{$type}.jpg";
            Storage::disk('public')->put($path, PlaceholderImage::make($type, $type === 'proof' ? 'SUDAH DIPERBAIKI' : 'FOTO LAPORAN'));
            $this->images[$type] = $path;
        }
    }

    // ------------------------------------------------------------------
    // Reports
    // ------------------------------------------------------------------

    private function seedReports(): void
    {
        $this->seedScriptedReports();

        $buildingWeights = ['PUT' => 28, 'GDA' => 10, 'GSG' => 10, 'GDM' => 9, 'PGW' => 9, 'GDK' => 7, 'GDL' => 7, 'PERP' => 6, 'GDQ' => 5, 'GDY' => 4, 'PKR' => 3, 'MSJ' => 2];
        $buildings = Building::all()->keyBy('code');
        $rooms = Room::with('assets', 'building')->get()->groupBy(fn ($r) => $r->building->code);
        $notes = [
            'GDA' => ['Ruang kelas lantai 2', 'Lab Metrologi', 'Lab Listrik & Elektronika', 'Toilet lantai 1', 'Koridor depan'],
            'GDY' => ['Ruang kelas lantai 1', 'Ruang teori lantai 2', 'Toilet', 'Tangga utama'],
            'GDK' => ['Lab Konversi Energi', 'Ruang kelas', 'Toilet lantai 1', 'Koridor'],
            'GDL' => ['Bengkel Teknik Mesin', 'Lab Hidrolik & Pneumatik', 'Gudang alat', 'Toilet'],
            'GDM' => ['Ruang kelas lantai 3', 'Ruang dosen', 'Toilet lantai 2', 'Koridor lantai 1'],
            'GDQ' => ['Aula videotron', 'Lobi', 'Ruang rapat', 'Toilet'],
            'PERP' => ['Ruang baca', 'Ruang tugas akhir', 'Auditorium', 'Toilet', 'Meja sirkulasi'],
            'PKR' => ['Parkir motor', 'Parkir mobil', 'Poliklinik', 'Pos parkir'],
            'PGW' => ['Sekretariat BEM', 'Sekretariat UKM', 'Aula besar', 'Toilet', 'Selasar'],
        ];
        $services = AdminService::all();

        $facilityText = [
            'ac' => [['AC tidak dingin', 'AC menyala tapi tidak dingin sama sekali, ruangan panas saat kuliah siang.'], ['AC bocor', 'Air menetes dari unit AC ke lantai dan meja.'], ['AC berisik', 'AC mengeluarkan bunyi keras, mengganggu konsentrasi.'], ['AC mati total', 'AC tidak bisa dinyalakan, remote sudah diganti baterai.']],
            'projector' => [['Proyektor tidak menyala', 'Proyektor tidak menyala walau kabel sudah dicek.'], ['Gambar proyektor buram', 'Tampilan proyektor buram dan warnanya pudar.'], ['HDMI tidak terbaca', 'Laptop tidak terdeteksi lewat kabel HDMI di meja dosen.']],
            'wifi' => [['WiFi putus-putus', 'Sinyal WiFi sering putus, tidak bisa ikut kuis daring.'], ['WiFi tidak bisa login', 'Halaman login WiFi kampus tidak muncul.'], ['Internet sangat lambat', 'Kecepatan internet sangat lambat sejak beberapa hari.']],
            'lamp' => [['Lampu mati', 'Beberapa lampu mati, ruangan gelap.'], ['Lampu berkedip', 'Lampu berkedip terus, bikin pusing.'], ['Stop kontak rusak', 'Stop kontak longgar dan sempat keluar percikan kecil.']],
            'toilet' => [['Kloset mampet', 'Kloset mampet dan air hampir meluap.'], ['Keran bocor', 'Keran wastafel bocor terus, air terbuang.'], ['Air toilet mati', 'Air tidak mengalir sama sekali di toilet.']],
            'lift' => [['Lift macet', 'Lift berhenti di antara lantai, pintu sulit terbuka.']],
        ];
        $cleanText = [
            ['Sampah menumpuk', 'Tempat sampah penuh dan sampah berserakan sejak kemarin.', 'Sampah menumpuk'],
            ['Toilet bau dan kotor', 'Toilet sangat kotor dan bau pesing, lantai becek.', 'Toilet kotor'],
            ['Kelas berdebu', 'Meja dan lantai kelas berdebu tebal, banyak sisa makanan.', 'Ruang kelas kotor'],
            ['Banyak kecoa', 'Banyak kecoa terlihat di area ini, terutama malam hari.', 'Hama (tikus, kecoa)'],
            ['Genangan air', 'Ada genangan air yang tidak surut di depan pintu.', 'Genangan & drainase'],
        ];
        $assetCategory = ['ac' => 'AC / pendingin', 'projector' => 'Proyektor & AV', 'wifi' => 'Jaringan & WiFi', 'lamp' => 'Listrik & lampu', 'toilet' => 'Toilet & air', 'lift' => 'Lift & aksesibilitas'];

        $total = 185;
        for ($i = 0; $i < $total; $i++) {
            $daysAgo = 90 * (1 - sqrt(mt_rand(0, 1000) / 1000));
            $created = now()->subMinutes((int) ($daysAgo * 1440) + mt_rand(30, 600))->setTime(mt_rand(7, 20), mt_rand(0, 59));
            if ($created->isFuture()) {
                $created = now()->subHours(mt_rand(1, 6));
            }

            $roll = mt_rand(1, 100);
            $code = $this->weighted($buildingWeights);
            $room = isset($rooms[$code]) ? $rooms[$code]->random() : null;
            $note = $room ? null : collect($notes[$code])->random();

            if ($roll <= 58) {
                $asset = $room && $room->assets->isNotEmpty() && mt_rand(1, 100) <= 85 ? $room->assets->random() : null;
                $assetType = $asset?->type ?? collect(['lamp', 'ac', 'wifi'])->random();
                [$title, $desc] = collect($facilityText[$assetType] ?? $facilityText['lamp'])->random();
                $category = $assetCategory[$assetType] ?? 'Listrik & lampu';
                $type = 'facility';
                $image = in_array($assetType, ['ac', 'projector', 'wifi', 'lamp', 'toilet'], true) ? $assetType : 'building';
            } elseif ($roll <= 60) {
                $asset = null;
                [$title, $desc, $category] = collect([['Plafon retak', 'Plafon retak dan ada rembesan air saat hujan.', 'Bangunan (atap, dinding, lantai)'], ['Kursi patah', 'Beberapa kursi patah, kakinya goyang.', 'Furnitur'], ['CCTV mati', 'CCTV di area ini tidak menyala.', 'Keamanan (CCTV, kunci, pagar)']])->random();
                $type = 'facility';
                $image = $category === 'Furnitur' ? 'chair' : 'building';
            } elseif ($roll <= 87) {
                $asset = null;
                [$title, $desc, $category] = collect($cleanText)->random();
                if ($category === 'Toilet kotor') {
                    $room = $room ? ($rooms[$code]->firstWhere('kind', 'toilet') ?? $room) : null;
                    $note = $room ? null : 'Toilet';
                }
                $type = 'cleanliness';
                $image = $category === 'Sampah menumpuk' ? 'trash' : ($category === 'Toilet kotor' ? 'toilet' : 'building');
            } else {
                $asset = null;
                $service = $services->random();
                $type = 'admin_service';
                $category = $service->category;
                [$title, $desc] = collect([
                    [$service->name.' belum selesai', 'Sudah lewat estimasi tapi belum ada kabar. Berkas sudah lengkap.'],
                    ['Kendala '.$service->name, 'Sistem menolak pengajuan saya tanpa keterangan yang jelas.'],
                    ['Tanya status '.$service->name, 'Mohon info status pengajuan saya, sudah seminggu.'],
                ])->random();
                $image = 'doc';
            }

            $urgency = $this->weighted(['low' => 20, 'medium' => 46, 'high' => 26, 'critical' => 8]);
            if ($type === 'admin_service') {
                $urgency = mt_rand(0, 1) ? 'medium' : 'low';
            }
            $reporter = $this->students[array_rand($this->students)];

            $report = $this->newReport([
                'type' => $type, 'category' => $category, 'title' => $title, 'description' => $desc,
                'room' => $type === 'admin_service' ? null : $room, 'asset' => $asset, 'urgency' => $urgency,
                'building' => $type === 'admin_service' || $room ? null : $buildings[$code], 'note' => $type === 'admin_service' ? null : $note,
                'service' => $type === 'admin_service' ? ($service ?? null) : null,
                'reporter' => $reporter, 'anonymous' => mt_rand(1, 100) <= 30, 'channel' => $this->weighted(['web' => 45, 'qr' => 45, 'telegram' => 10]),
                'image' => $image, 'created' => $created,
            ]);
            $this->simulate($report);
        }

        $this->seedSensitive();
        $this->seedDuplicates();

        $scorer = app(PriorityScorer::class);
        Report::with('room')->get()->each(function (Report $r) use ($scorer) {
            $scorer->refresh($r);
            $r->saveQuietly();
        });
    }

    /** Hand-written reports that the demo story relies on. */
    private function seedScriptedReports(): void
    {
        $ac = Asset::where('code', 'AC-PUT204-01')->first();
        $prj = Asset::where('code', 'PRJ-PUT204-01')->first();
        $room = $ac->room;
        $s = $this->students;

        // AC-PUT204-01 breaks again and again: root-cause recommendation.
        $history = [
            [56, 'AC tidak dingin', 'AC di kelas 2.04 tidak dingin, kuliah jam 1 siang terasa sangat panas.', 'closed', 5],
            [43, 'AC bocor menetes', 'Air menetes dari AC ke meja barisan depan.', 'closed', 4],
            [29, 'AC bocor lagi', 'AC di 2.04 bocor lagi, padahal baru diperbaiki bulan lalu.', 'closed', 3],
            [17, 'AC mati total', 'AC tidak bisa dinyalakan sama sekali.', 'closed', 2],
            [8, 'AC berisik dan bocor', 'AC berbunyi keras dan air menetes ke lantai, lantai jadi licin.', 'closed', 3],
        ];
        foreach ($history as $i => [$days, $title, $desc, $final, $rating]) {
            $report = $this->newReport([
                'type' => 'facility', 'category' => 'AC / pendingin', 'title' => $title, 'description' => $desc,
                'room' => $room, 'asset' => $ac, 'urgency' => 'high', 'reporter' => $s[($i + 3) % count($s)],
                'anonymous' => false, 'channel' => 'qr', 'image' => 'ac',
                'created' => now()->subDays($days)->setTime(10 + $i, 15),
            ]);
            $this->simulate($report, ['final' => $final, 'rating' => $rating, 'reopen' => $i === 2]);
        }

        // Open report on the same AC: the duplicate the demo student will "support".
        $open = $this->newReport([
            'type' => 'facility', 'category' => 'AC / pendingin', 'title' => 'AC bocor, air menetes ke meja depan',
            'description' => 'AC di kelas 2.04 bocor lagi, airnya menetes ke meja barisan depan dan stop kontak di bawahnya.',
            'room' => $room, 'asset' => $ac, 'urgency' => 'high', 'reporter' => $s[5], 'anonymous' => true,
            'channel' => 'qr', 'image' => 'ac', 'created' => now()->subMinutes(48), 'safety' => true,
        ]);
        $open->update(['tracking_code' => 'DEMO-AC24']);

        // Projector in the same room is being fixed: "sedang dalam perbaikan" banner.
        $p = $this->newReport([
            'type' => 'facility', 'category' => 'Proyektor & AV', 'title' => 'Proyektor 2.04 berkedip lalu mati',
            'description' => 'Proyektor berkedip lalu mati sendiri setiap 10 menit.', 'room' => $room, 'asset' => $prj,
            'urgency' => 'medium', 'reporter' => $s[7], 'anonymous' => false, 'channel' => 'web', 'image' => 'projector',
            'created' => now()->subHours(20),
        ]);
        $this->simulate($p, ['final' => 'in_progress']);

        // Waiting for budget: honest status that pauses the SLA.
        foreach ([
            ['GDK|Koridor lantai 2', 'Atap koridor bocor saat hujan', 'Atap koridor bocor setiap hujan, ember sudah penuh.', 'Bangunan (atap, dinding, lantai)', 19, 'building'],
            ['PERP|Lift utama', 'Lift perpustakaan tidak berfungsi', 'Lift mati, teman pengguna kursi roda tidak bisa naik ke ruang baca.', 'Lift & aksesibilitas', 26, 'building'],
            ['PGW|Toilet lantai 1', 'Pompa air toilet rusak', 'Air di toilet Pusgiwa tidak mengalir sejak pompa rusak.', 'Toilet & air', 12, 'toilet'],
        ] as $i => [$roomCode, $title, $desc, $cat, $days, $img]) {
            $r = $this->newReport([
                'type' => 'facility', 'category' => $cat, 'title' => $title, 'description' => $desc,
                ...$this->place($roomCode), 'urgency' => $i === 1 ? 'high' : 'medium',
                'reporter' => $s[$i + 1], 'anonymous' => false, 'channel' => 'web', 'image' => $img, 'created' => now()->subDays($days),
            ]);
            $this->simulate($r, ['final' => 'waiting_budget']);
        }

        // Rejected with reasons.
        foreach ([
            ['PKR|Parkir motor', 'Minta parkir motor diperluas', 'Parkiran selalu penuh, mohon diperluas.', 'Bangunan (atap, dinding, lantai)', 'Perluasan parkir termasuk rencana pembangunan, bukan perbaikan. Usulan sudah kami teruskan ke Biro Perencanaan dan bisa dipantau di forum aspirasi mahasiswa.'],
            ['GDQ|Aula videotron', 'AC aula kurang dingin', 'AC aula terasa kurang dingin.', 'AC / pendingin', 'Petugas mengecek pada 3 waktu berbeda dan suhu ruangan normal (24°C). Bila masih terasa panas pada jam tertentu, laporkan lagi dengan jam kejadiannya, ya.'],
        ] as $i => [$roomCode, $title, $desc, $cat, $reason]) {
            $r = $this->newReport([
                'type' => 'facility', 'category' => $cat, 'title' => $title, 'description' => $desc,
                ...$this->place($roomCode), 'urgency' => 'low', 'reporter' => $s[$i + 8],
                'anonymous' => false, 'channel' => 'web', 'image' => 'building', 'created' => now()->subDays(9 + $i * 5),
            ]);
            $this->simulate($r, ['final' => 'rejected', 'reason' => $reason]);
        }

        // Currently reopened: reporter said "not fixed yet".
        $r = $this->newReport([
            'type' => 'facility', 'category' => 'Toilet & air', 'title' => 'Keran wastafel bocor',
            'description' => 'Keran wastafel di toilet lantai 1 bocor terus.', ...$this->place('GSG-T1'),
            'urgency' => 'medium', 'reporter' => $s[0], 'anonymous' => false, 'channel' => 'web', 'image' => 'toilet', 'created' => now()->subDays(5),
        ]);
        $this->simulate($r, ['final' => 'reopened']);

        // Demo student's own resolved report waiting for confirmation.
        $r = $this->newReport([
            'type' => 'facility', 'category' => 'Listrik & lampu', 'title' => 'Lampu ruang baca lantai 2 mati',
            'description' => 'Tiga lampu di ruang baca lantai 2 mati, area pojok jadi gelap untuk belajar.',
            ...$this->place('PERP|Ruang baca lantai 2'), 'urgency' => 'medium', 'reporter' => $s[0],
            'anonymous' => false, 'channel' => 'qr', 'image' => 'lamp', 'created' => now()->subDays(2)->setTime(9, 20),
        ]);
        $this->simulate($r, ['final' => 'resolved']);

        // Kebersihan escalations happening right now.
        foreach ([
            ['PGW|Toilet lantai 2', 'Toilet Pusgiwa sangat kotor dan bau', 'Toilet lantai 2 Pusgiwa tidak dibersihkan sejak 3 hari, bau sampai lorong.', 'Toilet kotor', 30, 'high'],
            ['PGW|TPS belakang', 'Sampah menumpuk 4 hari', 'TPS di belakang Pusgiwa penuh, sampah meluber ke jalan dan dikerubungi lalat.', 'Sampah menumpuk', 52, 'high'],
            ['PUT-T2', 'Toilet PUT lantai 2 jorok', 'Lantai toilet becek dan tisu berserakan sejak pagi.', 'Toilet kotor', 9, 'medium'],
        ] as $i => [$roomCode, $title, $desc, $cat, $hours, $urg]) {
            $r = $this->newReport([
                'type' => 'cleanliness', 'category' => $cat, 'title' => $title, 'description' => $desc,
                ...$this->place($roomCode), 'urgency' => $urg, 'reporter' => $s[$i + 2],
                'anonymous' => $i === 0, 'channel' => 'qr', 'image' => $cat === 'Sampah menumpuk' ? 'trash' : 'toilet',
                'created' => now()->subHours($hours),
            ]);
            $this->simulate($r, ['final' => $i === 2 ? 'submitted' : 'assigned', 'slow' => true]);
        }

        // Keamanan: few but quick.
        foreach ([
            ['PKR|Parkir motor', 'CCTV parkir motor mati', 'CCTV di parkir motor tidak menyala, kemarin ada helm hilang.', 34],
            ['PUT-101', 'Kunci pintu lab rusak', 'Pintu lab komputer tidak bisa dikunci, khawatir perangkat hilang.', 21],
            ['GDM|Pagar belakang', 'Pagar belakang jebol', 'Pagar di belakang Gedung M jebol, orang luar bisa masuk.', 47],
            ['PERP|Pintu masuk', 'Gate sensor perpustakaan error', 'Gate pintu masuk perpustakaan terus berbunyi walau tidak membawa buku.', 12],
            ['PUT-KAN', 'Lampu kantin mati', 'Area belakang Kantin PUT gelap total saat malam, rawan.', 6],
            ['GDQ|Lobi', 'CCTV lobi mengarah ke tembok', 'Salah satu CCTV di lobi bergeser dan hanya merekam tembok.', 64],
        ] as $i => [$roomCode, $title, $desc, $days]) {
            $r = $this->newReport([
                'type' => 'facility', 'category' => 'Keamanan (CCTV, kunci, pagar)', 'title' => $title, 'description' => $desc,
                ...$this->place($roomCode), 'urgency' => $i === 2 ? 'high' : 'medium', 'reporter' => $s[($i + 4) % count($s)],
                'anonymous' => $i % 2 === 0, 'channel' => 'web', 'image' => 'building', 'created' => now()->subDays($days)->setTime(16, 5 + $i),
            ]);
            $this->simulate($r);
        }

        // Critical electrical hazard, fresh.
        $r = $this->newReport([
            'type' => 'facility', 'category' => 'Listrik & lampu', 'title' => 'Stop kontak berasap di lab',
            'description' => 'Stop kontak di meja 4 lab komputer mengeluarkan asap dan bau gosong.',
            ...$this->place('PUT-101'), 'urgency' => 'critical', 'reporter' => $s[9],
            'anonymous' => false, 'channel' => 'web', 'image' => 'lamp', 'created' => now()->subMinutes(75), 'safety' => true,
        ]);
        $this->simulate($r, ['final' => 'submitted']);
    }

    private function seedSensitive(): void
    {
        $cases = [
            ['Perundungan', 'Perundungan di grup angkatan', 'Saya terus diejek dan foto saya diedit lalu disebar di grup angkatan. Saya takut melapor langsung.', 20, 'in_progress'],
            ['Pelecehan seksual', 'Komentar tidak pantas berulang', 'Seseorang di lingkungan kampus berulang kali memberi komentar bernada seksual kepada saya.', 11, 'assigned'],
            ['Ancaman keamanan', 'Merasa diikuti saat pulang malam', 'Beberapa kali saya merasa diikuti orang yang sama dari perpustakaan ke tempat parkir.', 3, 'submitted'],
            ['Perundungan', 'Pengucilan di organisasi', 'Saya dikucilkan dan diancam tidak lulus kegiatan kalau tidak menuruti senior.', 40, 'closed'],
        ];
        foreach ($cases as $i => [$cat, $title, $desc, $days, $final]) {
            $report = $this->newReport([
                'type' => 'sensitive', 'category' => $cat, 'title' => $title, 'description' => $desc,
                'room' => null, 'urgency' => 'high', 'reporter' => null, 'anonymous' => true, 'channel' => 'web',
                'image' => null, 'created' => now()->subDays($days)->setTime(21, 10 + $i),
            ]);
            $this->simulate($report, ['final' => $final, 'rating' => 5]);
        }
    }

    private function seedDuplicates(): void
    {
        $parents = Report::nonSensitive()->whereIn('status', ['closed', 'in_progress', 'assigned', 'resolved'])
            ->whereNotNull('room_id')->whereNull('duplicate_of_id')->inRandomOrder()->limit(6)->get();
        foreach ($parents as $parent) {
            $created = $parent->created_at->copy()->addHours(mt_rand(1, 10));
            if ($created->isFuture()) {
                continue;
            }
            $child = $this->newReport([
                'type' => $parent->type, 'category' => $parent->category, 'title' => $parent->title,
                'description' => 'Sama seperti laporan sebelumnya: '.Str::lower($parent->title).'.',
                'room' => $parent->room, 'asset' => $parent->asset, 'urgency' => $parent->urgency,
                'reporter' => $this->students[array_rand($this->students)], 'anonymous' => false, 'channel' => 'qr',
                'image' => 'building', 'created' => $created,
            ]);
            $at = $created->copy()->addMinutes(mt_rand(20, 120));
            $child->update(['status' => 'duplicate', 'duplicate_of_id' => $parent->id, 'first_response_at' => $at]);
            $this->event($child, 'status_changed', $at, "Masalah yang sama sudah dilaporkan ({$parent->code}). Kamu tetap mendapat kabar dari laporan tersebut.", 'submitted', 'duplicate', $parent->unit?->name);
            $parent->increment('supporters_count');
            $this->event($parent, 'merged', $at, "Laporan {$child->code} digabung ke sini.", null, null, $parent->unit?->name);
        }
    }

    /**
     * "PUT-204" is a registered room; "GDK|Koridor lantai 2" is a building plus the
     * room the reporter typed.
     *
     * @return array{room: ?Room, building: ?Building, note: ?string}
     */
    private function place(string $spec): array
    {
        if (str_contains($spec, '|')) {
            [$code, $note] = explode('|', $spec, 2);

            return ['room' => null, 'building' => Building::where('code', $code)->firstOrFail(), 'note' => $note];
        }

        return ['room' => Room::where('code', $spec)->firstOrFail(), 'building' => null, 'note' => null];
    }

    /** @param array<string, mixed> $o */
    private function newReport(array $o): Report
    {
        /** @var Carbon $created */
        $created = $o['created'];
        $room = $o['room'] ?? null;
        $building = $o['building'] ?? null;
        $asset = $o['asset'] ?? null;
        $type = $o['type'];
        $service = $o['service'] ?? null;
        $unitName = $type === 'sensitive' ? 'Satgas PPKPT'
            : ($type === 'admin_service' ? 'BAAK' : (collect(config("tuntas.categories.$type"))->firstWhere('name', $o['category'])['unit'] ?? 'Sarpras'));
        $policy = $this->policy($type, $o['urgency'], $service);

        $aiMatches = mt_rand(1, 100) <= 84;
        $this->seq++;

        $report = Report::create([
            'code' => 'TNT-'.$created->format('ym').'-'.str_pad((string) $this->seq, 4, '0', STR_PAD_LEFT),
            'tracking_code' => strtoupper(Str::random(4).'-'.Str::random(4)),
            'reporter_id' => $o['reporter']?->id,
            'is_anonymous' => $o['anonymous'],
            'channel' => $o['channel'],
            'type' => $type,
            'category' => $o['category'],
            'title' => $o['title'],
            'description' => $type === 'sensitive' ? null : $o['description'],
            'sensitive_description' => $type === 'sensitive' ? $o['description'] : null,
            'building_id' => $room?->building_id ?? $building?->id,
            'location_note' => $o['note'] ?? null,
            'floor_id' => $room?->floor_id,
            'room_id' => $room?->id,
            'asset_id' => $asset?->id,
            'urgency' => $o['urgency'],
            'status' => 'submitted',
            'unit_id' => $this->units[$unitName]->id,
            'service_id' => $service?->id,
            'is_public' => ! in_array($type, ['sensitive', 'admin_service'], true),
            'safety_risk' => (bool) ($o['safety'] ?? false),
            'sla_response_due_at' => $created->copy()->addHours($policy[0]),
            'sla_resolve_due_at' => $created->copy()->addHours($policy[1]),
            'ai_source' => $type === 'sensitive' ? null : (mt_rand(1, 100) <= 70 ? 'ai' : 'rules'),
            'ai_category' => $type === 'sensitive' ? null : ($aiMatches ? $o['category'] : collect(config("tuntas.categories.$type"))->pluck('name')->random()),
            'ai_urgency' => $type === 'sensitive' ? null : $o['urgency'],
            'ai_unit' => $type === 'sensitive' ? null : $unitName,
            'ai_summary' => $type === 'sensitive' ? null : $o['description'],
            'ai_confidence' => $type === 'sensitive' ? null : round(mt_rand(55, 96) / 100, 2),
            'ai_accepted' => $type === 'sensitive' ? null : $aiMatches,
            'ai_raw' => $type === 'sensitive' ? null : ['safety_risk' => (bool) ($o['safety'] ?? false)],
            'created_at' => $created,
            'updated_at' => $created,
        ]);

        if (! empty($o['image']) && isset($this->images[$o['image']])) {
            $report->attachments()->create(['kind' => 'report', 'path' => $this->images[$o['image']], 'mime' => 'image/jpeg', 'size' => 40000, 'created_at' => $created, 'updated_at' => $created]);
        }
        $channelText = ['qr' => 'lewat QR di lokasi', 'telegram' => 'lewat Telegram', 'web' => 'lewat aplikasi'][$o['channel']];
        $this->event($report, 'created', $created, "Laporan diterima {$channelText}.", null, 'submitted', 'Pelapor');

        return $report;
    }

    /** @return array{0:int, 1:int} */
    private function policy(string $type, string $urgency, ?AdminService $service): array
    {
        if ($type === 'admin_service' && $service) {
            return [8, $service->estimate_working_days * 24];
        }
        $policy = SlaPolicy::where('urgency', $urgency)->where(fn ($q) => $q->where('type', $type)->orWhereNull('type'))->orderByRaw('type is null')->first();

        return [$policy->response_hours, $policy->resolve_hours];
    }

    /**
     * Plays a report forward through its lifecycle with realistic timestamps.
     *
     * @param  array<string, mixed>  $o  final, rating, reason, reopen, slow
     */
    private function simulate(Report $report, array $o = []): void
    {
        $unit = $report->unit->name;
        $profile = self::PROFILE[$unit];
        $created = $report->created_at->copy();
        $respWindow = $created->diffInSeconds($report->sla_response_due_at);
        $resWindow = $created->diffInSeconds($report->sla_resolve_due_at);
        $age = $created->diffInSeconds(now());
        $breach = ! empty($o['slow']) || mt_rand(1, 1000) / 1000 < $profile['breach'];
        $label = $unit;
        $staffPool = User::where('unit_id', $report->unit_id)->whereIn('role', ['technician', 'pic'])->get();
        $assignee = $staffPool->firstWhere('role', 'technician') ?? $staffPool->first();

        $final = $o['final'] ?? $this->finalFor($report, $age, $resWindow, $breach);

        $respondAt = $created->copy()->addSeconds((int) ($respWindow * $profile['speed'] * (mt_rand(30, 160) / 100) * (! empty($o['slow']) ? 1.6 : 1)));
        if ($final === 'submitted' || $respondAt->isFuture()) {
            $this->escalationEvents($report, $created, $report->sla_response_due_at, null);

            return;
        }

        $report->first_response_at = $respondAt;
        $this->escalationEvents($report, $created, $report->sla_response_due_at, $respondAt);

        $verified = $respondAt->copy();
        $this->event($report, 'status_changed', $verified, 'Laporan sudah dicek dan valid.', 'submitted', 'verified', $label);
        $report->status = 'verified';

        if ($final === 'rejected') {
            $report->status = 'rejected';
            $report->rejection_reason = $o['reason'] ?? 'Laporan di luar kewenangan unit kami.';
            $report->sla_paused_at = $verified->copy()->addMinutes(30);
            $this->event($report, 'status_changed', $report->sla_paused_at, $report->rejection_reason, 'verified', 'rejected', $label);
            $report->save();

            return;
        }

        $assignAt = $verified->copy()->addMinutes(mt_rand(10, 180));
        if ($assignAt->isFuture()) {
            $report->save();

            return;
        }
        $report->assigned_to = $assignee?->id;
        $this->event($report, 'status_changed', $assignAt, 'Laporan sudah punya penanggung jawab dari '.$unit.'.', 'verified', 'assigned', $label);
        $report->status = 'assigned';
        if ($final === 'assigned') {
            $this->escalationEvents($report, $created, $report->sla_resolve_due_at, null);
            $report->save();

            return;
        }

        $startAt = $assignAt->copy()->addMinutes(mt_rand(20, 600));
        if ($final === 'waiting_budget') {
            $pauseAt = $assignAt->copy()->addHours(mt_rand(6, 30));
            $this->event($report, 'status_changed', $pauseAt, 'Perbaikan memerlukan pengadaan. Pengajuan anggaran sudah dikirim; tenggat dijeda sementara.', 'assigned', 'waiting_budget', $label);
            $this->event($report, 'comment', $pauseAt->copy()->addDays(3), 'Pengajuan anggaran masuk tahap verifikasi di Biro Keuangan.', null, null, $label);
            $report->status = 'waiting_budget';
            $report->sla_paused_at = $pauseAt;
            $report->save();

            return;
        }
        if ($startAt->isFuture()) {
            $report->save();

            return;
        }
        $this->event($report, 'status_changed', $startAt, 'Petugas sedang menangani masalah ini.', 'assigned', 'in_progress', $label);
        $report->status = 'in_progress';
        if ($final === 'in_progress') {
            $this->escalationEvents($report, $created, $report->sla_resolve_due_at, null);
            $report->save();

            return;
        }

        $fraction = $breach ? mt_rand(105, 190) / 100 : mt_rand(25, 92) / 100;
        $resolveAt = $created->copy()->addSeconds((int) ($resWindow * $fraction));
        if ($resolveAt->lessThanOrEqualTo($startAt)) {
            $resolveAt = $startAt->copy()->addMinutes(mt_rand(30, 240));
        }
        if ($resolveAt->isFuture()) {
            $resolveAt = now()->subMinutes(mt_rand(20, 600));
            if ($resolveAt->lessThanOrEqualTo($startAt)) {
                $this->escalationEvents($report, $created, $report->sla_resolve_due_at, null);
                $report->save();

                return;
            }
        }
        if (! $breach && $resolveAt->greaterThan($report->sla_resolve_due_at)) {
            $resolveAt = $report->sla_resolve_due_at->copy()->subMinutes(mt_rand(10, 90));
            if ($resolveAt->lessThanOrEqualTo($startAt)) {
                $resolveAt = $startAt->copy()->addMinutes(5);
            }
        }
        $this->escalationEvents($report, $created, $report->sla_resolve_due_at, $resolveAt);

        $report->attachments()->create(['kind' => 'resolution_proof', 'path' => $report->isSensitive() ? 'satgas/outcome-note' : $this->images['proof'], 'mime' => 'image/jpeg', 'size' => 40000, 'created_at' => $resolveAt, 'updated_at' => $resolveAt]);
        $this->event($report, 'status_changed', $resolveAt, 'Petugas menandai selesai dengan foto bukti. Mohon cek dan konfirmasi.', 'in_progress', 'resolved', $label);
        $report->status = 'resolved';
        $report->resolved_at = $resolveAt;

        if (! empty($o['reopen']) || $final === 'reopened') {
            $reopenAt = $resolveAt->copy()->addHours(mt_rand(3, 20));
            if ($reopenAt->isPast()) {
                $this->event($report, 'reopened', $reopenAt, 'Pelapor menyatakan belum beres: masalahnya muncul lagi keesokan harinya.', 'resolved', 'reopened', 'Pelapor');
                $report->reopen_count++;
                $report->status = 'reopened';
                $report->resolved_at = null;
                $report->sla_resolve_due_at = $reopenAt->copy()->addHours(36);
                if ($final === 'reopened') {
                    $report->save();

                    return;
                }
                $again = $reopenAt->copy()->addHours(mt_rand(4, 30));
                $this->event($report, 'status_changed', $again, 'Petugas memperbaiki ulang dan mengganti komponen yang aus.', 'reopened', 'resolved', $label);
                $report->status = 'resolved';
                $report->resolved_at = $again;
                $resolveAt = $again;
            }
        }

        if ($final === 'resolved') {
            $report->save();

            return;
        }

        $autoClose = mt_rand(1, 100) <= 12;
        $closeAt = $autoClose ? $resolveAt->copy()->addHours(72) : $resolveAt->copy()->addHours(mt_rand(1, 40));
        if ($closeAt->isFuture()) {
            $report->save();

            return;
        }
        $report->status = 'closed';
        $report->closed_at = $closeAt;
        if ($autoClose) {
            $report->auto_closed = true;
            $this->event($report, 'auto_closed', $closeAt, 'Ditutup otomatis setelah 72 jam tanpa tanggapan pelapor. Tidak dihitung sebagai kepuasan.', 'resolved', 'closed', 'Sistem');
        } else {
            $rating = $o['rating'] ?? max(1, min(5, (int) round($profile['rating'] + (mt_rand(-150, 120) / 100) - ($breach ? 0.8 : 0))));
            $report->rating = $rating;
            $report->confirmed_at = $closeAt;
            $report->rating_comment = $rating >= 4 ? collect(['Cepat dan rapi, terima kasih!', 'Sudah beres, makasih.', 'Petugasnya ramah.', null])->random() : collect(['Agak lama, tapi akhirnya beres.', 'Lama sekali responsnya.', null])->random();
            $this->event($report, 'status_changed', $closeAt, 'Pelapor mengonfirmasi masalah sudah beres dan memberi nilai '.$rating.'/5.', 'resolved', 'closed', 'Pelapor');
        }
        $report->save();
    }

    private function finalFor(Report $report, int $age, int $resWindow, bool $breach): string
    {
        $hours = $age / 3600;
        if ($hours < 3) {
            return $this->weighted(['submitted' => 50, 'assigned' => 30, 'in_progress' => 20]);
        }
        if ($hours < 48) {
            return $this->weighted(['submitted' => $breach ? 25 : 8, 'assigned' => 30, 'in_progress' => 30, 'resolved' => 20, 'closed' => 12]);
        }
        if ($hours < 24 * 8) {
            return $this->weighted(['assigned' => $breach ? 20 : 6, 'in_progress' => $breach ? 18 : 8, 'resolved' => 22, 'closed' => 60]);
        }

        return $this->weighted(['closed' => 92, 'in_progress' => $breach ? 6 : 1, 'resolved' => 2]);
    }

    /** Inserts reminder/escalation events at the time each threshold was crossed. */
    private function escalationEvents(Report $report, Carbon $start, Carbon $deadline, ?Carbon $stoppedAt): void
    {
        $window = $start->diffInSeconds($deadline);
        $level = 0;
        $target = $report->first_response_at === null || $deadline->equalTo($report->sla_response_due_at) ? 'respons' : 'penyelesaian';
        foreach (config('tuntas.escalation') as $lvl => $threshold) {
            $at = $start->copy()->addSeconds((int) ($window * $threshold));
            if ($at->isFuture() || ($stoppedAt && $at->greaterThan($stoppedAt))) {
                break;
            }
            $level = $lvl;
            $text = [1 => 'Pengingat otomatis dikirim ke penanggung jawab unit.', 2 => 'Tenggat terlewati. Laporan naik ke kepala unit.', 3 => 'Laporan melewati 150% tenggat dan kini dipantau pimpinan.'][$lvl];
            $this->event($report, $lvl === 1 ? 'reminder' : 'escalated', $at, $text." (tenggat {$target})", null, null, 'Sistem', $lvl === 1 ? 'internal' : 'public', ['level' => $lvl, 'target' => $target]);
        }
        if ($stoppedAt === null) {
            $report->escalation_level = $level;
        }
    }

    /** @param array<string, mixed> $meta */
    private function event(Report $report, string $type, Carbon $at, ?string $message, ?string $from, ?string $to, ?string $actor, string $visibility = 'public', array $meta = []): void
    {
        ReportEvent::create([
            'report_id' => $report->id, 'type' => $type, 'from_status' => $from, 'to_status' => $to,
            'actor_label' => $actor, 'message' => $message, 'visibility' => $visibility,
            'meta' => $meta ?: null, 'created_at' => $at,
        ]);
    }

    /** @param array<string, int> $weights */
    private function weighted(array $weights): string
    {
        $roll = mt_rand(1, array_sum($weights));
        foreach ($weights as $key => $weight) {
            $roll -= $weight;
            if ($roll <= 0) {
                return (string) $key;
            }
        }

        return (string) array_key_first($weights);
    }
}

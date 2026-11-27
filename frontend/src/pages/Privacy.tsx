import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useTitle } from '../lib/hooks'

const SECTIONS: { title: string; body: ReactNode }[] = [
  {
    title: 'Data yang kami kumpulkan',
    body: (
      <ul>
        <li>Isi laporan: deskripsi, kategori, foto, dan lokasi (gedung, ruang, aset).</li>
        <li>Bila kamu masuk: nama, email, dan NIM. Tanpa akun, kami hanya menyimpan kode pelacakan.</li>
        <li>Data teknis terbatas untuk keamanan, misalnya alamat IP untuk membatasi spam. Foto diproses ulang sehingga metadata lokasi (EXIF/GPS) terhapus.</li>
      </ul>
    ),
  },
  {
    title: 'Untuk apa data dipakai',
    body: (
      <ul>
        <li>Meneruskan laporan ke unit yang tepat dan memantau tenggat penyelesaiannya.</li>
        <li>Mengirim kabar perkembangan kepadamu.</li>
        <li>Menyusun statistik agregat (tanpa identitas) untuk papan akuntabilitas dan pimpinan kampus.</li>
        <li>Saran kategori otomatis: teks dan foto laporan dapat dikirim ke layanan AI untuk triase. Laporan jalur rahasia tidak dianalisis untuk statistik.</li>
      </ul>
    ),
  },
  {
    title: 'Jaminan anonimitas',
    body: (
      <p>
        Bila kamu memilih anonim, identitasmu disembunyikan oleh server sebelum data dikirim ke petugas atau publik. Petugas tidak bisa membukanya dari aplikasi. Papan publik tidak pernah menampilkan nama pelapor
        maupun nama petugas.
      </p>
    ),
  },
  {
    title: 'Jalur rahasia',
    body: (
      <p>
        Laporan kekerasan, pelecehan, perundungan, dan ancaman disimpan terenkripsi, hanya dapat dibaca Satgas PPKPT, dan setiap aksesnya tercatat. Laporan ini tidak masuk dasbor, peta, papan publik, maupun
        analitik.
      </p>
    ),
  },
  {
    title: 'Berapa lama disimpan',
    body: <p>Laporan disimpan selama diperlukan untuk penanganan dan evaluasi layanan, paling lama 3 tahun setelah ditutup, kecuali diwajibkan lebih lama oleh peraturan. Setelah itu data dihapus atau dianonimkan.</p>,
  },
  {
    title: 'Hak kamu',
    body: (
      <ul>
        <li>Mengakses dan memperbaiki data pribadimu.</li>
        <li>Meminta penghapusan atau penarikan persetujuan, selama tidak menghambat penanganan yang sedang berjalan.</li>
        <li>Mengajukan keberatan atas pemrosesan otomatis, termasuk saran AI. Semua saran AI tetap bisa diubah olehmu dan petugas.</li>
      </ul>
    ),
  },
  {
    title: 'Kontak',
    body: <p>Pertanyaan atau permintaan terkait data pribadi dapat disampaikan ke petugas pelindungan data kampus melalui Layanan Terpadu, Gedung Rektorat Lt.1.</p>,
  },
]

export default function Privacy() {
  useTitle('Privasi')
  return (
    <div className="page page-narrow stack-lg">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h1>Privasi & pelindungan data</h1>
          <p>Ringkasan singkat yang selaras dengan prinsip UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi.</p>
        </div>
      </div>
      <div className="card card-pad stack-lg">
        {SECTIONS.map((s) => (
          <section key={s.title} className="stack-sm">
            <h2 style={{ fontFamily: 'var(--font-sans)', fontSize: '1.02rem', fontWeight: 750 }}>{s.title}</h2>
            <div className="ink2" style={{ fontSize: '0.92rem', lineHeight: 1.6 }}>
              {s.body}
            </div>
          </section>
        ))}
      </div>
      <p className="small muted">
        Butuh jalur aman untuk kasus kekerasan? <Link to="/sensitif">Buka jalur rahasia</Link>.
      </p>
    </div>
  )
}

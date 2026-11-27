import { ArrowLeft, Printer } from 'lucide-react'
import { Link } from 'react-router-dom'
import { CampusCredit, PnjLogo } from '../../components/CampusCredit'
import { brand } from '../../config/brand'
import { ErrorState, Logo, SkeletonList } from '../../components/ui'
import { errorMessage } from '../../lib/api'
import { formatDate, humanDuration, pct, STATUS_LABEL } from '../../lib/format'
import { useMeta, useTitle } from '../../lib/hooks'
import { useAnalytics } from './analytics'
import '../public.css'

/** One-page A4 executive summary, for slide attachments and leadership meetings. */
export default function PrintSummary() {
  useTitle('Ringkasan eksekutif')
  const a = useAnalytics()
  const meta = useMeta()
  const s = a.summary.data

  if (a.summary.isError) {
    return (
      <div className="page page-narrow">
        <ErrorState message={errorMessage(a.summary.error)} onRetry={() => a.summary.refetch()} />
      </div>
    )
  }
  if (!s || a.units.isLoading) {
    return (
      <div className="page page-narrow">
        <SkeletonList rows={4} height={120} />
      </div>
    )
  }

  const today = new Date().toISOString()

  return (
    <div style={{ background: 'var(--bg)', minHeight: '100dvh', padding: '16px 0' }}>
      <div className="row no-print" style={{ maxWidth: '210mm', margin: '0 auto 12px', padding: '0 12px', justifyContent: 'space-between' }}>
        <Link to="/pimpinan" className="btn btn-quiet btn-sm">
          <ArrowLeft size={16} /> Kembali ke dasbor
        </Link>
        <button className="btn btn-primary btn-sm" onClick={() => window.print()}>
          <Printer size={16} /> Cetak / simpan PDF
        </button>
      </div>

      <article className="print-page card">
        <header className="row-between" style={{ alignItems: 'flex-end', flexWrap: 'nowrap', borderBottom: '1.5px dashed var(--line-strong)', paddingBottom: 10 }}>
          <div className="row grow" style={{ gap: 10, flexWrap: 'nowrap' }}>
            <Logo size={40} />
            <div>
              <span className="cap">Ringkasan eksekutif · {meta.data?.campus.name ?? 'Kampus'}</span>
              <h1>Layanan laporan kampus</h1>
            </div>
          </div>
          <div className="row" style={{ gap: 12, flexWrap: 'nowrap', flex: 'none' }}>
            <span className="small muted" style={{ textAlign: 'right' }}>
              Periode 30 hari s.d. {formatDate(today)}
              <br />
              Sumber: Tuntas (otomatis)
            </span>
            <PnjLogo size={46} alt={`Logo ${brand.campus}`} />
          </div>
        </header>

        <section className="print-kpis">
          <div>
            <span>Laporan masuk</span>
            <b>{s.total}</b>
          </div>
          <div>
            <span>Tepat tenggat</span>
            <b>{pct(s.on_time_rate)}</b>
          </div>
          <div>
            <span>Median respons</span>
            <b>{humanDuration(s.median_response_seconds)}</b>
          </div>
          <div>
            <span>Kepuasan pelapor</span>
            <b>{s.avg_rating ? `${s.avg_rating.toLocaleString('id-ID', { maximumFractionDigits: 1 })}/5` : '-'}</b>
          </div>
          <div>
            <span>Masih terbuka</span>
            <b>{s.open}</b>
          </div>
          <div>
            <span>Eskalasi aktif</span>
            <b style={{ color: s.escalations_active ? 'var(--danger)' : undefined }}>{s.escalations_active}</b>
          </div>
          <div>
            <span>Dibuka ulang</span>
            <b>{pct(s.reopen_rate)}</b>
          </div>
          <div>
            <span>Akurasi saran AI</span>
            <b>{pct(s.ai_accuracy)}</b>
          </div>
        </section>

        <section>
          <h2>Kinerja unit (90 hari)</h2>
          <table>
            <thead>
              <tr>
                <th>Unit</th>
                <th>Total</th>
                <th>Terbuka</th>
                <th>Tepat tenggat</th>
                <th>Median respons</th>
                <th>Rating</th>
                <th>Tereskalasi</th>
              </tr>
            </thead>
            <tbody>
              {(a.units.data ?? []).map((u) => (
                <tr key={u.unit.id}>
                  <td>
                    <b>{u.unit.name}</b>
                  </td>
                  <td>{u.total}</td>
                  <td>{u.open}</td>
                  <td>{pct(u.on_time_rate)}</td>
                  <td>{humanDuration(u.median_response_seconds)}</td>
                  <td>{u.avg_rating?.toLocaleString('id-ID', { maximumFractionDigits: 1 }) ?? '-'}</td>
                  <td>{u.breaching_now}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <div className="grid-2" style={{ gap: '6mm' }}>
          <section>
            <h2>Aset yang perlu diganti</h2>
            {a.repeat.data?.length ? (
              a.repeat.data.slice(0, 3).map((r) => (
                <div key={r.asset.id} style={{ padding: '6px 0', borderBottom: '1px dashed var(--line)' }}>
                  <b className="small">
                    {r.asset.name} · {r.building?.name}
                  </b>
                  <p className="small" style={{ color: 'var(--danger)' }}>
                    {r.recommendation}
                  </p>
                </div>
              ))
            ) : (
              <p className="small muted">Tidak ada aset yang rusak berulang.</p>
            )}
          </section>
          <section>
            <h2>5 laporan terlama yang belum selesai</h2>
            <table>
              <tbody>
                {(a.oldest.data ?? []).map((r) => (
                  <tr key={r.id}>
                    <td className="mono">{r.code}</td>
                    <td>{r.title}</td>
                    <td>{STATUS_LABEL[r.status]}</td>
                    <td>{Math.max(1, Math.round((Date.now() - new Date(r.created_at).getTime()) / 86400000))}h</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>

        {a.insight.data && (
          <section>
            <h2>
              Temuan minggu ini{' '}
              <span className="small muted" style={{ fontWeight: 500 }}>
                ({a.insight.data.source === 'ai' ? `Insight AI${a.insight.data.model ? `, ${a.insight.data.model}` : ''}` : 'insight otomatis berbasis aturan'})
              </span>
            </h2>
            {a.insight.data.findings.slice(0, 4).map((f, i) => (
              <div className="insight" key={i}>
                <span className="n">{i + 1}</span>
                <div>
                  <h4 style={{ fontSize: '0.86rem' }}>{f.title}</h4>
                  {f.recommendation && <p style={{ fontSize: '0.78rem' }}>→ {f.recommendation}</p>}
                </div>
              </div>
            ))}
          </section>
        )}

        <footer className="row-between small muted" style={{ borderTop: '1.5px dashed var(--line-strong)', paddingTop: 8, flexWrap: 'nowrap' }}>
          <span>Laporan dari jalur rahasia (Satgas PPKPT) tidak termasuk dalam ringkasan ini. Laporan yang ditutup otomatis tidak dihitung sebagai kepuasan.</span>
          <CampusCredit compact />
        </footer>
      </article>
    </div>
  )
}

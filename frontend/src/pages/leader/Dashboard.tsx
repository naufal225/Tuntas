import { useMutation, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Download, Printer, RefreshCw, Repeat, Sparkles } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Area, AreaChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { CampusMap } from '../../components/CampusMap'
import { Empty, ErrorState, SlaPill, StatusBadge, UrgencyBadge } from '../../components/ui'
import { api, errorMessage } from '../../lib/api'
import { formatDate, formatDateTime, humanDuration, pct, timeAgo } from '../../lib/format'
import { useMeta, useNow, useTitle } from '../../lib/hooks'
import { useToast } from '../../lib/toast'
import { downloadCsv, useAnalytics, type InsightData } from './analytics'
import '../public.css'

const weekFmt = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short' })

function Delta({ now, prev, invert = false, unit = 'poin' }: { now: number | null; prev: number | null; invert?: boolean; unit?: string }) {
  if (now === null || prev === null) return null
  const diff = Math.round((now - prev) * 100)
  if (diff === 0) return <small>stabil</small>
  const good = invert ? diff < 0 : diff > 0
  return (
    <small style={{ color: good ? '#f2b705' : '#ffb4a8' }}>
      {diff > 0 ? '▲' : '▼'} {Math.abs(diff)} {unit}
    </small>
  )
}

function Tile({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: 'danger' | 'warn' | 'ok' }) {
  const color = tone === 'danger' ? 'var(--danger)' : tone === 'warn' ? 'var(--warn)' : tone === 'ok' ? 'var(--ok)' : undefined
  return (
    <div className="card stat">
      <span className="label">{label}</span>
      <strong style={{ color }}>{value}</strong>
      {hint && <span className="delta muted">{hint}</span>}
    </div>
  )
}

function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="card card-pad">
      <div className="card-head">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}

function SectionSkeleton({ h = 180 }: { h?: number }) {
  return <div className="skeleton" style={{ height: h }} />
}

export default function Dashboard() {
  useTitle('Dasbor pimpinan')
  const a = useAnalytics()
  const meta = useMeta()
  const now = useNow(30000)
  const toast = useToast()
  const qc = useQueryClient()
  const [exporting, setExporting] = useState<string | null>(null)

  const generate = useMutation({
    mutationFn: () => api<{ data: InsightData }>('/analytics/insights/generate', { method: 'POST' }).then((r) => r.data),
    onSuccess: (data) => {
      qc.setQueryData(['analytics', 'insight'], data)
      toast(data.source === 'ai' ? 'Insight AI baru sudah dibuat.' : 'Insight baru dibuat dengan aturan otomatis (AI tidak aktif).')
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  })

  const exportCsv = async (kind: 'reports' | 'kpi') => {
    setExporting(kind)
    try {
      await downloadCsv(kind)
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setExporting(null)
    }
  }

  const s = a.summary.data
  const maxCat = Math.max(1, ...(a.categories.data ?? []).map((c) => c.count))
  const insight = a.insight.data

  return (
    <div className="stack-lg">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <span className="cap">Dasbor eksekutif · 30 hari terakhir</span>
          <h1>Kesehatan layanan kampus</h1>
          <p>Diperbarui otomatis setiap 15 detik. Laporan dari jalur rahasia tidak termasuk di sini.</p>
        </div>
        <div className="row no-print">
          <button className="btn btn-ghost btn-sm" onClick={() => exportCsv('reports')} disabled={exporting !== null}>
            <Download size={16} /> {exporting === 'reports' ? 'Mengunduh...' : 'CSV laporan'}
          </button>
          <button className="btn btn-ghost btn-sm" onClick={() => exportCsv('kpi')} disabled={exporting !== null}>
            <Download size={16} /> {exporting === 'kpi' ? 'Mengunduh...' : 'CSV KPI unit'}
          </button>
          <Link to="/pimpinan/cetak" className="btn btn-primary btn-sm">
            <Printer size={16} /> Ringkasan cetak
          </Link>
        </div>
      </div>

      {a.summary.isError ? (
        <ErrorState message={errorMessage(a.summary.error)} onRetry={() => a.summary.refetch()} />
      ) : !s ? (
        <SectionSkeleton h={200} />
      ) : (
        <>
          <div className="grid-2" style={{ alignItems: 'stretch' }}>
            <div className="kpi-hero reveal">
              <div className="label">Laporan selesai tepat tenggat</div>
              <div className="kpi-big">
                {pct(s.on_time_rate)}
                <Delta now={s.on_time_rate} prev={s.previous.on_time_rate} />
              </div>
              <div className="kpi-stats">
                <div>
                  <span>Median respons</span>
                  <b>{humanDuration(s.median_response_seconds)}</b>
                </div>
                <div>
                  <span>Kepuasan pelapor</span>
                  <b>{s.avg_rating ? `${s.avg_rating.toLocaleString('id-ID', { maximumFractionDigits: 1 })}/5` : '-'}</b>
                </div>
                <div>
                  <span>Dibuka ulang</span>
                  <b>{pct(s.reopen_rate)}</b>
                </div>
              </div>
            </div>
            <div className="card card-pad stack reveal reveal-2" style={{ borderColor: s.escalations_active ? 'var(--danger)' : undefined }}>
              <div className="row-between">
                <span className="label">Perlu perhatian sekarang</span>
                {s.escalations_active > 0 && <span className="badge badge-danger">Live</span>}
              </div>
              <div className="row" style={{ alignItems: 'baseline', gap: 12 }}>
                <strong style={{ fontSize: '3rem', fontWeight: 800, letterSpacing: '-0.03em', color: s.escalations_active ? 'var(--danger)' : 'var(--ok)', lineHeight: 1 }}>
                  {s.escalations_active}
                </strong>
                <span className="ink2">laporan melewati tenggat dan sudah dieskalasi ke kepala unit atau pimpinan</span>
              </div>
              <div className="row small ink2" style={{ gap: 16 }}>
                <span>
                  <b>{s.open}</b> masih terbuka
                </span>
                <span>
                  <b>{s.waiting_budget}</b> menunggu anggaran
                </span>
                <span>
                  <b>{s.auto_closed}</b> ditutup otomatis
                </span>
              </div>
            </div>
          </div>

          <div className="stat-grid">
            <Tile label="Laporan masuk" value={String(s.total)} hint={`${s.previous.total} pada 30 hari sebelumnya`} />
            <Tile label="Masih terbuka" value={String(s.open)} />
            <Tile label="Median waktu selesai" value={humanDuration(s.median_resolve_seconds)} />
            <Tile label="Rata-rata rating" value={s.avg_rating ? s.avg_rating.toLocaleString('id-ID', { maximumFractionDigits: 2 }) : '-'} hint={`dari ${s.rating_count} konfirmasi pelapor`} />
            <Tile label="Tingkat buka ulang" value={pct(s.reopen_rate)} tone={(s.reopen_rate ?? 0) > 0.1 ? 'warn' : undefined} />
            <Tile label="Akurasi saran AI" value={pct(s.ai_accuracy)} hint="saran diterima tanpa diubah" />
            <Tile label="Eskalasi aktif" value={String(s.escalations_active)} tone={s.escalations_active ? 'danger' : 'ok'} />
            <Tile label="Menunggu anggaran" value={String(s.waiting_budget)} hint="SLA dijeda, tercatat jujur" />
          </div>
        </>
      )}

      <div className="dash-grid">
        <Section title="Tren mingguan">
          {a.trend.isLoading ? (
            <SectionSkeleton h={260} />
          ) : a.trend.isError ? (
            <ErrorState message={errorMessage(a.trend.error)} onRetry={() => a.trend.refetch()} />
          ) : (
            <div className="chart-box" role="img" aria-label="Grafik laporan masuk dan selesai per minggu">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={a.trend.data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <defs>
                    <linearGradient id="gCreated" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--c2)" stopOpacity={0.28} />
                      <stop offset="100%" stopColor="var(--c2)" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="gResolved" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--c3)" stopOpacity={0.28} />
                      <stop offset="100%" stopColor="var(--c3)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="var(--viz-grid)" vertical={false} />
                  <XAxis dataKey="week" tickFormatter={(w: string) => weekFmt.format(new Date(w))} tick={{ fill: 'var(--muted)', fontSize: 12 }} axisLine={{ stroke: 'var(--viz-axis)' }} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fill: 'var(--muted)', fontSize: 12 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 12, color: 'var(--ink)', fontSize: 13 }}
                    labelFormatter={(w) => `Minggu ${weekFmt.format(new Date(String(w)))}`}
                  />
                  <Legend iconType="circle" wrapperStyle={{ fontSize: 13 }} />
                  <Area type="monotone" dataKey="created" name="Masuk" stroke="var(--c2)" strokeWidth={2.5} fill="url(#gCreated)" />
                  <Area type="monotone" dataKey="resolved" name="Selesai" stroke="var(--c3)" strokeWidth={2.5} fill="url(#gResolved)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </Section>

        <Section title="Kategori teratas (90 hari)">
          {a.categories.isLoading ? (
            <SectionSkeleton />
          ) : a.categories.isError ? (
            <ErrorState message={errorMessage(a.categories.error)} onRetry={() => a.categories.refetch()} />
          ) : !a.categories.data?.length ? (
            <Empty title="Belum ada data kategori" />
          ) : (
            <div>
              {a.categories.data.slice(0, 8).map((c) => (
                <div className="hbar" key={c.category}>
                  <span className="truncate">{c.category}</span>
                  <span className="bar" aria-hidden="true">
                    <i style={{ width: `${(c.count / maxCat) * 100}%`, background: c.type === 'cleanliness' ? 'var(--c3)' : c.type === 'admin_service' ? 'var(--c7)' : 'var(--c1)' }} />
                  </span>
                  <b>{c.count}</b>
                </div>
              ))}
              <p className="field-hint" style={{ marginTop: 8 }}>
                Biru: fasilitas · Hijau: kebersihan · Ungu: layanan administrasi
              </p>
            </div>
          )}
        </Section>
      </div>

      <div className="dash-grid">
        <Section title="Hotspot per gedung">
          {a.hotspots.isLoading ? (
            <SectionSkeleton h={380} />
          ) : a.hotspots.isError ? (
            <ErrorState message={errorMessage(a.hotspots.error)} onRetry={() => a.hotspots.refetch()} />
          ) : (
            <CampusMap
              points={(a.hotspots.data ?? []).map((h) => ({ id: h.building.id, name: h.building.name, lat: h.lat, lng: h.lng, open: h.open, total: h.total_90d, escalated: h.escalated }))}
              center={meta.data?.campus.center}
              zoom={meta.data?.campus.zoom}
            />
          )}
        </Section>

        <Section
          title="Aset bermasalah berulang"
          action={
            <span className="badge badge-danger">
              <Repeat size={12} /> Akar masalah
            </span>
          }
        >
          {a.repeat.isLoading ? (
            <SectionSkeleton />
          ) : a.repeat.isError ? (
            <ErrorState message={errorMessage(a.repeat.error)} onRetry={() => a.repeat.refetch()} />
          ) : !a.repeat.data?.length ? (
            <Empty title="Tidak ada aset yang rusak berulang">Aset dengan 3 laporan atau lebih dalam 60 hari akan muncul di sini.</Empty>
          ) : (
            <div className="stack-sm">
              {a.repeat.data.slice(0, 4).map((r) => (
                <div className="root-cause" key={r.asset.id}>
                  <div className="row-between" style={{ gap: 8 }}>
                    <b style={{ fontSize: '0.92rem' }}>{r.asset.name}</b>
                    <span className="badge badge-danger">Rusak {r.count}×</span>
                  </div>
                  <span className="small ink2">
                    {r.building?.name} · {r.asset.code}
                    {r.asset.age_years !== null ? ` · umur ${r.asset.age_years} tahun` : ''}
                  </span>
                  <span className="rec">{r.recommendation}</span>
                </div>
              ))}
            </div>
          )}
        </Section>
      </div>

      <Section title="Kinerja unit (90 hari)">
        {a.units.isLoading ? (
          <SectionSkeleton />
        ) : a.units.isError ? (
          <ErrorState message={errorMessage(a.units.error)} onRetry={() => a.units.refetch()} />
        ) : (
          <div className="table-wrap">
            <table className="table dash-table">
              <thead>
                <tr>
                  <th>Unit</th>
                  <th>Total</th>
                  <th>Terbuka</th>
                  <th>Tepat tenggat</th>
                  <th>Median respons</th>
                  <th>Median selesai</th>
                  <th>Rating</th>
                  <th>Tereskalasi</th>
                </tr>
              </thead>
              <tbody>
                {(a.units.data ?? []).map((u) => {
                  const tone = u.on_time_rate === null ? 'var(--line-strong)' : u.on_time_rate >= 0.85 ? 'var(--ok)' : u.on_time_rate >= 0.65 ? 'var(--warn)' : 'var(--danger)'
                  return (
                    <tr key={u.unit.id}>
                      <td>
                        <b>{u.unit.name}</b>
                      </td>
                      <td className="num">{u.total}</td>
                      <td className="num">{u.open}</td>
                      <td style={{ minWidth: 140 }}>
                        <div className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
                          <b className="num" style={{ color: tone, width: 42 }}>
                            {pct(u.on_time_rate)}
                          </b>
                          <span className="bar grow" aria-hidden="true">
                            <i style={{ width: `${(u.on_time_rate ?? 0) * 100}%`, background: tone }} />
                          </span>
                        </div>
                      </td>
                      <td>{humanDuration(u.median_response_seconds)}</td>
                      <td>{humanDuration(u.median_resolve_seconds)}</td>
                      <td className="num">{u.avg_rating?.toLocaleString('id-ID', { maximumFractionDigits: 1 }) ?? '-'}</td>
                      <td>{u.breaching_now > 0 ? <span className="badge badge-danger">{u.breaching_now}</span> : <span className="badge badge-ok">0</span>}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <div className="dash-grid">
        <Section
          title="Eskalasi aktif"
          action={
            a.escalations.data?.length ? (
              <span className="badge badge-danger">
                <AlertTriangle size={12} /> {a.escalations.data.length}
              </span>
            ) : undefined
          }
        >
          {a.escalations.isLoading ? (
            <SectionSkeleton />
          ) : a.escalations.isError ? (
            <ErrorState message={errorMessage(a.escalations.error)} onRetry={() => a.escalations.refetch()} />
          ) : !a.escalations.data?.length ? (
            <Empty title="Tidak ada eskalasi">Semua laporan masih dalam tenggat. Mantap.</Empty>
          ) : (
            <div className="list">
              {a.escalations.data.map((r) => (
                <Link to={`/admin?r=${r.id}`} key={r.id} className="card-flat card-pad-sm stack-sm" style={{ textDecoration: 'none', gap: 6 }}>
                  <div className="row-between" style={{ gap: 8 }}>
                    <b style={{ fontSize: '0.9rem' }}>{r.title}</b>
                    <SlaPill sla={r.sla} now={now} />
                  </div>
                  <div className="row small muted" style={{ gap: 8 }}>
                    <span className="mono">{r.code}</span>
                    <StatusBadge status={r.status} />
                    <UrgencyBadge urgency={r.urgency} />
                    <span>{r.unit?.name}</span>
                    <span>· {r.location.building?.name ?? r.location.label}</span>
                    {r.escalation_level >= 3 && <span className="badge badge-danger">Level pimpinan</span>}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </Section>

        <Section
          title="Insight mingguan"
          action={
            <button className="btn btn-ghost btn-sm" onClick={() => generate.mutate()} disabled={generate.isPending}>
              <RefreshCw size={15} className={generate.isPending ? 'spin' : undefined} /> {generate.isPending ? 'Menganalisis...' : 'Buat insight baru'}
            </button>
          }
        >
          {a.insight.isLoading ? (
            <SectionSkeleton />
          ) : a.insight.isError ? (
            <ErrorState message={errorMessage(a.insight.error)} onRetry={() => a.insight.refetch()} />
          ) : !insight ? (
            <Empty icon={<Sparkles size={28} />} title="Belum ada insight">
              Tekan "Buat insight baru" untuk merangkum temuan minggu ini.
            </Empty>
          ) : (
            <div>
              <div className="row" style={{ gap: 8, marginBottom: 4 }}>
                {insight.source === 'ai' ? <span className="ai-badge ai">✦ Insight AI{insight.model ? ` (${insight.model})` : ''}</span> : <span className="ai-badge rules">Insight otomatis (aturan)</span>}
                <span className="small muted">
                  {formatDate(insight.period_start)} - {formatDate(insight.period_end)} · dibuat {timeAgo(insight.created_at)}
                </span>
              </div>
              {insight.findings.map((f, i) => (
                <div className="insight" key={i}>
                  <span className="n">{i + 1}</span>
                  <div>
                    <h4>{f.title}</h4>
                    {f.detail && <p>{f.detail}</p>}
                    {f.recommendation && <div className="rec">→ {f.recommendation}</div>}
                  </div>
                </div>
              ))}
              <p className="field-hint">Insight hanya disusun dari angka agregat di dasbor ini, tanpa data pribadi.</p>
            </div>
          )}
        </Section>
      </div>

      <Section title="5 laporan terlama yang belum selesai">
        {a.oldest.isLoading ? (
          <SectionSkeleton />
        ) : a.oldest.isError ? (
          <ErrorState message={errorMessage(a.oldest.error)} onRetry={() => a.oldest.refetch()} />
        ) : !a.oldest.data?.length ? (
          <Empty title="Tidak ada laporan tertunda" />
        ) : (
          <div className="table-wrap">
            <table className="table dash-table">
              <thead>
                <tr>
                  <th>Kode</th>
                  <th>Laporan</th>
                  <th>Unit</th>
                  <th>Status</th>
                  <th>Umur</th>
                  <th>Masuk</th>
                </tr>
              </thead>
              <tbody>
                {a.oldest.data.map((r) => (
                  <tr key={r.id}>
                    <td className="mono small">{r.code}</td>
                    <td>
                      <Link to={`/admin?r=${r.id}`} style={{ fontWeight: 650 }}>
                        {r.title}
                      </Link>
                      <div className="small muted">{r.location.label}</div>
                    </td>
                    <td>{r.unit?.name}</td>
                    <td>
                      <StatusBadge status={r.status} />
                    </td>
                    <td className="num">
                      <b>{Math.max(1, Math.round((now - new Date(r.created_at).getTime()) / 86400000))} hari</b>
                    </td>
                    <td className="small muted">{formatDateTime(r.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
    </div>
  )
}

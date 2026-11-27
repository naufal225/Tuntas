import { CalendarClock, CheckSquare, ChevronDown, FileText, MapPin, Search, Ticket } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Empty, ErrorState, SkeletonList } from '../components/ui'
import { errorMessage } from '../lib/api'
import { useMeta, useTitle } from '../lib/hooks'
import './admin/admin.css'

export default function Services() {
  useTitle('Layanan administrasi')
  const meta = useMeta()
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const [category, setCategory] = useState('')
  const [openId, setOpenId] = useState<number | null>(null)

  const services = useMemo(() => meta.data?.services ?? [], [meta.data])
  const categories = useMemo(() => Array.from(new Set(services.map((s) => s.category))), [services])
  const filtered = services.filter((s) => {
    const text = `${s.name} ${s.description} ${s.category}`.toLowerCase()
    return (!category || s.category === category) && (!q || text.includes(q.toLowerCase()))
  })

  return (
    <div className="page page-narrow">
      <div className="page-head">
        <div>
          <h1>Layanan administrasi</h1>
          <p>Sebagian besar urusan selesai tanpa tiket. Cek SOP, dokumen, dan estimasi waktunya dulu, ya.</p>
        </div>
      </div>

      <div className="stack">
        <div className="field">
          <label className="sr-only" htmlFor="svc-q">
            Cari layanan
          </label>
          <div style={{ position: 'relative' }}>
            <Search size={18} className="muted" style={{ position: 'absolute', left: 14, top: 14 }} />
            <input id="svc-q" className="input" style={{ paddingLeft: 42 }} placeholder="Cari: legalisir, KRS, beasiswa..." value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        </div>
        {categories.length > 1 && (
          <div className="chips" role="group" aria-label="Kategori layanan">
            <button className="chip" aria-pressed={category === ''} onClick={() => setCategory('')}>
              Semua
            </button>
            {categories.map((c) => (
              <button key={c} className="chip" aria-pressed={category === c} onClick={() => setCategory(c)}>
                {c}
              </button>
            ))}
          </div>
        )}

        {meta.isLoading ? (
          <SkeletonList rows={5} height={88} />
        ) : meta.isError ? (
          <ErrorState message={errorMessage(meta.error)} onRetry={() => meta.refetch()} />
        ) : !filtered.length ? (
          <div className="card">
            <Empty
              title="Layanan tidak ditemukan"
              icon={<FileText size={26} />}
              action={
                <button className="btn btn-primary btn-sm" onClick={() => navigate('/lapor?type=admin_service')}>
                  Buat tiket umum
                </button>
              }
            >
              Coba kata kunci lain, atau langsung buat tiket bila urusanmu belum ada di daftar.
            </Empty>
          </div>
        ) : (
          <div className="list">
            {filtered.map((s) => {
              const open = openId === s.id
              return (
                <article key={s.id} className="card">
                  <button
                    className="row-between"
                    style={{ width: '100%', padding: 18, border: 0, background: 'none', cursor: 'pointer', textAlign: 'left', flexWrap: 'nowrap' }}
                    aria-expanded={open}
                    onClick={() => setOpenId(open ? null : s.id)}
                  >
                    <div className="grow">
                      <span className="cap">{s.category}</span>
                      <h2 style={{ fontFamily: 'var(--font-sans)', fontSize: '1.02rem', fontWeight: 750, marginTop: 2 }}>{s.name}</h2>
                      <span className="row small muted" style={{ gap: 6, marginTop: 4 }}>
                        <CalendarClock size={14} /> ±{s.estimate_working_days} hari kerja
                      </span>
                    </div>
                    <ChevronDown size={20} style={{ transform: open ? 'rotate(180deg)' : undefined, transition: 'transform .15s', flex: 'none' }} />
                  </button>
                  {open && (
                    <div className="stack" style={{ padding: '0 18px 18px' }}>
                      <p className="ink2">{s.description}</p>
                      <div className="stack-sm">
                        <b className="small">Langkah-langkah</b>
                        <ol className="sop">
                          {s.sop.map((step) => (
                            <li key={step}>{step}</li>
                          ))}
                        </ol>
                      </div>
                      <div className="stack-sm">
                        <b className="small">Siapkan dokumen ini</b>
                        <ul className="docs">
                          {s.required_documents.map((d) => (
                            <li key={d}>
                              <CheckSquare size={16} className="muted" style={{ flex: 'none', marginTop: 2 }} /> {d}
                            </li>
                          ))}
                        </ul>
                      </div>
                      {s.location_hint && (
                        <span className="row small ink2" style={{ gap: 6 }}>
                          <MapPin size={15} /> {s.location_hint}
                        </span>
                      )}
                      <div className="banner banner-neutral">
                        <Ticket size={18} />
                        <div>
                          <strong>Masih ada kendala?</strong>
                          Buat tiket. Tenggatnya mengikuti estimasi {s.estimate_working_days} hari kerja dan statusnya bisa kamu pantau.
                          <div>
                            <button className="btn btn-primary btn-sm" onClick={() => navigate(`/lapor?type=admin_service&service=${s.id}`)}>
                              Buat tiket
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </article>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

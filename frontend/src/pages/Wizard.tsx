import { useQuery } from '@tanstack/react-query'
import {
  ArrowLeft, ArrowRight, Building2, Camera, Check, FileText, ImagePlus, Lock, MapPin, Mic, MicOff, QrCode,
  ShieldAlert, Sparkles, TriangleAlert, Users, Wrench, X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { AiBadge, Spinner, StatusBadge, UrgencyBadge } from '../components/ui'
import { api, ApiError, errorMessage, toFormData } from '../lib/api'
import { useAuth } from '../lib/auth'
import { clearDraft, enqueue, loadDraft, rememberTracking, saveDraft } from '../lib/drafts'
import { TYPE_LABEL, URGENCY_LABEL, timeAgo } from '../lib/format'
import { useMeta, useOnline, useTitle } from '../lib/hooks'
import { compressImage } from '../lib/image'
import { useToast } from '../lib/toast'
import type { DuplicateCandidate, ReportType, Status, Triage, Urgency } from '../lib/types'

interface Resolved {
  kind: 'asset' | 'room'
  building: { id: number; name: string }
  floor: { id: number; name: string }
  room: { id: number; name: string; code: string }
  asset: { id: number; code: string; name: string; type: string } | null
  open_reports: { id: number; code: string; title: string; status: Status; supporters_count: number; created_at: string }[]
}

// Minimal Web Speech API typing (not in lib.dom for all browsers).
type SpeechRec = {
  lang: string
  interimResults: boolean
  continuous: boolean
  start: () => void
  stop: () => void
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void) | null
  onend: (() => void) | null
  onerror: (() => void) | null
}

const STEP_LABELS = ['Foto & cerita', 'Lokasi', 'Tinjau & kirim']

export default function Wizard() {
  useTitle('Lapor')
  const { code: qrCode } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const toast = useToast()
  const online = useOnline()
  const { user } = useAuth()
  const meta = useMeta()

  const presetType = params.get('type') === 'admin_service' ? 'admin_service' : null
  const presetService = params.get('service') ? Number(params.get('service')) : null

  const [step, setStep] = useState(0)
  const [description, setDescription] = useState('')
  const [photos, setPhotos] = useState<File[]>([])
  const [buildingId, setBuildingId] = useState<number | null>(null)
  const [floorId, setFloorId] = useState<number | null>(null)
  const [roomId, setRoomId] = useState<number | null>(null)
  const [assetId, setAssetId] = useState<number | null>(null)
  const [serviceId, setServiceId] = useState<number | null>(presetService)
  const [docs, setDocs] = useState<string[]>([])
  const [editLocation, setEditLocation] = useState(false)

  const [triage, setTriage] = useState<Triage | null>(null)
  const [triageKey, setTriageKey] = useState('')
  const [triaging, setTriaging] = useState(false)
  const [type, setType] = useState<ReportType>(presetType ?? 'facility')
  const [category, setCategory] = useState('')
  const [urgency, setUrgency] = useState<Urgency>('medium')
  const [title, setTitle] = useState('')
  const [anonymous, setAnonymous] = useState(false)
  const [consent, setConsent] = useState(false)
  const [dupes, setDupes] = useState<DuplicateCandidate[]>([])
  const [dupeDecision, setDupeDecision] = useState<'pending' | 'different'>('pending')
  const [submitting, setSubmitting] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [draftOffer, setDraftOffer] = useState<Awaited<ReturnType<typeof loadDraft>>>(null)
  const startedAt = useRef(Date.now())

  // QR: resolve the code to a location, then prefill.
  const resolved = useQuery({
    queryKey: ['resolve', qrCode],
    queryFn: () => api<{ data: Resolved }>(`/resolve/${encodeURIComponent(qrCode!)}`).then((r) => r.data),
    enabled: Boolean(qrCode),
    retry: false,
  })
  useEffect(() => {
    const r = resolved.data
    if (!r) return
    setBuildingId(r.building.id)
    setFloorId(r.floor.id)
    setRoomId(r.room.id)
    setAssetId(r.asset?.id ?? null)
  }, [resolved.data])

  // Offer to restore an autosaved draft (not when arriving from a QR code).
  useEffect(() => {
    if (qrCode || presetType) return
    void loadDraft().then((d) => {
      if (d && (d.description || d.photos.length) && Date.now() - d.updatedAt < 3 * 86400000) setDraftOffer(d)
    })
  }, [qrCode, presetType])

  // Autosave (debounced).
  useEffect(() => {
    if (!description && !photos.length) return
    const id = setTimeout(() => {
      void saveDraft({ step, description, photos, buildingId, floorId, roomId, assetId, qrCode: qrCode ?? null, updatedAt: Date.now() })
    }, 600)
    return () => clearTimeout(id)
  }, [step, description, photos, buildingId, floorId, roomId, assetId, qrCode])

  const building = meta.data?.buildings.find((b) => b.id === buildingId) ?? null
  const floor = building?.floors.find((f) => f.id === floorId) ?? null
  const room = floor?.rooms.find((r) => r.id === roomId) ?? building?.floors.flatMap((f) => f.rooms).find((r) => r.id === roomId) ?? null
  const asset = room?.assets.find((a) => a.id === assetId) ?? null
  const service = meta.data?.services.find((s) => s.id === serviceId) ?? null
  const isAdmin = type === 'admin_service'
  const fromQr = Boolean(resolved.data) && !editLocation

  const locationLabel = [building?.name, room ? `Ruang ${room.name}` : null, asset?.name].filter(Boolean).join(' · ')

  // ---- Triage + duplicates (step 3) --------------------------------------
  const currentKey = `${description}|${photos.length}|${roomId}|${assetId}`
  const runTriage = useCallback(async () => {
    if (description.trim().length < 5) return
    setTriaging(true)
    try {
      const fd = toFormData({ description, room_id: roomId, asset_id: assetId, photo: photos[0] })
      const res = await api<{ data: Triage }>('/reports/triage', { body: fd })
      const t = res.data
      setTriage(t)
      setTriageKey(currentKey)
      if (!presetType) {
        setType(t.type === 'sensitive' ? 'facility' : t.type)
      }
      if (!presetType || t.type === 'admin_service') setCategory(t.category)
      setUrgency(t.urgency)
      setTitle(t.title)
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 0)) toast(errorMessage(e), 'error')
      // Offline: let the student pick manually.
    } finally {
      setTriaging(false)
    }
  }, [description, roomId, assetId, photos, currentKey, presetType, toast])

  const runDupes = useCallback(async (cat?: string) => {
    if (isAdmin) return setDupes([])
    try {
      const res = await api<{ data: DuplicateCandidate[] }>('/reports/check-duplicates', {
        body: { description, category: cat ?? category, building_id: buildingId, room_id: roomId, asset_id: assetId },
      })
      setDupes(res.data)
    } catch {
      setDupes([])
    }
  }, [description, category, buildingId, roomId, assetId, isAdmin])

  useEffect(() => {
    if (step !== 2 || !online) return
    if (triageKey !== currentKey && !triaging) void runTriage()
  }, [step, online, triageKey, currentKey, triaging, runTriage])

  useEffect(() => {
    if (step === 2 && online && category) void runDupes()
  }, [step, online, category, runDupes])

  // Admin service preset: category from the service.
  useEffect(() => {
    if (presetType && service) {
      setCategory(service.category)
      setTitle((t) => t || `Kendala ${service.name}`)
    }
  }, [presetType, service])

  // ---- Photos & voice -----------------------------------------------------
  const fileInput = useRef<HTMLInputElement>(null)
  const addPhotos = async (files: FileList | null) => {
    if (!files) return
    const list = Array.from(files).slice(0, 3 - photos.length)
    const compressed = await Promise.all(list.map((f) => compressImage(f)))
    const tooBig = compressed.find((f) => f.size > 5 * 1024 * 1024)
    if (tooBig) toast('Foto terlalu besar (maks. 5 MB).', 'error')
    setPhotos((p) => [...p, ...compressed.filter((f) => f.size <= 5 * 1024 * 1024)].slice(0, 3))
  }
  const previews = useMemo(() => photos.map((p) => URL.createObjectURL(p)), [photos])
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews])

  const recRef = useRef<SpeechRec | null>(null)
  const [listening, setListening] = useState(false)
  const speechSupported = typeof window !== 'undefined' && ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window)
  const toggleVoice = () => {
    if (listening) {
      recRef.current?.stop()
      return
    }
    const Ctor = (window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec }).SpeechRecognition
      ?? (window as unknown as { webkitSpeechRecognition?: new () => SpeechRec }).webkitSpeechRecognition
    if (!Ctor) return
    const rec = new Ctor()
    rec.lang = 'id-ID'
    rec.interimResults = false
    rec.continuous = true
    const base = description ? description.trimEnd() + ' ' : ''
    let text = ''
    rec.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) text += e.results[i][0].transcript + ' '
      setDescription((base + text).trimEnd())
    }
    rec.onend = () => setListening(false)
    rec.onerror = () => {
      setListening(false)
      toast('Mikrofon tidak bisa dipakai. Ketik saja, ya.', 'error')
    }
    recRef.current = rec
    rec.start()
    setListening(true)
  }

  // ---- Navigation ----------------------------------------------------------
  const next = () => {
    if (step === 0) {
      if (description.trim().length < 5) {
        setErrors({ description: 'Ceritakan masalahnya minimal satu kalimat pendek.' })
        return
      }
      setErrors({})
      // From a QR code the location is already known: jump straight to review.
      setStep(fromQr ? 2 : 1)
      if (online && fromQr) void runTriage()
      return
    }
    if (step === 1) {
      if (isAdmin && !serviceId) return setErrors({ location: 'Pilih layanan yang bermasalah.' })
      if (!isAdmin && !buildingId) return setErrors({ location: 'Pilih gedung dulu, ya. Ruang dan aset boleh dilewati.' })
      setErrors({})
      setStep(2)
    }
  }
  const back = () => setStep((s) => (s === 2 && fromQr ? 0 : Math.max(0, s - 1)))

  const meToo = async (candidate: DuplicateCandidate) => {
    try {
      const r = await api<{ data: { supporters_count: number; already: boolean } }>(`/reports/${candidate.id}/me-too`, { method: 'POST' })
      await clearDraft()
      navigate(`/laporan/${candidate.id}`, { state: { supported: true, already: r.data.already } })
      toast(r.data.already ? 'Kamu sudah mendukung laporan ini sebelumnya.' : `Dukunganmu tercatat. Kini ${r.data.supporters_count + 1} orang mengalami masalah ini.`)
    } catch (e) {
      toast(errorMessage(e), 'error')
    }
  }

  const submit = async () => {
    const errs: Record<string, string> = {}
    if (!category) errs.category = 'Pilih kategori.'
    if (title.trim().length < 3) errs.title = 'Beri judul singkat.'
    if (!consent) errs.consent = 'Centang persetujuan terlebih dahulu.'
    setErrors(errs)
    if (Object.keys(errs).length) return

    const fields: Record<string, unknown> = {
      type, category, title: title.trim(), description: description.trim(), urgency,
      building_id: isAdmin ? null : buildingId, floor_id: isAdmin ? null : floorId, room_id: isAdmin ? null : roomId, asset_id: isAdmin ? null : assetId,
      service_id: isAdmin ? serviceId : null, documents_checklist: isAdmin ? docs : undefined,
      is_anonymous: anonymous, channel: qrCode ? 'qr' : 'web', consent: '1',
      ai_payload: triage ? JSON.stringify(triage) : undefined,
    }

    if (!online) {
      await enqueue({ id: String(Date.now()), fields, photos, title: title.trim(), queuedAt: Date.now() })
      await clearDraft()
      toast('Kamu offline. Laporan disimpan dan akan terkirim otomatis saat online.')
      navigate('/sukses/antre', { state: { queued: true, title } })
      return
    }

    setSubmitting(true)
    try {
      const res = await api<{ data: { code: string; tracking_code: string; sla: unknown } }>('/reports', { body: toFormData({ ...fields, photos }) })
      await clearDraft()
      rememberTracking(res.data.tracking_code, title.trim())
      navigate(`/sukses/${res.data.tracking_code}`, {
        state: { code: res.data.code, title: title.trim(), seconds: Math.round((Date.now() - startedAt.current) / 1000), location: isAdmin ? service?.name : locationLabel },
      })
    } catch (e) {
      if (e instanceof ApiError) {
        const fe: Record<string, string> = {}
        Object.entries(e.errors).forEach(([k, v]) => (fe[k.split('.')[0]] = v[0]))
        setErrors(fe)
      }
      toast(errorMessage(e), 'error')
    } finally {
      setSubmitting(false)
    }
  }

  const categories = meta.data?.categories[type] ?? []
  const openInRoom = resolved.data?.open_reports ?? []
  const inProgress = openInRoom.find((r) => r.status === 'in_progress')

  // ---- Render ---------------------------------------------------------------
  return (
    <div className="page page-narrow">
      <div className="row-between" style={{ marginBottom: 14 }}>
        <div>
          <span className="cap">{isAdmin ? 'Tiket layanan administrasi' : 'Lapor masalah kampus'}</span>
          <h1 style={{ fontSize: '1.6rem', marginTop: 2 }}>{STEP_LABELS[step]}</h1>
        </div>
        {qrCode && (
          <span className="badge badge-ink">
            <QrCode size={13} /> via QR
          </span>
        )}
      </div>

      <div className="wizard-steps" aria-label={`Langkah ${step + 1} dari 3`}>
        {STEP_LABELS.map((l, i) => (
          <div key={l} className={i < step || (i === 1 && step === 2 && fromQr) ? 'done' : i === step ? 'now' : ''}>
            <i />
            <span>
              {i + 1}. {l}
            </span>
          </div>
        ))}
      </div>

      {draftOffer && step === 0 && (
        <div className="banner banner-info" style={{ marginBottom: 14 }}>
          <FileText size={18} />
          <div className="grow">
            <strong>Ada draf laporan yang belum terkirim</strong>
            {draftOffer.description.slice(0, 80) || `${draftOffer.photos.length} foto`}
            <div className="row" style={{ marginTop: 8 }}>
              <button
                className="btn btn-primary btn-sm"
                onClick={() => {
                  setDescription(draftOffer.description)
                  setPhotos(draftOffer.photos.map((b, i) => new File([b], `draf-${i}.jpg`, { type: 'image/jpeg' })))
                  setBuildingId(draftOffer.buildingId)
                  setFloorId(draftOffer.floorId)
                  setRoomId(draftOffer.roomId)
                  setAssetId(draftOffer.assetId)
                  setDraftOffer(null)
                }}
              >
                Lanjutkan draf
              </button>
              <button className="btn btn-quiet btn-sm" onClick={() => { void clearDraft(); setDraftOffer(null) }}>
                Mulai baru
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---------------- STEP 1: photo + description ---------------- */}
      {step === 0 && (
        <div className="stack reveal">
          {qrCode && resolved.isLoading && <div className="skeleton" style={{ height: 64, borderRadius: 14 }} />}
          {qrCode && resolved.isError && (
            <div className="banner banner-warn">
              <TriangleAlert size={18} />
              <div>
                <strong>Kode QR tidak dikenal</strong>
                Tidak apa-apa, kamu tetap bisa melapor dan memilih lokasi manual.
              </div>
            </div>
          )}
          {resolved.data && (
            <div className="loc-chip">
              <MapPin size={20} />
              <div className="grow">
                <b>{[resolved.data.building.name, `Ruang ${resolved.data.room.name}`].join(' · ')}</b>
                {resolved.data.asset ? `${resolved.data.asset.name} · ${resolved.data.asset.code}` : resolved.data.floor.name}
                <div className="small">Lokasi terisi otomatis dari QR</div>
              </div>
              <Check size={20} />
            </div>
          )}
          {inProgress && (
            <div className="banner banner-info">
              <Wrench size={18} />
              <div>
                <strong>Sedang dalam perbaikan di ruang ini</strong>
                "{inProgress.title}" sedang ditangani petugas ({timeAgo(inProgress.created_at)}). Kalau masalahmu sama, kamu bisa mendukungnya di langkah terakhir.
              </div>
            </div>
          )}

          <div className="field">
            <span className="label">Foto (opsional, maks. 3)</span>
            {photos.length === 0 ? (
              <button type="button" className="photo-drop" onClick={() => fileInput.current?.click()}>
                <span className="ico-tile">
                  <Camera size={26} />
                </span>
                <b>Ambil atau pilih foto</b>
                <span className="small muted">Foto membantu petugas tahu apa yang perlu dibawa</span>
              </button>
            ) : (
              <div className="photos">
                {previews.map((src, i) => (
                  <figure key={src}>
                    <img src={src} alt={`Foto ${i + 1}`} />
                    <button type="button" aria-label={`Hapus foto ${i + 1}`} onClick={() => setPhotos((p) => p.filter((_, j) => j !== i))}>
                      <X size={16} />
                    </button>
                  </figure>
                ))}
                {photos.length < 3 && (
                  <button type="button" className="photo-drop" style={{ minHeight: 0, aspectRatio: '4/3', padding: 8 }} onClick={() => fileInput.current?.click()}>
                    <ImagePlus size={22} />
                    <span className="small">Tambah</span>
                  </button>
                )}
              </div>
            )}
            <input ref={fileInput} type="file" accept="image/*" capture="environment" multiple hidden onChange={(e) => { void addPhotos(e.target.files); e.target.value = '' }} />
          </div>

          <div className="field">
            <label className="label" htmlFor="desc">
              Ceritakan masalahnya
            </label>
            <textarea
              id="desc"
              className="textarea"
              placeholder={isAdmin ? 'Contoh: Surat aktif kuliah saya belum jadi padahal sudah 5 hari.' : 'Contoh: AC bocor, airnya menetes ke meja depan dan dekat stop kontak.'}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              aria-invalid={Boolean(errors.description)}
              maxLength={3000}
            />
            <div className="row-between">
              <span className="field-hint">Tidak perlu panjang. Apa yang rusak dan seberapa mengganggu.</span>
              {speechSupported && (
                <button type="button" className="btn btn-ghost btn-sm mic-btn" aria-pressed={listening} onClick={toggleVoice}>
                  {listening ? <MicOff size={16} /> : <Mic size={16} />}
                  {listening ? 'Berhenti' : 'Bicara'}
                </button>
              )}
            </div>
            {errors.description && <span className="field-error">{errors.description}</span>}
          </div>

          {!presetType && (
            <div className="banner banner-neutral">
              <ShieldAlert size={18} />
              <div className="small">
                Menyangkut kekerasan, pelecehan, atau ancaman? Gunakan <Link className="link" to="/sensitif">jalur rahasia</Link>.
                Urusan surat, nilai, atau UKT? Cek <Link className="link" to="/layanan">katalog layanan</Link> dulu.
              </div>
            </div>
          )}
        </div>
      )}

      {/* ---------------- STEP 2: location (or service) ---------------- */}
      {step === 1 && (
        <div className="stack reveal">
          {isAdmin ? (
            <>
              <div className="field">
                <span className="label">Layanan yang bermasalah</span>
                <div className="option-grid">
                  {meta.data?.services.map((s) => (
                    <button key={s.id} type="button" className="option" aria-pressed={serviceId === s.id} onClick={() => { setServiceId(s.id); setDocs([]) }}>
                      <b>{s.name}</b>
                      <span>Estimasi {s.estimate_working_days} hari kerja</span>
                    </button>
                  ))}
                </div>
              </div>
              {service && (
                <div className="card card-pad-sm stack-sm">
                  <span className="label">Dokumen yang sudah kamu siapkan</span>
                  {service.required_documents.map((d) => (
                    <label key={d} className="check">
                      <input type="checkbox" checked={docs.includes(d)} onChange={(e) => setDocs((x) => (e.target.checked ? [...x, d] : x.filter((y) => y !== d)))} />
                      {d}
                    </label>
                  ))}
                  <span className="field-hint">Petugas langsung tahu apa yang masih kurang, jadi tidak perlu bolak-balik.</span>
                </div>
              )}
            </>
          ) : (
            <>
              {meta.isLoading && <div className="skeleton" style={{ height: 200 }} />}
              <div className="field">
                <span className="label">
                  <Building2 size={14} style={{ verticalAlign: -2 }} /> Gedung
                </span>
                <div className="option-grid">
                  {meta.data?.buildings.map((b) => (
                    <button key={b.id} type="button" className="option" aria-pressed={buildingId === b.id} onClick={() => { setBuildingId(b.id); setFloorId(null); setRoomId(null); setAssetId(null) }}>
                      <b>{b.name}</b>
                      <span>{b.floors.length} lantai</span>
                    </button>
                  ))}
                </div>
              </div>
              {building && (
                <div className="field reveal">
                  <span className="label">Lantai</span>
                  <div className="chips">
                    {building.floors.map((f) => (
                      <button key={f.id} type="button" className="chip" aria-pressed={floorId === f.id} onClick={() => { setFloorId(f.id); setRoomId(null); setAssetId(null) }}>
                        {f.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {floor && (
                <div className="field reveal">
                  <span className="label">Ruang (opsional)</span>
                  <div className="option-grid">
                    {floor.rooms.map((r) => (
                      <button key={r.id} type="button" className="option" aria-pressed={roomId === r.id} onClick={() => { setRoomId(r.id); setAssetId(null) }}>
                        <b>{r.name}</b>
                        <span>{r.code}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {room && room.assets.length > 0 && (
                <div className="field reveal">
                  <span className="label">Barang yang bermasalah (opsional)</span>
                  <div className="chips">
                    {room.assets.map((a) => (
                      <button key={a.id} type="button" className="chip" aria-pressed={assetId === a.id} onClick={() => setAssetId(assetId === a.id ? null : a.id)}>
                        {a.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
          {errors.location && <span className="field-error">{errors.location}</span>}
        </div>
      )}

      {/* ---------------- STEP 3: review ---------------- */}
      {step === 2 && (
        <div className="stack reveal">
          {!isAdmin && (
            <div className="loc-chip" style={{ background: 'var(--surface)', border: '1px solid var(--line)', color: 'var(--ink-2)' }}>
              <MapPin size={20} />
              <div className="grow">
                <b>{locationLabel || 'Lokasi belum dipilih'}</b>
                {fromQr ? 'Dari QR di lokasi' : 'Dipilih manual'}
              </div>
              <button type="button" className="btn btn-quiet btn-sm" onClick={() => { setEditLocation(true); setStep(1) }}>
                Ubah
              </button>
            </div>
          )}

          {/* Duplicate check */}
          {dupes.length > 0 && dupeDecision === 'pending' && (
            <div className="dup reveal" role="region" aria-label="Laporan serupa">
              <div>
                <b style={{ fontSize: '1.02rem' }}>Sepertinya sudah ada yang melaporkan ini</b>
                <p className="small ink2">Dukung laporan yang ada supaya prioritasnya naik dan kamu ikut dapat kabarnya.</p>
              </div>
              {dupes.map((d) => (
                <div key={d.id} className="dup-item">
                  <div className="grow">
                    <b>{d.title}</b>
                    <span className="small muted">
                      {d.code} · {timeAgo(d.created_at)} · {d.supporters_count + 1} orang mengalami
                    </span>
                    <div style={{ marginTop: 6 }}>
                      <StatusBadge status={d.status} />
                    </div>
                  </div>
                  <span className="match" title="Kemiripan">
                    {Math.round(d.score * 100)}%
                  </span>
                </div>
              ))}
              <div className="row">
                <button type="button" className="btn btn-primary" onClick={() => void meToo(dupes[0])}>
                  <Users size={18} /> Saya juga mengalami ini
                </button>
                <button type="button" className="btn btn-quiet" onClick={() => setDupeDecision('different')}>
                  Ini masalah berbeda, lanjut kirim
                </button>
              </div>
            </div>
          )}

          {/* AI suggestion */}
          <div className="ai-card">
            <div className="ai-top">
              {triaging ? (
                <Spinner label="Menganalisis foto & cerita..." />
              ) : triage ? (
                <AiBadge source={triage.source} />
              ) : (
                <span className="ai-badge rules">{online ? 'Isi manual' : 'Offline: isi manual'}</span>
              )}
              {triage && !triaging && (
                <span className="small muted">
                  Keyakinan <span className="mono">{triage.confidence.toFixed(2)}</span> · bisa diubah
                </span>
              )}
            </div>
            <div className="ai-body">
              {triage?.safety_risk && (
                <div className="banner banner-danger">
                  <TriangleAlert size={18} />
                  <div>
                    <strong>Ada risiko keselamatan</strong>
                    Jauhi area tersebut dan beri tahu orang sekitar. Urgensi kami naikkan otomatis.
                  </div>
                </div>
              )}
              {triage?.type === 'sensitive' && (
                <div className="banner banner-warn">
                  <Lock size={18} />
                  <div>
                    <strong>Ceritamu menyangkut keselamatan seseorang</strong>
                    Demi keamananmu, laporkan lewat jalur rahasia: hanya dibaca Satgas PPKPT dan tidak tampil di mana pun.
                    <div>
                      <Link to="/sensitif" className="btn btn-primary btn-sm">
                        Buka jalur rahasia
                      </Link>
                    </div>
                  </div>
                </div>
              )}
              {triage?.summary && <p className="small ink2">{triage.summary}</p>}

              {!presetType && (
                <div className="field">
                  <span className="label">Jenis</span>
                  <div className="segmented block" role="group">
                    {(['facility', 'cleanliness', 'admin_service'] as ReportType[]).map((t) => (
                      <button key={t} type="button" aria-pressed={type === t} onClick={() => { setType(t); setCategory(meta.data?.categories[t]?.[0] ?? '') }}>
                        {t === 'facility' ? 'Fasilitas' : t === 'cleanliness' ? 'Kebersihan' : 'Administrasi'}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="field">
                <label className="label" htmlFor="cat">
                  Kategori
                </label>
                <select id="cat" className="select" value={category} onChange={(e) => setCategory(e.target.value)} aria-invalid={Boolean(errors.category)}>
                  <option value="">Pilih kategori</option>
                  {categories.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
                {errors.category && <span className="field-error">{errors.category}</span>}
              </div>

              <div className="field">
                <span className="label">Seberapa mendesak?</span>
                <div className="chips">
                  {(['low', 'medium', 'high', 'critical'] as Urgency[]).map((u) => (
                    <button key={u} type="button" className="chip" aria-pressed={urgency === u} onClick={() => setUrgency(u)}>
                      {URGENCY_LABEL[u]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="field">
                <label className="label" htmlFor="ttl">
                  Judul singkat
                </label>
                <input id="ttl" className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} aria-invalid={Boolean(errors.title)} />
                {errors.title && <span className="field-error">{errors.title}</span>}
              </div>

              {triage && (
                <div className="row small muted">
                  <Sparkles size={14} /> Diteruskan ke <b style={{ color: 'var(--ink)' }}>{triage.unit}</b>
                  {triage.urgency !== urgency && <span>· saran urgensi: <UrgencyBadge urgency={triage.urgency} /></span>}
                </div>
              )}
            </div>
          </div>

          <label className="switch-row">
            <span>
              <b style={{ display: 'block' }}>Kirim sebagai anonim</b>
              <span className="small muted">Namamu tidak terlihat oleh petugas maupun publik. Kamu tetap bisa dibalas lewat kode pelacakan.</span>
            </span>
            <input type="checkbox" checked={anonymous} onChange={(e) => setAnonymous(e.target.checked)} />
          </label>
          {!user && (
            <p className="small muted">
              Kamu melapor sebagai tamu. Simpan kode pelacakan setelah mengirim, atau <Link className="link" to="/masuk?next=/lapor">masuk</Link> agar laporan tersimpan di akunmu.
            </p>
          )}

          <label className="check">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>
              Saya setuju data laporan ini diproses untuk penanganan masalah sesuai <Link className="link" to="/privasi">kebijakan privasi</Link>.
            </span>
          </label>
          {errors.consent && <span className="field-error">{errors.consent}</span>}
          {isAdmin && service && <p className="small muted">Tenggat mengikuti estimasi layanan: {service.estimate_working_days} hari kerja.</p>}
          {!isAdmin && <p className="small muted">Jenis: {TYPE_LABEL[type]}</p>}
        </div>
      )}

      <div className="wizard-foot">
        {step > 0 && (
          <button type="button" className="btn btn-ghost" onClick={back} style={{ flex: '0 0 auto' }}>
            <ArrowLeft size={18} /> Kembali
          </button>
        )}
        {step < 2 ? (
          <button type="button" className="btn btn-primary btn-lg" onClick={next}>
            Lanjut <ArrowRight size={18} />
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-accent btn-lg"
            onClick={() => void submit()}
            disabled={submitting || triaging || (dupes.length > 0 && dupeDecision === 'pending')}
          >
            {submitting ? <Spinner label="Mengirim..." /> : dupes.length > 0 && dupeDecision === 'pending' ? 'Pilih dulu di atas' : online ? 'Kirim laporan' : 'Simpan & kirim nanti'}
          </button>
        )}
      </div>
    </div>
  )
}

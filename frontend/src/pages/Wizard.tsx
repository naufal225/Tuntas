import { useQuery } from '@tanstack/react-query'
import {
  ArrowLeft, ArrowRight, Camera, Check, FileText, ImageUp, Lock, MapPin, QrCode, Sparkles, TriangleAlert, Users, Wrench, X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { AiBadge, Spinner, StatusBadge } from '../components/ui'
import { api, ApiError, errorMessage, toFormData } from '../lib/api'
import { clearDraft, enqueue, loadDraft, rememberTracking, saveDraft } from '../lib/drafts'
import { URGENCY_LABEL, timeAgo } from '../lib/format'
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

const STEP_LABELS = ['Foto', 'Lokasi', 'Kirim']
const MAX_PHOTOS = 3
const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp']

export default function Wizard() {
  useTitle('Lapor')
  const { code: qrCode } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const toast = useToast()
  const online = useOnline()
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
  const [locationNote, setLocationNote] = useState('')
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
      void saveDraft({ step, description, photos, buildingId, floorId, roomId, assetId, locationNote, qrCode: qrCode ?? null, updatedAt: Date.now() })
    }, 600)
    return () => clearTimeout(id)
  }, [step, description, photos, buildingId, floorId, roomId, assetId, locationNote, qrCode])

  const building = meta.data?.buildings.find((b) => b.id === buildingId) ?? null
  const floor = building?.floors.find((f) => f.id === floorId) ?? null
  const allRooms = building?.floors.flatMap((f) => f.rooms) ?? []
  const room = allRooms.find((r) => r.id === roomId) ?? null
  const asset = room?.assets.find((a) => a.id === assetId) ?? null
  const service = meta.data?.services.find((s) => s.id === serviceId) ?? null
  const isAdmin = type === 'admin_service'
  const fromQr = Boolean(resolved.data) && !editLocation
  const needsRoomText = Boolean(building) && allRooms.length === 0

  const locationLabel = [building?.name, room ? `Ruang ${room.name}` : null, locationNote.trim() || null, asset?.name].filter(Boolean).join(' · ')

  const pickBuilding = (id: number | null) => {
    setBuildingId(id)
    setFloorId(null)
    setRoomId(null)
    setAssetId(null)
    setLocationNote('')
    setErrors({})
  }

  // ---- Triage + duplicates (step 3) --------------------------------------
  const text = description.trim()
  const currentKey = `${text}|${photos.length}|${buildingId}|${roomId}|${assetId}|${locationNote}`
  const runTriage = useCallback(async () => {
    if (!text && !photos.length) return
    setTriaging(true)
    try {
      const fd = toFormData({ description: text, building_id: buildingId, room_id: roomId, asset_id: assetId, location_note: locationNote.trim(), photo: photos[0] })
      const t = (await api<{ data: Triage }>('/reports/triage', { body: fd })).data
      // The keyword fallback cannot read a photo: with no text and no asset it has nothing to go on.
      if (!text && t.source === 'rules' && !assetId) {
        setTriage(null)
        return
      }
      setTriage(t)
      if (!presetType) setType(t.type === 'sensitive' ? 'facility' : t.type)
      if (!presetType || t.type === 'admin_service') setCategory(t.category)
      setUrgency(t.urgency)
      setTitle(t.title)
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 0)) toast(errorMessage(e), 'error')
      // Offline: let the student pick manually.
    } finally {
      // Mark this input as tried, so a failure is not retried in a loop.
      setTriageKey(currentKey)
      setTriaging(false)
    }
  }, [text, buildingId, roomId, assetId, locationNote, photos, currentKey, presetType, toast])

  const runDupes = useCallback(async () => {
    if (isAdmin) return setDupes([])
    try {
      const res = await api<{ data: DuplicateCandidate[] }>('/reports/check-duplicates', {
        body: { description: text || category, category, building_id: buildingId, room_id: roomId, asset_id: assetId },
      })
      setDupes(res.data)
    } catch {
      setDupes([])
    }
  }, [text, category, buildingId, roomId, assetId, isAdmin])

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

  // ---- Photos --------------------------------------------------------------
  const cameraInput = useRef<HTMLInputElement>(null)
  const galleryInput = useRef<HTMLInputElement>(null)
  const [processing, setProcessing] = useState(false)
  const addPhotos = async (files: File[]) => {
    if (!files.length) return
    setProcessing(true)
    try {
      const compressed = await Promise.all(files.slice(0, MAX_PHOTOS - photos.length).map((f) => compressImage(f)))
      const usable = compressed.filter((f) => ACCEPTED.includes(f.type) && f.size <= 5 * 1024 * 1024)
      if (usable.length < compressed.length) toast('Sebagian foto tidak bisa dipakai. Gunakan JPG, PNG, atau WebP.', 'error')
      if (files.length > MAX_PHOTOS - photos.length) toast(`Maksimal ${MAX_PHOTOS} foto.`, 'error')
      setPhotos((p) => [...p, ...usable].slice(0, MAX_PHOTOS))
      if (usable.length) setErrors({})
    } finally {
      setProcessing(false)
    }
  }
  const onPick = (input: HTMLInputElement) => {
    const files = Array.from(input.files ?? [])
    input.value = ''
    void addPhotos(files)
  }
  const previews = useMemo(() => photos.map((p) => URL.createObjectURL(p)), [photos])
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews])

  // ---- Navigation ----------------------------------------------------------
  const next = () => {
    if (step === 0) {
      if (!photos.length && text.length < 5) return setErrors({ description: 'Unggah foto atau tulis keterangan.' })
      if (text && text.length < 5) return setErrors({ description: 'Keterangan terlalu pendek.' })
      setErrors({})
      // From a QR code the location is already known: jump straight to review.
      setStep(fromQr ? 2 : 1)
      return
    }
    if (step === 1) {
      if (isAdmin && !serviceId) return setErrors({ location: 'Pilih layanan.' })
      if (!isAdmin && !buildingId) return setErrors({ location: 'Pilih gedung.' })
      if (!isAdmin && needsRoomText && !locationNote.trim()) return setErrors({ location_note: 'Tulis nama ruangan atau lantainya.' })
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
      toast(r.data.already ? 'Kamu sudah mendukung laporan ini.' : `Dukunganmu tercatat. Kini ${r.data.supporters_count + 1} orang mengalami.`)
    } catch (e) {
      toast(errorMessage(e), 'error')
    }
  }

  const submit = async () => {
    const finalTitle = title.trim() || category
    const errs: Record<string, string> = {}
    if (!category) errs.category = 'Pilih kategori.'
    else if (finalTitle.length < 3) errs.title = 'Judul terlalu pendek.'
    if (!consent) errs.consent = 'Centang persetujuan terlebih dahulu.'
    setErrors(errs)
    if (Object.keys(errs).length) return

    const fields: Record<string, unknown> = {
      type, category, title: finalTitle, description: text, urgency,
      building_id: isAdmin ? null : buildingId, floor_id: isAdmin ? null : floorId, room_id: isAdmin ? null : roomId, asset_id: isAdmin ? null : assetId,
      location_note: isAdmin ? null : locationNote.trim(),
      service_id: isAdmin ? serviceId : null, documents_checklist: isAdmin ? docs : undefined,
      is_anonymous: anonymous, channel: qrCode ? 'qr' : 'web', consent: '1',
      ai_payload: triage ? JSON.stringify(triage) : undefined,
    }

    if (!online) {
      await enqueue({ id: String(Date.now()), fields, photos, title: finalTitle, queuedAt: Date.now() })
      await clearDraft()
      toast('Kamu offline. Laporan akan terkirim saat online.')
      navigate('/sukses/antre', { state: { queued: true, title: finalTitle } })
      return
    }

    setSubmitting(true)
    try {
      const res = await api<{ data: { code: string; tracking_code: string; sla: unknown } }>('/reports', { body: toFormData({ ...fields, photos }) })
      await clearDraft()
      rememberTracking(res.data.tracking_code, finalTitle)
      navigate(`/sukses/${res.data.tracking_code}`, {
        state: { code: res.data.code, title: finalTitle, seconds: Math.round((Date.now() - startedAt.current) / 1000), location: isAdmin ? service?.name : locationLabel },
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
  const inProgress = resolved.data?.open_reports.find((r) => r.status === 'in_progress')
  const blockedByDupes = dupes.length > 0 && dupeDecision === 'pending'

  // ---- Render ---------------------------------------------------------------
  return (
    <div className="page page-narrow">
      <div className="row-between" style={{ marginBottom: 14 }}>
        <h1 style={{ fontSize: '1.6rem' }}>{isAdmin ? 'Tiket layanan' : 'Lapor masalah'}</h1>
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
            <span>{isAdmin && i === 1 ? 'Layanan' : l}</span>
          </div>
        ))}
      </div>

      {draftOffer && step === 0 && (
        <div className="banner banner-info" style={{ marginBottom: 14 }}>
          <FileText size={18} />
          <div className="grow">
            <strong>Ada draf yang belum terkirim</strong>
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
                  setLocationNote(draftOffer.locationNote ?? '')
                  setDraftOffer(null)
                }}
              >
                Lanjutkan
              </button>
              <button className="btn btn-quiet btn-sm" onClick={() => { void clearDraft(); setDraftOffer(null) }}>
                Hapus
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
                Pilih lokasi di langkah berikutnya.
              </div>
            </div>
          )}
          {resolved.data && (
            <div className="loc-chip">
              <MapPin size={20} />
              <div className="grow">
                <b>{[resolved.data.building.name, `Ruang ${resolved.data.room.name}`].join(' · ')}</b>
                {resolved.data.asset?.name ?? resolved.data.floor.name}
              </div>
              <Check size={20} />
            </div>
          )}
          {inProgress && (
            <div className="banner banner-info">
              <Wrench size={18} />
              <div>
                <strong>Sedang diperbaiki di ruang ini</strong>
                {inProgress.title} · {timeAgo(inProgress.created_at)}
              </div>
            </div>
          )}

          <div className="field">
            <span className="label">
              Foto <span className="muted">({photos.length}/{MAX_PHOTOS})</span>
            </span>
            {photos.length > 0 && (
              <div className="photos">
                {previews.map((src, i) => (
                  <figure key={src}>
                    <img src={src} alt={`Foto ${i + 1}`} />
                    <button type="button" aria-label={`Hapus foto ${i + 1}`} onClick={() => setPhotos((p) => p.filter((_, j) => j !== i))}>
                      <X size={16} />
                    </button>
                  </figure>
                ))}
              </div>
            )}
            {photos.length < MAX_PHOTOS && (
              <div className={`photo-actions ${photos.length ? 'compact' : ''}`}>
                <button type="button" className="photo-drop" onClick={() => galleryInput.current?.click()} disabled={processing}>
                  <span className="ico-tile">{processing ? <span className="spinner" /> : <ImageUp size={24} />}</span>
                  <b>Unggah foto</b>
                </button>
                <button type="button" className="photo-drop" onClick={() => cameraInput.current?.click()} disabled={processing}>
                  <span className="ico-tile">
                    <Camera size={24} />
                  </span>
                  <b>Ambil foto</b>
                </button>
              </div>
            )}
            <input ref={galleryInput} data-testid="photo-upload" type="file" accept="image/*" multiple hidden onChange={(e) => onPick(e.target)} />
            <input ref={cameraInput} type="file" accept="image/*" capture="environment" hidden onChange={(e) => onPick(e.target)} />
          </div>

          <div className="field">
            <label className="label" htmlFor="desc">
              Keterangan {photos.length > 0 && <span className="muted">(opsional)</span>}
            </label>
            <textarea
              id="desc"
              className="textarea"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              aria-invalid={Boolean(errors.description)}
              maxLength={3000}
            />
            {errors.description && <span className="field-error">{errors.description}</span>}
          </div>

          {!presetType && (
            <div className="row small" style={{ gap: 18 }}>
              <Link className="link" to="/sensitif">
                Jalur rahasia
              </Link>
              <Link className="link" to="/layanan">
                Layanan administrasi
              </Link>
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
                <span className="label">Layanan</span>
                <div className="option-grid">
                  {meta.data?.services.map((s) => (
                    <button key={s.id} type="button" className="option" aria-pressed={serviceId === s.id} onClick={() => { setServiceId(s.id); setDocs([]) }}>
                      <b>{s.name}</b>
                    </button>
                  ))}
                </div>
              </div>
              {service && (
                <div className="card card-pad-sm stack-sm">
                  <span className="label">Dokumen yang sudah ada</span>
                  {service.required_documents.map((d) => (
                    <label key={d} className="check">
                      <input type="checkbox" checked={docs.includes(d)} onChange={(e) => setDocs((x) => (e.target.checked ? [...x, d] : x.filter((y) => y !== d)))} />
                      {d}
                    </label>
                  ))}
                </div>
              )}
            </>
          ) : (
            <>
              {meta.isLoading && <div className="skeleton" style={{ height: 200 }} />}
              <div className="field">
                <span className="label">Gedung</span>
                {building ? (
                  <div className="picked">
                    <MapPin size={18} />
                    <b className="grow">{building.name}</b>
                    <button type="button" className="btn btn-quiet btn-sm" onClick={() => pickBuilding(null)}>
                      Ganti
                    </button>
                  </div>
                ) : (
                  <div className="option-grid">
                    {meta.data?.buildings.map((b) => (
                      <button key={b.id} type="button" className="option" onClick={() => pickBuilding(b.id)}>
                        <b>{b.name}</b>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {building && allRooms.length > 0 && (
                <div className="field reveal">
                  <span className="label">Lantai</span>
                  <div className="chips">
                    {building.floors.map((f) => (
                      <button key={f.id} type="button" className="chip" aria-pressed={floorId === f.id} onClick={() => { setFloorId(floorId === f.id ? null : f.id); setRoomId(null); setAssetId(null) }}>
                        {f.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {floor && floor.rooms.length > 0 && (
                <div className="field reveal">
                  <span className="label">Ruang</span>
                  <div className="chips">
                    {floor.rooms.map((r) => (
                      <button key={r.id} type="button" className="chip" aria-pressed={roomId === r.id} onClick={() => { setRoomId(roomId === r.id ? null : r.id); setAssetId(null) }}>
                        {r.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {room && room.assets.length > 0 && (
                <div className="field reveal">
                  <span className="label">Barang</span>
                  <div className="chips">
                    {room.assets.map((a) => (
                      <button key={a.id} type="button" className="chip" aria-pressed={assetId === a.id} onClick={() => setAssetId(assetId === a.id ? null : a.id)}>
                        {a.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {building && (
                <div className="field reveal">
                  <label className="label" htmlFor="loc-note">
                    {needsRoomText ? 'Ruangan / lantai' : room ? 'Detail lokasi' : 'Ruangan lain'}{' '}
                    {!needsRoomText && <span className="muted">(opsional)</span>}
                  </label>
                  <input
                    id="loc-note"
                    className="input"
                    value={locationNote}
                    onChange={(e) => setLocationNote(e.target.value)}
                    maxLength={160}
                    required={needsRoomText}
                    aria-invalid={Boolean(errors.location_note)}
                    onKeyDown={(e) => e.key === 'Enter' && next()}
                  />
                  {errors.location_note && <span className="field-error">{errors.location_note}</span>}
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
            <div className="picked">
              <MapPin size={18} />
              <b className="grow">{locationLabel || 'Lokasi belum dipilih'}</b>
              <button type="button" className="btn btn-quiet btn-sm" onClick={() => { setEditLocation(true); setStep(1) }}>
                Ubah
              </button>
            </div>
          )}
          {photos.length > 0 && (
            <div className="photos">
              {previews.map((src, i) => (
                <figure key={src}>
                  <img src={src} alt={`Foto ${i + 1}`} />
                </figure>
              ))}
            </div>
          )}

          {/* Duplicate check */}
          {blockedByDupes && (
            <div className="dup reveal" role="region" aria-label="Laporan serupa">
              <b style={{ fontSize: '1.02rem' }}>Sudah ada laporan serupa</b>
              {dupes.map((d) => (
                <div key={d.id} className="dup-item">
                  <div className="grow">
                    <b>{d.title}</b>
                    <span className="small muted">
                      {d.location} · {timeAgo(d.created_at)} · {d.supporters_count + 1} orang
                    </span>
                    <div style={{ marginTop: 6 }}>
                      <StatusBadge status={d.status} />
                    </div>
                  </div>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => void meToo(d)}>
                    <Users size={16} /> Saya juga
                  </button>
                </div>
              ))}
              <button type="button" className="btn btn-quiet" onClick={() => setDupeDecision('different')}>
                Masalah saya berbeda
              </button>
            </div>
          )}

          <div className="ai-card">
            {(triaging || triage) && (
              <div className="ai-top">
                {triaging ? <Spinner label="Menganalisis..." /> : triage && <AiBadge source={triage.source} />}
                {triage && !triaging && (
                  <span className="row small muted" style={{ gap: 6 }}>
                    <Sparkles size={14} /> ke <b style={{ color: 'var(--ink)' }}>{triage.unit}</b>
                  </span>
                )}
              </div>
            )}
            <div className="ai-body">
              {triage?.safety_risk && (
                <div className="banner banner-danger">
                  <TriangleAlert size={18} />
                  <div>
                    <strong>Ada risiko keselamatan</strong>
                    Jauhi area tersebut.
                  </div>
                </div>
              )}
              {triage?.type === 'sensitive' && (
                <div className="banner banner-warn">
                  <Lock size={18} />
                  <div>
                    <strong>Gunakan jalur rahasia</strong>
                    Hanya dibaca Satgas PPKPT.
                    <div>
                      <Link to="/sensitif" className="btn btn-primary btn-sm">
                        Buka
                      </Link>
                    </div>
                  </div>
                </div>
              )}

              {!presetType && (
                <div className="field">
                  <span className="label">Jenis</span>
                  <div className="segmented block" role="group">
                    {(['facility', 'cleanliness', 'admin_service'] as ReportType[]).map((t) => (
                      <button key={t} type="button" aria-pressed={type === t} onClick={() => { setType(t); setCategory('') }}>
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
                <span className="label">Urgensi</span>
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
                  Judul <span className="muted">(opsional)</span>
                </label>
                <input id="ttl" className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} aria-invalid={Boolean(errors.title)} />
                {errors.title && <span className="field-error">{errors.title}</span>}
              </div>
            </div>
          </div>

          <label className="switch-row">
            <b>Kirim sebagai anonim</b>
            <input type="checkbox" checked={anonymous} onChange={(e) => setAnonymous(e.target.checked)} />
          </label>

          <label className="check">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>
              Saya menyetujui <Link className="link" to="/privasi">kebijakan privasi</Link>.
            </span>
          </label>
          {errors.consent && <span className="field-error">{errors.consent}</span>}
        </div>
      )}

      <div className="wizard-foot">
        {step > 0 && (
          <button type="button" className="btn btn-ghost" onClick={back} style={{ flex: '0 0 auto' }}>
            <ArrowLeft size={18} /> Kembali
          </button>
        )}
        {step < 2 ? (
          <button type="button" className="btn btn-primary btn-lg" onClick={next} disabled={processing}>
            Lanjut <ArrowRight size={18} />
          </button>
        ) : (
          <button type="button" className="btn btn-accent btn-lg" onClick={() => void submit()} disabled={submitting || triaging || blockedByDupes}>
            {submitting ? <Spinner label="Mengirim..." /> : online ? 'Kirim laporan' : 'Simpan & kirim nanti'}
          </button>
        )}
      </div>
    </div>
  )
}

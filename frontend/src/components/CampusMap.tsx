import L from 'leaflet'
import { Building2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { MapContainer, Marker, TileLayer, Tooltip } from 'react-leaflet'

export interface MapPoint {
  id: number
  name: string
  lat: number
  lng: number
  open: number
  total?: number
  escalated?: number
}

const TILE_URL = (import.meta.env.VITE_MAP_TILE_URL as string | undefined) || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'

/** Pin colour by open reports: calm ink, amber, warm, danger. */
function pinColor(open: number): string {
  if (open === 0) return '#0f7d57'
  if (open <= 2) return '#16302b'
  if (open <= 5) return '#b8461a'
  return '#b42318'
}

function icon(p: MapPoint, selected: boolean): L.DivIcon {
  const size = Math.min(56, 30 + p.open * 3)
  return L.divIcon({
    className: '',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div class="pin" style="width:${size}px;height:${size}px;background:${pinColor(p.open)};font-size:${size > 40 ? 15 : 13}px;${selected ? 'outline:3px solid #f2b705;outline-offset:2px;' : ''}">${p.open}</div>`,
  })
}

/**
 * Campus hotspot map. Falls back to a list of building cards when tiles fail to
 * load (offline demo, blocked tile server).
 */
export function CampusMap({
  points,
  center,
  zoom = 17,
  selectedId,
  onSelect,
  height = 380,
}: {
  points: MapPoint[]
  center?: { lat: number; lng: number }
  zoom?: number
  selectedId?: number | null
  onSelect?: (id: number) => void
  height?: number
}) {
  const [tileErrors, setTileErrors] = useState(0)
  const c = useMemo(() => {
    if (center) return center
    if (!points.length) return { lat: -6.3612, lng: 106.827 }
    return {
      lat: points.reduce((s, p) => s + p.lat, 0) / points.length,
      lng: points.reduce((s, p) => s + p.lng, 0) / points.length,
    }
  }, [center, points])

  const fallback = tileErrors > 3

  if (fallback) {
    return (
      <div className="stack-sm">
        <p className="field-hint">Peta tidak bisa dimuat, jadi ini tampilan per gedung.</p>
        <div className="map-fallback">
          {[...points].sort((a, b) => b.open - a.open).map((p) => (
            <button
              key={p.id}
              type="button"
              className="card-flat card-pad-sm map-fallback-card"
              aria-pressed={selectedId === p.id}
              onClick={() => onSelect?.(p.id)}
            >
              <span className="pin" style={{ width: 36, height: 36, background: pinColor(p.open), fontSize: 13, flex: 'none' }}>
                {p.open}
              </span>
              <span className="grow" style={{ textAlign: 'left' }}>
                <b style={{ display: 'block', fontSize: '0.88rem' }}>{p.name}</b>
                <span className="small muted">
                  {p.open} terbuka{p.total !== undefined ? ` · ${p.total} dalam 90 hari` : ''}
                </span>
              </span>
              <Building2 size={18} className="muted" />
            </button>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="map-box" style={{ height }}>
      <MapContainer center={[c.lat, c.lng]} zoom={zoom} scrollWheelZoom={false} style={{ height: '100%', width: '100%' }}>
        <TileLayer
          url={TILE_URL}
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          eventHandlers={{ tileerror: () => setTileErrors((n) => n + 1) }}
        />
        {points.map((p) => (
          <Marker
            key={p.id}
            position={[p.lat, p.lng]}
            icon={icon(p, selectedId === p.id)}
            eventHandlers={{ click: () => onSelect?.(p.id) }}
            keyboard
            title={`${p.name}: ${p.open} laporan terbuka`}
          >
            <Tooltip direction="top" offset={[0, -18]}>
              <b>{p.name}</b>
              <br />
              {p.open} laporan terbuka
              {p.escalated ? ` · ${p.escalated} tereskalasi` : ''}
              {p.total !== undefined ? ` · ${p.total} dalam 90 hari` : ''}
            </Tooltip>
          </Marker>
        ))}
      </MapContainer>
    </div>
  )
}

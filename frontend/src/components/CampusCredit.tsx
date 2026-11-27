import { brand } from '../config/brand'

/** Official PNJ mark. Decorative when the campus name is written next to it. */
export function PnjLogo({ size = 40, alt = '' }: { size?: number; alt?: string }) {
  return <img src={brand.logos.campus} alt={alt} width={size} height={Math.round(size * (251 / 256))} style={{ flex: 'none' }} />
}

/** Department pennant (portrait). Its lettering is unreadable when small, so name it in text too. */
export function TikLogo({ height = 56, alt = '' }: { height?: number; alt?: string }) {
  return <img src={brand.logos.department} alt={alt} height={height} width={Math.round(height * (191 / 320))} style={{ flex: 'none' }} />
}

export function CampusCredit({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`credit ${compact ? 'compact' : ''}`}>
      <span className="credit-logos">
        <PnjLogo size={compact ? 30 : 48} alt={`Logo ${brand.campus}`} />
        <TikLogo height={compact ? 38 : 62} alt={`Logo ${brand.department}`} />
      </span>
      <span className="credit-text">
        <b>{brand.credit}</b>
        {!compact && (
          <span>
            {brand.department}
            <br />
            {brand.campus}
          </span>
        )}
      </span>
    </div>
  )
}

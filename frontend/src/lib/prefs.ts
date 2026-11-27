import { useCallback, useEffect, useState } from 'react'

export interface Prefs {
  theme: 'system' | 'light' | 'dark'
  contrast: boolean
  textScale: number
}

const KEY = 'tuntas-prefs'
const DEFAULTS: Prefs = { theme: 'system', contrast: false, textScale: 1 }

function read(): Prefs {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }
  } catch {
    return DEFAULTS
  }
}

export function applyPrefs(p: Prefs) {
  const root = document.documentElement
  if (p.theme === 'system') delete root.dataset.theme
  else root.dataset.theme = p.theme
  if (p.contrast) root.dataset.contrast = 'high'
  else delete root.dataset.contrast
  root.style.fontSize = p.textScale === 1 ? '' : `${p.textScale * 100}%`
}

export function usePrefs(): [Prefs, (patch: Partial<Prefs>) => void] {
  const [prefs, setPrefs] = useState<Prefs>(read)
  useEffect(() => applyPrefs(prefs), [prefs])
  const update = useCallback((patch: Partial<Prefs>) => {
    setPrefs((p) => {
      const next = { ...p, ...patch }
      try {
        localStorage.setItem(KEY, JSON.stringify(next))
      } catch {
        /* ignore */
      }
      return next
    })
  }, [])
  return [prefs, update]
}

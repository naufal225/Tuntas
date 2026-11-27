import { del, get, set } from 'idb-keyval'
import { api, toFormData } from './api'

/**
 * Offline support for the report wizard:
 * - the in-progress draft autosaves to IndexedDB (photos included);
 * - a report submitted while offline is queued and sent when back online.
 */

export interface WizardDraft {
  step: number
  description: string
  photos: Blob[]
  buildingId: number | null
  floorId: number | null
  roomId: number | null
  assetId: number | null
  locationNote?: string
  qrCode: string | null
  updatedAt: number
}

export interface QueuedReport {
  id: string
  fields: Record<string, unknown>
  photos: Blob[]
  title: string
  queuedAt: number
}

const DRAFT_KEY = 'tuntas-wizard-draft'
const QUEUE_KEY = 'tuntas-outbox'

export async function loadDraft(): Promise<WizardDraft | null> {
  try {
    return ((await get(DRAFT_KEY)) as WizardDraft | undefined) ?? null
  } catch {
    return null
  }
}

export async function saveDraft(draft: WizardDraft): Promise<void> {
  try {
    await set(DRAFT_KEY, draft)
  } catch {
    /* IndexedDB unavailable (private mode): draft lives in memory only */
  }
}

export async function clearDraft(): Promise<void> {
  try {
    await del(DRAFT_KEY)
  } catch {
    /* ignore */
  }
}

export async function getQueue(): Promise<QueuedReport[]> {
  try {
    return ((await get(QUEUE_KEY)) as QueuedReport[] | undefined) ?? []
  } catch {
    return []
  }
}

export async function enqueue(item: QueuedReport): Promise<void> {
  const q = await getQueue()
  await set(QUEUE_KEY, [...q, item])
  window.dispatchEvent(new Event('tuntas-outbox'))
}

/** Sends every queued report. Returns the tracking codes that went through. */
export async function flushQueue(): Promise<{ code: string; tracking_code: string; title: string }[]> {
  const queue = await getQueue()
  if (!queue.length || !navigator.onLine) return []
  const sent: { code: string; tracking_code: string; title: string }[] = []
  const remaining: QueuedReport[] = []
  for (const item of queue) {
    try {
      const res = await api<{ data: { code: string; tracking_code: string } }>('/reports', {
        body: toFormData({ ...item.fields, photos: item.photos }),
      })
      sent.push({ ...res.data, title: item.title })
      rememberTracking(res.data.tracking_code, item.title)
    } catch {
      remaining.push(item)
    }
  }
  await set(QUEUE_KEY, remaining)
  window.dispatchEvent(new Event('tuntas-outbox'))
  return sent
}

/** Guests keep their tracking codes on this device so they can find reports again. */
export function rememberTracking(code: string, title: string) {
  try {
    const list = JSON.parse(localStorage.getItem('tuntas-tracked') || '[]') as { code: string; title: string; at: number }[]
    const next = [{ code, title, at: Date.now() }, ...list.filter((x) => x.code !== code)].slice(0, 20)
    localStorage.setItem('tuntas-tracked', JSON.stringify(next))
  } catch {
    /* ignore */
  }
}

export function trackedCodes(): { code: string; title: string; at: number }[] {
  try {
    return JSON.parse(localStorage.getItem('tuntas-tracked') || '[]')
  } catch {
    return []
  }
}

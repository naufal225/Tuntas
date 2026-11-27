import { brand } from '../config/brand'

export const API_URL = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || 'http://localhost:8000/api'

const TOKEN_KEY = `${brand.storagePrefix}-token`

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

export function setToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token)
    else localStorage.removeItem(TOKEN_KEY)
  } catch {
    /* storage blocked: session-only login */
  }
}

export class ApiError extends Error {
  status: number
  errors: Record<string, string[]>
  constructor(status: number, message: string, errors: Record<string, string[]> = {}) {
    super(message)
    this.status = status
    this.errors = errors
  }
  /** First message for a field, for inline form errors. */
  field(name: string): string | undefined {
    return this.errors[name]?.[0]
  }
}

type Body = Record<string, unknown> | FormData | undefined

export async function api<T = unknown>(path: string, options: { method?: string; body?: Body; signal?: AbortSignal } = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  const token = getToken()
  if (token) headers.Authorization = `Bearer ${token}`
  let body: BodyInit | undefined
  if (options.body instanceof FormData) {
    body = options.body
  } else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(options.body)
  }

  let response: Response
  try {
    response = await fetch(`${API_URL}${path}`, { method: options.method ?? (body ? 'POST' : 'GET'), headers, body, signal: options.signal })
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e
    throw new ApiError(0, navigator.onLine ? 'Server tidak bisa dihubungi. Coba lagi sebentar lagi.' : 'Kamu sedang offline. Periksa koneksi internetmu.')
  }

  if (response.status === 204) return undefined as T
  const isJson = response.headers.get('content-type')?.includes('application/json')
  const payload = isJson ? await response.json().catch(() => ({})) : await response.text()

  if (!response.ok) {
    const data = (typeof payload === 'object' ? payload : {}) as { message?: string; errors?: Record<string, string[]> }
    if (response.status === 401 && token) setToken(null)
    const message =
      response.status === 429
        ? 'Terlalu banyak permintaan. Tunggu sebentar, ya.'
        : response.status >= 500
          ? 'Ada gangguan di server. Coba lagi sebentar lagi.'
          : data.message || 'Permintaan gagal.'
    throw new ApiError(response.status, message, data.errors ?? {})
  }
  return payload as T
}

/** Builds FormData from a flat object; arrays become name[]; skips null/undefined. */
export function toFormData(values: Record<string, unknown>): FormData {
  const fd = new FormData()
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined || value === null || value === '') continue
    if (Array.isArray(value)) {
      value.forEach((v) => fd.append(`${key}[]`, v instanceof Blob ? v : String(v)))
    } else if (value instanceof Blob) {
      fd.append(key, value)
    } else if (typeof value === 'boolean') {
      fd.append(key, value ? '1' : '0')
    } else {
      fd.append(key, String(value))
    }
  }
  return fd
}

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    const first = Object.values(e.errors)[0]?.[0]
    return first || e.message
  }
  return 'Terjadi kesalahan. Coba lagi.'
}

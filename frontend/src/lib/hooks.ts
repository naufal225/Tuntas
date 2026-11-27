import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { api } from './api'
import type { Meta } from './types'

export function useMeta() {
  return useQuery({
    queryKey: ['meta'],
    queryFn: () => api<{ data: Meta }>('/meta').then((r) => r.data),
    staleTime: 5 * 60 * 1000,
  })
}

/** Re-renders every `ms` so countdowns stay live without refetching. */
export function useNow(ms = 30000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(id)
  }, [ms])
  return now
}

export function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine)
  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])
  return online
}

export function useTitle(title: string) {
  useEffect(() => {
    document.title = title ? `${title} · Tuntas` : 'Tuntas · Lapor sampai tuntas'
  }, [title])
}

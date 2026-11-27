import { useQueryClient } from '@tanstack/react-query'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api, getToken, setToken } from './api'
import type { Role, User } from './types'

interface AuthState {
  user: User | null
  loading: boolean
  login: (email: string, password: string) => Promise<User>
  register: (data: { name: string; email: string; password: string; nim?: string }) => Promise<User>
  loginAs: (role: Role) => Promise<User>
  logout: () => Promise<void>
  refresh: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(Boolean(getToken()))
  const qc = useQueryClient()

  const refresh = useCallback(async () => {
    if (!getToken()) {
      setUser(null)
      setLoading(false)
      return
    }
    try {
      const res = await api<{ data: User }>('/me')
      setUser(res.data)
    } catch {
      setToken(null)
      setUser(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const accept = useCallback(
    (res: { data: { token: string; user: User } }) => {
      setToken(res.data.token)
      setUser(res.data.user)
      qc.clear()
      return res.data.user
    },
    [qc],
  )

  const value = useMemo<AuthState>(
    () => ({
      user,
      loading,
      refresh,
      login: async (email, password) => accept(await api('/auth/login', { body: { email, password } })),
      register: async (data) => accept(await api('/auth/register', { body: data })),
      loginAs: async (role) => accept(await api('/demo/login-as', { body: { role } })),
      logout: async () => {
        try {
          await api('/auth/logout', { method: 'POST' })
        } catch {
          /* token may already be gone */
        }
        setToken(null)
        setUser(null)
        qc.clear()
      },
    }),
    [user, loading, refresh, accept, qc],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth outside AuthProvider')
  return ctx
}

/** Where each role lands after signing in. */
export function homeFor(role: Role | undefined): string {
  switch (role) {
    case 'pic':
    case 'unit_head':
    case 'technician':
    case 'admin':
      return '/admin'
    case 'leadership':
      return '/pimpinan'
    case 'satgas':
      return '/satgas'
    default:
      return '/saya'
  }
}

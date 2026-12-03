import React, { createContext, useContext, useEffect, useState, useCallback } from 'react'

const API_URL = (
  import.meta.env?.VITE_API_URL ||
  import.meta.env?.VITE_API_BASE_URL ||
  '/api'
).replace(/\/+$/, '')

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [session, setSession] = useState(undefined)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const fetchCurrentUser = useCallback(async () => {
    try {
      setLoading(true)
      const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null
      const res = await fetch(`${API_URL}/auth/me`, {
        credentials: 'include',
        headers: {
          Accept: 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      })

      if (res.ok) {
        const data = await res.json()
        const user = data.user || data.data || data
        const nextSession = { user, demo: Boolean(data.demo) }
        setSession(nextSession)
        if (typeof window !== 'undefined') {
          try {
            localStorage.setItem('campus-session', JSON.stringify(nextSession))
          } catch (_) {}
        }
        setError(null)
        return nextSession
      } else {
        // Not authenticated
        if (typeof window !== 'undefined') {
          localStorage.removeItem('campus-session')
        }
        setSession(null)
        return null
      }
    } catch (err) {
      setError(err.message)
      setSession(null)
      return null
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchCurrentUser()
    const handleSessionUpdate = () => {
      try {
        const stored = localStorage.getItem('campus-session')
        if (stored) {
          const parsed = JSON.parse(stored)
          if (parsed?.user) {
            setSession({ user: parsed.user, demo: Boolean(parsed.demo) })
            return
          }
        }
      } catch (_) {}
      fetchCurrentUser()
    }
    window.addEventListener('campus-session-updated', handleSessionUpdate)
    return () => window.removeEventListener('campus-session-updated', handleSessionUpdate)
  }, [fetchCurrentUser])

  const loginWithGithub = useCallback(() => {
    // Full-page redirect to GitHub OAuth initiation endpoint
    window.location.href = `${API_URL}/auth/github`
  }, [])

  const logout = useCallback(async () => {
    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null
      await fetch(`${API_URL}/auth/logout`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          Accept: 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      })
    } catch {
      // Ignore network errors on logout
    } finally {
      if (typeof window !== 'undefined') {
        localStorage.removeItem('token')
        localStorage.removeItem('campus-session')
      }
      setSession(null)
      window.location.href = '/login?ended=1'
    }
  }, [])

  const disconnectGithub = useCallback(async () => {
    const res = await fetch(`${API_URL}/auth/disconnect`, {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json' },
    })

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}))
      throw new Error(errData.message || 'Failed to disconnect GitHub account.')
    }

    await fetchCurrentUser()
    return res.json()
  }, [fetchCurrentUser])

  const value = {
    session,
    setSession,
    user: session?.user || null,
    role: session?.user?.role || 'student',
    isAuthenticated: Boolean(session?.user),
    loading,
    error,
    loginWithGithub,
    logout,
    disconnectGithub,
    refreshUser: fetchCurrentUser,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    let user = null
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('campus-session')
        user = stored ? JSON.parse(stored)?.user : null
      } catch (_) {}
    }
    return {
      session: user ? { user } : null,
      user,
      role: user?.role || 'admin',
      isAuthenticated: Boolean(user),
      loading: false,
      error: null,
      refreshUser: () => Promise.resolve(),
      loginWithGithub: () => {},
      logout: () => {},
      disconnectGithub: () => {},
    }
  }
  return context
}

export default AuthContext

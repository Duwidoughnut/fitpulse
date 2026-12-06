import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'
import { MEMBER_TERMS_VERSION } from '../../shared/memberTerms.js'
import { apiResponse } from '../utils/api'

const AuthContext = createContext(null)
const SESSION_KEY = 'fitpulse-session'

function readSession() {
  try {
    const session = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null')
    return session && typeof session === 'object' ? session : null
  } catch {
    return null
  }
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(readSession)
  const [signOutPending, setSignOutPending] = useState(false)
  const [signOutError, setSignOutError] = useState('')
  const signOutInFlight = useRef(false)
  const clearSignOutError = useCallback(() => setSignOutError(''), [])
  const token = session?.token
  const activeToken = useRef(token)
  const login = useCallback((nextSession, previousToken) => {
    if (previousToken && activeToken.current !== previousToken) return
    localStorage.setItem(SESSION_KEY, JSON.stringify(nextSession))
    activeToken.current = nextSession?.token
    setSession(nextSession)
    clearSignOutError()
  }, [clearSignOutError])
  const clearSession = useCallback((expiredToken) => {
    if (readSession()?.token === expiredToken) localStorage.removeItem(SESSION_KEY)
    Object.keys(sessionStorage)
      .filter((key) => key.startsWith('fitpulse-pulsy-greeting:'))
      .forEach((key) => sessionStorage.removeItem(key))
    if (activeToken.current === expiredToken) {
      activeToken.current = undefined
      setSession(null)
      clearSignOutError()
    }
  }, [clearSignOutError])
  const signOut = useCallback(async () => {
    if (signOutInFlight.current) return false
    if (!token) {
      clearSession(token)
      return true
    }
    signOutInFlight.current = true
    setSignOutPending(true)
    clearSignOutError()
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 8000)
    try {
      await apiResponse('/auth/logout', {
        method: 'POST',
        token,
        signal: controller.signal
      })
    } catch (error) {
      if (error.status !== 401) {
        setSignOutError('FitPulse could not end your session. Try signing out again.')
        return false
      }
    } finally {
      clearTimeout(timeout)
      signOutInFlight.current = false
      setSignOutPending(false)
    }
    if (activeToken.current && activeToken.current !== token) {
      setSignOutError('Your session changed. Try signing out again.')
      return false
    }
    clearSession(token)
    return true
  }, [clearSession, clearSignOutError, token])
  const value = useMemo(
    () => ({
      session,
      user: session?.user || session,
      role: session?.role || session?.user?.role,
      token,
      memberLoginComplete: session?.user?.termsVersion === MEMBER_TERMS_VERSION,
      login,
      clearSession,
      signOut,
      signOutPending,
      signOutError,
      clearSignOutError
    }),
    [session, token, login, clearSession, signOut, signOutPending, signOutError, clearSignOutError]
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  return useContext(AuthContext)
}

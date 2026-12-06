import { sessionDatabaseDiagnostic } from '../bootstrap/checkSessionDatabase.js'
import jwt from 'jsonwebtoken'
import { createHash, randomUUID } from 'node:crypto'
import { MEMBER_TERMS_VERSION } from '../../shared/memberTerms.js'

export function createSessionAuth({ jwtSecret, membershipStatus, sessionStore }) {
  function createSession(account, termsVersion) {
    const user = {
      id: account.id,
      name: account.name,
      email: account.email,
      role: account.role,
      plan: account.plan,
      status: membershipStatus(account),
      phone: account.phone,
      joined: account.joined,
      avatarId: account.avatarId,
      membershipStart: account.membershipStart,
      membershipEnd: account.membershipEnd,
      mustChangePassword: Boolean(account.mustChangePassword),
      ...(termsVersion && { termsVersion })
    }
    return {
      user,
      role: user.role,
      token: jwt.sign({ ...user, authVersion: account.authVersion || 0 }, jwtSecret, {
        expiresIn: '8h',
        jwtid: randomUUID(),
        algorithm: 'HS256'
      })
    }
  }

  async function checkSession(claims) {
    const account = await sessionStore.readAccount(claims.id, claims.jti)
    if (!account || account.status !== 'active' || (claims.authVersion || 0) !== (account.authVersion || 0))
      return { error: 'Your session has expired. Please log in again.' }
    if (claims.role !== account.role)
      return { error: 'Your permissions changed. Please log in again.' }
    if (['user', 'member'].includes(account.role) && claims.termsVersion !== MEMBER_TERMS_VERSION)
      return { error: 'Log in again to accept the current member terms.' }
    return { account }
  }

  async function validateEventSession(claims) {
    if (!Number.isFinite(claims.sessionExp) || claims.sessionExp * 1000 <= Date.now()) return false
    const { account } = await checkSession(claims)
    return Boolean(account && !account.mustChangePassword && claims.sessionExp * 1000 > Date.now())
  }

  function revokeSession(claims) {
    return sessionStore.revoke(claims.jti, claims.exp)
  }

  // Stream tickets use the same account, role, and password checks as Bearer sessions.
  async function verifySession(req, res, next, token, stream = false) {
    if (!token) return res.status(401).json({ message: 'Authentication is required.' })
    let claims
    try {
      const audience = stream ? { audience: 'fitpulse-events' } : {}
      claims = jwt.verify(token, jwtSecret, { algorithms: ['HS256'], ...audience })
      const purpose = stream ? 'fitpulse-events' : undefined
      if (claims.purpose !== purpose || typeof claims.id !== 'string' ||
          typeof claims.jti !== 'string' || !Number.isSafeInteger(claims.exp))
        throw new Error('Invalid session claims')
      if (stream && (!Number.isFinite(claims.sessionExp) || claims.sessionExp * 1000 <= Date.now()))
        throw new Error('Expired stream session')
    } catch {
      return res.status(401).json({ message: 'Your session is invalid or has expired.' })
    }
    try {
      const { account, error } = await checkSession(claims)
      if (error) return res.status(401).json({ message: error })
      if (claims.exp * 1000 <= Date.now())
        return res.status(401).json({ message: 'Your session is invalid or has expired.' })
      const passwordChangeAllowed =
        (req.method === 'GET' && req.path === '/api/me') ||
        (req.method === 'POST' && ['/api/profile/change-password', '/api/auth/logout'].includes(req.path))
      if (account.mustChangePassword && !passwordChangeAllowed)
        return res.status(403).json({ code: 'PASSWORD_CHANGE_REQUIRED', message: 'Change your temporary password first.' })
      req.user = { ...claims, role: account.role }
      return next()
    } catch (error) {
      console.error('Supabase session lookup failed:', sessionDatabaseDiagnostic(error))
      return res.status(503).json({ message: 'Account service is temporarily unavailable.' })
    }
  }

  const authenticate = (req, res, next) =>
    verifySession(req, res, next, req.headers.authorization?.replace(/^Bearer\s+/i, ''))
  const authenticateEventStream = (req, res, next) =>
    verifySession(req, res, next, req.query.ticket, true)

  function requireRole(...roles) {
    return (req, res, next) =>
      roles.includes(req.user.role)
        ? next()
        : res.status(403).json({ message: 'You do not have permission for this resource.' })
  }

  // Simple in-memory rate limiter. Restarting the server clears the counters, which
  // is acceptable for this project's scale.
  const rateBuckets = new Map()
  function rateLimit({ windowMs = 15 * 60 * 1000, max = 10, keyGenerator } = {}) {
    return (req, res, next) => {
      const subject = typeof keyGenerator === 'function'
        ? `subject:${String(keyGenerator(req) ?? '')}`
        : req.user?.id
          ? `user:${req.user.id}`
          : `ip:${req.ip || req.socket?.remoteAddress || 'unknown'}`
      const subjectHash = createHash('sha256').update(subject).digest('hex')
      const route = `${req.method}:${req.baseUrl}${req.route?.path || req.path}`
      const key = `${subjectHash}:${route}`
      const now = Date.now()
      const bucket = rateBuckets.get(key) || { count: 0, resetAt: now + windowMs }
      if (now > bucket.resetAt) {
        bucket.count = 0
        bucket.resetAt = now + windowMs
      }
      bucket.count += 1
      rateBuckets.set(key, bucket)
      if (rateBuckets.size > 10_000) rateBuckets.clear()
      if (bucket.count > max)
        return res
          .status(429)
          .json({ message: 'Too many attempts. Please try again in a few minutes.' })
      next()
    }
  }

  return { createSession, authenticate, authenticateEventStream, validateEventSession, revokeSession, requireRole, rateLimit }
}

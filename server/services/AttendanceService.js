import { createHmac } from 'node:crypto'
import jwt from 'jsonwebtoken'
import { Membership } from '../models/Membership.js'

const QR_AUDIENCE = 'fitpulse-scanner'
const QR_ISSUER = 'fitpulse-member-pass'
const qrIdPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
const opaqueQrPattern = /^[A-Za-z0-9_-]{22}$/

export class AttendanceError extends Error {
  constructor(code, message, status = 403) {
    super(message)
    this.name = 'AttendanceError'
    this.code = code
    this.status = status
  }
}

// Preserve the existing exported membership helper.
export function membershipFailure(member, now = Date.now()) {
  if (!member) return 'MEMBER_NOT_FOUND'
  if (member.mustChangePassword) return 'PASSWORD_CHANGE_REQUIRED'

  return new Membership(member).getCheckInFailure(now)
}

export class AttendanceService {
  constructor({ qrSecret }) {
    this.qrSecret = qrSecret
  }

  issueQr(member, now = Date.now()) {
    const code = membershipFailure(member, now)
    if (code) {
      throw new AttendanceError(code, 'An active membership is required. Please contact the front desk.')
    }

    const membershipStart = Date.parse(member.membershipStart || member.joined)
    const membershipEnd = Date.parse(member.membershipEnd)
    const issuedAt = Math.floor(membershipStart / 1000)
    const expiresAt = Math.floor(membershipEnd / 1000)
    if (expiresAt <= Math.floor(now / 1000)) {
      throw new AttendanceError('MEMBERSHIP_EXPIRED', 'Your membership has expired. Please renew it before requesting a QR code.')
    }

    // The same member, membership dates, and account version always produce the same pass.
    // The server still checks the current membership state at every scan.
    const authVersion = member.authVersion ?? 0
    const identity = [member.id, membershipStart, membershipEnd, authVersion].join('\n')
    const token = createHmac('sha256', this.qrSecret)
      .update('fitpulse-member-qr-v1\0')
      .update(identity)
      .digest()
      .subarray(0, 16)
      .toString('base64url')

    const idBytes = createHmac('sha256', this.qrSecret)
      .update('fitpulse-member-qr-id-v1\0')
      .update(identity)
      .digest()
      .subarray(0, 16)
    idBytes[6] = (idBytes[6] & 0x0f) | 0x40
    idBytes[8] = (idBytes[8] & 0x3f) | 0x80
    const hex = idBytes.toString('hex')
    const jti = [
      hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16),
      hex.slice(16, 20), hex.slice(20, 32)
    ].join('-')

    const claims = {
      sub: member.id,
      jti,
      iat: issuedAt,
      exp: expiresAt,
      ms: membershipStart,
      me: membershipEnd,
      av: authVersion
    }
    return { token, claims, expiresAt: expiresAt * 1000 }
  }
  isOpaqueQr(token) {
    return typeof token === 'string' && opaqueQrPattern.test(token)
  }

  verifyQrReference(record, now = Date.now()) {
    const currentTime = Math.floor(now / 1000)
    if (!record) this.invalidQr('invalid')
    const claims = {
      sub: record.member_id,
      jti: record.qr_token_id,
      iat: Math.floor(Date.parse(record.issued_at) / 1000),
      exp: Math.floor(Date.parse(record.expires_at) / 1000),
      ms: Date.parse(record.membership_start),
      me: Date.parse(record.membership_end),
      av: Number(record.auth_version)
    }
    if (!Number.isFinite(claims.iat) || !Number.isFinite(claims.exp) ||
        !Number.isFinite(claims.ms) || !Number.isFinite(claims.me) ||
        !Number.isInteger(claims.av) || claims.exp <= currentTime) {
      this.invalidQr(claims.exp <= currentTime ? 'expired' : 'invalid')
    }
    this.validateQrClaims(claims, currentTime)
    return claims
  }

  invalidQr(outcome = 'invalid') {
    const error = new AttendanceError('QR_INVALID_OR_EXPIRED', 'The membership QR could not be verified. Confirm the membership is active or contact the front desk.')
    error.scanOutcome = outcome
    throw error
  }

  validateQrClaims(claims, currentTime) {
    if (
      typeof claims.sub !== 'string' ||
      typeof claims.jti !== 'string' || !qrIdPattern.test(claims.jti) ||
      !Number.isInteger(claims.iat) || !Number.isInteger(claims.exp) ||
      claims.iat > currentTime || claims.exp <= claims.iat ||
      claims.exp > Math.floor(claims.me / 1000) ||
      !Number.isInteger(claims.ms) || !Number.isInteger(claims.me) ||
      !Number.isInteger(claims.av)
    ) this.invalidQr(claims.exp <= currentTime ? 'expired' : 'invalid')
  }

  // STEP 1: Validate the request from the scanner.
  validateScan({ qrToken, requestId, deviceId }) {
    if (
      !deviceId ||
      typeof requestId !== 'string' ||
      !/^[a-zA-Z0-9-]{16,80}$/.test(requestId) ||
      typeof qrToken !== 'string' ||
      qrToken.length > 2048
    ) {
      throw new AttendanceError(
        'INVALID_SCAN',
        'Invalid scan request.',
        400
      )
    }
  }

  // STEP 2: Verify the signed QR token.
  verifyQr(qrToken, now = Date.now()) {
    let claims
    const currentTime = Math.floor(now / 1000)

    try {
      claims = jwt.verify(qrToken, this.qrSecret, {
        algorithms: ['HS256'],
        issuer: QR_ISSUER,
        audience: QR_AUDIENCE,
        clockTimestamp: currentTime
      })

      this.validateQrClaims(claims, currentTime)
    } catch (cause) {
      if (cause instanceof AttendanceError) throw cause
      // Keep the public response stable while recording the verified expiry separately.
      const error = new AttendanceError('QR_INVALID_OR_EXPIRED', 'The membership QR could not be verified. Confirm the membership is active or contact the front desk.')
      error.scanOutcome = cause.name === 'TokenExpiredError' ? 'expired' : 'invalid'
      throw error
    }

    return claims
  }

  // STEP 3: Check membership validity and QR dates.
  validateMembership(member, claims) {
    const code = membershipFailure(member)

    if (code) {
      throw new AttendanceError(
        code,
        'Membership could not be verified. Please contact the front desk.'
      )
    }

    if (
      claims.ms !== Date.parse(member.membershipStart || member.joined) ||
      claims.me !== Date.parse(member.membershipEnd) ||
      claims.av !== (member.authVersion ?? 0)
    ) {
      throw new AttendanceError(
        'QR_INVALID_OR_EXPIRED',
        'The membership details changed. Sign in again or contact the front desk.'
      )
    }

    return member
  }

  // STEP 4: Interpret the database attendance result.
  formatResult(result, member, expiresAt) {

    if (result.result_code === 'MEMBERSHIP_INACTIVE') {
      throw new AttendanceError(
        'MEMBERSHIP_INACTIVE',
        'This member account is inactive. Attendance is not allowed.',
        403
      )
    }

    if (result.result_code === 'REQUEST_CONFLICT') {
      throw new AttendanceError(
        'REQUEST_CONFLICT',
        'Use a new request ID for each scan.',
        409
      )
    }

    if (result.result_code === 'QR_INVALID_OR_EXPIRED') {
      const error = new AttendanceError('QR_INVALID_OR_EXPIRED', 'The membership QR could not be verified. Confirm the membership is active or contact the front desk.')
      error.scanOutcome = expiresAt <= Date.now() ? 'expired' : 'invalid'
      throw error
    }

    if (result.result_code === 'QR_ALREADY_USED') {
      throw new AttendanceError('QR_ALREADY_USED', 'This QR pass was rejected. Confirm the membership is active or contact the front desk.', 409)
    }

    if (result.result_code === 'CHECK_IN_COOLDOWN') {
      throw new AttendanceError(
        'CHECK_IN_COOLDOWN',
        'A check-in was just recorded for this member.',
        409
      )
    }

    if (!['CHECK_IN_RECORDED', 'ALREADY_RECORDED'].includes(result.result_code) || !result.attendance_id) {
      throw new AttendanceError(
        'CHECK_IN_UNAVAILABLE',
        'Attendance could not be confirmed. Please try again.',
        503
      )
    }

    return {
      status: result.result_code === 'CHECK_IN_RECORDED'
        ? 201
        : 200,

      body: {
        allowed: true,
        code: result.result_code,
        attendanceId: result.attendance_id,
        memberName: member.name
      }
    }
  }
}

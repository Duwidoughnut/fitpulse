import crypto from 'node:crypto'
import express from 'express'
import QRCode from 'qrcode'
import { gorillaEvents } from '../../shared/gorillaEvents.js'

import {
  AttendanceService,
  AttendanceError,
  membershipFailure
} from '../services/AttendanceService.js'

import {
  AttendanceRepository
} from '../repositories/AttendanceRepository.js'

import {
  AttendanceWorkflow
} from '../services/AttendanceWorkflow.js'

import { supabase } from '../lib/supabase.js'

export { membershipFailure }

export function scannerRoutes({ loadAccount, authenticate, requireRole, rateLimit, jwtSecret, emitEvent }) {
  const router = express.Router()
  // A QR token must never be usable as a web login token.
  const qrSecret = crypto.createHmac('sha256', jwtSecret).update('fitpulse-qr-v2').digest('hex')
  const attendanceService = new AttendanceService({ qrSecret })
  const scannerKey = process.env.SCANNER_API_KEY || ''
  const deviceId = process.env.SCANNER_DEVICE_ID || 'entrance-esp32-cam'


  // OOP attendance workflow.
  const attendanceWorkflow = new AttendanceWorkflow({
    service: attendanceService,

    repository: new AttendanceRepository({
      supabase,
      loadAccount
    }),
    async onRecorded(member) {
      await Promise.all([
        emitEvent?.({ to: 'admins', databaseEvent: true }, gorillaEvents.qrCheckIn(member.name)),
        emitEvent?.({ to: { userId: member.id }, databaseEvent: true }, gorillaEvents.qrCheckIn())
      ])
    }
  })


  router.get('/me/qr', authenticate, rateLimit({ windowMs: 60000, max: 20 }), async (req, res) => {
    res.set('Cache-Control', 'no-store')
    const member = await loadAccount(req.user.id)
    try {
      const { token: qrToken, claims, expiresAt } = attendanceService.issueQr(member)
      const image = await QRCode.toDataURL(qrToken, {
        errorCorrectionLevel: 'M',
        margin: 4,
        // The opaque 22-character pass stays compact; M adds error recovery without making it denser.
        width: 1000,
        color: {
          dark: '#000000FF',
          light: '#FFFFFFFF'
        }
      })
      try {
        const { error: storeError } = await supabase.rpc('issue_fitpulse_qr_reference', {
          p_token_hash: crypto.createHash('sha256').update(qrToken).digest('hex'),
          p_member_id: claims.sub,
          p_qr_token_id: claims.jti,
          p_issued_at: new Date(claims.iat * 1000).toISOString(),
          p_expires_at: new Date(claims.exp * 1000).toISOString(),
          p_membership_start: new Date(claims.ms).toISOString(),
          p_membership_end: new Date(claims.me).toISOString(),
          p_auth_version: claims.av
        })
        if (storeError) throw storeError
      } catch {
        throw new AttendanceError('QR_UNAVAILABLE', 'Could not create a QR pass. Please try again.', 503)
      }
      return res.json({ image, qrToken, expiresAt })
    } catch (error) {
      if (!(error instanceof AttendanceError)) throw error
      return res.status(error.status).json({ code: error.code, message: error.message })
    }
  })

  const authenticateScanner = (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    if (scannerKey.length < 32)
      return res.status(503).json({
        allowed: false,
        code: 'SCANNER_NOT_CONFIGURED',
        message: 'Scanner access is not configured.'
      })
    const provided = req.get('X-Scanner-Key') || ''
    const expectedHash = crypto.createHash('sha256').update(scannerKey).digest()
    const actualHash = crypto.createHash('sha256').update(provided).digest()
    if (!crypto.timingSafeEqual(expectedHash, actualHash))
      return res.status(401).json({
        allowed: false,
        code: 'DEVICE_UNAUTHORIZED',
        message: 'Scanner authentication failed.'
      })
    next()
  }


  // Process scanner check-ins through the OOP workflow.
  const checkIn = (source, getDeviceId) => async (req, res) => {
    res.set('Cache-Control', 'no-store')

    try {
      const result = await attendanceWorkflow.execute({
        qrToken: req.body?.qrToken,
        requestId: req.body?.requestId,
        deviceId: getDeviceId(req),
        source
      })

      return res.status(result.status).json(result.body)

    } catch (error) {
      // Known attendance failures have specific HTTP codes.
      if (error instanceof AttendanceError) {
        // Device authentication runs before this handler. Record only classified scan decisions.
        const id = req.body?.requestId
        const device = getDeviceId(req)
        const outcome = error.scanOutcome || (error.code === 'MEMBERSHIP_EXPIRED' ? 'expired' : 'invalid')
        if (device && typeof id === 'string' && /^[a-zA-Z0-9-]{16,80}$/.test(id)
            && error.status < 500 && error.code !== 'REQUEST_CONFLICT') {
          try {
            // A scanner retry uses the same opaque key. Neither the QR nor the member is stored.
            const key = crypto.createHash('sha256').update(JSON.stringify([device, id])).digest('hex')
            const { error: writeError } = await supabase.rpc('record_fitpulse_qr_rejection', {
              p_id: key, p_device_id: device, p_request_id: id, p_outcome: outcome
            }).abortSignal(AbortSignal.timeout(2500))
            if (writeError) throw writeError
          } catch (cause) {
            console.error('Could not record rejected QR scan:', cause.code || cause.name)
          }
        }
        return res.status(error.status).json({
          allowed: false,
          code: error.code,
          message: error.message
        })
      }

      // Unexpected errors must not expose internal details.
      console.error(
        'Scanner check-in failed:',
        error?.code || 'UNEXPECTED_ERROR'
      )

      return res.status(503).json({
        allowed: false,
        code: 'CHECK_IN_UNAVAILABLE',
        message: 'Attendance storage is unavailable. Please try again.'
      })
    }
  }

  router.post(
    '/scanner/check-in',
    rateLimit({ windowMs: 60_000, max: 120 }),
    authenticateScanner,
    checkIn('ESP32-CAM', (req) => req.body?.deviceId === deviceId ? deviceId : null)
  )
  router.post(
    '/admin/attendance/scan',
    authenticate,
    requireRole('admin'),
    rateLimit({ windowMs: 60_000, max: 60 }),
    checkIn('Staff', (req) => 'webcam:' + req.user.id)
  )
  return router
}

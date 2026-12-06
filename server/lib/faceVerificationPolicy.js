export const FACE_VERIFICATION_INTERVAL_MS = 14 * 24 * 60 * 60 * 1000

export function isFaceVerificationFresh(verifiedAt, now = Date.now()) {
  if (typeof verifiedAt !== 'string' || !verifiedAt.trim()) return false
  const verifiedTime = Date.parse(verifiedAt)
  return Number.isFinite(verifiedTime) && verifiedTime <= now && now - verifiedTime < FACE_VERIFICATION_INTERVAL_MS
}

export function faceVerificationRequired(verifiedAt, now = Date.now()) {
  return !isFaceVerificationFresh(verifiedAt, now)
}

export function isMissingFaceVerificationTimestampColumn(error) {
  const detail = [error?.message, error?.details, error?.hint].filter(Boolean).join(' ')
  return /face_verified_at/i.test(detail) && ['42703', 'PGRST204'].includes(String(error?.code || ''))
}

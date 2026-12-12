export function isMissingFaceVerificationTimestampColumn(error) {
  const detail = [error?.message, error?.details, error?.hint].filter(Boolean).join(' ')
  return /face_verified_at/i.test(detail) && ['42703', 'PGRST204'].includes(String(error?.code || ''))
}

import { apiRequest } from './api'

export async function getMemberQr(token, signal) {
  const { image, expiresAt } = await apiRequest('/me/qr', { token, signal, cache: 'no-store' })
  if (typeof image !== 'string' || !Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
    throw new Error('Could not load a current QR code. Try refreshing it.')
  }

  return { image, expiresAt }
}

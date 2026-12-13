/** Reacher stays private to the API. Uncertain SMTP results require an admin decision. */
export async function checkMemberEmail(email, {
  url = process.env.REACHER_URL,
  secret = process.env.REACHER_API_SECRET,
  timeoutMs = Number(process.env.REACHER_TIMEOUT_MS || 12_000),
  fetchImplementation = fetch
} = {}) {
  if (!url) return { status: 'warning', code: 'REACHER_UNAVAILABLE',
    message: 'Reacher is not configured. Start the email verification service or confirm the address with the member before continuing.' }
  try {
    const endpoint = new URL('v0/check_email', `${url.replace(/\/+$/, '')}/`)
    const response = await fetchImplementation(endpoint.href, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(secret ? { 'x-reacher-secret': secret } : {}) },
      body: JSON.stringify({ to_email: email }),
      signal: AbortSignal.timeout(Number.isFinite(timeoutMs) ? Math.max(1, Math.min(timeoutMs, 30_000)) : 12_000)
    })
    if (!response.ok) throw new Error('REACHER_UNAVAILABLE')
    const result = await response.json()
    if (result.smtp?.is_catch_all === true) return { status: 'warning', code: 'EMAIL_CATCH_ALL',
      message: 'This domain accepts mail for any address. Confirm the exact address with the member before continuing.' }
    if (result.is_reachable === 'safe') return { status: 'safe', message: 'The email verification check passed.' }
    if (result.is_reachable === 'invalid') return { status: 'invalid', message: 'This email address is invalid or cannot receive mail. Check the address.' }
    return { status: 'warning', code: 'EMAIL_UNCERTAIN',
      message: 'The email provider could not confirm this inbox. Confirm the address with the member before continuing.' }
  } catch (error) {
    const timedOut = ['TimeoutError', 'AbortError'].includes(error.name)
    return { status: 'warning', code: timedOut ? 'REACHER_TIMEOUT' : 'REACHER_UNAVAILABLE',
      message: timedOut
        ? 'The Reacher check timed out. Outbound SMTP port 25 may be blocked. Retry or confirm the address with the member.'
        : 'The Reacher service is unreachable. Start the Docker service, retry, or confirm the address with the member.' }
  }
}

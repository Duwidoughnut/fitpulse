import React, { useState } from 'react'
import { createRoot } from 'react-dom/client'
import Login from '../src/pages/Login'
import { ThemeProvider } from '../src/components/brand/useTheme'
import '../src/styles/fitpulse-v3.css'
import '../src/styles/experience.css'
import '../src/styles/controls.css'
import '../src/styles/motion.css'

window.faceFixture = { yaw: 0, camera: 'ready', result: 'success', calls: [], stopped: 0, loginCount: 0 }
const fixture = window.faceFixture
const session = { token: 'fixture-session', user: { email: 'member@example.test', role: 'user' } }
Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: {
  async getUserMedia() {
    if (fixture.camera !== 'ready') throw new DOMException('Camera unavailable', fixture.camera)
    const canvas = document.createElement('canvas')
    canvas.width = 640
    canvas.height = 480
    const context = canvas.getContext('2d')
    context.fillStyle = '#284b63'
    context.fillRect(0, 0, 640, 480)
    const stream = canvas.captureStream(5)
    stream.getTracks().forEach(track => {
      const stop = track.stop.bind(track)
      track.stop = () => { fixture.stopped++; stop() }
    })
    return stream
  },
  async enumerateDevices() { return [] }
} })
window.fetch = async (url, options = {}) => {
  const endpoint = String(url).replace(/^.*\/api/, '')
  const body = JSON.parse(options.body || '{}')
  fixture.calls.push({ endpoint, body })
  let result
  let status = 200
  if (endpoint === '/auth/login') {
    if (fixture.result === 'locked') {
      status = 429
      result = { code: 'LOGIN_LOCKED', retryAfterSeconds: 60, message: 'Too many failed sign-in attempts.' }
    } else result = fixture.result === 'terms' ? { requiresTerms: true, termsTicket: 'fixture-terms' } : session
  } else if (endpoint === '/auth/face-login/start') {
    if (fixture.result === 'unenrolled') {
      status = 403
      result = { message: 'Face login is available only for active members with an enrolled face. Log in with a password or use Forgot Password.' }
    } else result = { challenge: 'fixture-challenge' }
  } else if (endpoint === '/auth/face-guidance') {
    if (fixture.expireNextPreview) {
      fixture.expireNextPreview = false
      status = 403
      result = { code: 'INVALID_VERIFICATION', message: 'This verification expired.' }
    } else result = { ok: true, found: true, yaw: fixture.yaw, centered: true, closeReady: true }
  } else if (endpoint === '/auth/face-login') {
    if (fixture.result === 'pending') await new Promise(resolve => { fixture.finish = resolve })
    if (fixture.result === 'mismatch') {
      status = 422
      result = { code: 'FACE_MISMATCH', message: 'The face does not match the registered member.' }
    } else result = fixture.result === 'terms' ? { requiresTerms: true, termsTicket: 'fixture-terms' } : session
  } else if (endpoint === '/auth/member-terms') result = { session }
  else if (endpoint === '/auth/forgot-password') result = { ok: true }
  else throw new Error(`Unexpected fixture request: ${endpoint}`)
  return new Response(JSON.stringify(result), { status, headers: { 'Content-Type': 'application/json' } })
}

function Fixture() {
  const [result, setResult] = useState(null)
  return <ThemeProvider>{result
    ? <p id="signed-in">Signed in as {result.user.role}</p>
    : <Login onLogin={value => { fixture.loginCount++; setResult(value) }} />}</ThemeProvider>
}
createRoot(document.getElementById('root')).render(<Fixture />)

import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const directory = path.dirname(fileURLToPath(import.meta.url))

// Minimal .env loader so `npm run server` works without extra tooling in
// development. Real environment variables always win over values in the file.
function loadEnvironmentFile() {
  try {
    const lines = fs.readFileSync(path.join(directory, '..', '..', '.env'), 'utf8').split(/\r?\n/)
    for (const line of lines) {
      const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line)
      if (!match || process.env[match[1]] !== undefined) continue
      process.env[match[1]] = match[2].trim().replace(/^["']|["']$/g, '')
    }
  } catch {
    // No .env file in development is fine; the environment can still provide values.
  }
}

export function createRuntimeConfig() {
  loadEnvironmentFile()
  const supabaseAuthKey = process.env.SUPABASE_PUBLISHABLE_KEY;

  if (!process.env.SUPABASE_URL || !supabaseAuthKey) {
    throw new Error(
      'Missing SUPABASE_URL or SUPABASE_PUBLISHABLE_KEY in .env'
    );
  }

  const port = Number(process.env.PORT || 3001)
  const isProduction = process.env.NODE_ENV === 'production'
  const clientUrl = (
    process.env.CLIENT_URL ||
    (isProduction ? 'https://fitpulse-delta-bice.vercel.app' : 'http://localhost:5173')
  ).replace(/\/$/, '')

  // Never fall back to a hard-coded signing key: someone could forge sessions with
  // it. In development we use an ephemeral secret per boot; production must set one.
  const jwtSecret =
    process.env.JWT_SECRET || (isProduction ? '' : crypto.randomBytes(32).toString('hex'))
  if (!jwtSecret) {
    console.error('JWT_SECRET is required when NODE_ENV=production. Set it and restart the server.')
    process.exit(1)
  }

  const defaultCorsOrigins = isProduction
    ? clientUrl
    : 'http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173'
  const configuredCorsOrigins = process.env.CORS_ORIGINS || defaultCorsOrigins
  const corsOrigins = [...new Set([
    ...configuredCorsOrigins.split(',').map((origin) => origin.trim()).filter(Boolean),
    clientUrl
  ])]

  return { port, isProduction, clientUrl, jwtSecret, corsOrigins }
}

// Isolated browser fixture: no real accounts, Supabase calls, SMTP, or camera access.
import { createServer } from 'vite'
import { randomBytes } from 'node:crypto'

const port = Number(process.env.FLOW_PREVIEW_PORT || 4188)
const resets = new Map()
const server = await createServer({
  configFile: false, envDir: false,
  esbuild: { jsx: 'automatic' },
  server: { host: '127.0.0.1', port, strictPort: true },
  plugins: [{ name: 'fitpulse-flow-fixture', transformIndexHtml(html, context) {
    const theme = new URL(context.originalUrl || '/', 'http://fixture.test').searchParams.get('theme')
    return ['light', 'dark'].includes(theme) ? html.replace('<head>', `<head><script>localStorage.setItem('fitpulse-theme','${theme}')</script>`) : html
  }, configureServer(vite) {
    vite.middlewares.use(async (req, res, next) => {
      const url = new URL(req.url, `http://127.0.0.1:${port}`)
      if (url.pathname === '/__flow/reset') {
        const code = randomBytes(32).toString('hex')
        resets.set(code, Date.now() + (url.searchParams.has('expired') ? -1000 : 300_000))
        res.writeHead(302, { Location: `/?route=reset-password&theme=${url.searchParams.get('theme') || 'dark'}#reset_token=${code}` }).end()
        return
      }
      if (!url.pathname.startsWith('/api/')) return next()
      let raw = ''
      for await (const chunk of req) raw += chunk
      const input = JSON.parse(raw || '{}')
      res.setHeader('Content-Type', 'application/json')
      if (url.pathname.startsWith('/api/auth/reset-password')) {
        const deadline = resets.get(input.code)
        if (!deadline || deadline <= Date.now()) {
          res.writeHead(401).end(JSON.stringify({ message: 'This reset link is invalid, expired, or already used. Request a new link.' }))
        } else if (url.pathname.endsWith('/session')) {
          res.end(JSON.stringify({ expiresAt: new Date(deadline).toISOString(), serverNow: new Date().toISOString() }))
        } else {
          resets.delete(input.code)
          res.end(JSON.stringify({ message: 'Password reset successfully. Please log in with your new password.' }))
        }
      } else res.writeHead(404).end('{}')
    })
  } }]
})
await server.listen()
console.log(`Isolated reset fixture: http://127.0.0.1:${port}/__flow/reset`)
process.on('SIGINT', async () => { await server.close(); process.exit() })

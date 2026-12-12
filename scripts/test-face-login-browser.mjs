import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'

const browserPath =
  process.env.CHROME_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
assert.ok(fs.existsSync(browserPath), 'Set CHROME_PATH to an installed Chromium browser.')
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fitpulse-face-login-'))
const server = await createServer({
  configFile: false,
  cacheDir: 'node_modules/.vite-face-login-tests',
  envDir: false,
  esbuild: { jsx: 'automatic' },
  optimizeDeps: {
    entries: ['scripts/face-login-fixture.jsx'],
    include: ['react', 'react-dom/client', 'react/jsx-runtime']
  },
  server: { host: '127.0.0.1', port: 0, hmr: false },
  plugins: [
    {
      name: 'face-login-fixture',
      configureServer(vite) {
        vite.middlewares.use((req, res, next) => {
          if (new URL(req.url, 'http://fixture.test').pathname !== '/__face') return next()
          res.setHeader('Content-Type', 'text/html')
          res.end(
            '<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div id="root"></div><script type="module" src="/scripts/face-login-fixture.jsx"></script></body></html>'
          )
        })
      }
    }
  ],
  logLevel: 'error'
})
await server.listen()
const browser = spawn(
  browserPath,
  [
    '--headless=new',
    `--user-data-dir=${profile}`,
    '--remote-debugging-port=0',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-gpu',
    'about:blank'
  ],
  { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] }
)
let socket
let send
try {
  const address = await new Promise((resolve, reject) => {
    let output = ''
    const timer = setTimeout(
      () => reject(new Error('Browser did not start within 20 seconds.')),
      20000
    )
    browser.stderr.on('data', (chunk) => {
      output += chunk
      const match = output.match(/DevTools listening on (ws:\/\/[^\s]+)/)
      if (match) {
        clearTimeout(timer)
        resolve(match[1])
      }
    })
    browser.once('error', reject)
    browser.once('exit', (code) => {
      clearTimeout(timer)
      reject(new Error(`Browser exited: ${code}`))
    })
  })
  const endpoint = new URL(address)
  const version = await fetch(`http://127.0.0.1:${endpoint.port}/json/version`).then((response) =>
    response.json()
  )
  socket = new WebSocket(version.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    socket.onopen = resolve
    socket.onerror = (event) =>
      reject(event.error || new Error(event.message || `Cannot connect to browser at ${address}`))
  })
  let sequence = 0
  const pending = new Map()
  const errors = []
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data)
    if (message.method === 'Runtime.exceptionThrown') {
      errors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text)
      console.error(errors.at(-1))
    }
    if (!message.id) return
    const request = pending.get(message.id)
    pending.delete(message.id)
    if (message.error) request.reject(new Error(message.error.message))
    else request.resolve(message.result)
  }
  send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const id = ++sequence
      pending.set(id, { resolve, reject })
      socket.send(JSON.stringify({ id, method, params, sessionId }))
    })
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
  const command = (method, params) => send(method, params, sessionId)
  const evaluate = async (expression) => {
    const result = await command('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true
    })
    if (result.exceptionDetails)
      throw new Error(
        result.exceptionDetails.exception?.description || result.exceptionDetails.text
      )
    return result.result.value
  }
  const waitFor = async (expression) => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        const result = await evaluate(
          `(async () => { for (let i = 0; i < 100; i++) { if (${expression}) return true; await new Promise(r => setTimeout(r, 50)); } return false; })()`
        )
        assert.ok(result, `Timed out waiting for ${expression}`)
        return
      } catch (cause) {
        if (attempt === 4 || !/navigated|Execution context|Cannot find context/i.test(cause.message)) throw cause
      }
    }
  }
  const click = (selector) =>
    evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`)
  const reload = async () => {
    const previous = await evaluate('performance.timeOrigin')
    await command('Page.reload')
    await waitFor(`performance.timeOrigin !== ${previous} && document.readyState === 'complete'`)
  }
  const viewport = async (width) => {
    await command('Emulation.setDeviceMetricsOverride', {
      width,
      height: 844,
      deviceScaleFactor: 1,
      mobile: width < 768
    })
    await evaluate(
      'new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))'
    )
  }
  await command('Runtime.enable')
  await command('Page.enable')
  await command('Page.bringToFront')
  await viewport(390)
  await command('Page.navigate', {
    url: `http://127.0.0.1:${server.httpServer.address().port}/__face`
  })
  await waitFor('document.querySelector("#login")')


  assert.ok(await evaluate("Array.from(document.querySelectorAll('button')).some(b => b.textContent.trim() === 'Login with Face')"), "Optional face login button is available");
  const button = text => `Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim() === ${JSON.stringify(text)})`
  const press = text => evaluate(`${button(text)}.click()`)
  const fill = (name, value) => evaluate(`(() => {
    const input = document.querySelector('[name="${name}"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(value)});
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`)
  const openFace = async () => {
    await fill('email', 'member@example.test')
    await press('Login with Face')
    await waitFor('document.querySelector(".fitpulse-face-login-dialog")')
  }
  const reset = async () => { await reload(); await waitFor('document.querySelector("#login") && window.faceFixture') }
  const scan = async () => {
    for (const [stage, angle, next] of [['Turn right', .3, 'Turn left'], ['Turn left', -.3, 'Look forward']]) {
      await evaluate('window.faceFixture.yaw = 0')
      await waitFor(`document.querySelector('.fp-verification-content h3')?.textContent === '${stage}' && document.querySelector('.fp-live-feedback')?.textContent.includes('Now turn')`)
      await evaluate(`window.faceFixture.yaw = ${angle}`)
      await waitFor(`document.querySelector('.fp-verification-content h3')?.textContent === '${next}'`)
    }
    await evaluate('window.faceFixture.yaw = 0')
    await waitFor(`window.faceFixture.calls.some(c => c.endpoint === '/auth/face-login')`)
  }

  await press('Login with Face')
  await waitFor('document.querySelector("#login-email-error")')
  assert.equal(await evaluate('window.faceFixture.calls.length'), 0)
  await fill('email', 'member@example.test')
  await fill('password', 'valid-password')
  await evaluate('document.querySelector("#login form").requestSubmit()')
  await waitFor('document.querySelector("#signed-in")')
  assert.equal(await evaluate('window.faceFixture.calls.some(c => c.endpoint.includes("face"))'), false)
  console.log('PASS: Password login never opens face recognition; optional face login requires an email, not a password.')

  await reset()
  for (const width of [320, 390, 768, 1024, 1440]) {
    await viewport(width)
    const controls = await evaluate(`(() => {
      const options = document.querySelector('.login-recovery-options');
      return { overflow: document.documentElement.scrollWidth > innerWidth,
        heights: Array.from(options.querySelectorAll('button')).map(b => b.getBoundingClientRect().height) };
    })()`)
    assert.equal(controls.overflow, false, `Login recovery controls fit at ${width}`)
    assert.ok(controls.heights.every(height => height >= 44))
    if (width <= 900) {
      const toggleInsideHeader = await evaluate(`(() => {
        const header = document.querySelector('.hero').getBoundingClientRect();
        const toggle = document.querySelector('.theme-fab').getBoundingClientRect();
        return toggle.left >= header.left && toggle.right <= header.right &&
          toggle.top >= header.top && toggle.bottom <= header.bottom;
      })()`)
      assert.equal(toggleInsideHeader, true, `Theme toggle stays inside the mobile header at ${width}`)
    }
  }
  const previousTheme = await evaluate('document.documentElement.dataset.theme')
  await click('.theme-fab')
  await waitFor(`document.documentElement.dataset.theme !== ${JSON.stringify(previousTheme)}`)
  await click('.theme-fab')
  await waitFor(`document.documentElement.dataset.theme === ${JSON.stringify(previousTheme)}`)
  await viewport(390)
  await fill('email', 'member@example.test')
  await press('Forgot password?')
  await waitFor('document.querySelector(".experience-dialog form")')
  await press('Send reset link')
  await waitFor(`document.querySelector('.experience-dialog [role=status]')?.textContent.includes('reset link was sent')`)
  await click('.experience-dialog .cancel-button')
  await waitFor('!document.querySelector("dialog[open]")')
  console.log('PASS: Recovery controls fit each screen size and the existing password reset dialog still sends a reset request.')

  await reset()
  await evaluate('window.faceFixture.result = "unenrolled"')
  await openFace()
  await waitFor('document.querySelector(".fitpulse-face-login-dialog .form-error")')
  assert.match(await evaluate('document.querySelector(".form-error").textContent'), /password.*Forgot Password/)
  assert.equal(await evaluate('document.querySelectorAll("video").length'), 0)
  await press('Back to login')
  await waitFor('!document.querySelector("dialog[open]")')

  for (const camera of ['NotAllowedError', 'NotFoundError']) {
    await reset()
    await evaluate(`window.faceFixture.camera = '${camera}'`)
    await openFace()
    await waitFor('document.querySelector(".fitpulse-identity-camera .form-error")')
    assert.match(await evaluate('document.querySelector(".form-error").textContent'), /Back to login.*Forgot Password/)
    await press('Back to login')
    await waitFor('!document.querySelector("dialog[open]")')
  }
  console.log('PASS: Unenrolled accounts, camera denial and missing cameras show recovery options and allow returning to login.')

  await reset()
  await evaluate('window.faceFixture.expireNextPreview = true')
  await openFace()
  await waitFor(`window.faceFixture.calls.filter(call => call.endpoint === '/auth/face-login/start').length === 2`)
  await waitFor('document.querySelector("video")?.readyState >= 2')
  console.log('PASS: An expired preview challenge renews automatically without an attempt lockout.')
  await evaluate('Promise.all(document.querySelector(".fitpulse-face-login-dialog").getAnimations().map(animation => animation.finished.catch(() => {})))')
  for (const [width, height] of [[320, 640], [390, 844], [768, 1024], [1024, 768], [1440, 900], [844, 390]]) {
    await command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 768 })
    for (const theme of ['light', 'dark']) {
      await evaluate(`document.documentElement.dataset.theme = '${theme}'`)
      await evaluate('new Promise(r => setTimeout(r, 100))')
      const layout = await evaluate(`(() => {
        const dialog = document.querySelector('dialog[open]');
        const panel = document.querySelector('.fitpulse-face-login-dialog');
        const preview = document.querySelector('.fp-camera-preview').getBoundingClientRect();
        return { overflow: dialog.scrollWidth > dialog.clientWidth + 1 || panel.scrollWidth > panel.clientWidth + 1,
          previewInside: preview.left >= 0 && preview.right <= innerWidth + 1,
          tapHeight: Math.min(...Array.from(panel.querySelectorAll('button')).map(b => b.getBoundingClientRect().height)) };
      })()`)
      assert.equal(layout.overflow, false, `No dialog overflow at ${width}x${height}, ${theme}`)
      assert.equal(layout.previewInside, true)
      assert.ok(layout.tapHeight >= 44, `Touch targets at ${width}x${height}, ${theme}: ${layout.tapHeight}`)
      if ([390, 1440].includes(width)) {
        const shot = await command('Page.captureScreenshot', { format: 'png' })
        fs.mkdirSync('.taste-skill/shots', { recursive: true })
        fs.writeFileSync(`.taste-skill/shots/optional-face-${width}-${theme}.png`, Buffer.from(shot.data, 'base64'))
      }
    }
  }
  await viewport(390)
  await press('Back to login')
  await waitFor('window.faceFixture.stopped > 0 && !document.querySelector("dialog[open]")')
  console.log('PASS: Camera preview and scanner controls fit phone, tablet, desktop and landscape in both themes; closing stops the camera.')

  await reset()
  await evaluate('window.faceFixture.result = "mismatch"')
  await openFace()
  await scan()
  await waitFor('document.querySelector(".fitpulse-face-login-dialog .form-error")')
  assert.match(await evaluate('document.querySelector(".form-error").textContent'), /does not match/)
  assert.equal(await evaluate('window.faceFixture.loginCount'), 0)
  assert.equal(await evaluate(`Array.from(document.querySelectorAll('.fitpulse-face-login-dialog button')).some(button => /retry|restart/i.test(button.textContent))`), false)
  await waitFor('document.querySelector("video")?.readyState >= 2')
  await evaluate('window.faceFixture.result = "terms"; window.faceFixture.calls = []')
  await scan()
  await waitFor('document.querySelector(".member-terms")')
  assert.equal(await evaluate('window.faceFixture.loginCount'), 0)
  await evaluate(`(() => { const terms = document.querySelector('.member-terms-scroll'); terms.scrollTop = terms.scrollHeight; terms.dispatchEvent(new Event('scroll')); })()`)
  await click('.member-terms-accept input')
  await waitFor('!document.querySelector(".member-terms button[type=submit]").disabled')
  await evaluate('document.querySelector(".member-terms").requestSubmit()')
  await waitFor('document.querySelector("#signed-in")')
  assert.equal(await evaluate('window.faceFixture.loginCount'), 1)
  console.log('PASS: Face mismatch restarts scanning automatically without a retry button; a later match preserves member terms before login.')

  await reset()
  await openFace()
  await scan()
  await waitFor('document.querySelector("#signed-in")')
  assert.equal(await evaluate('window.faceFixture.loginCount'), 1)
  assert.equal(await evaluate('document.querySelectorAll(".member-terms").length'), 0)
  console.log('PASS: Members with current terms sign in immediately after a successful face match.')

  await reset()
  await evaluate('window.faceFixture.result = "pending"')
  await openFace()
  await scan()
  await waitFor('window.faceFixture.finish')
  assert.equal(await evaluate(`${button('Back to login')}.disabled`), false)
  await press('Back to login')
  await evaluate('window.faceFixture.finish()')
  await evaluate('new Promise(r => setTimeout(r, 150))')
  assert.equal(await evaluate('window.faceFixture.loginCount'), 0)
  assert.equal(await evaluate('document.querySelectorAll("dialog[open]").length'), 0)
  console.log('PASS: Leaving a pending verification ignores its late result and never signs the member in.')

  await reset()
  await evaluate('window.faceFixture.result = "locked"')
  await fill('email', 'member@example.test')
  await fill('password', 'wrong-password')
  await evaluate('document.querySelector("#login form").requestSubmit()')
  await waitFor('document.querySelector("[role=alertdialog]")')
  assert.match(await evaluate('document.querySelector("[role=alertdialog]").textContent'), /OOPS/i)
  assert.deepEqual(errors, [])
  console.log('PASS: Existing OOPS lockout alert is preserved; no runtime errors.')
} finally {
  if (socket?.readyState === WebSocket.OPEN && send) { await send("Browser.close").catch(() => {}); socket.close() } else browser.kill();
  await server.close();
}

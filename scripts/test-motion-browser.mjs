import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'

const browserPath =
  process.env.CHROME_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
assert.ok(fs.existsSync(browserPath), 'Set CHROME_PATH to an installed Chromium browser.')
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fitpulse-motion-'))
const server = await createServer({
  configFile: false,
  // Keep fixture optimization separate from the running app's React cache.
  cacheDir: 'node_modules/.vite-motion-tests',
  envDir: false,
  esbuild: { jsx: 'automatic' },
  optimizeDeps: {
    entries: ['scripts/motion-fixture.jsx'],
    include: ['react', 'react-dom/client', 'react/jsx-runtime']
  },
  server: { host: '127.0.0.1', port: 0, hmr: false },
  plugins: [
    {
      name: 'motion-fixture',
      configureServer(vite) {
        vite.middlewares.use((req, res, next) => {
          if (new URL(req.url, 'http://fixture.test').pathname !== '/__motion') return next()
          res.setHeader('Content-Type', 'text/html')
          res.end(
            '<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div id="root"></div><script type="module" src="/scripts/motion-fixture.jsx"></script></body></html>'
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
    '--enable-unsafe-swiftshader',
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
    if (message.method === 'Runtime.exceptionThrown')
      errors.push(message.params.exceptionDetails.text)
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
        if (!result)
          console.log(
            await evaluate(
              `JSON.stringify({ text: document.body.innerText.slice(0, 300), cards: [...document.querySelectorAll('.pulse-card')].map(e => ({ top: e.getBoundingClientRect().top, revealed: e.dataset.motionRevealed, pending: e.className })), errors: window.motionCalls?.length })`
            )
          )
        assert.ok(result, `Timed out waiting for ${expression}`)
        return
      } catch (cause) {
        if (
          attempt === 4 ||
          !/navigated|Execution context|Cannot find context/i.test(cause.message)
        )
          throw cause
      }
    }
  }
  const viewport = (width) =>
    command('Emulation.setDeviceMetricsOverride', {
      width,
      height: 844,
      deviceScaleFactor: 1,
      mobile: width <= 768
    })
  const click = (selector) =>
    evaluate(
      `(() => { const element = document.querySelector(${JSON.stringify(selector)}); element.focus(); element.click(); })()`
    )
  const pause = (ms) => evaluate(`new Promise(resolve => setTimeout(resolve, ${ms}))`)
  const callCount = () =>
    evaluate('window.motionCalls.filter(call => call.element.matches(".pulse-card")).length')
  const shot = async (name) => {
    const result = await command('Page.captureScreenshot', { format: 'png' })
    const directory = process.env.MOTION_SHOTS || profile
    fs.mkdirSync(directory, { recursive: true })
    fs.writeFileSync(path.join(directory, `${name}.png`), Buffer.from(result.data, 'base64'))
  }
  await command('Runtime.enable')
  await command('Page.enable')
  await command('Page.bringToFront')
  await command('Page.addScriptToEvaluateOnNewDocument', {
    source: `
    window.motionCalls = [];
    const originalAnimate = Element.prototype.animate;
    Element.prototype.animate = function(frames, options) {
      window.motionCalls.push({ element: this, frames, options });
      return originalAnimate.call(this, frames, options);
    };
  `
  })
  await viewport(1440)
  await command('Page.navigate', {
    url: `http://127.0.0.1:${server.httpServer.address().port}/__motion`
  })
  await waitFor('document.querySelectorAll(".pulse-card[data-motion-revealed]").length === 4')
  assert.equal(await callCount(), 4)
  assert.deepEqual(
    await evaluate(
      'window.motionCalls.filter(call => call.element.matches(".pulse-card")).map(call => call.options.delay)'
    ),
    [0, 80, 160, 240]
  )
  assert.equal(
    await evaluate('document.querySelector("#late-card").classList.contains("motion-pending")'),
    true
  )
  await pause(800)
  await evaluate('window.rerenderFixture()')
  await pause(80)
  assert.equal(await callCount(), 4, 'Rerendering must not replay card entrances.')
  await evaluate('document.querySelector("#scroll-area").scrollTop = 1400')
  await waitFor('document.querySelector("#late-card").dataset.motionRevealed === "true"')
  assert.equal(await callCount(), 5)
  assert.equal(
    await evaluate('document.querySelectorAll(".motion-scrolling").length'),
    0,
    'Desktop scroll must not scale cards.'
  )
  await evaluate('document.querySelector("#scroll-area").scrollTop = 0')
  await pause(600)
  assert.equal(await callCount(), 5)
  console.log(
    'PASS: Card entrances stagger 80ms, wait for visibility, and never replay on rerender or scroll.'
  )

  await click('#trigger')
  await waitFor('document.querySelector("dialog[open]")')
  assert.equal(await evaluate('document.activeElement.id'), 'test-value')
  assert.equal(
    await evaluate('document.querySelectorAll("[data-motion-exit]").length'),
    0,
    'StrictMode must not create an exit copy on mount.'
  )
  const origin = await evaluate(`(() => {
    const call = window.motionCalls.filter(call => call.element.matches('.experience-dialog')).at(-1);
    return { frames: call.frames, duration: call.options.duration };
  })()`)
  assert.equal(origin.duration, 420)
  assert.match(origin.frames[0].transform, /^translate\(.+scale\(/)
  await pause(480)
  await shot('1440-modal')
  await click('#submit')
  await waitFor('document.querySelector("[data-motion-exit]")')
  assert.equal(
    await evaluate('document.querySelectorAll("dialog[open]").length'),
    0,
    'Exit copies must never count as live dialogs.'
  )
  assert.equal(await evaluate('document.querySelector("[data-motion-exit]").inert'), true)
  assert.equal(await evaluate('document.querySelectorAll("[data-motion-exit] [id]").length'), 0)
  assert.equal(await evaluate('document.activeElement.id'), 'trigger')
  await waitFor('!document.querySelector("[data-motion-exit]")')
  console.log(
    'PASS: Trigger morph and form-submit exit preserve native focus, unmount immediately, and clean inert copies.'
  )

  await evaluate('document.activeElement.blur(); window.openFixture()')
  await waitFor('document.querySelector("dialog[open]")')
  assert.equal(
    await evaluate(
      'window.motionCalls.filter(call => call.element.matches(".experience-dialog")).at(-1).frames[0].transform'
    ),
    'scale(0.92)',
    'Programmatic dialogs without a current trigger use a centered fallback.'
  )
  await pause(400)
  await command('Input.dispatchKeyEvent', {
    type: 'keyDown',
    key: 'Escape',
    code: 'Escape',
    windowsVirtualKeyCode: 27
  })
  await command('Input.dispatchKeyEvent', {
    type: 'keyUp',
    key: 'Escape',
    code: 'Escape',
    windowsVirtualKeyCode: 27
  })
  await waitFor(
    '!document.querySelector("dialog[open]") && !document.querySelector("[data-motion-exit]")'
  )
  console.log('PASS: Center fallback and Escape dismissal work.')

  await click('#trigger')
  await waitFor('document.querySelector("dialog[open]")')
  const interruptedOpacity = await evaluate(`(() => {
    const dialog = document.querySelector('dialog[open]');
    const backdrop = dialog.getAnimations({ subtree: true }).find(animation => animation.animationName === 'motion-backdrop-in');
    backdrop.pause();
    backdrop.currentTime = 60;
    const opacity = Number(getComputedStyle(dialog, '::backdrop').opacity);
    window.closeFixture();
    return opacity;
  })()`)
  await waitFor('document.querySelector("[data-motion-exit]")')
  const exitOpacity = await evaluate(`window.motionCalls.filter(call => call.element.matches('.motion-exit-backdrop')).at(-1).frames[0].opacity`)
  assert.ok(interruptedOpacity > 0 && interruptedOpacity < 1)
  assert.ok(Math.abs(Number(exitOpacity) - interruptedOpacity) < .01,
    'Closing during the entrance must continue the current backdrop opacity without flashing darker.')
  await waitFor('!document.querySelector("[data-motion-exit]")')
  console.log('PASS: Interrupted dialog entrances fade out from their current backdrop opacity.')

  for (const width of [1024, 768, 390]) {
    await viewport(width)
    await click('#sheet-trigger')
    await waitFor('document.querySelector("dialog[open]")')
    const transform = await evaluate(
      'window.motionCalls.filter(call => call.element.matches(".experience-dialog")).at(-1).frames[0].transform'
    )
    assert.match(transform, width <= 768 ? /^translateY/ : /^translate\(/)
    await pause(400)
    await shot(`${width}-sheet`)
    assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true)
    await click('.dialog-close')
    await waitFor(
      '!document.querySelector("[data-motion-exit]") && !document.querySelector("dialog[open]")'
    )
  }
  for (const width of [1024, 1023, 820, 768, 390]) {
    await viewport(width)
    await command('Page.navigate', {
      url: `http://127.0.0.1:${server.httpServer.address().port}/__motion`
    })
    await waitFor('document.querySelectorAll(".pulse-card[data-motion-revealed]").length === 4')
    const frames = await evaluate(
      'window.motionCalls.find(call => call.element.matches(".pulse-card")).frames'
    )
    if (width === 1024) {
      assert.equal(frames[0].translate, '0 22px', 'Desktop keeps its existing entrance.')
    } else {
      assert.equal(frames[0].scale, '1.04', `${width}px cards should start enlarged.`)
      assert.equal(frames[1].scale, '1')
      assert.ok(frames.every(frame => !('translate' in frame)), 'Zoom must not slide cards.')
    }
    await pause(800)
    await evaluate(
      'document.querySelector("#scroll-area").scrollTop = 1400'
    )
    await waitFor('document.querySelector("#late-card").dataset.motionRevealed === "true"')
    const lateFrames = await evaluate(
      'window.motionCalls.find(call => call.element.id === "late-card").frames'
    )
    assert.deepEqual(lateFrames, frames, 'Cards revealed by scrolling use the same entrance.')
    await pause(900)
    assert.equal(await callCount(), 5)
    assert.equal(await evaluate('document.querySelectorAll(".motion-scrolling").length'), 0)
    assert.equal(
      await evaluate('getComputedStyle(document.querySelector("#late-card")).filter'),
      'none',
      'Scrolling must not blur text.'
    )
    await evaluate('document.querySelector("#scroll-area").scrollTop = 0; window.rerenderFixture()')
    await pause(100)
    assert.equal(await callCount(), 5, 'Scrolling back and rerendering must not replay entrances.')
  }
  await shot('390-zoom-settled')
  console.log(
    'PASS: Phone/tablet cards zoom from 1.04 to 1 once when appearing, without slide or scroll blur; desktop is unchanged.'
  )

  await command('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'reduce' }]
  })
  await pause(80)
  const beforeReduced = await evaluate('window.motionCalls.length')
  await click('#trigger')
  await waitFor('document.querySelector("dialog[open]")')
  assert.equal(await evaluate('window.motionCalls.length'), beforeReduced)
  assert.equal(
    await evaluate(
      'getComputedStyle(document.querySelector("dialog"), "::backdrop").animationName'
    ),
    'none'
  )
  await click('.dialog-close')
  await pause(40)
  assert.equal(await evaluate('document.querySelectorAll("[data-motion-exit]").length'), 0)
  await evaluate('document.querySelector("#scroll-area").scrollTop = 0')
  await pause(100)
  assert.equal(
    await evaluate('document.querySelectorAll(".motion-scrolling, .motion-pending").length'),
    0
  )
  assert.deepEqual(errors, [])
  console.log(
    'PASS: Reduced motion disables morph, backdrop animation, card zoom and hidden pending cards; no browser errors.'
  )
} finally {
  if (socket?.readyState === WebSocket.OPEN && send) {
    await send('Browser.close').catch(() => {})
    socket.close()
  } else browser.kill()
  await server.close()
}

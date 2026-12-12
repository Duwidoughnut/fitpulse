import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'

const browserPath =
  process.env.CHROME_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
assert.ok(fs.existsSync(browserPath), 'Set CHROME_PATH to an installed Chromium browser.')
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fitpulse-ui-feedback-'))
const server = await createServer({
  configFile: false,
  envDir: false,
  cacheDir: 'node_modules/.vite-ui-feedback-tests',
  esbuild: { jsx: 'automatic' },
  optimizeDeps: {
    entries: ['scripts/ui-feedback-fixture.jsx'],
    include: ['react', 'react-dom/client', 'react/jsx-runtime']
  },
  server: { host: '127.0.0.1', port: 0, hmr: false },
  plugins: [
    {
      name: 'ui-feedback-fixture',
      configureServer(vite) {
        vite.middlewares.use((req, res, next) => {
          if (new URL(req.url, 'http://fixture.test').pathname !== '/__ui') return next()
          res.setHeader('Content-Type', 'text/html')
          res.end(
            '<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div id="root"></div><script type="module" src="/scripts/ui-feedback-fixture.jsx"></script></body></html>'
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
          `(async () => { for (let i = 0; i < 400; i++) { if (${expression}) return true; await new Promise(r => setTimeout(r, 50)); } return false; })()`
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
  const key = async (name, code = name) => {
    await command('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key: name,
      code,
      text: name === 'Enter' ? '\r' : name === ' ' ? ' ' : undefined,
      windowsVirtualKeyCode: name === 'Enter' ? 13 : name === ' ' ? 32 : undefined
    })
    await command('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: name,
      code,
      windowsVirtualKeyCode: name === 'Enter' ? 13 : name === ' ' ? 32 : undefined
    })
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
  await viewport(390)
  await command('Page.navigate', {
    url: `http://127.0.0.1:${server.httpServer.address().port}/__ui`
  })
  await waitFor('document.querySelector("#save")')

  const widthBefore = await evaluate(
    'document.querySelector("#save").getBoundingClientRect().width'
  )
  await click('#save')
  await click('#save')
  await waitFor(
    'document.querySelector("#save").disabled && document.querySelector(".is-loading .spinner")'
  )
  assert.equal(await evaluate('document.querySelector("#calls").textContent'), '1')
  assert.equal(
    await evaluate('document.querySelector("#save").getBoundingClientRect().width'),
    widthBefore
  )
  await evaluate(
    'window.originalToast = document.querySelector(".fitpulse-action-toast"); window.finishSave()'
  )
  await waitFor(
    'document.querySelector(".is-success") && !document.querySelector("#save").disabled'
  )
  assert.ok(await evaluate('window.originalToast === document.querySelector(".is-success")'))
  assert.equal(await evaluate('document.querySelectorAll(".fitpulse-action-toast").length'), 1)
  await click('.fitpulse-action-toast button')
  await click('#save')
  await evaluate('window.failSave()')
  await waitFor('document.querySelector(".is-error") && !document.querySelector("#save").disabled')
  console.log(
    'PASS: Buttons prevent repeated clicks, preserve width, and update the same toast on success or failure.'
  )

  for (const width of [320, 390, 767]) {
    await viewport(width)
    await click('[aria-haspopup="menu"]')
    await waitFor('document.querySelector("[role=menu]")')
    const menu = await evaluate(
      '(() => { const r = document.querySelector("[role=menu]").getBoundingClientRect(); return { left:r.left, right:r.right, top:r.top, bottom:r.bottom, heights:Array.from(document.querySelectorAll("[role=menuitem]")).map(e=>e.getBoundingClientRect().height) }; })()'
    )
    assert.ok(menu.left >= 0 && menu.right <= width && menu.top >= 0 && menu.bottom <= 844)
    assert.ok(menu.heights.every((height) => height >= 44))
    assert.deepEqual(
      await evaluate('Array.from(document.querySelectorAll("[role=menuitem]")).map(button => button.textContent.trim())'),
      ['Profile settings', 'Settings', 'Notifications', 'Log out']
    )
    assert.equal(await evaluate('document.activeElement.textContent.trim()'), 'Profile settings')
    await key('ArrowDown')
    assert.equal(await evaluate('document.activeElement.textContent.trim()'), 'Settings')
    await key('Escape')
    await waitFor('!document.querySelector("[role=menu]")')
    assert.equal(await evaluate('document.activeElement.getAttribute("aria-haspopup")'), 'menu')
  }
  await click('[aria-haspopup="menu"]')
  assert.ok(
    await evaluate(
      'Array.from(document.querySelectorAll("[role=menuitem]")).every(button => { const r=button.getBoundingClientRect(); return [r.left+12,r.left+48,r.x+r.width/2,r.right-12].every(x => button.contains(document.elementFromPoint(x,r.y+r.height/2))); })'
    ),
    'Other controls must not cover More menu options.'
  )
  await evaluate(
    'document.querySelector("#outside").dispatchEvent(new PointerEvent("pointerdown", { bubbles:true, pointerType:"touch" }))'
  )
  await waitFor('!document.querySelector("[role=menu]")')
  await click('[aria-haspopup="menu"]')
  await click('[role=menuitem]')
  await waitFor('!document.querySelector("[role=menu]")')
  assert.equal(
    await evaluate('document.querySelector("#selection").textContent'),
    'Profile settings'
  )
  await click('[aria-haspopup="menu"]')
  await click('[role=menuitem].is-danger')
  assert.equal(await evaluate('document.querySelector("#selection").textContent'), 'Log out')
  console.log(
    'PASS: More fits at 320/390/767px, supports keyboard focus, selection, outside tap, Escape, and logout.'
  )

  await evaluate(
    'window.pickerCalls = 0; window.keyEvents = []; for (const type of ["keydown", "keyup", "click"]) document.addEventListener(type, e => window.keyEvents.push([type, e.key, e.target.className])); document.querySelector("input[type=date]").showPicker = () => { window.pickerCalls++ }; document.querySelector(".date-picker-trigger").focus()'
  )
  await key('Enter')
  await evaluate('document.querySelector(".date-picker-trigger").focus()')
  await key(' ', 'Space')
  assert.equal(
    await evaluate('window.pickerCalls'),
    2,
    JSON.stringify(await evaluate('window.keyEvents'))
  )
  assert.equal(await evaluate('document.querySelector("input[type=date]").value'), '2026-12-10')
  await evaluate('document.querySelector(".date-picker-trigger").focus()')
  assert.equal(
    await evaluate('getComputedStyle(document.querySelector("[role=tooltip]")).display'),
    'block'
  )
  console.log(
    'PASS: Enter and Space invoke the picker immediately; its date and focus tooltip remain visible.'
  )

  await viewport(390)
  await evaluate('document.querySelector("#save").scrollIntoView({block:"center"})')
  const point = await evaluate(
    '(() => { const r=document.querySelector("#save").getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}; })()'
  )
  await command('Emulation.setTouchEmulationEnabled', { enabled: true })
  await command('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] })
  await evaluate('new Promise(r => setTimeout(r, 180))')
  assert.match(
    await evaluate('getComputedStyle(document.querySelector("#save")).transform'),
    /matrix\(0\.96/,
    JSON.stringify(
      await evaluate(
        `({ point:${JSON.stringify(point)}, active:document.querySelector('#save').matches(':active'), target:document.elementFromPoint(${point.x},${point.y})?.outerHTML })`
      )
    )
  )
  await command('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await waitFor('document.querySelector("#save").disabled')
  assert.equal(
    await evaluate('getComputedStyle(document.querySelector("#save")).transform'),
    'none'
  )
  await evaluate('window.finishSave()')
  await waitFor('!document.querySelector("#save").disabled')
  await command('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'reduce' }]
  })
  await command('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] })
  assert.equal(
    await evaluate('getComputedStyle(document.querySelector("#save")).transform'),
    'none'
  )
  await command('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
  await command('Emulation.setEmulatedMedia', { features: [] })
  console.log(
    'PASS: Touch press scales to 0.96; disabled/loading and reduced-motion controls remain still.'
  )

  await click('#open-dialog')
  await click('#dialog-save')
  await waitFor('document.querySelector("dialog[open] .fitpulse-toasts .is-loading")')
  await evaluate('window.finishSave()')
  await waitFor('document.querySelector("dialog[open] .is-success")')
  await click('#close-dialog')
  await waitFor('document.body.querySelector(":scope > .fitpulse-toasts .is-success")')
  assert.deepEqual(errors, [])
  console.log(
    'PASS: Toasts remain visible in native dialogs and survive closing the dialog. No runtime exceptions.'
  )

  await click('[aria-haspopup="menu"]')
  const shot = await command('Page.captureScreenshot', { format: 'png' })
  const screenshot = path.join(profile, 'mobile-more.png')
  fs.writeFileSync(screenshot, Buffer.from(shot.data, 'base64'))
  console.log(`Screenshot: ${screenshot}`)

  await viewport(1440)
  await command('Page.navigate', {
    url: `http://127.0.0.1:${server.httpServer.address().port}/__ui?view=login`
  })
  await waitFor('document.querySelector(".login-submit")')
  const desktopLabel = await evaluate(
    '({ size:getComputedStyle(document.querySelector(".input-label")).fontSize, weight:getComputedStyle(document.querySelector(".input-label")).fontWeight })'
  )
  await viewport(767)
  assert.deepEqual(
    await evaluate(
      '({ size:getComputedStyle(document.querySelector(".input-label")).fontSize, weight:getComputedStyle(document.querySelector(".input-label")).fontWeight })'
    ),
    { size: '12px', weight: '400' }
  )
  await viewport(768)
  assert.deepEqual(
    await evaluate(
      '({ size:getComputedStyle(document.querySelector(".input-label")).fontSize, weight:getComputedStyle(document.querySelector(".input-label")).fontWeight })'
    ),
    desktopLabel
  )
  await evaluate(
    `window.loginRequests=0; window.fetch=() => { window.loginRequests++; return new Promise(resolve => { window.finishLoginRequest = payload => resolve(new Response(JSON.stringify(payload), { status:200, headers:{'Content-Type':'application/json'} })); }); }; document.querySelector('input[name=email]').value='member@fixture.test'; document.querySelector('input[name=password]').value='fixture-password';`
  )
  const loginWidth = await evaluate(
    'document.querySelector(".login-submit").getBoundingClientRect().width'
  )
  await evaluate(
    'const form=document.querySelector("#login form"); form.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true})); form.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true}));'
  )
  await waitFor(
    'document.querySelector(".login-submit").disabled && document.querySelector(".login-submit .spinner")'
  )
  assert.equal(await evaluate('document.querySelectorAll(".fitpulse-action-toast").length'), 0)
  assert.equal(await evaluate('window.loginRequests'), 1)
  assert.equal(
    await evaluate('document.querySelector(".login-submit").getBoundingClientRect().width'),
    loginWidth
  )
  await evaluate('window.finishLoginRequest({})')
  await waitFor(
    'document.querySelector("#login [role=alert]") && !document.querySelector(".login-submit").disabled'
  )
  assert.equal(await evaluate('document.querySelectorAll(".fitpulse-action-toast").length'), 0)
  await click('.forgot-link')
  await evaluate('document.querySelector("#login dialog form").dispatchEvent(new Event("submit",{bubbles:true,cancelable:true}))')
  await waitFor('document.querySelector("#login dialog .spinner")')
  assert.equal(await evaluate('document.querySelectorAll(".fitpulse-action-toast").length'), 0)
  await evaluate('window.finishLoginRequest({})')
  await waitFor('document.querySelector("#login dialog [role=status]")')
  assert.match(await evaluate('document.querySelector("#login dialog [role=status]").textContent'), /a reset link was sent/)
  assert.equal(await evaluate('document.querySelectorAll(".fitpulse-action-toast").length'), 0)
  for (const width of [1440, 390]) {
    await viewport(width)
    const resetShot = await command('Page.captureScreenshot', { format: 'png' })
    const resetScreenshot = path.join(profile, `login-reset-${width}.png`)
    fs.writeFileSync(resetScreenshot, Buffer.from(resetShot.data, 'base64'))
    console.log(`Screenshot: ${resetScreenshot}`)
  }
  assert.deepEqual(errors, [])
  console.log(
    'PASS: Login and reset requests use inline feedback without toasts, prevent duplicate submits, and preserve responsive styles.'
  )

  await command('Page.navigate', {
    url: `http://127.0.0.1:${server.httpServer.address().port}/__ui?view=pulsy`
  })
  await waitFor('document.querySelector("#open-pulsy")')
  const togglePulsy = () => click('.pulsy-preference input[type=checkbox]')
  const assertChannel = async (pulsyEnabled, message) => {
    const selector = pulsyEnabled ? '.pulsy-toast' : '.fitpulse-action-toast'
    await waitFor(`Array.from(document.querySelectorAll('${selector}')).some(e => e.textContent.includes(${JSON.stringify(message)}))`)
    assert.equal(await evaluate(`document.querySelectorAll('${pulsyEnabled ? '.fitpulse-action-toast' : '.pulsy-toast, .pulsy-greeting'}').length`), 0)
  }
  assert.equal(await evaluate('document.querySelector(".pulsy-preference input").checked'), true)
  await click('#notify-action')
  await click('#notify-pulsy')
  await assertChannel(true, 'Live fixture notification.')
  assert.equal(await evaluate('document.querySelectorAll(".pulsy-toast").length'), 1)
  assert.equal(await evaluate('document.querySelector(".fitpulse-toasts")?.textContent.trim()'), '')
  await togglePulsy()
  await click('#notify-action')
  await assertChannel(false, 'Condition updated.')
  await click('#notify-pulsy')
  await assertChannel(false, 'Live fixture notification.')
  await reload()
  await waitFor('document.querySelector("#open-pulsy")')
  assert.equal(await evaluate('document.querySelector(".pulsy-preference input").checked'), false)
  await click('#notify-pending')
  await assertChannel(false, 'Saving fixture…')
  await togglePulsy()
  await waitFor('document.querySelector(".pulsy-launcher")')
  assert.equal(await evaluate('document.querySelector(".fitpulse-toasts")?.textContent.trim()'), '')
  await evaluate('window.finishNotification()')
  await togglePulsy()
  await waitFor('!document.querySelector(".pulsy-launcher")')
  assert.equal(await evaluate('document.querySelector(".fitpulse-toasts")?.textContent.trim()'), '')
  await togglePulsy()
  await reload()
  await waitFor('document.querySelector("#open-pulsy")')
  assert.equal(await evaluate('document.querySelector(".pulsy-preference input").checked'), true)
  await click('#open-pulsy-dialog')
  await click('#dialog-notify')
  assert.equal(await evaluate('document.querySelector("dialog[open] .fitpulse-toasts")?.textContent.trim()'), '')
  await click('#close-pulsy-dialog')
  console.log('PASS: The Pulsy setting switches actions and live events to exactly one channel immediately and survives reloads.')
  await evaluate(`window.fetch = async () => new Response('{}', { status: 200 })`)
  await click('#open-pulsy')
  await waitFor('document.querySelector(".pulsy-message[data-read=false]")')
  assert.equal(await evaluate('document.querySelector(".pulsy-toast")'), null)
  await evaluate(`Array.from(document.querySelectorAll('.pulsy-footer button')).find(b => b.textContent === 'Mark all as read').click()`)
  await waitFor('document.querySelector(".pulsy-message[data-read=true]") || document.querySelector(".pulsy-bubble [role=alert]")')
  assert.equal(await evaluate('document.querySelector(".pulsy-bubble [role=alert]")?.textContent || ""'), '')
  assert.ok(await evaluate('Boolean(document.querySelector(".pulsy-message[data-read=true]"))'))
  await waitFor('document.querySelector(".fitpulse-action-toast.is-success")')

  await evaluate(`window.fetch = async () => new Response(JSON.stringify({ message: 'Notification update failed.' }), { status: 500 })`)
  await evaluate(`Array.from(document.querySelectorAll('.pulsy-footer button')).find(b => b.textContent === 'Clear all').click()`)
  await waitFor('document.querySelector(".pulsy-bubble [role=alert]")')
  assert.equal(await evaluate('document.querySelector(".pulsy-bubble [role=alert]").textContent'), 'Notification update failed.')
  assert.ok(await evaluate('Boolean(document.querySelector(".pulsy-message"))'), 'Failed updates must preserve notifications.')
  await waitFor('document.querySelector(".fitpulse-action-toast.is-error")')
  assert.deepEqual(errors, [])
  console.log('PASS: Pulsy saves notification state without a floating message and preserves alerts when saving fails.')

  await viewport(1440)
  await command('Page.navigate', {
    url: `http://127.0.0.1:${server.httpServer.address().port}/__ui?view=admin-notifications`
  })
  await waitFor('document.querySelector("#fitpulse-sidebar")')
  await evaluate(`Array.from(document.querySelectorAll('#fitpulse-sidebar button')).find(b => b.textContent.trim() === 'Equipment').click()`)
  await waitFor(`document.querySelector('select[aria-label="Condition for Fixture treadmill"]:not(:disabled)')`)
  await evaluate(`{ const select = document.querySelector('select[aria-label="Condition for Fixture treadmill"]'); select.value = 'Needs Maintenance'; select.dispatchEvent(new Event('change', { bubbles: true })); }`)
  await assertChannel(false, 'Condition updated.')
  assert.equal(await evaluate('document.querySelectorAll(".dashboard-feedback[role=status], .member-feedback[role=status], .report-notice").length'), 0)
  await evaluate(`Array.from(document.querySelectorAll('#fitpulse-sidebar button')).find(b => b.textContent.trim() === 'Settings').click()`)
  await waitFor('document.querySelector(".pulsy-preference input")')
  await togglePulsy()
  await evaluate(`Array.from(document.querySelectorAll('#fitpulse-sidebar button')).find(b => b.textContent.trim() === 'Equipment').click()`)
  await waitFor(`document.querySelector('select[aria-label="Condition for Fixture treadmill"]:not(:disabled)')`)
  await evaluate(`{ const select = document.querySelector('select[aria-label="Condition for Fixture treadmill"]'); select.value = 'Out of Service'; select.dispatchEvent(new Event('change', { bubbles: true })); }`)
  await assertChannel(true, 'Equipment out of service')
  await waitFor(`document.querySelector('select[aria-label="Condition for Fixture treadmill"]:not(:disabled)')?.value === 'Out of Service'`)
  assert.equal(await evaluate('document.querySelectorAll(".pulsy-toast").length'), 1)
  assert.equal(await evaluate('document.querySelector(".fitpulse-toasts")?.textContent.trim()'), '')
  assert.equal(await evaluate('document.querySelectorAll(".dashboard-feedback[role=status], .member-feedback[role=status], .report-notice").length'), 0)
  assert.deepEqual(errors, [])
  console.log('PASS: Updating real equipment condition uses the selected notification channel and never creates the page banner.')

  await evaluate(`window.fixturePublish({ id: 'pulsy-payment', type: 'success', title: 'Payment recorded', message: 'Fixture Member paid PHP 500.00 by GCash.' })`)
  await click('.pulsy-launcher')
  await waitFor(`Array.from(document.querySelectorAll('.pulsy-message')).some(item => item.textContent.includes('Fixture Member paid'))`)
  assert.ok(await evaluate(`document.querySelector('.pulsy-bubble').textContent.includes('GCash')`))
  console.log('PASS: Admin payment notifications appear in the saved inbox.')

  await click('.pulsy-close')
  await evaluate(`window.fixturePublish({ id: 'queue-profile', type: 'info', title: 'Profile updated', message: 'Queue profile first.' }); window.fixturePublish({ id: 'queue-member', type: 'success', title: 'New member created', message: 'Queue member second.' }); window.queueStarted = performance.now()`)
  await waitFor(`document.querySelector('.pulsy-toast')?.textContent.includes('Queue profile first')`)
  await waitFor(`document.querySelector('.pulsy-toast')?.textContent.includes('Queue member second')`)
  assert.ok(await evaluate('performance.now() - window.queueStarted >= 1800'), 'Each queued popup must have its own two-second slot.')
  await waitFor(`!document.querySelector('.pulsy-toast')`)
  console.log('PASS: Consecutive events each receive a two-second popup instead of overwriting one another.')

  const badgeBeforeDeletion = await evaluate('document.querySelector(".pulsy-launcher .pulsy-badge")?.textContent')
  await evaluate(`window.fixturePublish({ id: 'hidden-record-deletion', type: 'info', eventType: 'deletion', title: 'Records deleted', message: '1 notification record was deleted.' }); window.fixturePublish({ id: 'hidden-legacy-deletion', type: 'info', title: 'Records deleted', message: 'Test equipment deleted.' })`)
  await evaluate('new Promise(resolve => setTimeout(resolve, 100))')
  assert.equal(await evaluate('document.querySelectorAll(".pulsy-toast, .fitpulse-action-toast").length'), 0)
  assert.equal(await evaluate('document.querySelector(".pulsy-launcher .pulsy-badge")?.textContent'), badgeBeforeDeletion)

  const eventFixtures = [
    ['expired', 'Membership expired', 'Test Member membership has expired.', 'warning'],
    ['equipment', 'Equipment updated', 'Test equipment: Needs Maintenance.', 'warning'],
    ['member', 'New member created', 'Test Member joined FitPulse.', 'success'],
    ['qr', 'QR check-in recorded', 'Test Member checked in using QR.', 'success'],
    ['profile', 'Profile updated', 'Test Admin updated their profile.', 'info'],
    ['payment', 'Payment recorded', 'Test Member paid PHP 500.00 by Cash.', 'success']
  ]
  await click('.pulsy-launcher')
  await evaluate(`{ const events = ${JSON.stringify(eventFixtures)}; events.forEach(([id, title, message, type], index) => window.fixturePublish({ id: 'category-' + id, title, message, type, receivedAt: new Date(Date.now() + index * 1000).toISOString() })); }`)
  await evaluate(`Array.from(document.querySelectorAll('.pulsy-list-actions button')).find(button => button.textContent === 'Load earlier').click()`)
  for (const [, title, message] of eventFixtures) {
    await waitFor(`Array.from(document.querySelectorAll('.pulsy-message')).some(item => item.textContent.includes(${JSON.stringify(message)}))`)
    const activeExpressions = await evaluate(`Array.from(Array.from(document.querySelectorAll('.pulsy-message')).find(item => item.textContent.includes(${JSON.stringify(message)})).querySelectorAll('.pulsy-expression')).map(eyes => eyes.getAttribute('data-active') === 'true')`)
    assert.deepEqual(activeExpressions, title === 'New member created' ? [true, false, false]
      : title === 'Membership expired' ? [false, true, false] : [false, false, true], `Wrong Pulsy expression for ${title}`)
  }
  assert.ok(await evaluate(`document.querySelector('.pulsy-message').textContent.includes('by Cash')`), 'Newest event must precede older expiry alerts.')
  assert.equal(await evaluate('document.querySelector(".pulsy-bubble").textContent.includes("Records deleted")'), false)
  assert.equal(await evaluate(`document.querySelector('.pulsy-launcher .pulsy-badge').textContent`), '9+')
  assert.equal(await evaluate(`document.querySelectorAll('.pulsy-message time').length >= 7`), true)
  console.log('PASS: Admin record-deletion notices stay hidden; other categories retain ordering, timestamps, unread highlighting, and the 9+ badge.')

  // The real component remeasures its portal before painting each drag position.
  const launcher = await evaluate(`{ const r = document.querySelector('.pulsy-launcher').getBoundingClientRect(); ({ x: r.left + r.width / 2, y: r.top + r.height / 2 }) }`)
  const beforeDrag = await evaluate(`document.querySelector('.pulsy-bubble').getBoundingClientRect().left`)
  await command('Input.dispatchMouseEvent', { type: 'mousePressed', x: launcher.x, y: launcher.y, button: 'left', clickCount: 1 })
  await command('Input.dispatchMouseEvent', { type: 'mouseMoved', x: launcher.x + 150, y: launcher.y - 40, button: 'left', buttons: 1 })
  await command('Input.dispatchMouseEvent', { type: 'mouseReleased', x: launcher.x + 150, y: launcher.y - 40, button: 'left', clickCount: 1 })
  await waitFor(`!document.querySelector('.pulsy').classList.contains('is-dragging')`)
  assert.ok(Math.abs((await evaluate(`document.querySelector('.pulsy-bubble').getBoundingClientRect().left`)) - beforeDrag) > 30)
  console.log('PASS: The open notification panel stays attached while Pulsy is dragged.')

  await evaluate(`Array.from(document.querySelectorAll('.pulsy-footer button')).find(button => button.textContent === 'Mark all as read').click()`)
  await waitFor(`document.querySelectorAll('.pulsy-message[data-read=false]').length === 0`)
  await reload()
  await waitFor(`document.querySelector('.pulsy-launcher')`)
  await click('.pulsy-launcher')
  await waitFor(`document.querySelector('.pulsy-message[data-read=true]')`)
  assert.equal(await evaluate('document.querySelector(".pulsy-bubble").textContent.includes("Records deleted")'), false)
  assert.equal(await evaluate(`document.querySelectorAll('.pulsy-message[data-read=false]').length`), 0)
  await click('.pulsy-message .pulsy-delete-btn')
  await waitFor(`document.querySelector('.pulsy-undo')`)
  await evaluate(`Array.from(document.querySelectorAll('.pulsy-footer button')).find(button => button.textContent === 'Clear all').click()`)
  await waitFor(`document.querySelectorAll('.pulsy-message').length === 0`)
  const lastClear = await evaluate(`window.fixtureRequests.filter(request => request.body?.action === 'dismiss').at(-1).body`)
  assert.equal(lastClear.ids, undefined, 'Clear all must include events outside the visible page.')
  await reload()
  await waitFor(`document.querySelector('.pulsy-launcher')`)
  await click('.pulsy-launcher')
  await waitFor(`document.querySelector('.pulsy-bubble')`)
  assert.equal(await evaluate(`document.querySelectorAll('.pulsy-message').length`), 0)
  console.log('PASS: Read, delete, and complete-inbox clearing survive page reloads through the inbox API contract.')

  await command('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/__ui?view=pulsy-inbox&role=member` })
  await waitFor(`document.querySelector('#open-pulsy') && window.fixturePublish`)
  await evaluate(`window.fixturePublish({ id: 'admin-private', type: 'info', title: 'Profile updated', message: 'Private admin update.', role: 'admin' }); window.fixturePublish({ id: 'member-own', type: 'info', title: 'QR check-in recorded', message: 'Your check-in was recorded.', role: 'member' })`)
  await click('.pulsy-launcher')
  await waitFor(`document.querySelector('.pulsy-message')?.textContent.includes('Your check-in')`)
  assert.equal(await evaluate(`document.querySelector('.pulsy-bubble').textContent.includes('Private admin update')`), false)
  assert.deepEqual(errors, [])
  console.log('PASS: Member Pulsy rejects admin-only events and displays member events without runtime exceptions.')
} finally {
  if (socket?.readyState === WebSocket.OPEN && send) {
    await send('Browser.close').catch(() => {})
    socket.close()
  } else browser.kill()
  await server.close()
}

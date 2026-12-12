import assert from 'node:assert/strict'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const vite = await createServer({
  configFile: false,
  envDir: false,
  optimizeDeps: { noDiscovery: true, include: [] },
  esbuild: { jsx: 'automatic' },
  server: { middlewareMode: true, hmr: false, watch: null },
  logLevel: 'error'
})

try {
  const { default: LoadingButton } = await vite.ssrLoadModule('/src/components/LoadingButton.jsx')
  const renderButton = (loading, disabled = false) =>
    renderToStaticMarkup(React.createElement(LoadingButton, { loading, disabled }, 'Save changes'))
  const idle = renderButton(false)
  const busy = renderButton(true)
  assert.match(idle, /loading-button-label">Save changes/)
  assert.doesNotMatch(idle, /disabled|class="spinner"/)
  assert.match(busy, /disabled=""/)
  assert.match(busy, /aria-busy="true"/)
  assert.match(busy, /loading-button-label">Save changes/)
  assert.match(busy, /class="spinner"/)
  assert.match(renderButton(false, true), /disabled=""/)
  console.log(
    'PASS: Loading buttons retain their label and disable only while busy or explicitly disabled.'
  )

  const { toast, getToasts } = await vite.ssrLoadModule('/src/utils/toast.js')
  const first = toast.loading('Saving…')
  const second = toast.loading('Sending…')
  assert.equal(getToasts().length, 2)
  toast.success('Saved.', first)
  assert.deepEqual(
    getToasts().find((item) => item.id === first),
    { id: first, variant: 'success', message: 'Saved.' }
  )
  toast.error('Delivery failed.', second)
  assert.equal(getToasts().length, 2, 'Results must update existing toasts, not append duplicates.')
  toast.dismiss(first)
  assert.equal(getToasts()[0].id, second, 'Dismissing one action must preserve the other.')
  toast.dismiss(second)
  assert.equal(getToasts().length, 0)
  console.log('PASS: Concurrent loading toasts update independently and dismiss cleanly.')

  let finish
  const operation = toast.promise(
    new Promise((resolve) => {
      finish = resolve
    }),
    {
      loading: 'Saving…',
      success: (result) => `Saved ${result}.`
    }
  )
  const pendingId = getToasts()[0].id
  assert.equal(getToasts()[0].variant, 'loading')
  finish('member')
  assert.equal(await operation, 'member')
  assert.deepEqual(getToasts(), [{ id: pendingId, variant: 'success', message: 'Saved member.' }])
  toast.dismiss(pendingId)
  const failed = toast.promise(Promise.reject(new Error('Connection lost.')), {
    loading: 'Saving…',
    success: 'Saved.'
  })
  const errorId = getToasts()[0].id
  await assert.rejects(failed, /Connection lost/)
  assert.deepEqual(getToasts(), [{ id: errorId, variant: 'error', message: 'Connection lost.' }])
  toast.dismiss(errorId)
  console.log(
    'PASS: Promise toasts preserve results, rethrow errors, and update their original ID.'
  )

  const { DatePickerField } = await vite.ssrLoadModule(
    '/src/components/admin/AdminOperationsDialogs.jsx'
  )
  const picker = renderToStaticMarkup(
    React.createElement(DatePickerField, {
      label: 'Purchase date',
      name: 'purchaseDate',
      defaultValue: '2026-12-10'
    })
  )
  assert.match(picker, /type="date" name="purchaseDate" value="2026-12-10"/)
  assert.match(picker, /<button[^>]+type="button"[^>]+aria-label="Select date: Purchase date"/)
  assert.match(picker, /role="tooltip"[^>]*>Select date/)
  console.log(
    'PASS: The selected date is visible in a native field with a named calendar button and tooltip.'
  )
} finally {
  await vite.close()
}

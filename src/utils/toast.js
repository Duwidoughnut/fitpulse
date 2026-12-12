let toasts = []
let nextId = 0
const listeners = new Set()
const timers = new Map()
let suppressed = false

export const getToasts = () => toasts
export function suppressToasts() {
  suppressed = true
  for (const timer of timers.values()) clearTimeout(timer)
  timers.clear()
  toasts = []
  listeners.forEach((listener) => listener())
  return () => { suppressed = false }
}
export function subscribeToasts(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function dismiss(id) {
  clearTimeout(timers.get(id))
  timers.delete(id)
  toasts = toasts.filter((item) => item.id !== id)
  listeners.forEach((listener) => listener())
}

function show(variant, message, id = ++nextId) {
  if (suppressed) return id
  clearTimeout(timers.get(id))
  timers.delete(id)
  const item = { id, variant, message }
  toasts = toasts.some((item) => item.id === id)
    ? toasts.map((previous) => (previous.id === id ? item : previous))
    : [...toasts, item]
  listeners.forEach((listener) => listener())
  // Pending actions remain visible until their own result replaces them.
  if (variant !== 'loading')
    timers.set(
      id,
      setTimeout(() => dismiss(id), 5000)
    )
  return id
}

export const toast = {
  show,
  loading: (message) => show('loading', message),
  success: (message, id) => show('success', message, id),
  error: (message, id) => show('error', message, id),
  async promise(
    action,
    { loading, success, error = (cause) => cause.message || 'Please try again.' }
  ) {
    const id = show('loading', loading)
    try {
      const result = await action
      show('success', typeof success === 'function' ? success(result) : success, id)
      return result
    } catch (cause) {
      show('error', typeof error === 'function' ? error(cause) : error, id)
      throw cause
    }
  },
  dismiss
}

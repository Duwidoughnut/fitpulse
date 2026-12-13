import { useEffect, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { getToasts, subscribeToasts, toast } from '../utils/toast'
import Spinner from './Spinner'

export default function Toaster() {
  const toasts = useSyncExternalStore(subscribeToasts, getToasts, getToasts)
  const [container, setContainer] = useState(null)
  useEffect(() => {
    // Native dialogs are in the browser's top layer; z-index alone cannot reach them.
    const syncContainer = () =>
      setContainer(Array.from(document.querySelectorAll('dialog[open]')).at(-1) || document.body)
    syncContainer()
    const observer = new MutationObserver(syncContainer)
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['open']
    })
    return () => observer.disconnect()
  }, [])
  const content = (
    <div className="fitpulse-toasts" role="status" aria-live="polite" aria-atomic="false">
      {toasts.map(({ id, variant, message }) => (
        <div key={id} className={`clay fitpulse-action-toast is-${variant}`}>
          {variant === 'loading' && <Spinner />}
          <span>{message}</span>
          {variant !== 'loading' && (
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => toast.dismiss(id)}
            >
              ×
            </button>
          )}
        </div>
      ))}
    </div>
  )
  return typeof document === 'undefined'
    ? content
    : createPortal(content, container || document.body)
}

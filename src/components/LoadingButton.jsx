import { useRef, useState } from 'react'
import Spinner from './Spinner'

export default function LoadingButton({
  loading = false,
  disabled = false,
  children,
  className = '',
  onClick,
  ...props
}) {
  const [waiting, setWaiting] = useState(false)
  const clickLock = useRef(false)
  const busy = loading || waiting

  async function handleClick(event) {
    if (busy || disabled || clickLock.current) {
      event.preventDefault()
      return
    }
    if (!onClick) return
    clickLock.current = true
    try {
      const result = onClick(event)
      if (result?.then) {
        setWaiting(true)
        await result
      }
    } finally {
      clickLock.current = false
      setWaiting(false)
    }
  }

  return (
    <button
      {...props}
      className={`loading-button ${className}`.trim()}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      onClick={handleClick}
    >
      <span className="loading-button-label">{children}</span>
      {busy && (
        <span className="loading-button-indicator">
          <Spinner />
        </span>
      )}
    </button>
  )
}

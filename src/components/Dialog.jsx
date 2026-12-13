import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef } from 'react'
import { animateDialog, dialogTrigger } from '../utils/motion'

export const DashboardSheetContext = createContext(false)

function flagField(field) {
  if (!field) return
  field.setAttribute('aria-invalid', 'true')
  field.focus()
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    field.animate(
      [{ translate: '0' }, { translate: '-5px' }, { translate: '5px' }, { translate: '0' }],
      { duration: 220 }
    )
}

export default function Dialog({
  title,
  children,
  onClose,
  busy = false,
  className = '',
  alert = false,
  sheet = false,
  invalidField,
  dismissOnBackdrop = true,
  dismissOnEscape = true
}) {
  const mobileDashboard = useContext(DashboardSheetContext)
  const bottomSheet = mobileDashboard || sheet
  const titleId = useId()
  const dialogRef = useRef(null)
  const swipe = useRef(null)
  const canSwipe = bottomSheet && !busy && dismissOnBackdrop && dismissOnEscape
  useLayoutEffect(() => {
    const dialog = dialogRef.current
    const previousFocus = document.activeElement
    const trigger = dialogTrigger(previousFocus)
    dialog.showModal()
    const finishMotion = animateDialog(dialog, trigger, bottomSheet)
    window.dispatchEvent(new Event('fitpulse:dialog-change'))
    dialog.querySelector('[data-autofocus]:not(:disabled)')?.focus()
    return () => {
      finishMotion()
      dialog.close()
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus()
      window.dispatchEvent(new Event('fitpulse:dialog-change'))
    }
  }, [bottomSheet])
  useEffect(() => {
    if (!bottomSheet || busy || !invalidField) return
    const fields = Array.from(dialogRef.current.querySelectorAll('input[name], select[name]'))
    flagField(fields.find((field) => field.name === invalidField.name))
  }, [bottomSheet, busy, invalidField])

  function resetSwipe(event) {
    const start = swipe.current
    if (!start || start.pointerId !== event.pointerId) return null
    swipe.current = null
    start.panel.style.removeProperty('--sheet-drag')
    return start
  }

  return (
    <dialog
      className={`modal experience-modal${bottomSheet ? ' fitpulse-bottom-sheet' : ''}`}
      ref={dialogRef}
      role={alert ? 'alertdialog' : 'dialog'}
      aria-labelledby={titleId}
      aria-modal="true"
      aria-busy={busy}
      onCancel={(event) => {
        event.preventDefault()
        if (!busy && dismissOnEscape) onClose()
      }}
      onMouseDown={(event) => !busy && dismissOnBackdrop && event.target === event.currentTarget && onClose()}
      onInvalidCapture={bottomSheet ? (event) => {
        const field = event.target
        if (field.form?.querySelector('input:invalid, select:invalid, textarea:invalid') === field)
          flagField(field)
      } : undefined}
      onChangeCapture={bottomSheet ? (event) => event.target.removeAttribute('aria-invalid') : undefined}
    >
      <section className={`clay experience-dialog ${className}`}>
        {bottomSheet && (
          <div
            className="fitpulse-sheet-grip"
            aria-hidden="true"
            data-swipe={canSwipe || undefined}
            onPointerDown={(event) => {
              if (!canSwipe || event.pointerType !== 'touch' || !event.isPrimary) return
              swipe.current = {
                pointerId: event.pointerId,
                x: event.clientX,
                y: event.clientY,
                panel: event.currentTarget.parentElement
              }
              event.currentTarget.setPointerCapture(event.pointerId)
            }}
            onPointerMove={(event) => {
              const start = swipe.current
              if (!start || start.pointerId !== event.pointerId) return
              const down = event.clientY - start.y
              const sideways = Math.abs(event.clientX - start.x)
              if (sideways > 12 && sideways > down) {
                resetSwipe(event)
              } else if (canSwipe && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
                start.panel.style.setProperty('--sheet-drag', `${Math.max(0, down)}px`)
              }
            }}
            onPointerUp={(event) => {
              const start = resetSwipe(event)
              if (canSwipe && start && event.clientY - start.y >= 70 &&
                  event.clientY - start.y > Math.abs(event.clientX - start.x)) onClose()
            }}
            onPointerCancel={resetSwipe}
            onLostPointerCapture={resetSwipe}
          />
        )}
        <div className="mh">
          <h2 id={titleId}>{title}</h2>
          <button
            className="ib dialog-close"
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label={bottomSheet ? 'Close' : 'Close dialog'}
          >
            ×
          </button>
        </div>
        {children}
      </section>
    </dialog>
  )
}

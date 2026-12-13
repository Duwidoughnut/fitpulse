import { useEffect } from 'react'

// Pointer events keep touch feedback immediate on browsers that defer :active.
export default function ButtonPressFeedback() {
  useEffect(() => {
    let pressed
    function release() {
      pressed?.removeAttribute('data-pressed')
      pressed = null
    }
    function press(event) {
      release()
      if (event.button !== 0) return
      const button = event.target.closest?.('button, [role="button"]')
      if (!button || button.matches(':disabled, [aria-disabled="true"], [aria-busy="true"]')) return
      pressed = button
      button.setAttribute('data-pressed', 'true')
    }
    document.addEventListener('pointerdown', press)
    document.addEventListener('pointerup', release)
    document.addEventListener('pointercancel', release)
    window.addEventListener('blur', release)
    return () => {
      release()
      document.removeEventListener('pointerdown', press)
      document.removeEventListener('pointerup', release)
      document.removeEventListener('pointercancel', release)
      window.removeEventListener('blur', release)
    }
  }, [])
  return null
}

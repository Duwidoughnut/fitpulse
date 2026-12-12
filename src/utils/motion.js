const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'
const MOBILE_MOTION = '(max-width: 1023px), (hover: none) and (pointer: coarse)'
const CARDS = '.pulse-dashboard .pulse-card, .member-overview > .card, .fitpulse-stat'
const SURFACES = '.pulse-card, .card, .lform, .fitpulse-stat'
let lastTrigger

function motionSettings() {
  const styles = getComputedStyle(document.documentElement)
  return {
    duration: parseFloat(styles.getPropertyValue('--motion-modal-duration')) || 420,
    easing: styles.getPropertyValue('--motion-modal-ease').trim() || 'cubic-bezier(0.4, 0, 0.2, 1)'
  }
}

export function morphFrames(panel, trigger, radius, sheetBottom) {
  let transform = 'scale(0.92)'
  if (sheetBottom) {
    transform = `translateY(${sheetBottom - panel.top}px) scale(0.96, 0.8)`
  } else if (trigger?.width > 0 && trigger?.height > 0) {
    const x = trigger.left + trigger.width / 2 - panel.left - panel.width / 2
    const y = trigger.top + trigger.height / 2 - panel.top - panel.height / 2
    transform = `translate(${x}px, ${y}px) scale(${trigger.width / panel.width}, ${trigger.height / panel.height})`
  }
  return [
    { transform, opacity: 0, borderRadius: sheetBottom ? '32px 32px 0px 0px' : '32px' },
    { transform: 'translate(0px, 0px) scale(1, 1)', opacity: 1, borderRadius: radius }
  ]
}

// Capture before showModal() moves focus into the dialog, including keyboard clicks.
export function dialogTrigger(previousFocus) {
  if (lastTrigger?.element.isConnected && performance.now() - lastTrigger.time < 2000) {
    return lastTrigger.element
  }
  return previousFocus?.matches?.('button, a[href], [role="button"]') ? previousFocus : null
}

export function animateDialog(dialog, trigger, sheet) {
  const panel = dialog.querySelector('.experience-dialog')
  const reduced = window.matchMedia(REDUCED_MOTION)
  if (!panel?.animate || reduced.matches) return () => {}
  const frames = () =>
    morphFrames(
      panel.getBoundingClientRect(),
      trigger?.isConnected ? trigger.getBoundingClientRect() : null,
      getComputedStyle(panel).borderRadius,
      sheet && window.matchMedia('(max-width: 768px)').matches ? window.innerHeight : undefined
    )
  const opening = panel.animate(frames(), motionSettings())
  const stop = () => {
    if (reduced.matches) opening.cancel()
  }
  reduced.addEventListener('change', stop)

  return () => {
    reduced.removeEventListener('change', stop)
    const current = getComputedStyle(panel)
    const start = {
      transform: current.transform,
      opacity: current.opacity,
      borderRadius: current.borderRadius
    }
    opening.cancel()
    if (reduced.matches || !dialog.isConnected) return
    const end = frames()[0]
    const rect = panel.getBoundingClientRect()
    const backdrop = getComputedStyle(dialog, '::backdrop')
    const backdropOpacity = backdrop.opacity
    const ghost = dialog.cloneNode(true)
    const parent = dialog.parentElement
    ghost.dataset.motionExit = ''
    ghost.removeAttribute('open')
    ghost.setAttribute('aria-hidden', 'true')
    ghost.setAttribute('role', 'presentation')
    ghost.removeAttribute('aria-modal')
    ghost.removeAttribute('aria-labelledby')
    ghost.inert = true
    ghost.querySelector('.fitpulse-toasts')?.remove()
    for (const node of [ghost, ...ghost.querySelectorAll('[id], [autofocus]')]) {
      node.removeAttribute('id')
      node.removeAttribute('autofocus')
    }
    const copy = ghost.querySelector('.experience-dialog')
    Object.assign(copy.style, {
      position: 'fixed',
      left: `${rect.left}px`,
      top: `${rect.top}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
      margin: '0',
      translate: 'none',
      boxSizing: 'border-box'
    })
    copy.scrollTop = panel.scrollTop
    const shade = document.createElement('div')
    shade.className = 'motion-exit-backdrop'
    shade.style.background = backdrop.backgroundColor
    shade.style.backdropFilter = backdrop.backdropFilter
    ghost.prepend(shade)
    // React can unmount immediately; this inert snapshot never submits or delays an action.
    requestAnimationFrame(() => {
      if (dialog.open || !parent.isConnected || reduced.matches) return
      parent.append(ghost)
      // A manual popover keeps the exit above the page without trapping focus or clicks.
      if (ghost.showPopover) {
        ghost.setAttribute('popover', 'manual')
        ghost.showPopover()
      }
      const closing = copy.animate([start, end], { ...motionSettings(), fill: 'forwards' })
      const fading = shade.animate([{ opacity: backdropOpacity }, { opacity: 0 }], {
        ...motionSettings(),
        fill: 'forwards'
      })
      const remove = () => {
        ghost.remove()
        reduced.removeEventListener('change', remove)
      }
      reduced.addEventListener('change', remove)
      Promise.allSettled([closing.finished, fading.finished]).then(remove)
    })
  }
}

export function observeMotion() {
  const reduced = window.matchMedia(REDUCED_MOTION)
  const mobile = window.matchMedia(MOBILE_MOTION)
  const registered = new Set()
  const animations = new Set()

  function reveal(element) {
    if (!element.matches(CARDS) || element.dataset.motionRevealed) return
    element.dataset.motionRevealed = 'true'
    element.classList.remove('motion-pending')
    if (reduced.matches || !element.animate) return
    const styles = getComputedStyle(element)
    const animation = element.animate(
      mobile.matches
        ? [
            { opacity: 0, scale: styles.getPropertyValue('--motion-card-scale').trim() || '1.04' },
            { opacity: 1, scale: '1' }
          ]
        : [
            {
              opacity: 0,
              translate: `0 ${styles.getPropertyValue('--motion-card-distance').trim() || '22px'}`
            },
            { opacity: 1, translate: '0 0' }
          ],
      {
        duration: parseFloat(styles.getPropertyValue('--motion-card-duration')) || 460,
        delay:
          (parseFloat(styles.getPropertyValue('--motion-stagger')) || 80) *
          Number(element.style.getPropertyValue('--i')),
        easing: 'ease-out',
        fill: 'backwards'
      }
    )
    animations.add(animation)
    animation.finished.catch(() => {}).finally(() => animations.delete(animation))
  }
  const observer = window.IntersectionObserver
    ? new IntersectionObserver(
        (entries) => {
          for (const { target, isIntersecting } of entries) {
            if (isIntersecting) reveal(target)
          }
        },
        { threshold: 0.08 }
      )
    : null

  function register(node) {
    if (!(node instanceof Element)) return
    for (const element of [node, ...node.querySelectorAll(SURFACES)]) {
      if (!element.matches(SURFACES) || registered.has(element) || element.closest('dialog'))
        continue
      if (element.parentElement?.closest(SURFACES)) continue
      registered.add(element)
      if (element.matches(CARDS)) {
        const group = element.closest('.pulse-layout, .member-overview') || element.parentElement
        element.style.setProperty(
          '--i',
          Math.max(0, [...group.querySelectorAll(CARDS)].indexOf(element))
        )
        if (!element.dataset.motionRevealed && observer && !reduced.matches)
          element.classList.add('motion-pending')
      }
      if (observer) observer.observe(element)
      else reveal(element)
    }
  }
  register(document.documentElement)
  const mutations = new MutationObserver((records) => {
    for (const record of records) for (const node of record.addedNodes) register(node)
    for (const element of registered) {
      if (element.isConnected) continue
      observer?.unobserve(element)
      registered.delete(element)
    }
  })
  mutations.observe(document.body, { childList: true, subtree: true })

  function preferenceChanged() {
    if (!reduced.matches) return
    for (const animation of animations) animation.cancel()
    for (const element of registered) reveal(element)
  }
  function rememberTrigger(event) {
    const element = event.target.closest?.('button, a[href], [role="button"], [data-modal-trigger]')
    if (element) lastTrigger = { element, time: performance.now() }
  }
  document.addEventListener('click', rememberTrigger, true)
  reduced.addEventListener('change', preferenceChanged)
  return () => {
    observer?.disconnect()
    mutations.disconnect()
    for (const animation of animations) animation.cancel()
    for (const element of registered) element.classList.remove('motion-pending')
    document.removeEventListener('click', rememberTrigger, true)
    reduced.removeEventListener('change', preferenceChanged)
    lastTrigger = null
  }
}

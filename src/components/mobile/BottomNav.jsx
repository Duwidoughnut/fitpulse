import { useEffect, useId, useRef, useState } from 'react'

export default function BottomNav({ active, select, createMember, showQr, admin, Icon, onLogout }) {
  const [moreOpen, setMoreOpen] = useState(false)
  const moreRef = useRef(null)
  const triggerRef = useRef(null)
  const menuId = useId()
  const moreItems = [
    ['Profile settings', 'users'], ['Settings', 'sliders'], ['Notifications', 'bell']
  ]

  useEffect(() => {
    if (!moreOpen) return
    const menu = moreRef.current
    menu?.querySelector('[role="menuitem"]')?.focus()
    function closeOutside(event) {
      if (!menu?.contains(event.target) && !triggerRef.current?.contains(event.target)) setMoreOpen(false)
    }
    function closeEscape(event) {
      if (event.key !== 'Escape') return
      event.preventDefault()
      setMoreOpen(false)
      triggerRef.current?.focus()
    }
    const close = () => setMoreOpen(false)
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('focusin', closeOutside)
    document.addEventListener('keydown', closeEscape)
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('focusin', closeOutside)
      document.removeEventListener('keydown', closeEscape)
      window.removeEventListener('resize', close)
    }
  }, [moreOpen])

  function choose(destination) {
    setMoreOpen(false)
    triggerRef.current?.focus()
    if (destination === 'logout') onLogout()
    else select(destination)
  }

  function moveFocus(event) {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const items = Array.from(moreRef.current.querySelectorAll('[role="menuitem"]'))
    const index = items.indexOf(document.activeElement)
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
      : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
    items[next]?.focus()
  }
  // Destinations match the section names in the dashboard shell.
  const tabs = [
    ...(admin ? [['Dashboard', 'Dashboard', 'home'], ['Members', 'Members', 'users']]
      : [['Membership', 'Membership', 'card']]),
    null,
    ['Activities', 'Activities', 'chart'],
    ['More', 'More', 'menu']
  ]
  return (
    <nav className="fitpulse-bottom-nav" aria-label="Main navigation">
      {moreOpen && (
        <div ref={moreRef} id={menuId} className="fitpulse-more-popover clay" role="menu" aria-label="More options" onKeyDown={moveFocus}>
          {moreItems.map(([destination, icon]) => (
            <button key={destination} type="button" role="menuitem" onClick={() => choose(destination)}>
              <Icon name={icon} size={18} />{destination}
            </button>
          ))}
          <div role="separator" />
          <button type="button" role="menuitem" className="is-danger" onClick={() => choose('logout')}>
            <Icon name="out" size={18} />Log out
          </button>
        </div>
      )}
      {tabs.map((tab) => {
        if (!tab) {
          return (
            <button
              key="primary"
              className="fitpulse-nav-primary"
              type="button"
              aria-label={admin ? 'Create a new member' : 'Open my QR'}
              onClick={admin ? createMember : showQr}
            >
              <span className="fitpulse-nav-primary-icon">
                <Icon name={admin ? 'plus' : 'qr'} size={30} strokeWidth={1.8} />
              </span>
              {!admin && <span>My QR</span>}
            </button>
          )
        }
        const [destination, label, icon] = tab
        return (
          <button
            type="button"
            key={destination}
            ref={destination === 'More' ? triggerRef : undefined}
            aria-current={active === destination ? 'page' : undefined}
            aria-haspopup={destination === 'More' ? 'menu' : undefined}
            aria-expanded={destination === 'More' ? moreOpen : undefined}
            aria-controls={destination === 'More' && moreOpen ? menuId : undefined}
            onClick={() => {
              if (destination === 'More') setMoreOpen(open => !open)
              else { setMoreOpen(false); select(destination) }
            }}
          >
            <Icon name={icon} size={22} strokeWidth={1.8} />
            <span>{label}</span>
          </button>
        )
      })}
    </nav>
  )
}

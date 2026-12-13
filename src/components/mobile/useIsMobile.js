import { useSyncExternalStore } from 'react'

// React and CSS share the same mobile breakpoint (spec: mobile up to 767px).
const query = '(max-width: 767px)'

function subscribe(onChange) {
  const media = window.matchMedia(query)
  media.addEventListener('change', onChange)
  return () => media.removeEventListener('change', onChange)
}

export default function useIsMobile() {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false
  )
}

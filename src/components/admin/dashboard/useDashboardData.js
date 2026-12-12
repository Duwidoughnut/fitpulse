import { useCallback, useEffect, useRef, useState } from 'react'
import { apiRequest } from '../../../utils/api'

const endpoints = {
  timeline: { path: '/analytics/timeline', ready: (data) => Array.isArray(data.events) },
  qr: {
    path: '/analytics/qr',
    ready: (data) =>
      Number.isInteger(data.valid) &&
      [data.expired, data.invalid].every((n) => n === null || Number.isInteger(n))
  },
  growth: { path: '/analytics/growth', ready: (data) => Array.isArray(data.months) },
  weekly: {
    path: '/analytics/attendance',
    ready: (data) => Array.isArray(data.days) && Number.isInteger(data.total)
  },
  payments: {
    path: '/analytics/monthly-payments',
    ready: (data) => Array.isArray(data.methods) && Number.isFinite(data.totalAmount)
  }
}

// Resolve each card separately so a failed query leaves the other results available.
export default function useDashboardData(token, revision, eventId) {
  const [cards, setCards] = useState({})
  const [refreshing, setRefreshing] = useState(false)
  const schedule = useRef(null)
  const retry = useCallback(() => schedule.current?.(), [])
  useEffect(() => {
    const controller = new AbortController()
    async function fetchCard([name, { path, ready }]) {
      const deadline = AbortSignal.timeout(20000)
      try {
        const data = await apiRequest(path, {
          token,
          signal: AbortSignal.any([controller.signal, deadline])
        })
        if (!data || !ready(data)) throw new Error('The server returned incomplete dashboard data.')
        if (!controller.signal.aborted) setCards((previous) => ({ ...previous, [name]: { data } }))
      } catch (cause) {
        if (!controller.signal.aborted)
          setCards((previous) => ({
            ...previous,
            [name]: {
              data: [401, 403].includes(cause.status) ? undefined : previous[name]?.data,
              error: deadline.aborted ? 'The dashboard request timed out.' : cause.message
            }
          }))
      }
    }
    // Let slow cards finish. Coalesce overlapping Pulsy events into one follow-up instead of aborting the current read.
    let pending = false
    let queued = false
    let timer
    function scheduleRead(delay = 0) {
      if (pending) {
        queued = true
        return
      }
      if (timer !== undefined || controller.signal.aborted) return
      setRefreshing(true)
      timer = setTimeout(async () => {
        timer = undefined
        pending = true
        await Promise.all(Object.entries(endpoints).map(fetchCard))
        pending = false
        if (!controller.signal.aborted) setRefreshing(false)
        if (queued && !controller.signal.aborted) {
          queued = false
          scheduleRead(250)
        }
      }, delay)
    }
    schedule.current = scheduleRead
    scheduleRead()
    const refreshVisible = () => {
      if (document.visibilityState === 'visible') scheduleRead()
    }
    const interval = setInterval(refreshVisible, 60000)
    document.addEventListener('visibilitychange', refreshVisible)
    return () => {
      schedule.current = null
      clearTimeout(timer)
      clearInterval(interval)
      document.removeEventListener('visibilitychange', refreshVisible)
      controller.abort()
    }
  }, [token])
  useEffect(() => {
    schedule.current?.(160)
  }, [revision, eventId])
  return { cards, retry, refreshing }
}

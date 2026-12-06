import { createContext } from 'react'

// Keep the page visible without treating an unfinished first request as an empty result.
export const DashboardDataContext = createContext({ ready: true, loading: false })

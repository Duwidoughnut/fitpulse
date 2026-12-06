export const CHART_SCRIPT_URL = `${import.meta.env?.BASE_URL || '/'}vendor/chart.umd.min.js`

let chartPromise

// Serve charts with the app so blocked CDN requests cannot leave cards blank.
export function loadChart() {
  if (window.Chart) return Promise.resolve(window.Chart)
  if (chartPromise) return chartPromise
  chartPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    const fail = () => {
      clearTimeout(timeout)
      script.onload = null
      script.onerror = null
      script.remove()
      chartPromise = undefined
      reject(new Error('Chart.js could not load.'))
    }
    const timeout = setTimeout(fail, 15000)
    script.src = CHART_SCRIPT_URL
    script.async = true
    script.crossOrigin = 'anonymous'
    script.integrity = 'sha384-jb8JQMbMoBUzgWatfe6COACi2ljcDdZQ2OxczGA3bGNeWe+6DChMTBJemed7ZnvJ'
    script.onload = () => {
      if (!window.Chart) return fail()
      clearTimeout(timeout)
      resolve(window.Chart)
    }
    script.onerror = fail
    document.head.appendChild(script)
  })
  return chartPromise
}

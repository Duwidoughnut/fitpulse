import { useEffect, useRef, useState } from 'react'
import { useTheme } from '../../brand/useTheme'
import { loadChart } from '../../../utils/chartLoader'

export const pesos = (value) =>
  new Intl.NumberFormat('en-PH', {
    style: 'currency',
    currency: 'PHP',
    maximumFractionDigits: 2
  }).format(value)

function chartColors(canvas) {
  const style = getComputedStyle(canvas)
  const read = (name) => style.getPropertyValue(name).trim()
  return {
    navy: read('--analytics-navy') || read('--text'),
    mutedNavy: read('--analytics-muted-navy') || read('--muted'),
    orange: read('--orange'),
    gold: read('--gold'),
    red: read('--red'),
    fill: read('--analytics-fill') || 'rgba(247, 127, 0, 0.12)',
    grid: read('--analytics-grid') || read('--id'),
    text: read('--text'),
    muted: read('--muted'),
    surface: read('--card'),
    font: style.fontFamily
  }
}

export function chartOptions(colors, { doughnut = false, currency = false, compact = typeof window !== 'undefined' && (window.innerWidth < 480 || window.innerHeight <= 768) } = {}) {
  const fontSize = compact ? 11 : 12
  return {
    responsive: true,
    maintainAspectRatio: false,
    locale: 'en-PH',
    animation: window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ? false
      : { duration: 350 },
    plugins: {
      legend: {
        display: doughnut,
        position: 'bottom',
        labels: {
          color: colors.text,
          usePointStyle: true,
          boxWidth: compact ? 8 : 9,
          padding: compact ? 10 : 16,
          font: { family: colors.font, size: fontSize }
        }
      },
      tooltip: {
        backgroundColor: colors.surface,
        titleColor: colors.text,
        bodyColor: colors.text,
        borderColor: colors.grid,
        borderWidth: 1,
        padding: compact ? 8 : 12,
        cornerRadius: 12
      }
    },
    ...(doughnut
      ? { cutout: '68%' }
      : {
          scales: {
            x: {
              grid: { display: false },
              border: { display: false },
              ticks: { color: colors.muted, font: { family: colors.font, size: fontSize }, maxRotation: 0 }
            },
            y: {
              beginAtZero: true,
              border: { display: false },
              grid: { color: colors.grid },
              ticks: {
                color: colors.muted,
                maxTicksLimit: 5,
                font: { family: colors.font, size: fontSize },
                ...(currency ? { callback: (value) => pesos(value) } : { precision: 0 })
              }
            }
          }
        })
  }
}

// Each effect owns one Chart instance, including StrictMode and theme changes.
export default function useAnalyticsChart(createConfig, enabled) {
  const canvasRef = useRef(null)
  const { dark } = useTheme()
  const [chartError, setChartError] = useState('')

  useEffect(() => {
    if (!enabled) return
    let chart
    let cancelled = false
    let frame
    setChartError('')
    loadChart()
      .then((Chart) => {
        if (cancelled) return
        // ThemeProvider updates <html> in an effect; read its CSS on the next frame.
        frame = window.requestAnimationFrame(() => {
          const canvas = canvasRef.current
          if (cancelled || !canvas) return
          try {
            chart = new Chart(canvas, createConfig(chartColors(canvas)))
          } catch {
            Chart.getChart(canvas)?.destroy()
            setChartError('Charts could not load. Check your connection and reload the page.')
          }
        })
      })
      .catch(() => {
        if (!cancelled)
          setChartError('Charts could not load. Check your connection and reload the page.')
      })
    return () => {
      cancelled = true
      window.cancelAnimationFrame(frame)
      chart?.destroy()
    }
  }, [createConfig, enabled, dark])

  return { canvasRef, chartError }
}

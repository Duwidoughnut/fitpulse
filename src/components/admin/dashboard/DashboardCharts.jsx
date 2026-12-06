import { useCallback, useEffect, useMemo, useState } from 'react'
import useAnalyticsChart, { chartOptions } from '../analytics/useAnalyticsChart'
import HoverTooltip from '../../HoverTooltip'

const colors = ['var(--plot-navy)', '#f77f00', '#d62828']
const peso = new Intl.NumberFormat('en-PH', {
  style: 'currency',
  currency: 'PHP',
  maximumFractionDigits: 2
})
const compact = new Intl.NumberFormat('en-PH', { notation: 'compact', maximumFractionDigits: 1 })
const percent = (value) => Number(value.toFixed(1)) + '%'

function Ring({ parts, center, detail }) {
  const [tooltip, setTooltip] = useState(null)
  const dismissTooltip = useCallback(() => setTooltip(null), [])
  useEffect(dismissTooltip, [parts, dismissTooltip])
  const sum = parts.reduce((n, part) => n + (part.value || 0), 0)
  const createConfig = useCallback(
    (palette) => {
      const options = chartOptions(palette, { doughnut: true })
      options.plugins.legend.display = false
      // HTML can extend beyond the small canvas without clipping the payment details.
      options.plugins.tooltip.enabled = false
      options.plugins.tooltip.external = ({ chart, tooltip: model }) => {
        const part = model.opacity ? parts[model.dataPoints?.[0]?.dataIndex] : null
        const rect = chart.canvas.getBoundingClientRect()
        const left = rect.left + model.caretX
        const top = rect.top + model.caretY
        setTooltip(part ? { ...part, anchor: { left, top, bottom: top, width: 0 } } : null)
      }
      return {
        type: 'doughnut',
        data: {
          labels: parts.map((part) => part.label),
          datasets: [
            {
              data: parts.map((part) => part.value || 0),
              backgroundColor: [palette.navy, palette.orange, palette.red],
              borderColor: palette.surface,
              borderWidth: 3,
              hoverOffset: 4
            }
          ]
        },
        options
      }
    },
    [parts]
  )
  const { canvasRef, chartError } = useAnalyticsChart(createConfig, sum > 0)
  return (
    <div className="pulse-ring-group">
      {tooltip && (
        <HoverTooltip anchor={tooltip.anchor} onDismiss={dismissTooltip}>
          <strong>{tooltip.label}</strong>
          <span>{tooltip.summary}</span>
        </HoverTooltip>
      )}
      {chartError && (
        <p className="pulse-chart-error" role="alert">
          {chartError}
        </p>
      )}
      <div className="pulse-ring" role={chartError ? 'img' : undefined} aria-label={chartError ? detail : undefined}>
        <canvas ref={canvasRef} role="img" aria-label={detail} hidden={Boolean(chartError)} />
        <strong className="pulse-ring-value">{center}</strong>
      </div>
      <ul className="pulse-legend">
        {parts.map((part, i) => (
          <li key={part.label}>
            <i style={{ background: colors[i] }} />
            <span>
              {part.label}
              <b>{part.summary}</b>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function QrChart({ data }) {
  const complete = data.expired !== null && data.invalid !== null
  const total = data.valid + (data.expired || 0) + (data.invalid || 0)
  const parts = useMemo(() => ['valid', 'expired', 'invalid'].map((label) => ({
    label,
    value: data[label],
    summary: data[label] === null ? 'Untracked' : String(data[label])
  })), [data])
  return (
    <>
      {total ? (
        <Ring
          parts={parts}
          center={complete ? percent((data.valid * 100) / total) : '—'}
          detail="Share of recorded valid scans"
        />
      ) : (
        <p className="pulse-empty">No scans yet</p>
      )}
      <small className="pulse-note">
        {complete
          ? 'Valid scans as a share of this month’s recorded scans. Rejected scans count from the start of tracking.'
          : 'Only valid scans are tracked. Rejection history is unavailable.'}
      </small>
    </>
  )
}

export function PaymentsChart({ data }) {
  const parts = useMemo(() => data.methods.map((row) => ({
    label: row.label,
    value: row.amount,
    summary: percent(row.percent) + ' · ' + row.count + (row.count === 1 ? ' payment' : ' payments')
  })), [data])
  if (!data.methods.some((row) => row.count))
    return <p className="pulse-empty">No Cash or GCash payments this month.</p>
  return (
    <Ring
      parts={parts}
      center={'₱' + compact.format(data.totalAmount)}
      detail={'Total received ' + peso.format(data.totalAmount)}
    />
  )
}

// Labels, markers and a dashed renewal line distinguish the series without relying on color.
export function GrowthChart({ data }) {
  const months = data.months
  const hasRecords = months.some((month) => month.newMembers || month.renewals)
  const createConfig = useCallback(
    (palette) => ({
      type: 'line',
      data: {
        labels: months.map((month) => month.label),
        datasets: ['newMembers', 'renewals'].map((field, index) => ({
          label: index ? 'Renewals' : 'New members',
          data: months.map((month) => month[field]),
          borderColor: index ? palette.orange : palette.navy,
          backgroundColor: palette.fill,
          pointBackgroundColor: index ? palette.orange : palette.navy,
          pointBorderColor: palette.surface,
          pointRadius: 4,
          pointHoverRadius: 6,
          borderWidth: 3,
          borderDash: index ? [7, 5] : [],
          tension: 0.3,
          fill: index === 0
        }))
      },
      options: { ...chartOptions(palette), interaction: { mode: 'index', intersect: false } }
    }),
    [months]
  )
  const { canvasRef, chartError } = useAnalyticsChart(createConfig, hasRecords)
  if (!hasRecords)
    return <p className="pulse-empty">No new members or renewals in the last six months.</p>
  return (
    <>
      <div className="pulse-series-key">
        <span>New members</span>
        <span>Renewals</span>
      </div>
      {chartError && (
        <p className="pulse-chart-error" role="alert">
          {chartError}
        </p>
      )}
      <div className="pulse-growth" hidden={Boolean(chartError)}>
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={months
            .map(
              (month) =>
                month.month + ': ' + month.newMembers + ' new, ' + month.renewals + ' renewals'
            )
            .join('. ')}
        />
      </div>
      {chartError && (
        <table className="pulse-growth-fallback">
          <caption>Membership growth by month</caption>
          <thead><tr><th scope="col">Month</th><th scope="col">New members</th><th scope="col">Renewals</th></tr></thead>
          <tbody>{months.map(month => (
            <tr key={month.month}><th scope="row">{month.label}</th><td>{month.newMembers}</td><td>{month.renewals}</td></tr>
          ))}</tbody>
        </table>
      )}
    </>
  )
}

export function WeeklyChart({ data }) {
  if (!data.total) return <p className="pulse-empty">No QR check-ins this week.</p>
  const peak = Math.max(...data.days.map((day) => day.count))
  return (
    <svg
      className="pulse-week"
      viewBox="0 0 300 106"
      role="img"
      aria-label={data.days.map((day) => day.label + ': ' + day.count).join(', ')}
    >
      <line className="pulse-gridline" x1="0" x2="300" y1="83" y2="83" />
      {data.days.map((day, i) => {
        const height = (day.count / peak) * 62
        const x = i * 42 + 21
        return (
          <g key={day.date}>
            <rect
              x={x - 10}
              y={83 - height}
              width="20"
              height={height}
              rx="4"
              fill={day.count === peak ? colors[1] : colors[0]}
            />
            <text x={x} y={77 - height} textAnchor="middle">
              {day.count}
            </text>
            <text x={x} y="101" textAnchor="middle">
              {day.label}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

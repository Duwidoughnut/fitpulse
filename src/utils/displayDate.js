// The gym uses day/month/year even when the browser runs in another time zone.
const manilaDate = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Manila',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
})
const manilaTime = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Manila',
  hour: 'numeric',
  minute: '2-digit'
})
const manilaUSDate = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Manila',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
})

export function displayUSDate(value, fallback = '—') {
  return value && Number.isFinite(new Date(value).getTime())
    ? manilaUSDate.format(new Date(value))
    : fallback
}

export function displayDate(value, fallback = '—') {
  return value && Number.isFinite(new Date(value).getTime())
    ? manilaDate.format(new Date(value))
    : fallback
}

export function displayDateTime(value, fallback = '—') {
  const date = displayDate(value, '')
  return date ? `${date}, ${manilaTime.format(new Date(value))}` : fallback
}

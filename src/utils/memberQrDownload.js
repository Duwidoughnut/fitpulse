const CARD_WIDTH = 720
const CARD_HEIGHT = 1080

function roundedRect(context, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2)
  context.beginPath()
  context.moveTo(x + r, y)
  context.lineTo(x + width - r, y)
  context.quadraticCurveTo(x + width, y, x + width, y + r)
  context.lineTo(x + width, y + height - r)
  context.quadraticCurveTo(x + width, y + height, x + width - r, y + height)
  context.lineTo(x + r, y + height)
  context.quadraticCurveTo(x, y + height, x, y + height - r)
  context.lineTo(x, y + r)
  context.quadraticCurveTo(x, y, x + r, y)
  context.closePath()
}

function drawSpacedText(context, text, centerX, y, font, spacing, color) {
  context.font = font
  context.fillStyle = color
  context.textAlign = 'left'
  const characters = [...text]
  const widths = characters.map((character) => context.measureText(character).width)
  const totalWidth = widths.reduce((sum, width) => sum + width, 0) + spacing * Math.max(0, characters.length - 1)
  let x = centerX - totalWidth / 2
  characters.forEach((character, index) => {
    context.fillText(character, x, y)
    x += widths[index] + spacing
  })
}

function fitText(context, text, centerX, y, maxWidth, fontSize, color) {
  let size = fontSize
  context.fillStyle = color
  do {
    context.font = `700 ${size}px Arial, sans-serif`
    if (context.measureText(text).width <= maxWidth || size <= 20) break
    size -= 1
  } while (size > 20)
  context.textAlign = 'center'
  context.fillText(text, centerX, y)
}

function downloadDataUrl(dataUrl, filename) {
  const base64 = dataUrl.split(',')[1]
  if (!base64) throw new Error('Could not encode PNG')
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  const blob = new Blob([bytes], { type: 'image/png' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 30000)
}

function getExpiryLabel(expiresAt) {
  const expiryDate = new Date(expiresAt)
  const formattedDate = new Intl.DateTimeFormat('en-US', {
    month: '2-digit',
    day: '2-digit',
    year: 'numeric',
    timeZone: 'Asia/Manila'
  }).format(expiryDate)
  const daysLeft = Math.max(0, Math.ceil((expiryDate.getTime() - Date.now()) / 86_400_000))
  return `Expires ${formattedDate} - ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left`
}

export function downloadMemberQrCard({ qrImage, memberName, expiresAt }) {
  if (!qrImage?.complete || !qrImage.naturalWidth) throw new Error('QR image is not ready')
  const canvas = document.createElement('canvas')
  canvas.width = CARD_WIDTH
  canvas.height = CARD_HEIGHT
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas is unavailable')

  context.textBaseline = 'alphabetic'
  roundedRect(context, 0, 0, CARD_WIDTH, CARD_HEIGHT, 32)
  context.save()
  context.clip()

  const background = context.createLinearGradient(0, 0, 0, CARD_HEIGHT)
  background.addColorStop(0, '#00364a')
  background.addColorStop(0.68, '#092f40')
  background.addColorStop(0.88, '#19363b')
  background.addColorStop(1, '#f58200')
  context.fillStyle = background
  context.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT)

  const glow = context.createRadialGradient(360, 1085, 20, 360, 1085, 390)
  glow.addColorStop(0, 'rgba(255, 133, 0, 0.95)')
  glow.addColorStop(1, 'rgba(255, 133, 0, 0)')
  context.fillStyle = glow
  context.fillRect(0, 760, CARD_WIDTH, 320)
  context.restore()

  context.textAlign = 'center'
  context.font = '900 74px Fredoka, "Baloo 2", Arial, sans-serif'
  context.fillStyle = '#ffbd3f'
  context.fillText('FITPULSE', CARD_WIDTH / 2, 120)
  drawSpacedText(context, 'MEMBER CHECK-IN', CARD_WIDTH / 2, 160, '800 22px Fredoka, Arial, sans-serif', 4, '#f3f6fa')

  roundedRect(context, 80, 248, 560, 794, 36)
  context.fillStyle = '#ffffff'
  context.fill()

  roundedRect(context, 226, 274, 268, 42, 22)
  context.fillStyle = '#e7edf7'
  context.fill()
  context.textAlign = 'center'
  context.font = '800 19px Arial, sans-serif'
  context.fillStyle = '#003049'
  context.fillText('MEMBER CHECK-IN PASS', CARD_WIDTH / 2, 302)

  fitText(context, memberName || 'FitPulse member', CARD_WIDTH / 2, 371, 500, 28, '#142f40')
  context.drawImage(qrImage, 150, 414, 420, 420)

  context.textAlign = 'center'
  context.font = '400 18px Arial, sans-serif'
  context.fillStyle = '#123247'
  context.fillText(getExpiryLabel(expiresAt), CARD_WIDTH / 2, 908)

  context.save()
  context.shadowColor = 'rgba(31, 41, 55, 0.25)'
  context.shadowBlur = 18
  context.shadowOffsetY = 8
  const buttonGradient = context.createLinearGradient(218, 0, 502, 0)
  buttonGradient.addColorStop(0, '#ff7900')
  buttonGradient.addColorStop(1, '#df2a28')
  roundedRect(context, 218, 934, 284, 76, 38)
  context.fillStyle = buttonGradient
  context.fill()
  context.restore()
  context.textAlign = 'center'
  context.font = '700 20px Arial, sans-serif'
  context.fillStyle = '#ffffff'
  context.fillText('Download QR code', CARD_WIDTH / 2, 981)

  downloadDataUrl(canvas.toDataURL('image/png'), 'fitpulse-membership-pass.png')
}

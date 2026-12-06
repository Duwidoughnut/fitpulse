import { useId } from 'react'

// One robot is reused everywhere: the shell never changes, only the eye layer
// swaps. Sizes come from the caller through CSS (72px launcher, 52px header, 46px bubbles).
export default function PulsyArt({ expression = 'wink', className = '' }) {
  // Inline SVG ids are document-global, so each instance needs its own set.
  const suffix = useId().replace(/:/g, '')
  const shell = `pulsy-shell-${suffix}`
  const band = `pulsy-band-${suffix}`
  const screen = `pulsy-screen-${suffix}`
  const eye = `pulsy-eye-${suffix}`
  const shadow = `pulsy-shadow-${suffix}`

  const eyeFill = { fill: `url(#${eye})` }
  const eyeLine = {
    fill: 'none',
    stroke: `url(#${eye})`,
    strokeWidth: 5,
    strokeLinecap: 'round'
  }

  return (
    <svg
      className={`pulsy-art${className ? ` ${className}` : ''}`}
      viewBox="0 0 100 100"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={shell} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#F6F8FC" />
          <stop offset="100%" stopColor="#B9C3D3" />
        </linearGradient>
        <linearGradient id={band} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#86A8F7" />
          <stop offset="100%" stopColor="#2B55C2" />
        </linearGradient>
        <linearGradient id={screen} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#1C2635" />
          <stop offset="100%" stopColor="#05080C" />
        </linearGradient>
        <linearGradient id={eye} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#8CEBFF" />
          <stop offset="100%" stopColor="#2FBDEB" />
        </linearGradient>
        <filter id={shadow} x="-30%" y="-30%" width="160%" height="170%">
          <feDropShadow dx="2" dy="4" stdDeviation="2.5" floodColor="#2A3550" floodOpacity="0.35" />
        </filter>
      </defs>

      {/* The one soft shadow belongs to the robot, not to a circular container. */}
      <g filter={`url(#${shadow})`}>
        <path
          d="M16 53a34 34 0 0 1 68 0"
          fill="none"
          stroke={`url(#${band})`}
          strokeWidth="9"
          strokeLinecap="round"
        />

        {/* Puffy clay shell, top highlight and a soft curve along the bottom. */}
        <path
          d="M24 46c0-15 11-24 26-24s26 9 26 24v21c0 14-11 21-26 21s-26-7-26-21Z"
          fill={`url(#${shell})`}
        />
        <path
          d="M32 33c5-5 11-7 18-7s13 2 18 7"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="2.5"
          strokeLinecap="round"
          opacity="0.85"
        />
        <path
          d="M29 71c6 10 14 14 21 14s15-4 21-14"
          fill="none"
          stroke="#8794A8"
          strokeWidth="2.5"
          strokeLinecap="round"
          opacity="0.38"
        />

        {/* Chunky ear cups with a small highlight on each. */}
        <rect x="10" y="45" width="15" height="26" rx="7.5" fill={`url(#${band})`} />
        <rect x="75" y="45" width="15" height="26" rx="7.5" fill={`url(#${band})`} />
        <rect x="13" y="48" width="5" height="11" rx="2.5" fill="#FFFFFF" opacity="0.45" />
        <rect x="78" y="48" width="5" height="11" rx="2.5" fill="#FFFFFF" opacity="0.45" />

        {/* Inset screen: dark panel, thin rim, faint top-left highlight. */}
        <rect
          x="27"
          y="39"
          width="46"
          height="30"
          rx="9"
          fill={`url(#${screen})`}
          stroke="#3B4759"
          strokeWidth="1"
        />
        <path d="M33 43h11" stroke="#6C7C92" strokeWidth="2" strokeLinecap="round" opacity="0.45" />

        {/* Only these three groups differ between expressions. */}
        <g className="pulsy-expression" data-active={expression === 'happy'}>
          <path d="M33 52q6-10 12 0" {...eyeLine} />
          <path d="M55 52q6-10 12 0" {...eyeLine} />
        </g>
        <g className="pulsy-expression" data-active={expression === 'sad'}>
          <rect x="31" y="47" width="12" height="9" rx="5" {...eyeFill} transform="rotate(-14 37 51.5)" />
          <rect x="57" y="47" width="12" height="9" rx="5" {...eyeFill} transform="rotate(14 63 51.5)" />
          <path d="M69 58c2 3 3 4 3 6a3 3 0 0 1-6 0c0-2 1-3 3-6Z" {...eyeFill} opacity="0.9" />
        </g>
        <g className="pulsy-expression" data-active={expression === 'wink'}>
          <rect x="31" y="47" width="12" height="9" rx="5" {...eyeFill} />
          <path d="M55 52q6-9 12 0" {...eyeLine} />
        </g>
      </g>
    </svg>
  )
}

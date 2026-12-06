import { useTheme } from './brand/useTheme'

export default function AppearanceSettings() {
  const { dark, toggle } = useTheme()

  return (
    <article className="card clay">
      <div className="settings-card-heading">
        <h2>Appearance</h2>
        <p>Choose a light or dark appearance for FitPulse.</p>
      </div>
      <label className="settings-theme-control">
        <span>Dark mode</span>
        <input type="checkbox" role="switch" checked={dark} onChange={toggle} />
      </label>
    </article>
  )
}

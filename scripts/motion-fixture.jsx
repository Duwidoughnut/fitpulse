import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import Dialog from '../src/components/Dialog'
import MotionEffects from '../src/components/MotionEffects'
import '../src/styles/fitpulse-v3.css'
import '../src/styles/experience.css'
import '../src/components/mobile/mobile.css'
import '../src/components/admin/dashboard/dashboard.css'
import '../src/styles/motion.css'

function Fixture() {
  const [open, setOpen] = useState(false)
  const [revision, setRevision] = useState(0)
  window.openFixture = () => setOpen(true)
  window.closeFixture = () => setOpen(false)
  window.rerenderFixture = () => setRevision((value) => value + 1)
  return (
    <div className="app admin-app" style={{ display: 'block', height: '100vh' }}>
      <MotionEffects />
      <main id="scroll-area" style={{ height: '100vh', overflow: 'auto', padding: 24 }}>
        <button id="trigger" type="button" onClick={() => setOpen(true)}>
          Open dialog
        </button>
        <button id="sheet-trigger" type="button" onClick={() => setOpen('sheet')}>
          Open sheet
        </button>
        <div className="pulse-dashboard" style={{ flex: 'none' }}>
          <div
            className="pulse-layout"
            style={{
              display: 'grid',
              flex: 'none',
              gridTemplateColumns: '1fr 1fr',
              gridTemplateRows: '220px 220px 900px 220px'
            }}
          >
            {[0, 1, 2, 3].map((index) => (
              <section key={index} className="pulse-card" style={{ height: 220 }}>
                <h2>Card {index + 1}</h2>
                <p>Revision {revision}</p>
              </section>
            ))}
            <div style={{ height: 900, gridColumn: '1 / -1' }} />
            <section id="late-card" className="pulse-card" style={{ height: 220 }}>
              <h2>Offscreen card</h2>
            </section>
          </div>
        </div>
        {open && (
          <Dialog title="Motion test" onClose={() => setOpen(false)} sheet={open === 'sheet'}>
            <form
              onSubmit={(event) => {
                event.preventDefault()
                setOpen(false)
              }}
            >
              <label>
                Test value
                <input id="test-value" data-autofocus defaultValue="Still editable" />
              </label>
              <button id="submit" type="submit">
                Save and close
              </button>
            </form>
          </Dialog>
        )}
      </main>
    </div>
  )
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Fixture />
  </StrictMode>
)

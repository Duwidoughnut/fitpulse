// Local visual preview of the real member settings components, without an account.
import React from 'react'
import { createRoot } from 'react-dom/client'
import { AuthProvider } from '../src/auth/AuthContext'
import { PulsyProvider, PulsyPreference } from '../src/components/pulsy/PulsyAssistant'
import PrivacyPolicy from '../src/components/DataNotice'
import '../src/styles/fitpulse-v3.css'
import '../src/styles/experience.css'
import '../src/styles/admin-layout.css'
import '../src/styles/controls.css'

document.documentElement.dataset.theme = new URLSearchParams(location.search).get('theme') || 'dark'
localStorage.setItem('fitpulse-session', JSON.stringify({
  token: 'isolated-preview', user: { id: 'settings-preview', name: 'Preview member', role: 'user' }
}))
localStorage.setItem('fitpulse-pulsy:user:settings-preview', JSON.stringify({
  enabled: new URLSearchParams(location.search).get('enabled') === 'true'
}))
window.fetch = async () => Response.json({ alerts: [] })

createRoot(document.getElementById('root')).render(
  <AuthProvider>
    <PulsyProvider eventsUrl="">
      <main className="app member-app admin-reference-layout" style={{ display: 'block', padding: 24 }}>
        <section className="settings-page" style={{ maxWidth: 1100, margin: '0 auto' }} aria-label="Member preferences">
          <div className="settings-columns">
            <PulsyPreference />
            <PrivacyPolicy />
          </div>
        </section>
      </main>
    </PulsyProvider>
  </AuthProvider>
)

import LoadingButton from '../LoadingButton'
import ProfilePhoto from '../ProfilePhoto'
import ProfileEmailChange from '../ProfileEmailChange'
import CloudAccountLinkForm from '../CloudAccountLinkForm'
import PasswordChangeForm from '../PasswordChangeForm'
import AppearanceSettings from '../SettingsUtilities'
import SettingsTabs from '../SettingsTabs'
import HelpCenter from '../HelpCenter'
import { PulsyPreference } from '../pulsy/PulsyAssistant'
import { useContext, useId, useState } from 'react'
import { DashboardSheetContext } from '../Dialog'
import { DashboardDataContext } from '../DashboardDataContext'

export default function AdminSettingsSection({ currentUser, setCurrentUser, profile, pending, loading, settings, data, onNavigate }) {
  // The mobile settings screen can opt in to automatic reminder delivery.
  const mobile = useContext(DashboardSheetContext)
  const { ready } = useContext(DashboardDataContext)
  const [tab, setTab] = useState('profile')
  const tabsId = useId()
  const tabs = [['profile', 'Profile'], ['preferences', 'Gym preferences'],
    ['appearance', 'Appearance'], ['help', 'Help Center']]
  return (
    <section className="settings-page" aria-label="Settings">
      <div className="settings-mobile-heading">
        <h2>Settings</h2>
        <p>Manage your profile, security, and gym preferences.</p>
      </div>
      <SettingsTabs id={tabsId} tabs={tabs} activeTab={tab} onTabChange={setTab} />
      <div id={`${tabsId}-profile-panel`} role="tabpanel" aria-labelledby={`${tabsId}-profile`}
        hidden={tab !== 'profile'} className="settings-columns">
        <article className="card clay settings-profile-card">
          <div className="settings-card-heading">
            <h2>Profile settings</h2>
            <p>Keep your FitPulse account details up to date.</p>
          </div>
          <ProfilePhoto user={currentUser} onSaved={setCurrentUser} />
          <form onSubmit={profile} className="mf">
            <label className="field">
              Full name
              <input
                className="clay-in"
                name="name"
                defaultValue={currentUser?.name}
                autoComplete="name"
                required
              />
            </label>
            <label className="field">
              Email address
              <input className="clay-in" type="email" value={currentUser?.email || ''} readOnly
                aria-describedby={`${tabsId}-email-note`} />
            </label>
            <p id={`${tabsId}-email-note`} className="form-help">Use Change email below to update your sign-in email securely.</p>
            <div className="settings-form-actions">
              <LoadingButton className="btn" type="submit" disabled={pending || loading} loading={pending}>
                Save changes
              </LoadingButton>
            </div>
          </form>
          <div className="settings-email-change">
            <ProfileEmailChange email={currentUser?.email} showCurrentEmail={false} />
          </div>
          <CloudAccountLinkForm user={currentUser} onLinked={setCurrentUser} />
        </article>
        <article className="card clay">
          <div className="settings-card-heading">
            <h2>Update password</h2>
            <p>Enter your current password to make a change.</p>
          </div>
          <PasswordChangeForm />
        </article>
      </div>
      <div id={`${tabsId}-preferences-panel`} role="tabpanel" aria-labelledby={`${tabsId}-preferences`}
        hidden={tab !== 'preferences'} className="settings-columns">
        <article className="card clay">
          <div className="settings-card-heading">
            <h2>Gym preferences</h2>
            <p>Set the gym name and membership reminder window.</p>
          </div>
          {ready ? <form onSubmit={settings} className="mf">
            <label className="field">
              Gym name
              <input className="clay-in" name="gym" defaultValue={data.settings.gym} />
            </label>
            <label className="field">
              Expiry reminder
              <select className="clay-in" name="remind" defaultValue={data.settings.remind}>
                <option value="3">3 days</option>
                <option value="5">5 days</option>
                <option value="7">7 days</option>
              </select>
            </label>
            {mobile && (
              <label className="set">
                Send automatic email reminders
                <input key={String(data.settings.emailOn)} type="checkbox" name="emailOn"
                  defaultChecked={Boolean(data.settings.emailOn)} />
              </label>
            )}
            <LoadingButton className="btn" disabled={pending || loading} loading={pending}>
              Save preferences
            </LoadingButton>
          </form> : <p className="form-help" aria-busy={loading}>
            {loading ? '—' : 'Preferences unavailable. Retry above.'}
          </p>}
        </article>
        <PulsyPreference />
      </div>
      <div id={`${tabsId}-appearance-panel`} role="tabpanel" aria-labelledby={`${tabsId}-appearance`}
        hidden={tab !== 'appearance'} className="settings-columns">
        <AppearanceSettings />
      </div>
      <div id={`${tabsId}-help-panel`} role="tabpanel" aria-labelledby={`${tabsId}-help`}
        hidden={tab !== 'help'}>
        <HelpCenter role={currentUser?.role || 'admin'}
          onNavigate={section => section === 'Settings' ? setTab('profile') : onNavigate(section)} />
      </div>
    </section>
  )
}

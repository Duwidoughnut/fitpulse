import { useEffect, useState } from 'react'
import { DashboardSheetContext } from '../Dialog'
import DoodleBackground from '../DoodleBackground'
import BottomNav from './BottomNav'
import BottomSheet from './BottomSheet'
import MoreRow from './MoreRow'
import './mobile.css'

const ADMIN_MORE = [
  ['Equipment', 'Equipment monitoring', 'dumbbell'],
  ['Reports', 'Reports', 'file'],
  ['Notifications', 'Email reminders', 'mail'],
  ['Settings', 'Settings', 'sliders']
]
const MEMBER_MORE = [
  ['Notifications', 'Notifications', 'bell'],
  ['Settings', 'Settings', 'sliders']
]
const activitySections = ['Activities', 'Attendance', 'Payments']

// Section state stays in each dashboard, including the existing operations screens.
export default function MobileLayout({
  activeSection,
  onSectionChange,
  onCreateMember,
  onLogout,
  role,
  className,
  mainRef,
  profile,
  Icon,
  children,
  content,
  loading = false,
  dialogs,
  qr
}) {
  const [sheet, setSheet] = useState('')
  const admin = role === 'admin'
  const activityTab = activitySections.includes(activeSection)
  const active =
    activeSection === 'My QR'
      ? 'Membership'
      : activityTab
        ? 'Activities'
        : ['Dashboard', 'Members', 'Membership'].includes(activeSection)
          ? activeSection
          : 'More'
  const moreLinks = admin ? ADMIN_MORE : MEMBER_MORE

  useEffect(() => {
    mainRef.current?.scrollTo(0, 0)
  }, [activeSection, mainRef])

  return (
    <DashboardSheetContext.Provider value={true}>
      <div className={`app ${className} fitpulse-mobile`}>
        <DoodleBackground />
        <main className="fitpulse-mobile-scroll fitpulse-transition-view" ref={mainRef}>
          <div className="fitpulse-mobile-content" aria-busy={loading}>
            {((activityTab && activeSection !== 'Activities') ||
              (active === 'More' && activeSection !== 'More')) && (
              <button
                type="button"
                className="fitpulse-text-button"
                onClick={() => onSectionChange(active)}
              >
                ← {active}
              </button>
            )}
            <h1 className="dashboard-accessible-title">{activeSection}</h1>
            {children}
            {activeSection === 'More' ? (
              <div className="fitpulse-more-list">
                {moreLinks.map(([destination, label, icon]) => (
                  <MoreRow
                    key={destination}
                    icon={<Icon name={icon} />}
                    label={label}
                    onClick={() => onSectionChange(destination)}
                  />
                ))}
                <div className="sidebar-account">
                  {profile}
                </div>
              </div>
            ) : (
              content
            )}
          </div>
        </main>
        <BottomNav
          active={active}
          select={onSectionChange}
          createMember={onCreateMember}
          showQr={() => setSheet('qr')}
          admin={admin}
          Icon={Icon}
          onLogout={onLogout}
        />
        {dialogs}
        {sheet === 'qr' && (
          <BottomSheet title="My QR" onClose={() => setSheet('')}>
            {qr}
          </BottomSheet>
        )}
      </div>
    </DashboardSheetContext.Provider>
  )
}

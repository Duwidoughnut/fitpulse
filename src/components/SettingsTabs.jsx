export default function SettingsTabs({ id, tabs, activeTab, onTabChange }) {
  const changeTabWithKeyboard = (event, index) => {
    const next = {
      ArrowRight: (index + 1) % tabs.length,
      ArrowLeft: (index + tabs.length - 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1
    }[event.key]
    if (next === undefined) return
    event.preventDefault()
    onTabChange(tabs[next][0])
    event.currentTarget.parentElement.querySelectorAll('[role="tab"]')[next]?.focus()
  }

  return (
    <div className="settings-tabs" role="tablist" aria-label="Settings sections">
      {tabs.map(([value, label], index) => (
        <button key={value} id={`${id}-${value}`} type="button" role="tab"
          aria-selected={activeTab === value} aria-controls={`${id}-${value}-panel`}
          tabIndex={activeTab === value ? 0 : -1} onClick={() => onTabChange(value)}
          onKeyDown={event => changeTabWithKeyboard(event, index)}>{label}</button>
      ))}
    </div>
  )
}

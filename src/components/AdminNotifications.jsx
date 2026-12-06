import { Icon } from './DashboardShell'
import { RecordDeleteButton } from './RecordDeleteControls'
import { displayDateTime } from '../utils/displayDate'

const formatDate = (value) => displayDateTime(value, 'Not recorded')
export default function AdminNotifications({
  state,
  canManage,
  busy,
  onDelete,
  onReview
}) {
  const ready = state.ready !== false && !state.issue
  const emptyMessage = (message) => state.issue ? 'Reminders unavailable.' : ready ? message : '—'
  const membership = state.notifications.filter((item) => item.kind === 'membership')
  const equipment = state.notifications.filter((item) => item.kind === 'equipment')
  const clearButton = (group, items, scopeLabel) =>
    canManage && (
      <RecordDeleteButton
        all
        label={`Clear all ${scopeLabel}`}
        disabled={busy || !state.canDismiss || !items.length}
        onClick={() =>
          onDelete({ category: 'notifications', all: true, group, count: items.length, scopeLabel })
        }
      />
    )
  const deleteButton = (item) =>
    canManage && (
      <RecordDeleteButton
        label={`Delete notification for ${item.name}`}
        disabled={busy || !state.canDismiss}
        onClick={() => onDelete({ category: 'notifications', id: item.id, label: item.name })}
      />
    )
  return (
    <>
      {state.issue && <p className="dashboard-feedback is-error" role="alert">{state.issue}</p>}
      <section className="grid g2 notification-columns">
        <article className="card clay">
          <div className="record-section-heading">
            <h2>Membership reminders</h2>
            {clearButton('membership', membership, 'membership reminders')}
          </div>
          {membership.length ? (
            <ul className="admin-list notification-list">
              {membership.map((item) => (
                <li key={item.id}>
                  <div>
                    <strong>{item.name}</strong>
                    <small>{item.email}</small>
                    <small>
                      {item.type === 'expired' ? 'Expired' : 'Expiring soon'} ·{' '}
                      {formatDate(item.membershipEnd)}
                    </small>
                  </div>
                  {deleteButton(item)}
                </li>
              ))}
            </ul>
          ) : (
            <p className="admin-empty" aria-busy={!ready && !state.issue}>
              {emptyMessage('No membership reminders in your notification list.')}
            </p>
          )}
        </article>
        <article className="card clay">
          <div className="record-section-heading">
            <h2>Equipment inspection reminders</h2>
            {clearButton('equipment', equipment, 'equipment reminders')}
          </div>
          {equipment.length ? (
            <ul className="admin-list notification-list">
              {equipment.map((item) => (
                <li key={item.id}>
                  <div>
                    <strong>{item.name}</strong>
                    <small>Last inspected: {formatDate(item.lastInspected)}</small>
                    <small>{item.condition}</small>
                  </div>
                  <div className="notification-row-actions">
                    <button className="btn ghost" type="button" onClick={onReview}>
                      Review
                    </button>
                    {deleteButton(item)}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="admin-empty" aria-busy={!ready && !state.issue}>
              {emptyMessage('No equipment reminders in your notification list.')}
            </p>
          )}
        </article>
      </section>
    </>
  )
}

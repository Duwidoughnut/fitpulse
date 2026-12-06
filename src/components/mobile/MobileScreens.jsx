import { Icon } from '../DashboardShell'
import { filterMemberRecords } from '../../utils/membership'
import MemberRow from './MemberRow'
import ActivityRow from './ActivityRow'
import RecordPagination, { useRecordPage } from '../RecordPagination'
import { useContext } from 'react'
import { DashboardDataContext } from '../DashboardDataContext'

export function MobileMembers({
  members,
  expiring,
  date,
  query,
  setQuery,
  onMember,
  filter,
  setFilter,
  loading
}) {
  const { ready } = useContext(DashboardDataContext)
  const expiringIds = new Set(expiring.map((member) => member.id))
  const records = filterMemberRecords(filter ? expiring : members, query)
  const pagination = useRecordPage(records, `${filter}:${query.trim().toLowerCase()}`)
  return (
    <>
      <label className="fitpulse-search">
        <Icon name="search" />
        <input
          type="search"
          aria-keyshortcuts="/"
          aria-label="Search members"
          placeholder="Search members"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <kbd className="search-shortcut" aria-hidden="true">/</kbd>
      </label>
      <div className="fitpulse-screen-actions">
        <button
          type="button"
          className="btn ghost fitpulse-secondary"
          aria-pressed={!filter}
          onClick={() => setFilter(false)}
        >
          All members
        </button>
        <button
          type="button"
          className="btn ghost fitpulse-secondary"
          aria-pressed={filter}
          onClick={() => setFilter(true)}
        >
          Expiring soon
        </button>
      </div>
      <ul
        key={pagination.page}
        className={`fitpulse-rows${pagination.animate ? ' record-page-enter' : ''}`}
        data-page-direction={pagination.direction || undefined}
      >
        {pagination.items.map((member) => (
          <MemberRow
            key={member.id}
            member={member}
            date={date}
            expiring={expiringIds.has(member.id)}
            onSelect={onMember}
          />
        ))}
        {!loading && !records.length && <li className="fitpulse-empty">
          {ready ? 'No matching members.' : 'Records unavailable.'}
        </li>}
      </ul>
      <RecordPagination label="Members" pagination={pagination} />
    </>
  )
}

function ActivityList({ rows, loading, page, animate, direction }) {
  const { ready } = useContext(DashboardDataContext)
  return (
    <ul
      key={page}
      className={`fitpulse-rows${animate ? ' record-page-enter' : ''}`}
      data-page-direction={direction || undefined}
    >
      {rows.map((row) => (
        <ActivityRow key={row.id} row={row} Icon={Icon} />
      ))}
      {!loading && !rows.length && <li className="fitpulse-empty">
        {ready ? 'No activity recorded yet.' : 'Records unavailable.'}
      </li>}
    </ul>
  )
}

export function MobileActivities({ rows, loading, reminderError, select }) {
  const pagination = useRecordPage(rows)
  return (
    <>
      <div className="fitpulse-screen-actions">
        <button className="btn ghost fitpulse-secondary" type="button" onClick={() => select('Attendance')}>
          Attendance
        </button>
        <button className="btn ghost fitpulse-secondary" type="button" onClick={() => select('Payments')}>
          Payments
        </button>
      </div>
      {reminderError && (
        <p className="fitpulse-empty" role="status">
          {reminderError}
        </p>
      )}
      <ActivityList
        rows={pagination.items}
        loading={loading}
        page={pagination.page}
        animate={pagination.animate}
        direction={pagination.direction}
      />
      <RecordPagination label="Activity" pagination={pagination} />
    </>
  )
}

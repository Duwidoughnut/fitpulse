import DataTable from '../DataTable'
import ProfileAvatar from '../ProfileAvatar'
import { Icon } from '../DashboardShell'
import { Pill, memberBadge } from './AdminStaffDialogs'
import { filterMemberRecords } from '../../utils/membership'

// Desktop and mobile use the same search fields and matching rules.
export default function AdminMembersSection({ query, setQuery, currentUser, setModal, members, pending, date }) {
  return (
      <article className="card clay member-records-card">
        <div className="record-section-heading">
          <h2>Member Records</h2>
          {currentUser?.role === 'admin' && (
            <button className="btn" type="button" onClick={() => setModal({ kind: 'create' })}>
              <Icon name="plus" size={18} />
              Create Account
            </button>
          )}
        </div>

        <DataTable
          searchable={false}
          filterKey={query.trim().toLowerCase()}
          caption="Member records"
          headings={['ID', 'Name', 'Contact', 'Plan', 'Expires', 'Status', 'Actions']}
          searchControl={(
            <label>
              <span>Search members <kbd className="search-shortcut" aria-hidden="true">/</kbd></span>
              <input
                type="search"
                aria-keyshortcuts="/"
                value={query}
                placeholder="Name, member ID, email, or phone"
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
          )}
        >
          {filterMemberRecords(members, query)
            .map((member) => {
              const membershipStatus = memberBadge(member)
              const showAccountStatus =
                member.status &&
                member.status !== 'active' &&
                member.status !== membershipStatus.toLowerCase()

              return (
                <tr key={member.id}>
                  <td className="record-id">{member.memberCode || member.id}</td>
                  <td>
                    <div className="member-table-person">
                      <ProfileAvatar user={member} memberId={member.id} />
                      <span>{member.name}</span>
                    </div>
                  </td>
                  <td>
                    <span>{member.email}</span>
                    <small className="table-secondary">{member.phone || 'No phone added'}</small>
                  </td>
                  <td>{member.plan}</td>
                  <td className="table-date">{date(member.membershipEnd)}</td>
                  <td>
                    <Pill status={membershipStatus} />
                    {showAccountStatus && (
                      <small className="table-secondary">Account {member.status}</small>
                    )}
                  </td>
                  <td className="acts">
                    <button
                      className="report-icon-button"
                      type="button"
                      title="View member"
                      aria-label={`View ${member.name}`}
                      onClick={() => setModal({ kind: 'view', member })}
                    >
                      <Icon name="eye" size={18} />
                    </button>
                    <button
                      className="report-icon-button"
                      type="button"
                      title="Edit member"
                      aria-label={`Edit ${member.name}`}
                      onClick={() => setModal({ kind: 'edit', member })}
                    >
                      <Icon name="edit" size={18} />
                    </button>
                    {currentUser?.role === 'admin' && (
                      <button
                        className="report-icon-button is-danger"
                        type="button"
                        title="Delete account"
                        aria-label={`Delete account for ${member.name}`}
                        disabled={pending}
                        onClick={() => setModal({ kind: 'delete-account', member })}
                      >
                        <Icon name="delete-data" size={19} />
                      </button>
                    )}
                  </td>
                </tr>
              )
            })}
        </DataTable>
      </article>
  )
}

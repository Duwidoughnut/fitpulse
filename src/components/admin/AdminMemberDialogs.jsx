import LoadingButton from '../LoadingButton'
import { useContext, useState } from 'react'
import DataTable from '../DataTable'
import ProfileAvatar from '../ProfileAvatar'
import { membershipState } from '../../utils/membership'
import { Pill, memberBadge } from './AdminStatus'
import { Modal } from './AdminDialogParts'
import { DashboardSheetContext } from '../Dialog'
import {
  getMembershipPaymentMaximum,
  MIN_MEMBERSHIP_PAYMENT_AMOUNT
} from '../../../shared/membershipPaymentLimits.js'

export default function AdminMemberDialogs({ modal, setModal, pending, error, renewals, money, date, updateMember, data, planOptionLabel, recordPayment, members, currentUser, act }) {
  // Mobile rows expose the existing record actions inside the member profile.
  const mobile = useContext(DashboardSheetContext)
  const [paymentMemberId, setPaymentMemberId] = useState('')
  const selectedPaymentMemberId = members.some((member) => member.id === paymentMemberId)
    ? paymentMemberId
    : members[0]?.id || ''
  const selectedPaymentMember = members.find((member) => member.id === selectedPaymentMemberId)
  const paymentMaximum = getMembershipPaymentMaximum(
    selectedPaymentMember,
    data.membershipPlans
  )
  return (
    <>
      {modal?.kind === 'view' && (
        <Modal
          busy={pending}
          error={error}
          title="Member profile"
          className="member-profile-dialog"
          onClose={() => setModal(null)}
        >
          <div className="member-profile-summary">
            <ProfileAvatar user={modal.member} memberId={modal.member.id} large />
            <div>
              <strong className="profile-name">{modal.member.name}</strong>
              <span className="member-profile-code">
                {modal.member.memberCode || modal.member.id}
              </span>
              <Pill status={memberBadge(modal.member)} />
            </div>
          </div>
          <section className="member-profile-section" aria-label="Contact details">
            <h3>Contact details</h3>
            <dl className="member-record">
              {[
                ['Email', modal.member.email],
                ['Phone', modal.member.phone || 'Not added']
              ].map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </section>
          <section className="member-profile-section" aria-label="Membership details">
            <h3>Membership</h3>
            <dl className="member-record">
              {[
                ['Plan', modal.member.plan || 'Not set'],
                ['Status', membershipState(modal.member).label],
                ['Starts', date(modal.member.membershipStart || modal.member.joined)],
                ['Expires', date(modal.member.membershipEnd)]
              ].map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </section>
          <div className="ma">
            {currentUser?.role === 'admin' && modal.member.mustChangePassword && modal.member.credentialEmailSent === false && (
              <button className="btn ghost" type="button" onClick={() => setModal({ kind: 'member-email', member: modal.member, credentialEmailSent: false })}>
                Resend email
              </button>
            )}
            {currentUser?.role === 'admin' && (
              <button className="btn ghost" type="button" onClick={() => setModal({ kind: 'reenroll', member: modal.member })}>
                Re-enroll face
              </button>
            )}
            <button
              className="btn"
              type="button"
              onClick={() => setModal({ kind: 'renew', member: modal.member })}
            >
              Renew membership
            </button>
          </div>
          {mobile && (
            <details className="dashboard-disclosure">
              <summary>Account actions</summary>
              <div className="ma">
                <button className="btn ghost" type="button" onClick={() => setModal({ kind: 'edit', member: modal.member })}>
                  Edit member
                </button>
                {currentUser?.role === 'admin' && (
                  <button className="btn danger" type="button" onClick={() => setModal({ kind: 'delete-account', member: modal.member })}>
                    Delete account
                  </button>
                )}
              </div>
            </details>
          )}
          <details className="dashboard-disclosure">
            <summary>Renewal history</summary>
            <DataTable
              headings={['Plan', 'Amount', 'Method', 'Date']}
              caption="Member renewal history"
              searchable={false}
            >
              {renewals
                .filter((payment) => payment.memberId === modal.member.id)
                .map((payment) => (
                  <tr key={payment.id}>
                    <td>{payment.plan}</td>
                    <td>{money(payment.amount)}</td>
                    <td>{payment.method}</td>
                    <td>{date(payment.date)}</td>
                  </tr>
                ))}
            </DataTable>
          </details>
        </Modal>
      )}
      {modal?.kind === 'edit' && (
        <Modal busy={pending} error={error} title="Edit Member" onClose={() => setModal(null)}>
          <form onSubmit={updateMember} className="mf">
            <label className="field">
              Full name
              <input className="clay-in" name="name" defaultValue={modal.member.name} required />
            </label>
            <label className="field">
              Contact
              <input className="clay-in" name="phone" defaultValue={modal.member.phone} />
            </label>
            <label className="field">
              Email
              <input
                className="clay-in"
                name="email"
                type="email"
                defaultValue={modal.member.email}
                readOnly
                required
              />
              <small className="form-help">Members change their sign-in email in Settings and confirm both inboxes.</small>
            </label>
            <div className="ma">
              <LoadingButton className="btn" loading={pending}>Save changes</LoadingButton>
            </div>
          </form>
        </Modal>
      )}
      {modal?.kind === 'renew' && (
        <Modal busy={pending} error={error} title="Renew Membership" onClose={() => setModal(null)}>
          <form
            onSubmit={(event) => {
              event.preventDefault()
              const form = new FormData(event.currentTarget)
              act(
                `/admin/members/${modal.member.id}/renew`,
                { method: 'POST', body: JSON.stringify(Object.fromEntries(form)) },
                'Membership renewed.'
              )
            }}
            className="mf"
          >
            <p>
              {modal.member.name} · {modal.member.plan}
            </p>
            <label className="field">
              Plan
              <select
                className="clay-in"
                name="plan"
                defaultValue={
                  data.membershipPlans.some((plan) => plan.plan_name === modal.member.plan)
                    ? modal.member.plan
                    : ''
                }
                required
              >
                <option value="" disabled>
                  Select a membership plan
                </option>
                {data.membershipPlans.map((plan) => (
                  <option key={plan.plan_id} value={plan.plan_name}>
                    {planOptionLabel(plan)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Payment method
              <select className="clay-in" name="method">
                <option>Cash</option>
                <option>GCash</option>
              </select>
            </label>
            <div className="ma">
              <LoadingButton className="btn" loading={pending}>Renew</LoadingButton>
            </div>
          </form>
        </Modal>
      )}
      {modal?.kind === 'payment' && (
        <Modal busy={pending} error={error} title="Record Payment" onClose={() => setModal(null)}>
          <form onSubmit={recordPayment} className="mf">
            <p className="form-help">Record a Cash or GCash payment already received at the gym.</p>
            <label className="field">
              Member
              <select
                className="clay-in"
                name="memberId"
                value={selectedPaymentMemberId}
                onChange={(event) => setPaymentMemberId(event.target.value)}
                required
              >
                {members.map((member) => (
                  <option value={member.id} key={member.id}>
                    {member.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Amount
              <input
                className="clay-in"
                name="amount"
                type="number"
                min={MIN_MEMBERSHIP_PAYMENT_AMOUNT}
                max={paymentMaximum ?? undefined}
                step="0.01"
                disabled={!paymentMaximum}
                required
              />
              <small className="form-help">
                {paymentMaximum
                  ? `${selectedPaymentMember.plan} payment range: ${money(MIN_MEMBERSHIP_PAYMENT_AMOUNT)} to ${money(paymentMaximum)}.`
                  : 'A valid membership price is unavailable for this member.'}
              </small>
            </label>
            <label className="field">
              Method
              <select className="clay-in" name="method">
                <option>Cash</option>
                <option>GCash</option>
              </select>
            </label>
            <div className="ma">
              <LoadingButton className="btn" loading={pending} disabled={!paymentMaximum}>
                Save payment
              </LoadingButton>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}

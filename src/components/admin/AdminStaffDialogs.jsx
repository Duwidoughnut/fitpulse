import { lazy, Suspense } from 'react'
import RecordDeleteDialog from '../RecordDeleteControls'
import AccountDeleteDialog from '../AccountDeleteDialog'
import AdminMemberDialogs from './AdminMemberDialogs'
import AdminOperationsDialogs from './AdminOperationsDialogs'
export { Pill, memberBadge } from './AdminStatus'

// Load camera enrollment only when an admin opens the existing registration flow.
const CreateMemberSheet = lazy(() => import('../mobile/CreateMemberSheet'))

export default function AdminStaffDialogs({
  modal,
  setModal,
  currentUser,
  pending,
  error,
  fieldError,
  planError,
  onRetryPlans,
  deletion,
  setDeletion,
  load,
  setNotice,
  renewals,
  money,
  date,
  members,
  data,
  planOptionLabel,
  act,
  createMember,
  token,
  updateMember,
  recordPayment
}) {
  return (
    <>
      {modal?.kind === 'delete-account' && currentUser?.role === 'admin' && (
        <AccountDeleteDialog
          account={modal.member}
          onClose={() => setModal(null)}
          onDeleted={async () => {
            setModal(null)

            const refreshed = await load()

            setNotice(
              `Member account deleted. ${refreshed === false
                ? 'Refresh failed. Reload to see the latest records.'
                : 'Records refreshed.'
              }`
            )
          }}
        />
      )}
      {deletion && (
        <RecordDeleteDialog
          target={deletion}
          onClose={() => setDeletion(null)}
          onChanged={load}
          onNotice={setNotice}
        />
      )}
      {/* The mobile dashboard supplies the compact dialog presentation. */}
      {['create', 'reenroll'].includes(modal?.kind) && currentUser?.role === 'admin' && (
        <Suspense fallback={null}>
          <CreateMemberSheet
            member={modal.kind === 'reenroll' ? modal.member : undefined}
            plans={data.membershipPlans}
            planError={planError}
            onRetryPlans={onRetryPlans}
            planOptionLabel={planOptionLabel}
            pending={pending}
            error={error}
            fieldError={fieldError}
            onClose={() => setModal(null)}
            onCreate={modal.kind === 'reenroll'
              ? input => act(`/admin/members/${encodeURIComponent(modal.member.id)}/face-enrollment`, {
                  method: 'POST', body: JSON.stringify({ enrollmentProof: input.enrollmentProof })
                }, 'Face re-enrolled.')
              : createMember}
            token={token}
          />
        </Suspense>
      )}
      <AdminMemberDialogs
        modal={modal}
        setModal={setModal}
        pending={pending}
        error={error}
        renewals={renewals}
        money={money}
        date={date}
        updateMember={updateMember}
        data={data}
        planOptionLabel={planOptionLabel}
        recordPayment={recordPayment}
        members={members}
        currentUser={currentUser}
        act={act}
      />
      <AdminOperationsDialogs
        modal={modal}
        setModal={setModal}
        pending={pending}
        error={error}
        act={act}
      />
    </>
  )
}

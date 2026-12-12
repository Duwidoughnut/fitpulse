import { toast } from '../utils/toast'
import LoadingButton from './LoadingButton'
import { useRef, useState } from 'react'
import { apiRequest } from '../utils/api'

/** A saved account stays on this screen until email acceptance is confirmed. */
export default function MemberEmailStatus({ member, credentialEmailSent = false, token, onClose }) {
  const [sent, setSent] = useState(credentialEmailSent)
  const [pending, setPending] = useState(false)
  const submissionLock = useRef(false)
  const [error, setError] = useState('')

  async function resend() {
    if (submissionLock.current) return
    submissionLock.current = true
    setPending(true)
    setError('')
    try {
      const result = await toast.promise(apiRequest(`/admin/members/${encodeURIComponent(member.id)}/resend-email`, {
        token, method: 'POST', body: '{}'
      }), { loading: 'Sending credentials…', success: result => result.credentialEmailSent === true ? 'Credentials email sent.' : 'Member saved; email delivery could not be confirmed.' })
      setSent(result.credentialEmailSent === true)
    } catch (cause) {
      setError(cause.message || 'Email delivery failed. Please retry.')
    } finally {
      submissionLock.current = false
      setPending(false)
    }
  }

  return <section className="created-credentials" aria-label="Member email delivery" aria-busy={pending}>
    <h3>{sent ? 'Done' : 'Credentials email failed'}</h3>
    <p role={sent ? 'status' : 'alert'}>{sent
      ? `The member was saved and sign-in details were sent to ${member.email}.`
      : `${member.name} was saved, but the email could not be confirmed. Resend the email; do not create this member again.`}</p>
    {!sent && <p>A resend issues a new temporary password and replaces the previous one.</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="ma">
      {!sent && <LoadingButton className="btn" type="button" disabled={pending} onClick={resend} loading={pending}>
        Resend email
      </LoadingButton>}
      <button className={`btn ${sent ? '' : 'ghost'}`} type="button" disabled={pending} onClick={onClose}>
        {sent ? 'Done' : 'Close'}
      </button>
    </div>
  </section>
}

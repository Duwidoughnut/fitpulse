import { toast } from '../utils/toast'
import LoadingButton from '../components/LoadingButton'
import { useRef, useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { apiRequest } from '../utils/api'
import './Login.css'

export default function Register({ navigate }) {
  const { token } = useAuth()
  const [createdMember, setCreatedMember] = useState(null)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const submissionLock = useRef(false)
  const [plans, setPlans] = useState([])
  const [selectedPlan, setSelectedPlan] = useState('')

  useEffect(() => {
    let cancelled = false
    apiRequest('/admin/membership-plans', { token })
      .then((result) => {
        if (!cancelled) setPlans(result.membershipPlans || [])
      })
      .catch((cause) => {
        if (!cancelled) setError(cause.message)
      })
    return () => {
      cancelled = true
    }
  }, [token])

  const submit = async (event) => {
    event.preventDefault()
    if (submissionLock.current) return
    setError('')
    submissionLock.current = true
    setPending(true)
    const form = event.currentTarget
    try {
      const values = Object.fromEntries(new FormData(form))
      values.recordPayment = new FormData(form).get('recordPayment') === 'on'
      const result = await toast.promise(apiRequest('/admin/members', {
        method: 'POST',
        token,
        body: JSON.stringify(values)
      }), { loading: 'Creating account…', success: 'Member account created.' })
      form.reset()
      setSelectedPlan('')
      setCreatedMember(result)
    } catch (cause) {
      setError(cause.message)
    } finally {
      submissionLock.current = false
      setPending(false)
    }
  }
  if (createdMember) {
    return (
      <main id="login">
        <section className="lform clay reset-page">
          <h2>Member account created</h2>
          <p role="status">
            {createdMember.credentialEmailSent
              ? `Sign-in details were emailed to ${createdMember.member?.email}.`
              : 'The account was created, but the credentials email could not be confirmed. Ask the member to use Forgot password.'}
          </p>
          <button className="btn lbtn" type="button" onClick={() => navigate('admin')}>
            Back to admin
          </button>
        </section>
      </main>
    )
  }

  return (
    <main id="login">
      <section className="lform clay reset-page">
        <div className="fhead">
          <h2>Create member account</h2>
        </div>
        <form onSubmit={submit} aria-busy={pending}>
          <label className="auth-field">
            <span className="input-label">Full name</span>
            <span className="inp">
              <input name="name" autoComplete="name" placeholder="Full name" required />
            </span>
          </label>
          <label className="auth-field">
            <span className="input-label">Email address</span>
            <span className="inp">
              <input name="email" type="email" autoComplete="email" placeholder="Email address" required />
            </span>
          </label>
          <label className="auth-field">
            <span className="input-label">Contact number</span>
            <span className="inp">
              <input name="phone" type="tel" autoComplete="tel" placeholder="Contact number" />
            </span>
          </label>
          <label className="auth-field">
            <span className="input-label">Membership plan</span>
            <span className="inp">
              <select
                name="plan"
                value={selectedPlan}
                onChange={(event) => setSelectedPlan(event.target.value)}
                required
              >
                <option value="" disabled>Select a plan</option>
                {plans.map((plan) => {
                  const studentRate = /student/i.test(plan.plan_name) && !/non[-\s]?student/i.test(plan.plan_name)
                  const price = new Intl.NumberFormat('en-PH', {
                    style: 'currency', currency: 'PHP'
                  }).format(Number(plan.price || 0))
                  return (
                    <option key={plan.plan_id} value={plan.plan_name}>
                      {plan.plan_name} - {price}{studentRate ? ' (student discount)' : ''}
                    </option>
                  )
                })}
              </select>
            </span>
          </label>
          <p className="form-help">
            Choose the Student plan to apply its configured student rate. Confirm eligibility before selecting it.
          </p>
          <label className="auth-field">
            <span className="input-label">Payment method</span>
            <span className="inp">
              <select name="method">
                <option>Cash</option>
                <option>GCash</option>
              </select>
            </span>
          </label>
          <label className="set">
            Payment already received
            <input type="checkbox" name="recordPayment" />
          </label>
          <p className="form-help">
            Sign-in details will be emailed to the member. Check payment only after receiving it.
          </p>
          {error && (
            <p className="err show" role="alert">
              {error}
            </p>
          )}
          <LoadingButton className="btn lbtn" disabled={pending} loading={pending}>
            Create account
          </LoadingButton>
          <button className="btn ghost" type="button" onClick={() => navigate('admin')}>
            Back
          </button>
        </form>
      </section>
    </main>
  )
}

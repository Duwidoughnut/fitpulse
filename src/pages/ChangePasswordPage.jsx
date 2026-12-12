import LoadingButton from '../components/LoadingButton'
import PasswordChangeForm from '../components/PasswordChangeForm'
import { useAuth } from '../auth/AuthContext'
import '../styles/dashboard-features.css'
import './ChangePasswordPage.css'

export default function ChangePasswordPage({ onSignOut }) {
  const { signOutPending, signOutError } = useAuth()
  return (
    <main className="app password-gate">
      <section className="card clay">
        <h1>Change password</h1>
        <p className="form-help">Choose your own password before continuing to FitPulse.</p>
        <PasswordChangeForm />
        {signOutError && <p className="form-error" role="alert">{signOutError}</p>}
        <LoadingButton className="btn ghost" type="button" onClick={onSignOut} disabled={signOutPending} loading={signOutPending}>
          Log out
        </LoadingButton>
      </section>
    </main>
  )
}

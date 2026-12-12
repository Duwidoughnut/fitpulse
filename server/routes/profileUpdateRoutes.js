import { ProfileUpdateService, ProfileUpdateError } from '../services/ProfileUpdateService.js'
import { ProfileUpdateRepository } from '../repositories/ProfileUpdateRepository.js'
import { ProfileUpdateWorkflow } from '../services/ProfileUpdateWorkflow.js'
import { authenticatePassword, PasswordAuthenticationError } from '../services/passwordAuthentication.js'

export function registerProfileUpdateRoutes(app, {
  authenticate,
  validAccountInput,
  supabase,
  loadDatabase,
  publicAccount,
  rateLimit,
  createAuthClient,
  clientUrl,
  emailPattern,
  loadAccount,
  emitEvent
}) {
  const profileUpdateWorkflow = new ProfileUpdateWorkflow({
    service: new ProfileUpdateService({
      validAccountInput
    }),

    repository: new ProfileUpdateRepository({
      supabase,
      loadDatabase
    })
  })

  app.patch('/api/profile', authenticate, async (req, res) => {
    try {
      const account = await profileUpdateWorkflow.execute({
        actorId: req.user.id,
        body: req.body
      })

      await emitEvent?.({ to: 'admins', databaseEvent: true }, { eventType: 'profile_updated' })
      return res.json({
        user: publicAccount(account)
      })

    } catch (error) {
      if (error instanceof ProfileUpdateError) {
        return res.status(error.status).json({
          message: error.message
        })
      }

      console.error(
        'Profile update failed:',
        error?.code || error?.name || 'UNKNOWN_ERROR'
      )

      return res.status(500).json({
        message: 'Unable to update your profile.'
      })
    }
  })

  app.post('/api/profile/email-change', authenticate, rateLimit({ max: 5 }), async (req, res) => {
    res.set('Cache-Control', 'no-store')
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
    const currentPassword = req.body?.currentPassword
    if (email.length > 254 || !emailPattern.test(email)) {
      return res.status(400).json({ message: 'Enter a valid new email address.' })
    }
    if (typeof currentPassword !== 'string' || !currentPassword || currentPassword.length > 1024) {
      return res.status(400).json({ message: 'Enter your current password.' })
    }

    try {
      const account = await loadAccount(req.user.id)
      if (!account?.authUserId || account.status !== 'active') {
        return res.status(403).json({ message: 'This account is unavailable.' })
      }
      if (email === String(account.email || '').toLowerCase()) {
        return res.status(400).json({ message: 'Enter a different email address.' })
      }

      const auth = createAuthClient({ flowType: 'pkce' })
      const authUser = await authenticatePassword({
        createAuthClient: () => auth,
        email: account.email,
        password: currentPassword
      })
      if (authUser.id !== account.authUserId) {
        return res.status(403).json({ message: 'Unable to verify this account.' })
      }

      const { error } = await auth.auth.updateUser({ email }, { emailRedirectTo: clientUrl })
      if (error) {
        if (error.status === 429) {
          return res.status(429).json({ message: 'Wait a few minutes before requesting another confirmation link.' })
        }
        if (!Number.isFinite(error.status) || error.status >= 500) throw error
        return res.status(400).json({ message: 'Unable to send confirmation links. Check the new email and try again.' })
      }

      return res.status(202).json({
        message: 'Confirm the links sent to your current and new email addresses. Then sign in with your new email.'
      })
    } catch (error) {
      if (error instanceof PasswordAuthenticationError) {
        const message = error.code === 'INVALID_CREDENTIALS'
          ? 'Your current password is incorrect.'
          : error.message
        return res.status(error.status).json({ message })
      }
      console.error('Email change failed:', error?.code || error?.name || 'UNKNOWN_ERROR')
      return res.status(503).json({ message: 'Unable to request an email change right now.' })
    }
  })

}

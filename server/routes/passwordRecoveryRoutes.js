import { createPasswordResetService } from '../services/passwordResetLinks.js'

export function registerPasswordRecoveryRoutes(app, { rateLimit, supabase, clientUrl, getEmailDelivery }) {
  // Same original password recovery routes; Supabase operations now live in an OOP workflow.
  const passwordRecoveryWorkflow = createPasswordResetService({ supabase, clientUrl, getEmailDelivery })

  app.post('/api/auth/forgot-password', rateLimit({
    max: 5,
    keyGenerator: req => typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
  }), async (req, res) => {
    try {
      return res.json(await passwordRecoveryWorkflow.forgotPassword(req.body))
    } catch (error) {
      if (error.status) {
        return res.status(error.status).json({ message: error.message })
      }
      console.error('Forgot-password request failed:', error.message)
      return res.status(500).json({
        message: 'Unable to process your request. Please try again.'
      })
    }
  })

  app.post('/api/auth/reset-password/session', rateLimit({
    max: 10,
    keyGenerator: req => typeof req.body?.code === 'string' ? req.body.code : ''
  }), async (req, res) => {
    try {
      return res.set('Cache-Control', 'no-store').json(await passwordRecoveryWorkflow.inspect(req.body))
    } catch (error) {
      if (error.status) {
        return res.status(error.status).json({ message: error.message })
      }
      console.error('Recovery session exchange failed:', error.message)
      return res.status(500).json({
        message: 'Unable to verify the reset link. Please try again.'
      })
    }
  })

  app.post('/api/auth/reset-password', rateLimit({ max: 10 }), async (req, res) => {
    try {
      return res.set('Cache-Control', 'no-store').json(await passwordRecoveryWorkflow.resetPassword(req.body))
    } catch (error) {
      if (error.status) {
        return res.status(error.status).json({ message: error.message })
      }
      console.error('Password reset failed:', error.message)
      return res.status(500).json({
        message: 'Unable to reset your password. Please try again.'
      })
    }
  })



}

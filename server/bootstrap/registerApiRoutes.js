import { registerPasswordRecoveryRoutes } from '../routes/passwordRecoveryRoutes.js'
import { registerCurrentUserRoutes } from '../routes/currentUserRoutes.js'
import { registerMembershipPlanRoutes } from '../routes/membershipPlanRoutes.js'
import { registerMemberUpdateRoutes } from '../routes/memberUpdateRoutes.js'
import { registerEquipmentRoutes } from '../routes/equipmentRoutes.js'
import { registerSettingsRoutes } from '../routes/gymSettingsRoutes.js'
import { registerProfileUpdateRoutes } from '../routes/profileUpdateRoutes.js'
import { registerChangePasswordRoutes } from '../routes/changePasswordRoutes.js'
import { registerActivityAndPaymentRoutes } from '../routes/activityPaymentRoutes.js'
import { createSupabaseAuthClient } from '../lib/authClient.js'
import { withMemberAccountLock } from '../lib/memberAccountLock.js'
import { accountRoutes } from '../routes/accounts.js'
import { scannerRoutes } from '../routes/scanner.js'
import { avatarRoutes } from '../routes/avatar.js'
import { memberRoutes } from '../routes/members.js'
import { demoAccountRoutes } from '../routes/demo-accounts.js'
import { reportRoutes } from '../routes/reports.js'
import { notificationRoutes } from '../routes/notifications.js'
import { acceptMemberTermsHandler, passwordLoginHandler } from '../routes/passwordLogin.js'
import { membershipRenewalRoutes } from '../routes/membershipRenewal.js'
import { memberRegistrationRoutes } from '../routes/memberRegistration.js'
import { eventRoutes } from '../routes/events.js'
import { analyticsRoutes } from '../routes/analytics.js'
import { motivationRoutes } from '../routes/motivation.js'
import { identityVerificationRoutes } from '../routes/identityVerification.js'

/** Route registration order is intentionally identical to the original server.js. */
export function registerApiRoutes(app, dependencies, config) {
  const {
    supabase, loadDatabase, loadAccount, saveDatabase,
    membershipRenewalWorkflow, memberRegistrationService, memberRegistrationWorkflow,
    adminNotifications, events,
    createSession, authenticate, authenticateEventStream, revokeSession, requireRole, rateLimit,
    availablePlan, publicAccount, validAccountInput, paymentMethod, emailPattern,
    passwordPolicy, passwordPolicyMessage, isRetiredPlan, jwtSecret: biometricJwtSecret,
    getEmailDelivery
  } = dependencies
  const { jwtSecret, isProduction, clientUrl } = config
  const { emitEvent } = events

  // Rocky's stream is scoped separately from ordinary API sessions.
  app.use('/api', eventRoutes({ authenticate, authenticateEventStream, events, jwtSecret, supabase, rateLimit }))

  app.use('/api', accountRoutes({
    authenticate, requireRole, rateLimit, loadAccount, supabase,
    createAuthClient: createSupabaseAuthClient,
    emitEvent
  }))
  app.use('/api', reportRoutes({ authenticate, requireRole, loadDatabase, supabase, rateLimit, emitEvent }))
  app.use('/api', analyticsRoutes({ authenticate, requireRole, supabase }))
  app.use('/api', motivationRoutes({ authenticate }))
  app.use('/api', notificationRoutes({
    authenticate, requireRole, rateLimit, notifications: adminNotifications, emitEvent
  }))

  app.use('/api', demoAccountRoutes({
    isProduction,
    loadDatabase,
    rateLimit,
    verifyPassword: async (email, password) => {
      const { error } = await createSupabaseAuthClient().auth.signInWithPassword({ email, password })
      return !error
    }
  }))
  app.use('/api', scannerRoutes({ loadAccount, authenticate, requireRole, rateLimit, jwtSecret, emitEvent }))

  app.use('/api', membershipRenewalRoutes({
    authenticate,
    requireRole,
    loadDatabase,
    withMemberAccountLock,
    availablePlan,
    paymentMethod,
    publicAccount,
    emitEvent,
    workflow: membershipRenewalWorkflow
  }))

  app.use('/api', identityVerificationRoutes({
    authenticate, requireRole, rateLimit, jwtSecret: biometricJwtSecret,
    supabase, loadAccount, createSession
  }))

  // Member management routes
  app.use('/api', memberRoutes({
    authenticate,
    requireRole,
    loadDatabase,
    publicAccount
  }))

  app.use('/api', memberRegistrationRoutes({
    authenticate,
    requireRole,
    loadDatabase,
    supabase,
    validAccountInput,
    paymentMethod,
    registrationService: memberRegistrationService,
    registrationWorkflow: memberRegistrationWorkflow,
    getEmailDelivery,
    rateLimit,
    clientUrl,
    emitEvent,
    publicAccount,
    loadAccount,
    jwtSecret
  }))

  app.use(
    '/api',
    avatarRoutes({ supabase, authenticate, requireRole, rateLimit })
  )

  // Legacy registration endpoint retired.
  // New member registration is handled by:
  // POST /api/admin/members
  // This endpoint remains temporarily to provide
  // a clear response to older API clients.
  app.post(
    '/api/auth/register',
    authenticate,
    requireRole('admin'),
    (_req, res) => {
      return res.status(410).json({
        message:
          'This registration endpoint has been retired. Use /api/admin/members.'
      })
    }
  )

  app.post('/api/auth/login', passwordLoginHandler({
    createAuthClient: createSupabaseAuthClient,
    supabase,
    loadAccount,
    createSession,
    readPasswordState: async email => {
      const { data, error } = await supabase.rpc('read_fitpulse_password_state', { p_email: email })
      if (error) throw error
      return data || { id: null, authVersion: null, busy: false }
    }
  }))
  app.post('/api/auth/member-terms', rateLimit({ max: 20, keyGenerator: req => req.body?.termsTicket }), acceptMemberTermsHandler({
    supabase,
    loadAccount,
    createSession
  }))

  registerPasswordRecoveryRoutes(app, { rateLimit, supabase, clientUrl, getEmailDelivery })

  registerCurrentUserRoutes(app, { authenticate, revokeSession, loadAccount, publicAccount, events })

  registerMembershipPlanRoutes(app, { authenticate, requireRole, supabase, isRetiredPlan })

  registerMemberUpdateRoutes(app, { authenticate, requireRole, loadDatabase, validAccountInput, passwordPolicy, passwordPolicyMessage, supabase, publicAccount, emitEvent })

  registerEquipmentRoutes(app, { authenticate, requireRole, loadDatabase, saveDatabase, supabase, emitEvent })

  registerSettingsRoutes(app, { authenticate, requireRole, loadDatabase, saveDatabase })

  registerProfileUpdateRoutes(app, {
    authenticate,
    validAccountInput,
    supabase,
    loadDatabase,
    publicAccount,
    rateLimit,
    createAuthClient: createSupabaseAuthClient,
    clientUrl,
    emailPattern,
    loadAccount,
    emitEvent
  })

  registerChangePasswordRoutes(app, { authenticate, rateLimit, passwordPolicy, passwordPolicyMessage, supabase, loadDatabase, saveDatabase, createAuthClient: createSupabaseAuthClient, createSession })

  registerActivityAndPaymentRoutes(app, { authenticate, requireRole, loadDatabase, supabase, paymentMethod, emitEvent })
}

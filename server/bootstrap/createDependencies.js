import { createSessionAuth } from '../middleware/sessionAuth.js'
import { createAdminNotificationService } from '../services/adminNotifications.js'
import { createFitPulseEvents } from '../services/fitPulseEvents.js'
import { MembershipService } from '../services/MembershipService.js'
import { MembershipRenewalWorkflow } from '../services/MembershipRenewalWorkflow.js'
import { MembershipRepository } from '../repositories/MembershipRepository.js'
import { MemberRegistrationService } from '../services/MemberRegistrationService.js'
import { MemberRegistrationWorkflow } from '../services/MemberRegistrationWorkflow.js'
import { MemberRegistrationRepository } from '../repositories/MemberRegistrationRepository.js'
import { AccountSeedRepository } from '../repositories/AccountSeedRepository.js'
import { AccountSeedWorkflow } from '../services/AccountSeedWorkflow.js'
import { SupabaseDatabaseGateway } from '../repositories/SupabaseDatabaseGateway.js'
import { generateTemporaryPassword } from '../lib/temporaryPassword.js'
import { passwordPolicy, passwordPolicyMessage } from '../../shared/passwordPolicy.js'
import { isRetiredPlan } from '../../shared/membershipPlans.js'
import { availablePlan, publicAccount, membershipStatus, addMembershipDays, validAccountInput, paymentMethod, emailPattern } from '../lib/accountRules.js'

export function createDependencies({ supabase, jwtSecret, isProduction }) {
  const databaseGateway = new SupabaseDatabaseGateway(supabase)
  const loadDatabase = (sections) => databaseGateway.loadDatabase(sections)
  const loadAccount = (id) => databaseGateway.loadAccount(id)
  const saveDatabase = (database) => databaseGateway.saveDatabase(database)

  const membershipService = new MembershipService()
  const membershipRepository = new MembershipRepository(supabase)
  const membershipRenewalWorkflow = new MembershipRenewalWorkflow({
    service: membershipService,
    repository: membershipRepository
  })

  const memberRegistrationService = new MemberRegistrationService({
    validAccountInput, paymentMethod, availablePlan
  })
  const memberRegistrationRepository = new MemberRegistrationRepository(supabase)
  const memberRegistrationWorkflow = new MemberRegistrationWorkflow({
    authAdmin: supabase.auth.admin,
    repository: memberRegistrationRepository,
    generateTemporaryPassword
  })
  const adminNotifications = createAdminNotificationService({ supabase, loadDatabase })
  const sessionStore = {
    async readAccount(userId, sessionId) {
      const { data, error } = await supabase.rpc('read_fitpulse_session_account', {
        p_user_id: userId,
        p_session_id: sessionId
      }).maybeSingle()
      if (error) throw error
      return data && {
        status: data.status,
        role: data.role,
        authVersion: data.auth_version,
        mustChangePassword: data.must_change_password
      }
    },
    async revoke(id, expiresAt) {
      const { error } = await supabase.rpc('revoke_fitpulse_session', {
        p_id: id,
        p_expires_at: new Date(expiresAt * 1000).toISOString()
      })
      if (error) throw error
    }
  }
  const {
    createSession, authenticate, authenticateEventStream, validateEventSession,
    revokeSession, requireRole, rateLimit
  } = createSessionAuth({ jwtSecret, membershipStatus, sessionStore })
  const events = createFitPulseEvents(supabase, validateEventSession)
  const accountSeedWorkflow = new AccountSeedWorkflow({
    repository: new AccountSeedRepository({ supabase, loadDatabase, saveDatabase }),
    isProduction, passwordPolicy, passwordPolicyMessage, availablePlan, addMembershipDays
  })

  return {
    supabase, databaseGateway, loadDatabase, loadAccount, saveDatabase,
    membershipRenewalWorkflow, memberRegistrationService, memberRegistrationWorkflow,
    adminNotifications, events,
    createSession, authenticate, authenticateEventStream, validateEventSession,
    revokeSession, requireRole, rateLimit,
    accountSeedWorkflow, jwtSecret, availablePlan, publicAccount, membershipStatus,
    addMembershipDays, validAccountInput, paymentMethod, emailPattern,
    passwordPolicy, passwordPolicyMessage, isRetiredPlan
  }
}


import { composeMemberName } from '../../shared/memberName.js'
import { duplicateMemberFields } from '../../shared/memberIdentity.js'

export class MemberRegistrationError extends Error {
  constructor(message, status = 400, field) {
    super(message)

    this.name = 'MemberRegistrationError'
    this.status = status
    this.field = field
  }
}

export class MemberRegistrationService {
  constructor({
    validAccountInput,
    paymentMethod,
    availablePlan
  }) {
    this.validAccountInput = validAccountInput
    this.paymentMethod = paymentMethod
    this.availablePlan = availablePlan
  }

  prepare({ body = {}, database }) {
    // 1. Validate basic member information.
    const validatedInput = this.validAccountInput(body)

    if (validatedInput.error) {
      throw new MemberRegistrationError(validatedInput.error, 400, validatedInput.field)
    }
    const input = validatedInput.firstName && validatedInput.lastName
      ? { ...validatedInput, name: composeMemberName(validatedInput.firstName, validatedInput.lastName) }
      : validatedInput

    // 2. Check whether payment recording is requested.
    const method = this.paymentMethod(body)
    const recordPayment = body.recordPayment === true

    if (recordPayment && !method) {
      throw new MemberRegistrationError(
        'Choose Cash or GCash for a recorded payment.', 400, 'method'
      )
    }

    // 3. Find an active membership plan.
    const planRecord = database.membershipPlans.find(
      (plan) => this.availablePlan(plan, input.plan)
    )

    if (!planRecord) {
      throw new MemberRegistrationError(
        `The ${input.plan} membership plan is not active in Supabase.`, 400, 'plan'
      )
    }

    // 4. Verify the configured payment method.
    if (
      recordPayment &&
      !database.paymentMethods.some(
        (item) =>
          String(item.method_name).trim().toLowerCase() ===
          String(method).toLowerCase()
      )
    ) {
      throw new MemberRegistrationError(
        `The ${method} payment method is not configured in Supabase.`, 400, 'method'
      )
    }

    // Repeat step-one checks at the API boundary; browser validation can be bypassed.
    const duplicates = duplicateMemberFields(database.accounts, input)
    const duplicateField = duplicates.email ? 'email' : duplicates.lastName ? 'lastName' : null
    if (duplicateField)
      throw new MemberRegistrationError(duplicates[duplicateField], 409, duplicateField)

    // 6. Return validated information.
    return {
      input,
      method,
      recordPayment,
      planRecord
    }
  }
}

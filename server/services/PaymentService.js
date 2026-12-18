
import { randomUUID } from 'node:crypto'
import {
  getMembershipPaymentMaximum,
  MIN_MEMBERSHIP_PAYMENT_AMOUNT
} from '../../shared/membershipPaymentLimits.js'

export class PaymentValidationError extends Error {
  constructor(message, status = 400) {
    super(message)
    this.name = 'PaymentValidationError'
    this.status = status
  }
}

export class PaymentService {
  constructor({ paymentMethod }) {
    this.paymentMethod = paymentMethod
  }

  // STEP 1: Validate the submitted payment information.
  validateInput(body = {}) {
    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body)
    ) {
      throw new PaymentValidationError(
        'Invalid payment information.'
      )
    }

    const memberId =
      typeof body.memberId === 'string'
        ? body.memberId.trim()
        : ''

    const amount = Number(body.amount)
    const method = this.paymentMethod(body)

    if (!method) {
      throw new PaymentValidationError(
        'Choose Cash or GCash for a recorded payment.'
      )
    }

    if (
      !Number.isFinite(amount) ||
      amount < MIN_MEMBERSHIP_PAYMENT_AMOUNT ||
      Math.abs(amount * 100 - Math.round(amount * 100)) > 0.000001
    ) {
      throw new PaymentValidationError(
        'Enter a payment amount of at least PHP 0.01 with no more than two decimal places.'
      )
    }

    return {
      memberId,
      amount,
      method
    }
  }

  // STEP 2: Validate the member, subscription and payment method.
  prepare({ input, database, processedByUserId }) {
    const { memberId, amount, method } = input

    const member = database.accounts.find(
      (account) => account.id === memberId
    )

    if (!member) {
      throw new PaymentValidationError(
        'Unknown member id.'
      )
    }

    const configuredMethod = (
      database.paymentMethods || []
    ).find(
      (item) =>
        String(item.method_name).toLowerCase() ===
        method.toLowerCase()
    )

    if (!configuredMethod?.method_id) {
      throw new PaymentValidationError(
        `The ${method} payment method is not configured in Supabase.`
      )
    }

    if (!member.subscriptionId) {
      throw new PaymentValidationError(
        'This member has no subscription. Renew the membership before recording a payment.',
        409
      )
    }

    const maximumAmount = getMembershipPaymentMaximum(
      member,
      database.membershipPlans
    )
    if (maximumAmount === null) {
      throw new PaymentValidationError(
        'The member’s current membership plan does not have a valid price.',
        409
      )
    }
    if (amount > maximumAmount) {
      throw new PaymentValidationError(
        `The payment cannot exceed the ${member.plan} membership price of PHP ${maximumAmount.toFixed(2)}.`
      )
    }

    // STEP 3: Prepare the payment record.
    const payment = {
      id: randomUUID(),
      memberId,
      memberName: member.name,
      amount,
      method,
      type: 'Membership',
      plan: member.plan,
      date: new Date().toISOString(),
      subscriptionId: member.subscriptionId,
      processedByUserId
    }

    return {
      payment,
      methodId: configuredMethod.method_id
    }
  }
}

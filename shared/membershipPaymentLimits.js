export const MIN_MEMBERSHIP_PAYMENT_AMOUNT = 0.01

export function getMembershipPaymentMaximum(member, plans = [], preferredPlanName = '') {
  const preferredName = String(preferredPlanName || '').trim().toLowerCase()
  const memberPlanName = String(member?.plan || '').trim().toLowerCase()
  const planId = member?.planId == null ? '' : String(member.planId)

  const planByPreferredName = preferredName
    ? plans.find((plan) => String(plan.plan_name || '').trim().toLowerCase() === preferredName)
    : null
  const planById = planId
    ? plans.find((plan) => String(plan.plan_id) === planId)
    : null
  const planByMemberName = memberPlanName
    ? plans.find((plan) => String(plan.plan_name || '').trim().toLowerCase() === memberPlanName)
    : null
  const price = Number(
    (planByPreferredName || planById || planByMemberName)?.price ?? member?.planPrice
  )

  if (!Number.isFinite(price) || price < MIN_MEMBERSHIP_PAYMENT_AMOUNT) return null
  return Math.round((price + Number.EPSILON) * 100) / 100
}

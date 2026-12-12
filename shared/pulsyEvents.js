// Share event wording between persisted API operations and local UI actions.
export const pulsyTitles = {
  memberCreated: 'New member created',
  memberDeleted: 'Member account deleted',
  expiring: 'Membership expiring',
  expired: 'Membership expired',
  equipmentAdded: 'Equipment added',
  equipmentUpdated: 'Equipment updated',
  equipmentBroken: 'Equipment out of service',
  deleted: 'Records deleted',
  payment: 'Payment recorded',
  qrCheckIn: 'QR check-in recorded',
  loginLocked: 'OOPS! Too many attempts',
  welcome: 'Welcome to FitPulse'
}

const pesos = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' })

export const pulsyEvents = {
  memberCreated: (name, memberId) => ({
    type: 'success',
    title: pulsyTitles.memberCreated,
    message: `${name} joined FitPulse.`,
    target: { section: 'Members', memberId }
  }),
  welcome: (name) => ({
    type: 'success',
    title: pulsyTitles.welcome,
    message: `${name ? `${name}, your` : 'Your'} membership is active.`,
    target: { section: 'Membership' }
  }),
  memberDeleted: (name) => ({
    type: 'success',
    title: pulsyTitles.memberDeleted,
    message: name ? `${name}’s account and history were removed.` : 'The member account and its history were removed.',
    target: { section: 'Members' }
  }),
  deleted: (label, count = 1) => ({
    type: 'info',
    title: pulsyTitles.deleted,
    message: `${count} ${label} ${count === 1 ? 'record was' : 'records were'} deleted.`,
    target: { section: 'Reports' }
  }),
  expiring: (name, days, date) => ({
    type: 'warning',
    title: pulsyTitles.expiring,
    message: `${name ? `${name}’s` : 'Your'} membership expires in ${days} ${days === 1 ? 'day' : 'days'}.`,
    target: { section: 'Notifications' },
    ...(date ? { membershipEnd: date } : {})
  }),
  expired: (name) => ({
    type: 'warning',
    title: pulsyTitles.expired,
    message: `${name ? `${name}’s` : 'Your'} membership has expired.`,
    target: { section: 'Notifications' }
  }),
  equipmentAdded: (item) => ({
    type: 'success',
    title: pulsyTitles.equipmentAdded,
    message: `${item} was added to Equipment.`,
    target: { section: 'Equipment' }
  }),
  equipmentUpdated: (item, detail, type = 'success') => ({
    type,
    title: pulsyTitles.equipmentUpdated,
    message: `${item}: ${detail}.`,
    target: { section: 'Equipment' }
  }),
  equipmentBroken: (item) => ({
    type: 'error',
    title: pulsyTitles.equipmentBroken,
    message: `${item} is out of service.`,
    target: { section: 'Equipment' }
  }),
  payment: (name, amount, method) => ({
    type: 'success',
    title: pulsyTitles.payment,
    message: `${name ? `${name} paid` : 'We received'} ${pesos.format(amount)} by ${method}.`,
    target: { section: 'Payments' }
  }),
  qrCheckIn: (name) => ({
    type: 'success',
    title: pulsyTitles.qrCheckIn,
    message: name ? `${name} checked in at FitPulse.` : 'Your FitPulse check-in was recorded.',
    target: { section: 'Attendance' }
  }),
  loginLocked: () => ({
    type: 'error',
    title: pulsyTitles.loginLocked,
    message: 'Please wait 1 minute before trying again.'
  })
}

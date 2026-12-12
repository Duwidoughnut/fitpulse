import { composeMemberName } from './memberName.js'

export const memberNameKey = name => String(name || '').trim().replace(/\s+/g, ' ').toLowerCase()

export function duplicateMemberFields(accounts, input) {
  const name = input.firstName && input.lastName
    ? composeMemberName(input.firstName, input.lastName) : input.name
  const errors = {}
  if (accounts.some(account => memberNameKey(account.name) === memberNameKey(name)))
    errors.lastName = 'An account with this full name already exists.'
  if (accounts.some(account => String(account.email || '').trim().toLowerCase() === input.email.trim().toLowerCase()))
    errors.email = 'An account with this email already exists.'
  return errors
}

import { randomUUID } from 'node:crypto'
import { gorillaEvents } from '../../shared/gorillaEvents.js'

export const isEventStaff = (role) => role === 'admin' || role === 'staff'

// Connections belong to a single running API instance. Emit only after persistence.
export function createFitPulseEvents(supabase, validateEventSession) {
  const clients = new Set()

  function subscribe(user, response) {
    const client = { user, response }
    clients.add(client)
    response.once('close', () => clients.delete(client))
    return () => validate(client)
  }

  function disconnect(client) {
    clients.delete(client)
    if (!client.response.destroyed && !client.response.writableEnded) client.response.end()
  }

  function disconnectSession(sessionId) {
    for (const client of clients) {
      if (client.user.jti === sessionId) disconnect(client)
    }
  }

  async function validate(client) {
    if (!clients.has(client) || client.response.writableEnded || client.response.destroyed) return false
    try {
      if (await validateEventSession(client.user)) return clients.has(client)
    } catch {
      // A notification must wait for access checks, even if the data service is unavailable.
    }
    disconnect(client)
    return false
  }

  async function broadcast(to, event, id) {
    const frame = `id: ${id}\ndata: ${JSON.stringify(event)}\n\n`
    const recipients = [...clients].filter(({ user }) =>
      to === 'admins' ? isEventStaff(user.role) : user.id === to?.userId
    )
    await Promise.all(recipients.map(async (client) => {
      if (!await validate(client)) return
      const { response } = client
      if (clients.has(client) && !response.writableEnded && !response.destroyed && !response.write(frame)) {
        // A stalled client can reconnect without buffering alerts indefinitely.
        response.destroy()
      }
    }))
  }

  async function emitEvent({ to, databaseEvent = false }, event, id = randomUUID()) {
    if (!supabase) {
      await broadcast(to, event, id)
      return id
    }
    if (databaseEvent) {
      // Migration 048 saved this business event in the same database transaction.
      await broadcast(to, { eventType: 'inbox_refresh' }, id)
      return
    }
    try {
      const { data: receivedAt, error } = await supabase.rpc('insert_rocky_notification', {
        p_id: id, p_staff: to === 'admins', p_user: to?.userId ?? null, p_event: event
      })
      if (error) throw error
      if (receivedAt) await broadcast(to, { ...event, receivedAt }, id)
    } catch (error) {
      console.error('Pulsy could not save a notification:', error.code || 'DATABASE_ERROR')
      throw error
    }
    return id
  }

  return { subscribe, emitEvent, disconnectSession }
}

export async function emitPayment(emitEvent, { memberId, memberName, amount, method }) {
  if (!emitEvent) return
  await Promise.all([
    emitEvent({ to: 'admins', databaseEvent: true }, gorillaEvents.payment(memberName, amount, method)),
    emitEvent({ to: { userId: memberId }, databaseEvent: true }, gorillaEvents.payment(null, amount, method))
  ])
}

export async function emitDeletion(emitEvent, actor, deleted, { to = 'admins', section = 'Reports' } = {}) {
  if (!emitEvent) return
  return emitEvent({ to, databaseEvent: true }, {
    type: 'info', eventType: 'deletion', title: 'Records deleted',
    message: deleted.name ? `${deleted.name} deleted.` : `${deleted.count ?? 1} ${deleted.kind} ${deleted.count === 1 || deleted.count === undefined ? 'record was' : 'records were'} deleted.`,
    actor: { id: actor.id, role: actor.role }, deleted,
    timestamp: new Date().toISOString(), target: { section }
  })
}

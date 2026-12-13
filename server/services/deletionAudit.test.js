import test from 'node:test'
import assert from 'node:assert/strict'
import { MemberDeletionWorkflow } from './MemberDeletionWorkflow.js'
import { ReportRepository } from '../repositories/ReportRepository.js'

test('record deletion uses the atomic audit function and authenticated actor', async () => {
  let args
  const repository = new ReportRepository({ supabase: { rpc: async (name, input) => {
    assert.equal(name, 'delete_fitpulse_record_audited'); args = input
    return { data: { id: 'payment' } }
  } } })
  await repository.deleteRecord({ collection: {}, kind: 'payments', id: 'payment', actorId: 'admin' })
  assert.deepEqual(args, { p_actor_id: 'admin', p_kind: 'payments', p_id: 'payment' })
})

test('account deletion cannot start when durable audit intent is unavailable', async () => {
  let deleted = false
  const workflow = new MemberDeletionWorkflow({ service: { validate() {} }, repository: {
    checkDeletionReady: async () => {}, beginDeletion: async () => { throw new Error('Audit unavailable') },
    deleteAuthUser: async () => { deleted = true }
  } })
  await assert.rejects(workflow.execute({ account: { id: 'member' }, actorId: 'admin', manual: true }), /Audit unavailable/)
  assert.equal(deleted, false)
})

test('storage failure cancels the same actor’s pending intent before Auth deletion', async () => {
  const calls = []
  const workflow = new MemberDeletionWorkflow({ service: { validate() {} }, repository: {
    checkDeletionReady: async () => {}, beginDeletion: async () => 'operation',
    listAvatarPaths: async () => { throw new Error('Storage unavailable') },
    cancelDeletion: async (...args) => calls.push(args), deleteAuthUser: async () => calls.push('deleted')
  } })
  await assert.rejects(workflow.execute({ account: { id: 'member' }, actorId: 'admin', manual: true }), /Storage unavailable/)
  assert.deepEqual(calls, [['admin', 'operation']])
})

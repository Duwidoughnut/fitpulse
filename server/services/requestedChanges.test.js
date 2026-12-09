import assert from 'node:assert/strict'
import test from 'node:test'
import { AttendanceService } from './AttendanceService.js'
import { AttendanceWorkflow } from './AttendanceWorkflow.js'
import { MemberDeletionWorkflow } from './MemberDeletionWorkflow.js'
import { MemberDeletionService } from './MemberDeletionService.js'
import { accountRoutes } from '../routes/accounts.js'
import { AttendanceRepository } from '../repositories/AttendanceRepository.js'
import jwt from 'jsonwebtoken'

test('attendance only succeeds when storage confirms a record', () => {
  const service = new AttendanceService({ qrSecret: 'test' })
  assert.equal(service.formatResult({ result_code: 'CHECK_IN_RECORDED', attendance_id: 'one' }, { name: 'Member' }).status, 201)
  assert.throws(() => service.formatResult({ result_code: 'UNKNOWN' }, { name: 'Member' }), { code: 'CHECK_IN_UNAVAILABLE' })
  assert.throws(() => service.formatResult({ result_code: 'CHECK_IN_RECORDED' }, { name: 'Member' }), { code: 'CHECK_IN_UNAVAILABLE' })
})

test('member QR payload expires with the membership and uses an opaque reference', () => {
  const service = new AttendanceService({ qrSecret: 'test' })
  const now = Date.UTC(2026, 0, 1)
  const membershipEnd = new Date(now + 30 * 86_400_000).toISOString()
  const { token, claims, expiresAt } = service.issueQr({
    id: '12345678-1234-4234-8234-123456789abc', role: 'member', status: 'active',
    membershipStart: new Date(now - 86_400_000).toISOString(),
    membershipEnd, authVersion: 2
  }, now)
  assert.equal(token.length, 22)
  assert.equal(service.isOpaqueQr(token), true)
  assert.equal(claims.exp, Math.floor(Date.parse(membershipEnd) / 1000))
  assert.equal(expiresAt, claims.exp * 1000)
  assert.ok(expiresAt <= Date.parse(membershipEnd))
  assert.ok(Date.parse(membershipEnd) - expiresAt < 1000)
  assert.equal(service.verifyQrReference({
    member_id: claims.sub, qr_token_id: claims.jti,
    issued_at: new Date(claims.iat * 1000).toISOString(),
    expires_at: new Date(claims.exp * 1000).toISOString(),
    membership_start: new Date(claims.ms).toISOString(),
    membership_end: new Date(claims.me).toISOString(), auth_version: claims.av
  }, now).jti, claims.jti)
})

test('member QR claims cannot extend past the membership expiry', () => {
  const service = new AttendanceService({ qrSecret: 'test' })
  const now = Date.UTC(2026, 0, 1)
  const issuedAt = Math.floor(now / 1000)
  const membershipEnd = now + 30 * 86_400_000
  const token = jwt.sign({
    sub: 'member', jti: '12345678-1234-4234-8234-123456789abc',
    iat: issuedAt, exp: Math.floor(membershipEnd / 1000) + 1,
    ms: now - 86_400_000, me: membershipEnd, av: 0
  }, 'test', {
    algorithm: 'HS256', issuer: 'fitpulse-member-pass', audience: 'fitpulse-scanner'
  })
  assert.throws(() => service.verifyQr(token, now), { code: 'QR_INVALID_OR_EXPIRED' })
})

test('legacy signed member QR remains valid during rollout', () => {
  const service = new AttendanceService({ qrSecret: 'test' })
  const now = Date.UTC(2026, 0, 1)
  const issuedAt = Math.floor(now / 1000)
  const jti = '12345678-1234-4234-8234-123456789abc'
  const token = jwt.sign({
    sub: 'member', jti, iat: issuedAt, exp: issuedAt + 120,
    ms: now - 86_400_000, me: now + 30 * 86_400_000, av: 2
  }, 'test', {
    algorithm: 'HS256', issuer: 'fitpulse-member-pass', audience: 'fitpulse-scanner'
  })

  assert.equal(service.verifyQr(token, now).jti, jti)
})

test('short QR reference lookup hashes the code before querying storage', async () => {
  const { createHash } = await import('node:crypto')
  const token = 'abcdefghijklmnopqrstuv'
  let tableName
  let lookupHash
  const row = { member_id: 'member' }
  const query = {
    select() { return this },
    eq(field, value) { assert.equal(field, 'token_hash'); lookupHash = value; return this },
    async maybeSingle() { return { data: row, error: null } }
  }
  const repository = new AttendanceRepository({
    supabase: { from(name) { tableName = name; return query } },
    loadAccount: async () => null
  })

  assert.equal(await repository.findQrReference(token), row)
  assert.equal(tableName, 'fitpulse_qr_references')
  assert.equal(lookupHash, createHash('sha256').update(token).digest('hex'))
})

test('opaque QR check-in resolves its reference before repeating existing membership checks', async () => {
  const calls = []
  const claims = { sub: 'member', jti: 'qr' }
  const workflow = new AttendanceWorkflow({
    service: {
      validateScan() {}, isOpaqueQr: () => true,
      verifyQrReference: (record) => { calls.push(['resolve', record]); return claims },
      validateMembership: (member) => calls.push(['membership', member.id]),
      formatResult: () => ({ status: 201, body: { allowed: true } })
    },
    repository: {
      findQrReference: async (token) => { calls.push(['lookup', token]); return { member_id: 'member' } },
      findMember: async (id) => ({ id }),
      recordCheckIn: async () => ({})
    }
  })
  assert.equal((await workflow.execute({ qrToken: 'abcdefghijklmnopqrstuv' })).body.allowed, true)
  assert.deepEqual(calls.map(([name]) => name), ['lookup', 'resolve', 'membership'])
})

test('a notification failure cannot hide a saved attendance record', async () => {
  const workflow = new AttendanceWorkflow({
    service: { validateScan() {}, verifyQr: () => ({ sub: 'member', jti: 'qr' }),
      validateMembership() {}, formatResult: () => ({ status: 201, body: { allowed: true } }) },
    repository: { findMember: async () => ({ id: 'member' }), recordCheckIn: async () => ({}) },
    onRecorded() { throw new Error('notification failed') }
  })
  assert.equal((await workflow.execute({})).body.allowed, true)
})

test('manual deletion validates the target while automatic deletion stays disabled', async () => {
  const calls = []
  const workflow = new MemberDeletionWorkflow({ service: new MemberDeletionService(), repository: {
    checkDeletionReady: async () => calls.push('ready'), listAvatarPaths: async () => [],
    deleteAuthUser: async (id) => calls.push(id)
  } })
  const member = { id: 'member', authUserId: 'auth-member', role: 'user' }
  await assert.rejects(workflow.execute({ account: member }), { code: 'PERMANENT_MEMBER_DELETION_DISABLED' })
  await assert.rejects(workflow.execute({ account: { ...member, role: 'admin' }, manual: true }), { status: 403 })
  await workflow.execute({ account: member, manual: true })
  assert.deepEqual(calls, ['ready', 'auth-member'])
})

test('admin deletion requires confirmation and password before deleting a member', async () => {
  const admin = { id: 'admin', role: 'admin', status: 'active', email: 'admin@test.local', authUserId: 'auth-admin' }
  const member = { id: 'member', role: 'user', authUserId: 'auth-member' }
  const removed = []
  const supabase = {
    rpc: async () => ({ data: true }),
    storage: { from: () => ({ list: async () => ({ data: [] }) }) },
    auth: { admin: { deleteUser: async (id) => { removed.push(id); return {} } } }
  }
  const createAuthClient = () => ({ auth: { signInWithPassword: async ({ password }) =>
    password === 'correct' ? { data: { user: { id: 'auth-admin' } } } : { error: { code: 'invalid_credentials' } } } })
  const router = accountRoutes({ authenticate() {}, requireRole: () => () => {}, rateLimit: () => () => {},
    loadAccount: async (id) => id === admin.id ? admin : member, supabase, createAuthClient })
  const handler = router.stack.find((layer) => layer.route?.path === '/admin/members/:id').route.stack.at(-1).handle
  const run = async (body) => {
    const response = { statusCode: 200, status(code) { this.statusCode = code; return this },
      json(value) { this.body = value; return this } }
    await handler({ body, params: { id: member.id }, user: { id: admin.id } }, response)
    return response.statusCode
  }
  assert.equal(await run({ confirmation: 'wrong', currentPassword: 'correct' }), 400)
  assert.equal(await run({ confirmation: 'DELETE', currentPassword: 'wrong' }), 401)
  assert.deepEqual(removed, [])
  assert.equal(await run({ confirmation: 'DELETE', currentPassword: 'correct' }), 200)
  assert.deepEqual(removed, ['auth-member'])
})

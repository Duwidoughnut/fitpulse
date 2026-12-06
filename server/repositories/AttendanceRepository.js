
import { AttendanceError } from '../services/AttendanceService.js'
import { createHash } from 'node:crypto'

export class AttendanceRepository {
  constructor({ supabase, loadAccount }) {
    this.supabase = supabase
    this.loadAccount = loadAccount
  }

  // STEP 1: Retrieve the member account.
  async findMember(memberId) {
    return this.loadAccount(memberId)
  }

  async findQrReference(token) {
    const tokenHash = createHash('sha256').update(token).digest('hex')
    try {
      const { data, error } = await this.supabase
        .from('fitpulse_qr_references')
        .select('member_id, qr_token_id, issued_at, expires_at, membership_start, membership_end, auth_version')
        .eq('token_hash', tokenHash)
        .maybeSingle()
      if (error) throw error
      return data
    } catch {
      throw new AttendanceError('CHECK_IN_UNAVAILABLE', 'Attendance storage is unavailable. Please try again.', 503)
    }
  }

  // STEP 2: Record the check-in using PostgreSQL RPC.
  async recordCheckIn({
    member,
    source,
    deviceId,
    requestId,
    qrTokenId,
    qrExpiresAt,
    membershipStart,
    membershipEnd,
    authVersion
  }) {
    let response

    try {
      response = await this.supabase.rpc(
        'record_fitpulse_single_use_checkin',
        {
          p_member_id: member.id,
          p_member_name: member.name,
          p_source: source,
          p_device_id: deviceId,
          p_request_id: requestId,
          p_qr_token_id: qrTokenId,
          p_qr_expires_at: new Date(qrExpiresAt).toISOString(),
          p_membership_start: new Date(membershipStart).toISOString(),
          p_membership_end: new Date(membershipEnd).toISOString(),
          p_auth_version: authVersion
        }
      )
    } catch {
      throw new AttendanceError(
        'CHECK_IN_UNAVAILABLE',
        'Attendance storage is unavailable. Please try again.',
        503
      )
    }

    if (response?.error || !response?.data?.[0]) {
      throw new AttendanceError(
        'CHECK_IN_UNAVAILABLE',
        'Attendance storage is unavailable. Please try again.',
        503
      )
    }

    return response.data[0]
  }
}

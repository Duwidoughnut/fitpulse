
export class AttendanceWorkflow {
  constructor({ service, repository, onRecorded }) {
    this.service = service
    this.repository = repository
    this.onRecorded = onRecorded
  }

  // Coordinate a scanner check-in from start to finish.
  async execute({
    qrToken,
    requestId,
    deviceId,
    source
  }) {
    // STEP 1: Validate the scanner request.
    this.service.validateScan({
      qrToken,
      requestId,
      deviceId
    })

    // STEP 2: Verify QR token authenticity.
    const claims = this.service.isOpaqueQr?.(qrToken)
      ? this.service.verifyQrReference(await this.repository.findQrReference(qrToken))
      : this.service.verifyQr(qrToken)

    // STEP 3: Retrieve the member.
    const member =
      await this.repository.findMember(claims.sub)

    // STEP 4: Confirm membership eligibility.
    this.service.validateMembership(
      member,
      claims
    )

    // STEP 5: Record attendance through Supabase.
    const result =
      await this.repository.recordCheckIn({
        member,
        source,
        deviceId,
        requestId,
        qrTokenId: claims.jti,
        qrExpiresAt: claims.exp * 1000,
        membershipStart: claims.ms,
        membershipEnd: claims.me,
        authVersion: claims.av
      })

    // STEP 6: Return the attendance result.
    const formatted = this.service.formatResult(
      result,
      member,
      claims.exp * 1000 // The database also checks expiry when recording the scan.
    )
    // Replayed scanner requests already have an attendance record.
    if (formatted.status === 201) {
      try {
        await this.onRecorded?.(member)
      } catch (error) {
        console.error('Attendance notification failed:', error.code || error.name)
      }
    }
    return formatted
  }
}

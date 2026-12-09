import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const script = join(dirname(fileURLToPath(import.meta.url)), '..', 'biometrics', 'verify.py')
const workerTimeoutMs = 90_000
const maxOutputBytes = 250_000

export class BiometricError extends Error {
  constructor(message, code = 'VERIFICATION_FAILED', status = 422) {
    super(message)
    this.code = code
    this.status = status
  }
}

/** Raw images and biometric templates are never written to files or application logs. */
export function verifyBiometric(payload) {
  return new Promise((resolve, reject) => {
    const configuredPython = String(process.env.FITPULSE_BIOMETRIC_PYTHON || '').trim().replace(/^['"]|['"]$/g, '')
    const windowsPathOnLinux = process.platform !== 'win32' && /^[a-z]:[\\/]/i.test(configuredPython)
    const configuredIsPath = /[\\/]/.test(configuredPython)
    const configuredPythonUsable = Boolean(configuredPython) && !windowsPathOnLinux &&
      (!configuredIsPath || existsSync(configuredPython))
    // Ignore local Windows paths accidentally copied into Render's Linux env.
    // Prefer the Docker image venv, then the platform's normal interpreter.
    const linuxVenvPython = process.platform !== 'win32' && existsSync('/opt/venv/bin/python')
      ? '/opt/venv/bin/python'
      : ''
    const command = configuredPythonUsable
      ? configuredPython
      : linuxVenvPython || (process.platform === 'win32' ? 'py' : 'python3')
    const args = [
      ...(!configuredPythonUsable && process.platform === 'win32' ? ['-3'] : []),
      script
    ]
    const worker = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })
    const outputChunks = []
    let outputBytes = 0
    let timedOut = false
    let outputTooLarge = false
    let settled = false
    let workerStage = 'startup'
    let stderrRemainder = ''

    const rejectOnce = error => {
      if (settled) return
      settled = true
      reject(error)
    }
    const resolveOnce = result => {
      if (settled) return
      settled = true
      resolve(result)
    }

    const timer = setTimeout(() => {
      timedOut = true
      worker.kill()
    }, workerTimeoutMs)

    worker.on('error', error => {
      clearTimeout(timer)
      console.error('Biometric worker could not start:', error.code || error.name || 'spawn_error')
      rejectOnce(new BiometricError('Biometric Python service is unavailable.', 'BIOMETRIC_UNAVAILABLE', 503))
    })
    worker.stdout.on('data', data => {
      if (outputTooLarge) return
      outputBytes += data.length
      if (outputBytes > maxOutputBytes) {
        outputTooLarge = true
        worker.kill()
        return
      }
      outputChunks.push(data)
    })
    // Drain stderr but retain only Python's fixed, non-sensitive stage markers.
    worker.stderr.on('data', data => {
      const lines = (stderrRemainder + data.toString('utf8')).split(/\r?\n/)
      stderrRemainder = (lines.pop() || '').slice(-128)
      for (const line of lines) {
        const match = /^FITPULSE_STAGE:([a-z0-9_]{1,40})$/.exec(line)
        if (match) workerStage = match[1]
      }
    })
    worker.on('close', (code, signal) => {
      clearTimeout(timer)
      if (settled) return

      if (timedOut) {
        console.error('Biometric worker timed out:', { timeoutMs: workerTimeoutMs, stage: workerStage, exitCode: code, signal: signal || null })
        rejectOnce(new BiometricError('Biometric verification timed out. Please try again.', 'BIOMETRIC_TIMEOUT', 503))
        return
      }
      if (outputTooLarge) {
        console.error('Biometric worker output exceeded limit:', { maxOutputBytes, exitCode: code, signal: signal || null })
        rejectOnce(new BiometricError('Biometric worker returned an oversized response.', 'BIOMETRIC_UNAVAILABLE', 503))
        return
      }

      const output = Buffer.concat(outputChunks).toString('utf8').trim()
      const exitDetail = signal ? 'signal ' + signal : 'exit code ' + (code ?? 'unknown')
      let result
      try {
        result = JSON.parse(output)
        if (!result || typeof result !== 'object' || Array.isArray(result))
          throw new TypeError('Expected a JSON object')
      } catch {
        console.error('Biometric worker returned no valid JSON:', {
          exitCode: code,
          signal: signal || null,
          outputBytes
        })
        const responseState = output ? 'an invalid response' : 'no response'
        rejectOnce(new BiometricError(
          'Biometric worker exited with ' + responseState + ' (' + exitDetail + '). Check the Render logs.',
          'BIOMETRIC_UNAVAILABLE',
          503
        ))
        return
      }

      if (code !== 0 || result.error) {
        const unavailable = code !== 0 ||
          result.code === 'OCR_TIMEOUT' ||
          result.code === 'VERIFICATION_UNAVAILABLE' ||
          result.code === 'BIOMETRIC_UNAVAILABLE'
        if (result.code === 'OCR_TIMEOUT')
          console.error('Biometric OCR exceeded its processing budget.')
        rejectOnce(new BiometricError(
          result.error || 'Biometric worker failed (' + exitDetail + ').',
          result.code || 'BIOMETRIC_WORKER_FAILED',
          unavailable ? 503 : 422
        ))
        return
      }
      resolveOnce(result)
    })
    worker.stdin.on('error', () => {})
    worker.stdin.end(JSON.stringify(payload))
  })
}

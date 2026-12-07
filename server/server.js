import { createFitPulseApp } from './bootstrap/createFitPulseApp.js'
import { checkSessionDatabase } from './bootstrap/checkSessionDatabase.js'
import { supabase } from './lib/supabase.js'

const { app, port, accountSeedWorkflow, startReminders, startRockyAlerts } = createFitPulseApp()
let server
let shutdownStarted = false

function handleShutdown(signal) {
  if (shutdownStarted) return
  shutdownStarted = true
  console.log('FitPulse API received ' + signal + '; shutting down gracefully.')

  if (!server) {
    process.exit(0)
    return
  }

  const shutdownTimer = setTimeout(() => {
    console.error('FitPulse API shutdown deadline reached; closing remaining connections.')
    server.closeAllConnections?.()
  }, 25_000)
  shutdownTimer.unref()

  server.close(error => {
    clearTimeout(shutdownTimer)
    if (error) {
      console.error('FitPulse API shutdown failed:', error.code || error.name || 'shutdown_error')
      process.exitCode = 1
    } else {
      console.log('FitPulse API shutdown complete.')
    }
  })
}

process.once('SIGTERM', () => handleShutdown('SIGTERM'))
process.once('SIGINT', () => handleShutdown('SIGINT'))

export const serverReady = checkSessionDatabase(supabase)
  .then(() => accountSeedWorkflow.run())
  .then(() => {
    server = app.listen(port, () => {
      console.log('FitPulse API listening on ' + port)
      server.once('close', startRockyAlerts())
      try {
        server.once('close', startReminders())
      } catch (error) {
        // A mail configuration problem must leave the rest of the API available.
        console.error('Automatic membership reminders paused:', error.message)
      }
    })
    return server
  })
  .catch((error) => {
    console.error('Failed to start FitPulse API:', error.message)
    process.exit(1)
  })

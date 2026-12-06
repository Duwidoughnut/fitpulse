import { createFitPulseApp } from './bootstrap/createFitPulseApp.js'
import { checkSessionDatabase } from './bootstrap/checkSessionDatabase.js'
import { supabase } from './lib/supabase.js'

const { app, port, accountSeedWorkflow, startReminders, startRockyAlerts } = createFitPulseApp()

export const serverReady = checkSessionDatabase(supabase)
  .then(() => accountSeedWorkflow.run())
  .then(() => {
    const server = app.listen(port, () => {
      console.log(`FitPulse API listening on ${port}`)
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

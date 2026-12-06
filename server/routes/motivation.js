import { Router } from 'express'
import { dailyQuote } from '../services/motivation.js'

export function motivationRoutes({ authenticate }) {
  const router = Router()
  router.get('/motivation', authenticate, (_req, res) => {
    res.set('Cache-Control', 'no-store').json(dailyQuote())
  })
  return router
}

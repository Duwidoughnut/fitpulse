import { Router } from 'express'
import { AnalyticsRepository } from '../repositories/AnalyticsRepository.js'
import { DashboardService } from '../services/DashboardService.js'
import { AnalyticsService } from '../services/AnalyticsService.js'

export function analyticsRoutes({
  authenticate,
  requireRole,
  supabase,
  service = new AnalyticsService(new AnalyticsRepository(supabase)),
  dashboard = new DashboardService(supabase)
}) {
  const router = Router()
  // RBAC runs before any database access. Never cache private admin aggregates.
  router.use('/analytics', authenticate, requireRole('admin'), (_req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })

  // GET /api/analytics/attendance: QR scanner check-ins for this Manila week.
  router.get('/analytics/attendance', async (_req, res) => res.json(await service.attendance()))

  // GET /api/analytics/membership-status: one latest subscription per member.
  router.get('/analytics/membership-status', async (_req, res) =>
    res.json(await service.membershipStatus())
  )

  // GET /api/analytics/revenue: successful payments in six Manila calendar months.
  router.get('/analytics/revenue', async (_req, res) => res.json(await service.revenue()))

  // GET /api/analytics/payments: all-time Cash / GCash share by successful payment count.
  router.get('/analytics/payments', async (_req, res) => res.json(await service.payments()))

  const dashboardRoutes = {
    timeline: 'timeline',
    growth: 'growth',
    qr: 'qr',
    'monthly-payments': 'monthlyPayments'
  }
  for (const [path, method] of Object.entries(dashboardRoutes)) {
    router.get('/analytics/' + path, async (_req, res) => res.json(await dashboard[method]()))
  }

  router.use('/analytics', (error, req, res, _next) => {
    console.error('Dashboard query failed:', req.path, error.cause?.code || error.name)
    res.status(503).json({ message: 'Unable to load dashboard data. Please try again.' })
  })
  return router
}

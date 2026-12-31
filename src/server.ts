import { channelRoutes } from './channel/routes.js'
import { portalRoutes } from './routes/portal.js'
import {registerOrders} from './partners/orders.js'
import { startPartnerChecks } from './partners/verify.js'
import { restoreExchange } from './report/pricing/exchange.js'
import {startPriceRefresh} from './report/pricing/retrieve.js'
import cors from '@fastify/cors'
import helmet from '@fastify/helmet'
import multipart from '@fastify/multipart'
import Fastify from 'fastify'
import { config } from './config.js'
import { closePool } from './db/pool.js'
import { registerProfessionalReportSubmissionRoutes } from './routes/professionalReportSubmissions.js'
import { registerReportSubmissionRoutes } from './routes/reportSubmissions.js'
import { registerPatientSubmissionRoutes } from './routes/patientSubmissions.js'
import { registerConsultationAdminRoutes } from './routes/consultationAdmin.js'
import { registerExpertReviewRoutes } from './routes/expertReview.js'
import { registerContactAnalyticsRoutes } from './routes/contactAnalytics.js'
import { closeAnalyticsPool } from './analytics/store.js'

const app = Fastify({
  logger: true,
  trustProxy: ['127.0.0.1', '::1'],
  connectionTimeout: config.httpRequestTimeoutMs,
  requestTimeout: config.httpRequestTimeoutMs,
})

await app.register(helmet)
await app.register(cors, {
  credentials: true,
  origin: config.corsOrigin.split(',').map((origin) => origin.trim()),
})
await app.register(multipart, {
  limits: {
    fileSize: 50 * 1024 * 1024,
    files: 20,
  },
})

app.get('/health', async () => ({ ok: true }))

await registerOrders(app)
await registerReportSubmissionRoutes(app)
await registerProfessionalReportSubmissionRoutes(app)
await registerPatientSubmissionRoutes(app)
await registerConsultationAdminRoutes(app)
await registerExpertReviewRoutes(app)
await registerContactAnalyticsRoutes(app)
await app.register(channelRoutes)
await app.register(portalRoutes)

let stopPartnerChecks = () => {}
let stopPriceRefresh=()=>{}
let shuttingDown = false

const shutdown = async () => {
  if (shuttingDown) return
  shuttingDown = true
  app.log.info('Shutting down server...')
  stopPartnerChecks()
  stopPriceRefresh()
  await app.close()
  await closePool()
  await closeAnalyticsPool()
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)

await restoreExchange()
await app.listen({ port: config.port, host: config.host })

stopPriceRefresh=startPriceRefresh()
stopPartnerChecks = startPartnerChecks()

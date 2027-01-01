import type { FastifyPluginAsync } from 'fastify'
import rateLimit from '@fastify/rate-limit'
import { allowedOrigin, myServices, reportIdentity, signOut } from '../channel/portal.js'

export const portalRoutes: FastifyPluginAsync = async app => {
  await app.register(rateLimit, { global: false })
  app.addHook('onRequest', async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store')
    if (!allowedOrigin(request) || (request.method === 'POST' && request.headers['x-hy'] !== '1')) {
      return reply.code(403).send({ error: 'INVALID_ORIGIN' })
    }
  })
  app.get('/api/portal/identity',request=>reportIdentity(request))
  app.get('/api/portal/me', request => myServices(request))
  app.post('/api/portal/logout', async (request, reply) => {
    await signOut(request, reply)
    return { signedIn: false }
  })
}

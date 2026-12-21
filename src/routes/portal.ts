import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto'
import type { FastifyPluginAsync } from 'fastify'
import rateLimit from '@fastify/rate-limit'
import nodemailer from 'nodemailer'
import { z } from 'zod'
import { hash, transact } from '../channel/db.js'
import { allowedOrigin, confirmBrowser, myServices, patientAccount, portalCookie, readCookie, signOut } from '../channel/portal.js'

const challengeCookie = 'hy_email_challenge'
const identity = z.object({ email: z.string().trim().max(160).email().toLowerCase() })
const verification = identity.extend({ code: z.string().regex(/^\d{6}$/) })

async function deliverCode(email: string, code: string) {
  const url = process.env.PORTAL_SMTP_URL
  const from = process.env.PORTAL_MAIL_FROM
  if (!url || !from) throw new Error('Email delivery is not configured')
  const smtp = nodemailer.createTransport(url, { disableFileAccess: true, disableUrlAccess: true })
  try {
    await smtp.sendMail({
      from, to: email, subject: 'Univadoc · Email verification / 邮箱验证',
      text: `Your Univadoc code is ${code}. It expires in 10 minutes. Do not share it.\n寰宇云医验证码 ${code}，10 分钟内有效，请勿转发。`,
    })
  } finally {
    smtp.close()
  }
}

export const portalRoutes: FastifyPluginAsync<{ sendCode?: typeof deliverCode }> = async (app, options) => {
  await app.register(rateLimit, { global: false })
  app.addHook('onRequest', async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store')
    if (!allowedOrigin(request) || (request.method === 'POST' && request.headers['x-hy'] !== '1')) {
      return reply.code(403).send({ error: 'INVALID_ORIGIN' })
    }
  })
  app.get('/api/portal/me', request => myServices(request))
  app.post('/api/portal/logout', async (request, reply) => {
    await signOut(request, reply)
    reply.header('Set-Cookie', portalCookie(challengeCookie, '', 0))
    return { signedIn: false }
  })
  app.post('/api/portal/code', {
    bodyLimit: 1024, config: { rateLimit: { max: 10, timeWindow: 600000 } },
  }, async (request, reply) => {
    const body = identity.safeParse(request.body)
    if (!body.success) return reply.code(400).send({ error: 'INVALID_EMAIL' })
    const { email } = body.data
    const challenge = randomBytes(32).toString('hex')
    const code = String(randomInt(1000000)).padStart(6, '0')
    const sent = await transact(async db => {
      await db.sql.query(`DELETE FROM portal_email_codes WHERE sent_at < now()-interval '10 minutes'`)
      const result = await db.sql.query(
        `INSERT INTO portal_email_codes(email,challenge,digest) VALUES ($1,$2,$3)
         ON CONFLICT(email) DO UPDATE SET challenge=excluded.challenge,digest=excluded.digest,
           attempts=0,sent_at=now() WHERE portal_email_codes.sent_at <= now()-interval '60 seconds'`,
        [email, hash(challenge), hash(challenge + code)],
      )
      return Boolean(result.rowCount)
    })
    if (!sent) return reply.code(429).send({ error: 'TRY_LATER' })
    try {
      await (options.sendCode || deliverCode)(email, code)
    } catch {
      await transact(db => db.sql.query('DELETE FROM portal_email_codes WHERE challenge=$1', [hash(challenge)]))
      return reply.code(503).send({ error: 'EMAIL_UNAVAILABLE' })
    }
    reply.header('Set-Cookie', portalCookie(challengeCookie, challenge, 600))
    return { sent: true }
  })
  app.post('/api/portal/verify', {
    bodyLimit: 1024, config: { rateLimit: { max: 20, timeWindow: 600000 } },
  }, async (request, reply) => {
    const body = verification.safeParse(request.body)
    const challenge = readCookie(request, challengeCookie)
    if (!body.success || !challenge) return reply.code(400).send({ error: 'INVALID_CODE' })
    const { email, code } = body.data
    const login = await transact(async db => {
      const result = await db.sql.query(
        `UPDATE portal_email_codes SET attempts=attempts+1
         WHERE email=$1 AND challenge=$2 AND attempts<5 AND sent_at>now()-interval '10 minutes'
         RETURNING digest`, [email, hash(challenge)],
      )
      if (!result.rowCount || !timingSafeEqual(Buffer.from(result.rows[0].digest), Buffer.from(hash(challenge + code)))) return null
      await db.sql.query('DELETE FROM portal_email_codes WHERE email=$1', [email])
      const account = await patientAccount(db, email)
      return account ? await confirmBrowser(db, request, account) : null
    })
    if (!login) return reply.code(400).send({ error: 'INVALID_CODE' })
    reply.header('Set-Cookie', [login.cookie, portalCookie(challengeCookie, '', 0)])
    return { verified: true }
  })
}

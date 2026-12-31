import Fastify, { type FastifyRequest } from 'fastify'
import helmet from '@fastify/helmet'
import { readFileSync } from 'node:fs'
import { randomBytes, createHash, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { z } from 'zod'
import { routeChoices, routePath } from './routes.js'
import { allocate, schema, enabled, preview } from './routing.js'
import { pool, tx, report, exportRows, deliver, change } from './storage.js'
const derive = promisify(scrypt)
const random = () => randomBytes(32).toString('hex')
const digest = (s: string) => createHash('sha256').update(s).digest('hex')
const cookie = (req: FastifyRequest, name: string) =>
  req.headers.cookie
    ?.split(/;\s*/)
    .find((v) => v.startsWith(name + '='))
    ?.split('=')[1] || ''
const login = z.string().regex(/^[a-zA-Z0-9_.-]{1,50}$/)
export async function account(user: string, password: string) {
  login.parse(user)
  z.string().min(12).max(128).parse(password)
  const salt = random(),
    hash = ((await derive(password, salt, 64)) as Buffer).toString('hex')
  await tx(async (db) => {
    await db.query(
      'insert into wa_admin values($1,$2,$3) on conflict(login) do update set salt=excluded.salt,hash=excluded.hash',
      [user, salt, hash],
    )
    await db.query('delete from wa_session where login=$1', [user])
    await db.query("insert into wa_log(actor,action) values($1,'初始化账号或重置密码')", [user])
  })
}
export async function appFor(origin: string) {
  const app = Fastify({ trustProxy: ['127.0.0.1', '::1'], bodyLimit: 1024 * 1024 })
  const local = /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(origin)
  if (!local && origin !== 'https://huanyumedical.com' && origin !== 'https://www.huanyumedical.com')
    throw Error('Invalid origin')
  const secure = local ? '' : '; Secure'
  await app.register(helmet, {
    contentSecurityPolicy: { directives: { 'upgrade-insecure-requests': local ? null : [] } },
  })
  app.addHook('onRequest', async (_, reply) => {
    reply.header('Cache-Control', 'private, no-store').header('X-Robots-Tag', 'noindex, nofollow')
  })
  app.setErrorHandler((err, req, reply) => {
    console.error('WA request failed', req.routeOptions.url, (err as Error).name)
    reply.code(503).send({ error: '服务暂不可用，请稍后再试。' })
  })
  app.get('/go/wa', async (req, reply) => {
    if (
      req.method !== 'GET' ||
      /bot|crawler|spider|preview|facebookexternalhit|meta-external|WhatsApp|slurp|headless|unfurl|skypeuri|^(?:curl|wget|httpie|python-requests|go-http-client|uptimerobot|pingdom)\//i.test(
        req.headers['user-agent'] || '',
      ) ||
      /prefetch|prerender|preview/i.test(
        [
          req.headers.purpose,
          req.headers['sec-purpose'],
          req.headers['x-purpose'],
          req.headers['x-moz'],
        ].join(' '),
      )
    )
      return reply.code(204).send()
    // A CDN can turn HEAD into GET on the origin leg. Never use a persistent
    // visitor cookie alone as evidence of a new click.
    const seed = cookie(req, 'hy_wa_seed')
    const query = req.query as Record<string, unknown>
    const activated = req.headers['sec-fetch-user'] === '?1' || /^[a-f0-9]{64}$/.test(seed)
    if (!activated && query.wa_continue !== '1') {
      // Legacy browsers and in-app ad links may omit Fetch Metadata. Only a
      // rendered navigation follows the refresh, even with JS/cookies disabled.
      const params = new URLSearchParams({ wa_continue: '1' })
      for (const key of [
        'src', 'page', 'entry', 'lang', 'country', 'channel', 'landing', 'contact_path', 'intent',
        'utm_source', 'utm_medium', 'utm_campaign',
      ]) {
        const value = query[key]
        if (typeof value === 'string') params.set(key, value)
      }
      const next = '/go/wa?' + params.toString().replaceAll('&', '&amp;')
      return reply
        .header('Referrer-Policy', 'no-referrer')
        .type('text/html; charset=utf-8')
        .send(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="0;url=${next}"><title>WhatsApp</title><a href="${next}">WhatsApp</a>`)
    }
    const raw = cookie(req, 'hy_wa') || seed
    const id = /^[a-f0-9]{64}$/.test(raw) ? raw : random()
    const dest = await tx((db) => allocate(db, digest(id), req.query as Record<string, unknown>))
    reply.header(
      'Set-Cookie',
      'hy_wa=' +
        id +
        '; Path=/go/wa; HttpOnly; SameSite=Lax; Max-Age=34560000' +
        secure +
        (local ? '' : '; Domain=huanyumedical.com'),
    )
    if (!dest)
      return reply
        .code(503)
        .type('text/plain; charset=utf-8')
        .send('WhatsApp is unavailable. Please try again later. / 暂时无法接待，请稍后再试。')
    return reply.code(302).header('Location', dest).send()
  })
  const root = '/admin/whatsapp'
  for (const [suffix, file, type] of [
    ['', 'index.html', 'text/html'],
    ['/', 'index.html', 'text/html'],
    ['/admin.js', 'admin.js', 'text/javascript'],
    ['/admin.css', 'admin.css', 'text/css'],
  ]) {
    const body = readFileSync(new URL('./ui/' + file, import.meta.url))
    app.get(root + suffix, async (_, reply) => reply.type(type + '; charset=utf-8').send(body))
  }
  const attempts = new Map<string, number[]>()
  const timer = setInterval(() => {
    for (const [ip, list] of attempts) if (list.at(-1)! < Date.now() - 600000) attempts.delete(ip)
  }, 600000)
  timer.unref()
  app.addHook('onClose', async () => {
    clearInterval(timer)
  })
  app.addHook('preHandler', async (req, reply) => {
    if (req.method === 'POST' && (req.headers.origin !== origin || req.headers['x-wa-admin'] !== '1'))
      return reply.code(403).send({ error: '来源无效' })
  })
  app.post(root + '/login', async (req, reply) => {
    const input = z.object({ login, password: z.string().max(128) }).safeParse(req.body)
    if (!input.success) return reply.code(400).send({ error: '请检查账号及密码' })
    const recent = (attempts.get(req.ip) || []).filter((t) => t > Date.now() - 600000)
    if (recent.length >= 10) return reply.code(429).send({ error: '尝试过多，请稍后再试' })
    attempts.set(req.ip, [...recent, Date.now()])
    const user = input.data.login
    const a = (await pool.query('select * from wa_admin where login=$1', [user])).rows[0]
    const hash = (await derive(input.data.password, a?.salt || random(), 64)) as Buffer
    if (!a || !timingSafeEqual(hash, Buffer.from(a.hash, 'hex'))) {
      await pool.query("insert into wa_log(actor,action) values($1,'登录失败')", [user])
      return reply.code(401).send({ error: '账号或密码错误' })
    }
    attempts.delete(req.ip)
    const token = random()
    await tx(async (db) => {
      await db.query('delete from wa_session where expires<now()')
      await db.query("insert into wa_session values($1,$2,now()+interval '8 hours')", [digest(token), user])
      await db.query("insert into wa_log(actor,action) values($1,'登录')", [user])
    })
    return reply
      .header('Set-Cookie', 'wa_session=' + token + '; HttpOnly; SameSite=Strict; Path=' + root + secure)
      .send({ ok: true })
  })
  app.route({
    method: ['GET', 'POST'],
    url: root + '/api/:op',
    handler: async (req, reply) => {
      const token = digest(cookie(req, 'wa_session'))
      const actor = (
        await pool.query('select login from wa_session where token=$1 and expires>now()', [token])
      ).rows[0]?.login
      if (!actor) return reply.code(401).send({ error: '请登录' })
      const { op } = req.params as { op: string }
      if (req.method === 'POST') {
        if (op === 'logout') {
          await pool.query('delete from wa_session where token=$1', [token])
          return { ok: true }
        }
        if (op === 'preview') {
          const input = z.object({ path: z.string().max(192), lang: z.enum(['en','zh','ms','id','pt']),
            country: z.string().regex(/^[a-z]{2}$/i).optional() }).safeParse(req.body)
          if (!input.success || !routePath(input.data.path)) return reply.code(400).send({ error: '请检查页面路径和国家代码' })
          const { settings } = (await pool.query('select settings from wa_rules where id=1')).rows[0]
          return preview(settings, { ...input.data, contact_path: input.data.path, intent: 'report' })
        }
        if (op === 'save') {
          const input = z
            .object({ revision: z.number().int(), settings: schema, fault: z.string().uuid().optional() })
            .safeParse(req.body)
          if (!input.success)
            return reply
              .code(400)
              .send({ error: '配置无效，请检查号码、路由、权重、固定接待和邮箱是否有效且不重复' })
          const { revision, settings, fault } = input.data
          if (!(await tx((db) => change(db, actor, revision, settings, fault))))
            return reply.code(409).send({ error: '配置已被其他管理员更新，请刷新后再试' })
          void deliver().catch(() => console.error('WA mail queue unavailable'))
          return { ok: true }
        }
      } else {
        const q = req.query as Record<string, string>
        if (op === 'stats' || op === 'export') {
          const data = await tx((db) => report(db, q, op === 'export'))
          return op === 'stats'
            ? data
            : reply
                .type('text/csv; charset=utf-8')
                .header('Content-Disposition', 'attachment; filename="whatsapp.csv"')
                .send(exportRows(data))
        }
        if (op === 'audit')
          return (
            await pool.query('select * from wa_log order by id desc limit 50 offset $1', [
              Math.max(0, parseInt(q.offset) || 0),
            ])
          ).rows
        if (op === 'state') {
          const row = (await pool.query('select settings,revision from wa_rules where id=1')).rows[0]
          const sender = (await pool.query('select 1 from wa_sender where id=1')).rowCount
          const alerts = (
            await pool.query(
              `select a.*,count(m.id)::int as total,count(m.sent)::int as sent,count(*) filter(where m.attempt>=8 and m.sent is null)::int as failed from wa_alert a left join wa_mail m on m.alert=a.id group by a.id order by a.id desc limit 30`,
            )
          ).rows
          const lines = (
            await pool.query(
              `select phone,count(*)::int as total,count(*) filter(where at >= (date_trunc('day',now() at time zone 'Asia/Shanghai') at time zone 'Asia/Shanghai'))::int as today from wa_event where kind!='failed' group by phone`,
            )
          ).rows
          return {
            ...row,
            routeChoices,
            actor,
            alerts,
            lines,
            available: enabled(row.settings).length,
            smtp: !!sender || !!(process.env.WA_SMTP_URL && process.env.WA_FROM),
          }
        }
      }
      return reply.code(404).send({ error: '操作无效' })
    },
  })
  return app
}

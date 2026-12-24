import type { FastifyPluginAsync, FastifyRequest, FastifyReply } from 'fastify'
import rateLimit from '@fastify/rate-limit'
import { randomUUID, randomBytes, timingSafeEqual } from 'node:crypto'
import { z } from 'zod/v4'
import { register, care, forms, visibleContent, canDownload } from './care.js'
import {
  ChannelError,
  assert,
  hash,
  transact,
  type Store,
  type Row,
} from './db.js'
import { action, snapshot } from './domain.js'
import { acceptReferral } from './site.js'
import { portalPatient } from './portal.js'
import { config } from '../config.js'
import { readFile } from 'node:fs/promises'

const production = process.env.NODE_ENV === 'production'
function space(req: FastifyRequest) {
  const { space } = req.query as { space?: string }
  if (space === undefined) return ''
  assert(['patient', 'partner', 'crm', 'portal'].includes(space), '入口无效')
  return space
}
const workspace = (u: Row) =>
  ['patient', 'partner'].includes(u.role) ? u.role : 'crm'
function cookieKey(req: FastifyRequest) {
  const area = space(req)
  return 'hy_session' + (area ? '_' + area : '')
}
function token(req: FastifyRequest) {
  const prefix = cookieKey(req) + '='
  return hash(
    req.headers.cookie
      ?.split(/; */)
      .find((x) => x.startsWith(prefix))
      ?.slice(prefix.length) || '',
  )
}
function cookie(req: FastifyRequest, value: string) {
  return (
    cookieKey(req) +
    '=' +
    value +
    '; Path=/api; HttpOnly; SameSite=Strict; Max-Age=' +
    (value ? '28800' : '0') +
    (production ? '; Secure' : '')
  )
}
async function current(db: Store, req: FastifyRequest): Promise<Row> {
  if (space(req) === 'portal') return portalPatient(db, req)
  const { rows } = await db.sql.query(
    `SELECT u.doc FROM channel_sessions s
    JOIN channel_accounts u ON u.id=s.uid
    WHERE s.token=$1 AND s.expires>now()`,
    [token(req)],
  )
  const u = rows[0]?.doc
  if (!u || (space(req) && space(req) !== workspace(u)))
    throw new ChannelError('请登录 / Sign in', 401)
  if (
    !u.active ||
    (u.role === 'partner' && !(await db.get('partner', u.partner)).active)
  )
    throw new ChannelError('账号停用 / Account disabled', 401)
  return u
}

export const channelRoutes: FastifyPluginAsync = async (app) => {
  const origins = (process.env.APP_ORIGIN || config.corsOrigin)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  await app.register(rateLimit, { global: false })
  app.addHook('onRequest', async (req, reply) => {
    reply.header('Cache-Control', 'private, no-store')
    if (
      req.method === 'POST' &&
      req.routeOptions.url !== '/api/site/leads' &&
      (req.headers['x-hy'] !== '1' ||
        (production && !origins.includes(req.headers.origin || '')))
    )
      throw new ChannelError('请求来源无效', 403)
  })
  app.setErrorHandler((err: any, req, reply) => {
    if (err instanceof ChannelError)
      return reply.code(err.status).send({ error: err.message })
    if (err.statusCode === 429)
      return reply
        .code(429)
        .send({ error: '请稍后再试 / Please try again later' })
    if (
      err instanceof z.ZodError ||
      err instanceof SyntaxError ||
      err.code === '22P02'
    )
      return reply.code(400).send({ error: '请检查字段格式 / Check the form' })
    if (err.code === '23505')
      return reply
        .code(400)
        .send({ error: '记录冲突，请检查账号、推荐码或流水号' })
    if (err.statusCode >= 400 && err.statusCode < 500)
      return reply.code(400).send({ error: '请检查请求内容、文件数量及大小' })
    req.log.error(
      { code: err.code || 'CHANNEL_INTERNAL' },
      'Channel operation failed',
    )
    return reply.code(500).send({ error: '服务暂时不可用' })
  })
  const limited = (max: number, timeWindow = 600000) => ({
    bodyLimit: 32768,
    config: { rateLimit: { max, timeWindow } },
  })
  app.post('/api/login', limited(30), async (req, reply) => {
    const { email, pass } = z
      .object({ email: z.string().max(254), pass: z.string().max(128) })
      .parse(req.body)
    const session = randomBytes(32).toString('hex')
    const data = await transact(async (db) => {
      const u = await db.authenticate(email, pass)
      assert(
        !space(req) || space(req) === workspace(u),
        '该账号不能从此入口登录',
      )
      await db.sql.query(
        'DELETE FROM channel_sessions WHERE token=$1 OR expires<=now()',
        [token(req)],
      )
      await db.sql.query(
        "INSERT INTO channel_sessions(token,uid,expires) VALUES ($1,$2,now()+interval '8 hours')",
        [hash(session), u.id],
      )
      return snapshot(db, u)
    })
    reply.header('Set-Cookie', cookie(req, session))
    return data
  })
  app.post('/api/logout', async (req, reply) => {
    await transact(async (db) => {
      await db.sql.query('DELETE FROM channel_sessions WHERE token=$1', [
        token(req),
      ])
    })
    reply.header('Set-Cookie', cookie(req, ''))
    return {}
  })
  app.post('/api/register', limited(12), async (req) =>
    transact((db) => register(db, req.body)),
  )
  app.get('/api/directory', async () =>
    transact((db) => visibleContent(db), true),
  )
  app.post('/api/site/leads', limited(120, 60000), async (req) => {
    const secret = process.env.SITE_SECRET
    if (
      !secret ||
      secret.length < 32 ||
      !timingSafeEqual(
        Buffer.from(hash(req.headers.authorization || '')),
        Buffer.from(hash('Bearer ' + secret)),
      )
    )
      throw new ChannelError('请求来源无效', 403)
    return acceptReferral(req.body)
  })
  app.get('/api/state', async (req) =>
    transact(async (db) => {
      const u = await current(db, req)
      const { portal } = req.query as { portal?: string }
      if (!portal) return snapshot(db, u)
      assert(u.role === 'admin')
      const c = await db.get('partner', z.string().uuid().parse(portal))
      return snapshot(db, {
        id: u.id,
        name: c.name,
        role: 'partner',
        partner: c.id,
        created: u.created,
        preview: true,
      })
    }, true),
  )
  app.get('/api/files/:id', download)
  app.post('/api/actions/:op', { bodyLimit: 32768 }, mutate)
}

async function download(req: FastifyRequest, reply: FastifyReply) {
  const { id } = z.object({ id: z.string().uuid() }).parse(req.params)
  const file = await transact(async (db) => {
    const user = await current(db, req)
    assert(await canDownload(db, user, id, space(req)))
    const { rows } = await db.sql.query(
      `SELECT f.mime,f.data,d.doc->>'name' AS name FROM channel_files f
      LEFT JOIN channel_documents d ON d.doc->>'file'=f.id::text WHERE f.id=$1`,
      [id],
    )
    assert(rows[0], '凭证不存在')
    return rows[0]
  }, true)
  if (
    (req.query as any).preview !== '1' ||
    !['image/png', 'image/jpeg', 'image/webp', 'application/pdf'].includes(file.mime)
  ) {
    const name =
      file.name ||
      'receipt.' +
        (file.mime === 'application/pdf'
          ? 'pdf'
          : file.mime === 'image/png'
            ? 'png'
            : 'jpg')
    reply.header(
      'Content-Disposition',
      "attachment; filename*=UTF-8''" +
        encodeURIComponent(name).replace(/'/g, '%27'),
    )
  }
  return reply.type(file.mime).send(file.data)
}

function fileType(bytes: Buffer, name: string, medical: boolean, task = false) {
  const head = bytes.subarray(0, 8).toString('hex')
  if (head.startsWith('255044462d')) return 'application/pdf'
  if (head === '89504e470d0a1a0a') return 'image/png'
  if (head.startsWith('ffd8ff')) return 'image/jpeg'
  if (medical) {
    if (head.startsWith('504b0304') && /\.docx$/i.test(name))
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    if (task && head.startsWith('504b0304') && /\.xlsx$/i.test(name))
      return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    if (task && head.startsWith('504b0304') && /\.pptx$/i.test(name))
      return 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    if (head.startsWith('d0cf11e0')) {
      if (task && /\.xls$/i.test(name)) return 'application/vnd.ms-excel'
      if (task && /\.ppt$/i.test(name)) return 'application/vnd.ms-powerpoint'
      return 'application/msword'
    }
    if (bytes.subarray(128, 132).toString() === 'DICM')
      return 'application/dicom'
    if (bytes.subarray(8, 12).toString() === 'WEBP') return 'image/webp'
    if (task && head.startsWith('504b0304') && /\.zip$/i.test(name))
      return 'application/zip'
    if (task && /\.(txt|csv)$/i.test(name) && !bytes.subarray(0, 4096).includes(0))
      return /\.csv$/i.test(name) ? 'text/csv' : 'text/plain'
  }
  throw new ChannelError('文件格式不受支持或内容与格式不符')
}

async function mutate(req: FastifyRequest) {
  const { op } = z.object({ op: z.string().max(48) }).parse(req.params)
  const key = z.string().uuid().parse(req.headers['idempotency-key'])
  const medical = ['assessment', 'booking', 'attachment'].includes(op)
  const taskUpload = op === 'task'
  const canUpload = (u: Row) =>
    medical
      ? u.role === 'patient'
      : taskUpload
        ? ['admin', 'service', 'guide'].includes(u.role)
      : ['admin', 'finance'].includes(u.role) &&
        ['payment', 'receipt', 'settle', 'refundDecision'].includes(op)
  let payload: unknown = req.body
  let files: { filepath: string; filename: string }[] = []
  if (req.isMultipart()) {
    // Spool to Fastify's per-request temporary files before opening the write
    // transaction. Fastify removes the files at the end of the response.
    assert(
      canUpload(await transact((db) => current(db, req), true)),
      '该操作不接收附件',
    )
    const { files: uploads, values } = await req.saveRequestFiles({
      limits: {
        files: medical ? 20 : taskUpload ? 10 : 3,
        fields: 1,
        fieldSize: 32768,
        fileSize: (medical || taskUpload ? 50 : 5) * 1024 * 1024,
      },
    })
    const field = values.payload as
      | { value?: unknown; valueTruncated?: boolean }
      | undefined
    assert(
      typeof field?.value === 'string' &&
        !field.valueTruncated &&
        uploads.every((x) => x.fieldname === 'file'),
      '请检查上传内容',
    )
    files = uploads
    payload = JSON.parse(field.value)
  }
  const input = z.record(z.string(), z.unknown()).parse(payload)
  return transact(async (db) => {
    const u = await current(db, req)
    if (op === 'simulateDeposit') assert(space(req) === 'portal')
    if (space(req) === 'portal') {
      assert(['profile', 'consult', 'assessment', 'requestPlan', 'confirmPlan', 'booking',
        'accept', 'change', 'attachment', 'followup', 'refundRequest', 'simulateDeposit'].includes(op))
      if (op === 'profile') input.email = u.email
    }
    return db.once(u.id, key, async () => {
      const d: Record<string, any> = { ...input }
      delete d.file
      delete d.proofs
      if (taskUpload) delete d.attachments
      if (files.length) assert(canUpload(u))
      if (medical)
        assert(
          u.role === 'patient' ||
            (op === 'booking' &&
              !files.length &&
              ['admin', 'service'].includes(u.role)),
        )
      else if (taskUpload)
        assert(files.length <= 10, '任务附件最多 10 个')
      else
        assert(
          files.length <= (op === 'payment' && d.type === '尾款' ? 3 : 1),
          '凭证数量超过限制',
        )
      if (op === 'refundDecision' && files.length)
        assert(
          ['全额退款', '部分退款'].includes(d.decision),
          '只有退款可以附带凭证',
        )
      const metadata = []
      for (const upload of files) {
        const bytes = await readFile(upload.filepath)
        if (!medical && !taskUpload)
          assert(
            bytes.length <=
              (d.type === '尾款' || op === 'receipt' ? 1048576 : 5242880),
            '尾款单份凭证上限 1 MB，其他凭证上限 5 MB',
          )
        const file = randomUUID()
        await db.file(file, fileType(bytes, upload.filename, medical || taskUpload, taskUpload), bytes)
        metadata.push({
          file,
          name: upload.filename.slice(-160),
          size: bytes.length,
        })
      }
      if (!medical && metadata.length) {
        if (taskUpload) d.attachments = metadata
        else {
          d.file = metadata[0].file
          d.proofs = metadata.map((a) => a.file)
        }
      }
      return Object.hasOwn(forms, op)
        ? care(db, u, op, d, medical ? metadata : [])
        : action(db, u, op, d)
    })
  })
}

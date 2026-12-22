import { randomBytes, randomUUID } from 'node:crypto'
import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify'
import { z } from 'zod'
import { pool } from '../db/pool.js'
import {
  tokenHash,
  getSession,
  requireCsrf,
  requireRole,
} from '../expert/security.js'
import { ExpertError } from '../expert/schema.js'
import { transaction } from '../expert/reviews.js'
import { updateProfessionalReportSubmissionResult } from '../db/professionalReportSubmissions.js'

export const orderSql = `
ALTER TABLE report_submissions ADD COLUMN IF NOT EXISTS upgrade_owner text;
CREATE TABLE IF NOT EXISTS report_orders (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), free_no text NOT NULL REFERENCES report_submissions(submission_no),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','reported','paid','uploading','generating','failed','completed','cancelled')),
 amount numeric(12,2) CHECK(amount>0),currency text,receipt text UNIQUE,paid_at timestamptz,confirmed_by uuid REFERENCES expert_accounts(id),
 attempt uuid, professional_no text REFERENCES professional_report_submissions(submission_no),
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(status IN ('pending','reported','cancelled') OR (paid_at IS NOT NULL AND amount IS NOT NULL AND currency IS NOT NULL AND receipt IS NOT NULL AND confirmed_by IS NOT NULL)),
 CHECK(status<>'completed' OR professional_no IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS report_order_active ON report_orders(free_no) WHERE status<>'cancelled';
ALTER TABLE professional_report_submissions ADD COLUMN IF NOT EXISTS order_id uuid REFERENCES report_orders(id);
CREATE INDEX IF NOT EXISTS report_order_status ON report_orders(status,created_at);
`
const cookie = 'hy_upgrade'
const safeNo = z.string().regex(/^rpt_\d{8}_[0-9a-f]{8}$/)
export function owner(req: FastifyRequest) {
  const token = req.headers.cookie
    ?.split(';')
    .map((s) => s.trim())
    .find((s) => s.startsWith(cookie + '='))
    ?.slice(cookie.length + 1)
  return token && /^[a-f0-9]{64}$/.test(token) ? tokenHash(token) : ''
}
export async function bindUpgrade(
  req: FastifyRequest,
  reply: FastifyReply,
  no: string,
) {
  const token = randomBytes(32).toString('hex')
  const existing = owner(req)
  await pool.query(
    'UPDATE report_submissions SET upgrade_owner=$1 WHERE submission_no=$2 AND upgrade_owner IS NULL',
    [existing || tokenHash(token), no],
  )
  if (!existing) {
    const previous = reply.getHeader('Set-Cookie')
    const cookies = Array.isArray(previous)
      ? previous.filter((value): value is string => typeof value === 'string')
      : typeof previous === 'string'
        ? [previous]
        : []
    reply.header(
      'Set-Cookie',
      [...cookies, cookie +
        '=' +
        token +
        '; Path=/api; HttpOnly; SameSite=Strict; Max-Age=31536000' +
        (process.env.NODE_ENV === 'production' || req.protocol === 'https'
          ? '; Secure'
          : '')],
    )
  }
}
const projection =
  "o.id,o.free_no,o.status,o.amount,o.currency,o.paid_at,o.created_at,o.updated_at,CASE WHEN o.status='completed' THEN o.professional_no END AS professional_no"
const missing = () =>
  new ExpertError(404, 'ORDER_NOT_FOUND', '未找到可访问的升级订单。')
const conflict = () =>
  new ExpertError(409, 'INVALID_STATE', '订单状态已变化，请重新查询。')
const amount = z
  .string()
  .trim()
  .regex(/^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/)
  .refine((s) => Number(s) > 0)
const currency = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/)
export async function createOrder(no: string, hash: string) {
  const price = process.env.PRO_REPORT_PRICE?.trim()
  const unit = process.env.PRO_REPORT_CURRENCY?.trim()
  if (Boolean(price) !== Boolean(unit))
    throw Error('Incomplete professional report pricing')
  return transaction(async (db) => {
    const ok = await db.query(
      "SELECT id FROM report_submissions WHERE submission_no=$1 AND upgrade_owner=$2 AND report_status='generated' FOR UPDATE",
      [safeNo.parse(no), hash],
    )
    if (!hash || !ok.rowCount) throw missing()
    await db.query(
      'INSERT INTO report_orders(free_no,amount,currency) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
      [
        no,
        price ? amount.parse(price) : null,
        unit ? currency.parse(unit) : null,
      ],
    )
    return (
      await db.query(
        'SELECT ' +
          projection +
          " FROM report_orders o WHERE free_no=$1 AND status<>'cancelled'",
        [no],
      )
    ).rows[0]
  })
}
const update = z.discriminatedUnion('action', [
  z
    .object({
      action: z.literal('confirm'),
      amount,
      currency,
      receipt: z.string().trim().min(1).max(100),
    })
    .strict(),
  z.object({ action: z.literal('cancel') }).strict(),
])
export async function resolveOrder(id: string, actor: string, body: unknown) {
  const input = update.parse(body)
  return transaction(async (db) => {
    const row = (
      await db.query('SELECT * FROM report_orders WHERE id=$1 FOR UPDATE', [id])
    ).rows[0]
    if (!row) throw missing()
    if (!['pending', 'reported'].includes(row.status)) throw conflict()
    if (input.action === 'confirm') {
      if (
        row.amount !== null &&
        (Number(row.amount) !== Number(input.amount) ||
          row.currency !== input.currency)
      )
        throw new ExpertError(
          409,
          'AMOUNT_MISMATCH',
          '收款金额或币种与订单不符。',
        )
      try {
        await db.query(
          `UPDATE report_orders SET amount=$2,currency=$3,receipt=$4,paid_at=now(),confirmed_by=$5,status='paid',updated_at=now() WHERE id=$1`,
          [id, input.amount, input.currency, input.receipt, actor],
        )
      } catch (e) {
        if ((e as { code?: string }).code === '23505')
          throw new ExpertError(409, 'RECEIPT_USED', '此流水号已用于其他订单。')
        throw e
      }
    } else
      await db.query(
        "UPDATE report_orders SET status='cancelled',updated_at=now() WHERE id=$1",
        [id],
      )
    await db.query(
      'INSERT INTO expert_audit(actor_id,action,resource_id,metadata) VALUES($1,$2,$3,$4)',
      [actor, 'order_' + input.action, id, { previous: row.status }],
    )
    return { success: true }
  })
}
export async function claimOrder(req: FastifyRequest) {
  const id = z.string().uuid().safeParse(req.headers['x-report-order'])
  const hash = owner(req)
  if (!id.success || !hash)
    throw new ExpertError(
      403,
      'PAYMENT_REQUIRED',
      '请先完成线下付款并等待确认。',
    )
  const attempt = randomUUID()
  const row = await pool.query(
    `UPDATE report_orders o SET status='uploading',attempt=$3,updated_at=now(),professional_no=null
 FROM report_submissions f WHERE f.submission_no=o.free_no AND f.upgrade_owner=$2 AND o.id=$1 AND o.paid_at IS NOT NULL
 AND (o.status IN ('paid','failed') OR (o.status IN ('generating','uploading') AND o.updated_at<now()-interval '1 hour')) RETURNING o.id`,
    [id.data, hash, attempt],
  )
  if (!row.rowCount)
    throw new ExpertError(
      403,
      'PAYMENT_REQUIRED',
      '请检查付款状态或查看已有报告。',
    )
  return { id: id.data, attempt }
}
type Claim = Awaited<ReturnType<typeof claimOrder>>
export async function beginGeneration(claim: Claim, no: string) {
  await transaction(async (db) => {
    const updated = await db.query(
      "UPDATE report_orders SET status='generating',professional_no=$3,updated_at=now() WHERE id=$1 AND attempt=$2 AND status='uploading'",
      [claim.id, claim.attempt, no],
    )
    if (!updated.rowCount) throw conflict()
    const result = await db.query(
      "UPDATE professional_report_submissions SET order_id=$1,report_status='generating' WHERE submission_no=$2 AND order_id IS NULL",
      [claim.id, no],
    )
    if (!result.rowCount) throw conflict()
  })
}
export async function finishGeneration(
  claim: Claim,
  no: string,
  report: unknown,
) {
  await transaction(async (db) => {
    const changed = await db.query(
      "UPDATE report_orders SET status='completed',updated_at=now() WHERE id=$1 AND attempt=$2 AND professional_no=$3 AND status='generating'",
      [claim.id, claim.attempt, no],
    )
    if (!changed.rowCount) throw conflict()
    if (
      !(await updateProfessionalReportSubmissionResult(
        no,
        'generated',
        report,
        db,
      ))
    )
      throw conflict()
  })
}
export async function releaseOrder(claim: Claim) {
  await pool.query(
    "UPDATE report_orders SET status='failed',updated_at=now() WHERE id=$1 AND attempt=$2 AND status IN ('uploading','generating')",
    [claim.id, claim.attempt],
  )
}
export async function canReadProfessional(no: string, hash: string) {
  const result = await pool.query(
    `SELECT p.id FROM professional_report_submissions p LEFT JOIN report_orders o ON p.order_id=o.id
 LEFT JOIN report_submissions f ON f.submission_no=o.free_no WHERE p.submission_no=$1 AND
 (p.order_id IS NULL OR (f.upgrade_owner=$2 AND o.status='completed' AND o.professional_no=p.submission_no))`,
    [no, hash],
  )
  return Boolean(result.rowCount)
}
export async function registerOrders(parent: FastifyInstance) {
  await parent.register(async (app) => {
    app.addHook('onSend', async (_req, reply, payload) => {
      reply
        .header('Cache-Control', 'private, no-store')
        .header('Vary', 'Cookie')
      return payload
    })
    app.setErrorHandler((e, _req, reply) => {
      if (e instanceof ExpertError)
        return reply.code(e.status).send({ error: e.code, message: e.message })
      if (e instanceof z.ZodError)
        return reply
          .code(400)
          .send({ error: 'INVALID_REQUEST', message: '请检查订单资料。' })
      app.log.error({ code: (e as any).code }, 'Order request failed')
      return reply
        .code(500)
        .send({ error: 'ORDER_FAILED', message: '订单操作失败，请稍后重试。' })
    })
    app.post('/api/report-orders', async (req) =>
      createOrder(
        z.object({ submissionNo: safeNo }).strict().parse(req.body)
          .submissionNo,
        owner(req),
      ),
    )
    app.get('/api/report-orders/:id', async (req) => {
      const { id } = z.object({ id: z.string().uuid() }).parse(req.params)
      const row = (
        await pool.query(
          'SELECT ' +
            projection +
            ' FROM report_orders o JOIN report_submissions f ON f.submission_no=o.free_no WHERE o.id=$1 AND f.upgrade_owner=$2',
          [id, owner(req)],
        )
      ).rows[0]
      if (!row) throw missing()
      return row
    })
    app.post('/api/report-orders/:id/paid-notice', async (req) => {
      const { id } = z.object({ id: z.string().uuid() }).parse(req.params)
      const result = await pool.query(
        "UPDATE report_orders o SET status='reported',updated_at=now() FROM report_submissions f WHERE o.free_no=f.submission_no AND o.id=$1 AND f.upgrade_owner=$2 AND status IN ('pending','reported') RETURNING o.id",
        [id, owner(req)],
      )
      if (!result.rowCount) throw missing()
      return { success: true }
    })
    if (process.env.EXPERT_REVIEW_ENABLED !== 'true') return
    app.get('/api/expert/report-orders', async (req) => {
      const session = await getSession(req)
      requireRole(session, ['admin'])
      const { search, page } = z
        .object({
          search: z.string().trim().max(80).default(''),
          page: z.coerce.number().int().min(1).max(100000).default(1),
        })
        .parse(req.query)
      return {
        orders: (
          await pool.query(
            'SELECT ' +
              projection +
              `,o.receipt,a.display_name AS operator FROM report_orders o LEFT JOIN expert_accounts a ON a.id=o.confirmed_by WHERE strpos(o.free_no,$1)>0 OR strpos(o.id::text,$1)>0 ORDER BY (o.status='reported') DESC,o.updated_at DESC,o.id LIMIT 31 OFFSET $2`,
            [search, (page - 1) * 30],
          )
        ).rows,
      }
    })
    app.post('/api/expert/report-orders/:id', async (req) => {
      const session = await getSession(req)
      requireRole(session, ['admin'])
      requireCsrf(req, session)
      return resolveOrder(
        z.object({ id: z.string().uuid() }).parse(req.params).id,
        session.id,
        req.body,
      )
    })
  })
}

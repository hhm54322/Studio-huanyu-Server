import { randomBytes } from 'node:crypto'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { config } from '../config.js'
import { ChannelError, hash, type Row, type Store, transact } from './db.js'
import { action, balance, contactKey } from './domain.js'
import { resolvePartner } from './site.js'

const cookieName = 'hy_portal'
const month = 30 * 24 * 3600
export const tables = { free: 'report_submissions', professional: 'professional_report_submissions' }
type ReportType = keyof typeof tables
type Session = { uid: string; scope: string; verified: boolean; email: string; patient_id: string | null }
type Profile = { fullName: string; email: string; phone?: string; nationality: string; visitPurpose: string }

export function portalCookie(name: string, value: string, seconds: number) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : ''
  return `${name}=${value}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${seconds}${secure}`
}

export function readCookie(request: FastifyRequest, name = cookieName) {
  const prefix = name + '='
  return request.headers.cookie?.split(/;\s*/).find(part => part.startsWith(prefix))?.slice(prefix.length) || ''
}

export function allowedOrigin(request: FastifyRequest) {
  const origin = request.headers.origin
  if (!origin) return request.headers['sec-fetch-site'] !== 'cross-site'
  return config.corsOrigin.split(',').map(s => s.trim()).includes(origin)
}

async function session(db: Store, request: FastifyRequest): Promise<Session | undefined> {
  const { rows } = await db.sql.query(
    `SELECT s.uid,s.scope,s.verified,s.email,a.patient_id
     FROM portal_sessions s JOIN channel_accounts a ON a.id=s.uid
     WHERE s.token=$1 AND s.expires>now() AND a.doc->>'role'='patient'
       AND a.doc->>'active'='true' AND lower(a.doc->>'email')=s.email`,
    [hash(readCookie(request))],
  )
  return rows[0]
}

export async function patientAccount(db: Store, email: string): Promise<Row | undefined> {
  const { rows } = await db.sql.query(
    `SELECT doc FROM channel_accounts WHERE lower(doc->>'email')=$1`, [email],
  )
  const account = rows[0]?.doc
  if (account && (!account.active || account.role !== 'patient')) {
    throw new ChannelError('ACCOUNT_UNAVAILABLE', 409)
  }
  return account
}

export async function startSession(db: Store, request: FastifyRequest, account: Row, verified: boolean) {
  const raw = randomBytes(32).toString('hex')
  await db.sql.query('DELETE FROM portal_sessions WHERE token=$1 OR expires<=now()', [hash(readCookie(request))])
  const { rows } = await db.sql.query(
    `INSERT INTO portal_sessions(token,uid,email,verified,expires)
     VALUES ($1,$2,$3,$4,now()+interval '30 days') RETURNING scope`,
    [hash(raw), account.id, account.email.toLowerCase(), verified],
  )
  return { cookie: portalCookie(cookieName, raw, month), scope: rows[0].scope }
}

export async function signOut(request: FastifyRequest, reply: FastifyReply) {
  await transact(async db => {
    await db.sql.query('DELETE FROM portal_sessions WHERE token=$1', [hash(readCookie(request))])
  })
  reply.header('Set-Cookie', portalCookie(cookieName, '', 0))
}

// A verified mailbox can see confirmed reports. An automatic sign-in is
// restricted to reports created in that browser, even for an existing email.
export async function confirmBrowser(db: Store, request: FastifyRequest, account: Row) {
  const current = await session(db, request)
  if (current?.uid === account.id && !current.verified) {
    for (const table of Object.values(tables)) {
      await db.sql.query(
        `UPDATE ${table} SET portal_scope=NULL WHERE portal_account_id=$1 AND portal_scope=$2`,
        [account.id, current.scope],
      )
    }
  }
  return startSession(db, request, account, true)
}

export async function canReadReport(request: FastifyRequest, row: {
  portal_account_id: string | null; portal_scope: string | null; report_status: string
}) {
  // Keep previously issued links working, without claiming legacy records by email.
  if (!row.portal_account_id) return row.report_status === 'generated'
  const current = await transact(db => session(db, request), true)
  return current?.uid === row.portal_account_id &&
    (current.verified ? row.portal_scope === null : row.portal_scope === current.scope)
}

export async function validateReportAccount(request: FastifyRequest, email: string) {
  await transact(async db => {
    const current = await session(db, request)
    if (current && current.email !== email.toLowerCase()) throw new ChannelError('EMAIL_MISMATCH', 409)
    await patientAccount(db, email.toLowerCase())
  }, true)
}

// The browser can grant access to its own submission only. Contact matches
// route work to operations but never bind an existing patient's account.
async function recordAssessment(db: Store, profile: Profile, type: ReportType, number: string,
  linkedPatient: string | null, ref?: string) {
  let contact = profile.phone || profile.email
  try { contactKey(contact) } catch { contact = profile.email }
  const existing = linkedPatient ? await db.get('patient', linkedPatient) : await db.patientFor(contactKey(contact))
  const partner = ref ? await resolvePartner(db, ref) : undefined
  const country = profile.nationality || 'OTHER'
  const patient = existing || await action(
    db, { id: 'site', name: '独立站', role: 'site', created: '' }, 'patient',
    { name: profile.fullName, country, contact, email: profile.email, need: profile.visitPurpose, partner },
  )
  const ticket = await db.save('ticket', {
    source: 'website', type: 'assessment', status: '待受理', patient: patient.id, number,
    assessment: type === 'free' ? '简易询价' : '专业评估',
    profile: { name: profile.fullName, country, contact, email: profile.email, need: profile.visitPurpose },
  })
  const { rows } = await db.sql.query(
    'SELECT 1 FROM channel_accounts WHERE patient_id=$1',
    [patient.id],
  )
  const canBind = !rows.length && (!existing || existing.email?.toLowerCase() === profile.email)
  return { ticketId: ticket.id, patientId: canBind ? patient.id : undefined }
}

export async function completePortalReport(request: FastifyRequest, reply: FastifyReply,
  type: ReportType, number: string, report: unknown, profile: Profile, ref?: string) {
  const email = profile.email.toLowerCase()
  const cookie = await transact(async db => {
    const current = await session(db, request)
    if (current && current.email !== email) throw new ChannelError('EMAIL_MISMATCH', 409)
    let account = await patientAccount(db, email)
    const linkedPatient = account?.patient || (current?.verified ? current.patient_id : null)
    const { patientId, ticketId } = await recordAssessment(db, { ...profile, email }, type, number,
      linkedPatient || null, ref)
    if (!account) {
      account = await db.save('user', {
        email, name: profile.fullName, active: true, role: 'patient', auth: 'email', patient: patientId,
      })
    }
    const login = current ? undefined : await startSession(db, request, account, false)
    const result = await db.sql.query(
      `UPDATE ${tables[type]} SET report_status='generated',report_result=$2,
       portal_account_id=$3,portal_scope=$4,channel_ticket_id=$5
       WHERE submission_no=$1 AND report_status='generating'`,
      [number, JSON.stringify(report), account.id, current?.verified ? null : current?.scope || login?.scope, ticketId],
    )
    if (!result.rowCount) throw new Error('Report already finalized')
    return login?.cookie
  })
  if (cookie) reply.header('Set-Cookie', cookie)
}

export function myServices(request: FastifyRequest) {
  return transact(async db => {
    const current = await session(db, request)
    if (!current) return { signedIn: false }
    const { rows: reports } = await db.sql.query(
      Object.entries(tables).map(([type, table]) => `
        SELECT '${type}' AS type,r.submission_no AS "submissionNo",r.created_at AS "createdAt",
          t.doc->>'status' AS status,t.doc->'replies'->-1->>'reply' AS reply
        FROM ${table} r LEFT JOIN channel_tickets t ON t.id=r.channel_ticket_id
        WHERE r.portal_account_id=$1 AND r.portal_scope IS NOT DISTINCT FROM $2::uuid
          AND r.report_status='generated'
      `).join(' UNION ALL ') + ' ORDER BY "createdAt" DESC',
      [current.uid, current.verified ? null : current.scope],
    )
    const orders = current.verified && current.patient_id
      ? (await db.byPatients('order', [current.patient_id])).map(order => ({
          number: order.number, title: order.title, status: order.status, createdAt: order.created,
          total: order.total, paid: balance(order).net,
        }))
      : []
    return { signedIn: true, email: current.email, verified: current.verified, reports, orders }
  }, true)
}

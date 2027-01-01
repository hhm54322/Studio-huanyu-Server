import { randomBytes } from 'node:crypto'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { config } from '../config.js'
import { ChannelError, hash, type Row, type Store, transact } from './db.js'
import { action, contactKey } from './domain.js'
import { patientState } from './care.js'
import { resolvePartner } from './site.js'

const cookieName = 'hy_portal'
const month = 30 * 24 * 3600
export const tables = { free: 'report_submissions', professional: 'professional_report_submissions' }
type ReportType = keyof typeof tables
type Session = { uid: string; scope: string; verified: boolean; email: string; patient_id: string | null }
type Profile = {
  fullName: string; email: string; phone?: string; nationality: string; visitPurpose: string
  gender?: string; dateOfBirth?: string; city?: string; preferredLanguage?: string
  idType?: string; idNumber?: string; chiefComplaint?: string; insurance?: string
  careNeed?: string; careNeedOther?: string; expectedTreatmentTime?: string
}

export function portalCookie(name: string, value: string, seconds: number) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : ''
  return `${name}=${value}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${seconds}${secure}`
}

export function appendSetCookie(reply: FastifyReply, value: string) {
  const current = reply.getHeader('Set-Cookie')
  const cookies = Array.isArray(current)
    ? current.map(String)
    : typeof current === 'string'
      ? [current]
      : []
  reply.header('Set-Cookie', [...cookies, value])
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

export function newPortalSession() {
  const raw = randomBytes(32).toString('hex')
  return { raw, cookie: portalCookie(cookieName, raw, month) }
}

export async function startSession(db: Store, request: FastifyRequest, account: Row, verified: boolean,
  token = newPortalSession()) {
  await db.sql.query('DELETE FROM portal_sessions WHERE token=$1 OR expires<=now()', [hash(readCookie(request))])
  const { rows } = await db.sql.query(
    `INSERT INTO portal_sessions(token,uid,email,verified,expires)
     VALUES ($1,$2,$3,$4,now()+interval '30 days') RETURNING scope`,
    [hash(token.raw), account.id, account.email.toLowerCase(), verified],
  )
  return { cookie: token.cookie, scope: rows[0].scope }
}

export async function signOut(request: FastifyRequest, reply: FastifyReply) {
  await transact(async db => {
    await db.sql.query('DELETE FROM portal_sessions WHERE token=$1', [hash(readCookie(request))])
  })
  reply.header('Set-Cookie', portalCookie(cookieName, '', 0))
}

// Only the browser that created a brand-new patient file can use it. A
// different browser must continue through the normal service contact flow.
async function serviceAccount(db: Store, current?: Session) {
  if (!current?.patient_id) return
  const account = await db.get('user', current.uid)
  if (!current.verified && account.initialScope !== current.scope) return
  return account
}

export async function portalPatient(db: Store, request: FastifyRequest) {
  const account = await serviceAccount(db, await session(db, request))
  if (!account) throw new ChannelError('请在生成报告的浏览器继续操作或联系顾问确认患者档案', 401)
  return account
}

export async function consultationOwner(db: Store, request: FastifyRequest) {
  if (!readCookie(request) || !allowedOrigin(request)) return
  return (await serviceAccount(db, await session(db, request)))?.patient
}

export async function canReadReport(request: FastifyRequest, row: {
  portal_account_id: string | null; portal_scope: string | null; report_status: string
}) {
  // An old reference number (or a matching email) is not proof of ownership.
  if (!row.portal_account_id || !readCookie(request) || !allowedOrigin(request)) return false
  const current = await transact(db => session(db, request), true)
  return current?.uid === row.portal_account_id &&
    (current.verified ? row.portal_scope === null : row.portal_scope === current.scope)
}

export async function validateReportAccount(request: FastifyRequest, email: string) {
  return transact(async db => {
    const current = await session(db, request)
    if (current && current.email !== email.toLowerCase()) throw new ChannelError('EMAIL_MISMATCH', 409)
    await patientAccount(db, email.toLowerCase())
    return Boolean(current)
  }, true)
}

// The browser can grant access to its own submission only. Contact matches
// route work to operations but never bind an existing patient's account.
async function recordAssessment(db: Store, profile: Profile, type: ReportType, number: string,
  linkedPatient: string | null, report: unknown, ref?: string) {
  let contact = profile.phone || profile.email
  try { contactKey(contact) } catch { contact = profile.email }
  const existing = linkedPatient ? await db.get('patient', linkedPatient) : await db.patientFor(contactKey(contact))
  const partner = ref ? await resolvePartner(db, ref) : undefined
  const country = profile.nationality || 'OTHER'
  const snapshot = {
    name: profile.fullName, country, nationality: profile.nationality, contact,
    email: profile.email, need: profile.visitPurpose, gender: profile.gender, birth: profile.dateOfBirth,
    docType: profile.idType, docNo: profile.idNumber, city: profile.city, language: profile.preferredLanguage,
    complaint: profile.chiefComplaint, insurance: profile.insurance, careNeed: profile.careNeed,
    careNeedOther: profile.careNeedOther, expectedTreatmentTime: profile.expectedTreatmentTime,
  }
  const patient = existing || await action(
    db, { id: 'site', name: '独立站', role: 'site', created: '' }, 'patient',
    { name: profile.fullName, country, contact, email: profile.email, need: profile.visitPurpose, partner },
  )
  if (!existing) await db.save('patient', { ...await db.get('patient', patient.id), ...snapshot })
  const plan = (report as { plan?: { totalCost?: string; costBreakdown?: unknown } })?.plan
  const ticket = await db.save('ticket', {
    source: 'website', type: 'assessment', status: '待受理', patient: patient.id, number,
    assessment: type === 'free' ? '简易询价' : '专业评估',
    profile: snapshot, estimate: plan?.totalCost, breakdown: plan?.costBreakdown,
  })
  const { rows } = await db.sql.query(
    'SELECT 1 FROM channel_accounts WHERE patient_id=$1',
    [patient.id],
  )
  const canBind = !rows.length && (!existing || existing.email?.toLowerCase() === profile.email)
  return { ticketId: ticket.id, patientId: canBind ? patient.id : undefined, newPatient: !existing }
}

export async function completePortalReport(request: FastifyRequest, reply: FastifyReply | undefined,
  type: ReportType, number: string, report: unknown, profile: Profile, ref?: string,
  pendingSession?: ReturnType<typeof newPortalSession>, requireSession = false) {
  const email = profile.email.toLowerCase()
  const cookie = await transact(async db => {
    const current = await session(db, request)
    if (!current && !pendingSession && (!reply || requireSession)) throw new ChannelError('SESSION_EXPIRED', 401)
    if (current && current.email !== email) throw new ChannelError('EMAIL_MISMATCH', 409)
    let account = await patientAccount(db, email)
    const linkedPatient = account?.patient || (current?.verified ? current.patient_id : null)
    const { patientId, ticketId, newPatient } = await recordAssessment(db, { ...profile, email }, type, number,
      linkedPatient || null, report, ref)
    const newAccount = !account
    if (!account) {
      account = await db.save('user', {
        email, name: profile.fullName, active: true, role: 'patient', auth: 'email', patient: patientId,
      })
    }
    const login = current ? undefined : await startSession(db, request, account, false, pendingSession)
    if (newAccount && newPatient && login) await db.save('user', { ...account, initialScope: login.scope })
    const result = await db.sql.query(
      `UPDATE ${tables[type]} SET report_status='generated',report_result=$2,
       portal_account_id=$3,portal_scope=$4,channel_ticket_id=$5
       WHERE submission_no=$1 AND report_status='generating'`,
      [number, JSON.stringify(report), account.id, current?.verified ? null : current?.scope || login?.scope, ticketId],
    )
    if (!result.rowCount) throw new Error('Report already finalized')
    return login?.cookie
  })
  if (cookie && reply) appendSetCookie(reply, cookie)
}

export function reportIdentity(request:FastifyRequest) {
  return transact(async db=>{
    const current=await session(db,request)
    return { email:current?.email ?? null }
  },true)
}

export function myServices(request: FastifyRequest) {
  return transact(async db => {
    const current = await session(db, request)
    if (!current) return { signedIn: false }
    const { rows: reports } = await db.sql.query(
      Object.entries(tables).map(([type, table]) => `
        SELECT '${type}' AS type,r.submission_no AS "submissionNo",r.created_at AS "createdAt",
          t.doc->>'status' AS status,t.doc->'replies'->-1->>'reply' AS reply,
          t.id AS "ticketId",t.doc->>'planStatus' AS "planStatus",t.doc->'profile' AS profile,
          t.doc->>'estimate' AS estimate,t.doc->'breakdown' AS breakdown
        FROM ${table} r LEFT JOIN channel_tickets t ON t.id=r.channel_ticket_id
        WHERE r.portal_account_id=$1 AND r.portal_scope IS NOT DISTINCT FROM $2::uuid
          AND r.report_status='generated'
      `).join(' UNION ALL ') + ' ORDER BY "createdAt" DESC',
      [current.uid, current.verified ? null : current.scope],
    )
    const account = await serviceAccount(db, current)
    const care = account ? await patientState(db, account, 'portal') : undefined
    const orders = care?.orders.map(order => ({
      ...order, createdAt: order.created, paid: order.balance.net,
    })) || []
    return {
      signedIn: true, email: current.email, reports, orders,
      patient: care?.patients[0], stages: care?.stages, tickets: care?.tickets, meetings: care?.meetings,
      documents: care?.documents, refunds: care?.refunds, consultations: care?.consultations,
      simulatePayments: process.env.PORTAL_SIMULATED_PAYMENTS === 'true',
    }
  }, true)
}

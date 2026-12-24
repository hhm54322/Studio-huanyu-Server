import { randomUUID } from 'node:crypto'
import { z } from 'zod/v4'
import { type Store, assert, transact, ChannelError } from './db.js'
import { action, contactKey } from './domain.js'
import type { ConsultationStatus } from '../db/patientSubmissions.js'

export const ticketStatus: Record<ConsultationStatus, string> = {
  submitted: '待顾问联系',
  in_progress: '跟进中',
  waiting_user: '已联系',
  handoff: '跟进中',
  resolved: '已完成',
  closed: '已关闭',
}

const referral = z.object({
  eventId: z.string().min(5).max(150),
  ref: z.string().min(3).max(30).toUpperCase(),
  name: z.string().trim().min(1).max(120),
  contact: z.string().trim().min(3).max(160),
  country: z.string().trim().min(1).max(80),
  need: z.string().trim().min(1).max(500),
})
type Event = Omit<z.infer<typeof referral>, 'ref'> & {
  question?: string
  status?: ConsultationStatus
}
type Linked = { patient: string; ticket: string } | 'ok'

async function record(db: Store, event: Event, partner?: string, owner?: string) {
  // Keep the old event keys, including those imported from the legacy API.
  return db.once<Linked>('site', event.eventId, async () => {
    const { name, contact, country, need } = event
    const lead = owner ? { id: owner } : await action(
      db,
      { id: 'site', role: 'site', name: '独立站', created: '' },
      'patient',
      {
        name,
        contact,
        country,
        need,
        partner,
      },
    )
    const ticket = await db.save('ticket', {
      type: 'consult',
      source: 'website',
      patientSubmitted: Boolean(owner),
      number: 'C-' + randomUUID().slice(0, 10),
      patient: lead.id,
      topic: need,
      question: event.question || '来自独立站的咨询',
      name,
      phone: contact,
      country,
      status: ticketStatus[event.status ?? 'submitted'],
    })
    return { patient: lead.id, ticket: ticket.id }
  })
}

export async function resolvePartner(db: Store, ref: string) {
  const { rows } = await db.sql.query(
    "SELECT id FROM channel_partners WHERE doc->>'code'=$1 AND doc->>'active'='true'",
    [ref],
  )
  return rows[0]?.id as string | undefined
}

// Only for clients still using the signed server-to-server endpoint.
export async function acceptReferral(input: unknown) {
  const event = referral.parse(input)
  return transact(async (db) => {
    const partner = await resolvePartner(db, event.ref)
    assert(partner, '无效推荐码')
    await record(db, event, partner)
    return { accepted: true }
  })
}

export async function linkConsultation(db: Store, id: string, owner?: string) {
  const {
    rows: [row],
  } = await db.sql.query(
    `SELECT request_id,name,contact,country,topic,concern,channel_ref,status
    FROM consultation_submissions WHERE id=$1 AND channel_sync_at IS NULL FOR UPDATE`,
    [id],
  )
  if (!row) return false
  // Legacy forms accept free-text contacts. Keep those submissions in the
  // original inbox. Never guess a patient or silently reassign a referral.
  try {
    contactKey(row.contact)
  } catch (err) {
    if (err instanceof ChannelError || err instanceof z.ZodError) return false
    throw err
  }
  const partner = row.channel_ref
    ? await resolvePartner(db, row.channel_ref)
    : undefined
  if (!owner && row.channel_ref && !partner) return false
  const result = await record(
    db,
    {
      eventId: row.request_id,
      name: row.name,
      contact: row.contact,
      country: row.country || 'OTHER',
      need: row.topic || 'general',
      question: row.concern,
      status: row.status,
    },
    partner,
    owner,
  )
  await db.sql.query(
    `UPDATE consultation_submissions SET channel_sync_at=now(),
      channel_patient_id=$2,channel_ticket_id=$3,channel_retry_at=NULL
      WHERE id=$1`,
    [
      id,
      result === 'ok' ? null : result.patient,
      result === 'ok' ? null : result.ticket,
    ],
  )
  return true
}

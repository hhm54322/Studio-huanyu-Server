import { z } from 'zod'
import type { PoolClient } from 'pg'
import { clickPath, routesSchema, sourceCode } from './routes.js'
import { createHash } from 'node:crypto'
import { publicPath } from './source.js'

const number = z
  .object({
    id: z.string().uuid(),
    name: z.string().trim().min(1).max(60),
    phone: z.string().regex(/^[1-9]\d{6,14}$/),
    status: z.enum(['active', 'paused', 'backup', 'restricted']),
    routes: routesSchema,
    weight: z.number().int().min(1).max(1000),
    note: z.string().max(500),
    message: z.string().trim().max(800),
    // Keep accepting old saved rosters. Availability is entirely controlled by status.
    confirmed: z.boolean().optional(),
  })
  .strict()
  .transform(({ confirmed: _legacy, ...line }) => line)
export const schema = z
  .object({
    numbers: z.array(number).max(200),
    mode: z.enum(['round', 'weighted', 'fixed']),
    fixed: z.string().uuid().nullable(),
    days: z.number().int().min(1).max(36500).nullable(),
    auto: z.boolean(),
    emails: z.array(z.string().email().max(254)).max(50),
  })
  .strict()
  .superRefine((s, c) => {
    if (
      ['id', 'phone'].some(
        (k) => new Set(s.numbers.map((n) => (k === 'id' ? n.id : n.phone))).size !== s.numbers.length,
      ) ||
      new Set(s.emails).size !== s.emails.length
    )
      c.addIssue({ code: 'custom', message: '号码、标识或邮箱重复' })
    if (s.mode === 'fixed' && !s.fixed) c.addIssue({ code: 'custom', message: '请选择固定号码' })
  })
export type Settings = z.infer<typeof schema>
type Line = Settings['numbers'][number]
export const initial: Settings = {
  // No contact is implicitly enrolled when a new installation starts.
  numbers: [],
  mode: 'round',
  fixed: null,
  days: 7,
  auto: false,
  emails: [],
}
export const active = (s: Settings) => s.numbers.filter((n) => n.status === 'active')
export const enabled = (s: Settings) => active(s).filter((n) => s.mode !== 'fixed' || s.fixed === n.id)
export const layout = (s: Settings) =>
  JSON.stringify([s.mode, s.fixed, enabled(s).map((n) => [n.id, n.weight, n.phone, n.routes || []])])
// Only an explicitly reported technical failure can promote a configured standby.
export function promote(old: Settings, s: Settings, fault?: string) {
  if (!fault || !s.auto || old.mode !== s.mode || old.fixed !== s.fixed) return
  const before = enabled(old).find((n) => n.id === fault)
  const failed = s.numbers.find((n) => n.id === fault)
  if (!before || failed?.status !== 'paused' || failed.phone !== before.phone) return
  const spare = s.numbers.find((n) => n.status === 'backup' &&
    JSON.stringify(n.routes || []) === JSON.stringify(before.routes || []))
  if (!spare) return
  spare.status = 'active'
  if (s.mode === 'fixed') s.fixed = spare.id
}
export const implant =
  "Hello, I'm interested in All-on-4 half-arch implants (approx. US$3,680) in Shenzhen/Shanghai. I can send my dental photos or X-ray for a free assessment."
const generic: Record<string, string> = {
  zh: '您好，我想了解更多服务信息。',
  en: 'Hello, I would like more information about your services.',
  ms: 'Hai, saya ingin mengetahui lebih lanjut tentang perkhidmatan anda.',
  id: 'Halo, saya ingin mengetahui lebih lanjut tentang layanan Anda.',
  pt: 'Olá, gostaria de saber mais sobre os seus serviços.',
}
const reportGreeting: Record<string, string> = {
  zh: '您好，我看过来华就医评估报告了，想了解下一步怎么预约、大概需要多少钱。',
  en: 'Hi, I’ve read my assessment report. Could you help me plan a visit to China and estimate the cost?',
  ms: 'Hai, saya sudah membaca laporan penilaian saya. Boleh bantu saya membuat janji temu di China dan menganggarkan kosnya?',
  id: 'Halo, saya sudah membaca laporan penilaian saya. Bisakah Anda membantu saya membuat janji temu di Tiongkok dan memperkirakan biayanya?',
  pt: 'Olá, já li meu relatório de avaliação. Podem me ajudar a marcar uma consulta na China e estimar os custos?',
}
export function attribution(q: Record<string, unknown>) {
  const token = (k: string, def: string) =>
    typeof q[k] === 'string' && /^[a-z0-9_-]{1,90}$/i.test(q[k]) ? q[k] : def
  const src = q.src === 'landing' ? 'landing' : q.src === 'site' ? 'site' : 'direct'
  const page = src === 'direct' ? 'direct' : token('page', 'site')
  const entry = src === 'direct' ? 'direct' : token('entry', 'unknown')
  const lang = token('lang', '').toLowerCase()
  const utm = ['utm_source', 'utm_medium', 'utm_campaign'].map((k) =>
    typeof q[k] === 'string' && /^[\p{L}\p{N}_. -]{1,80}$/u.test(q[k]) ? q[k] : '',
  )
  const source_context = {
    lang,
    channel: token('channel', 'unknown').toLowerCase(),
    landing: publicPath(q.landing),
    contact_path: publicPath(clickPath(q)),
    code: sourceCode(q),
  }
  return { src, page, entry, source_context, utm_source: utm[0], utm_medium: utm[1], utm_campaign: utm[2] }
}
// A group of accounts serving several routes shares its cursor and binding.
// Only configured IDs can create keys. Never use arbitrary URLs as storage keys.
export function matchRoutes(s: Settings, path: string | undefined) {
  const available = enabled(s)
  let match = ''
  for (const n of available) {
    for (const route of n.routes || []) {
      if (route.length > match.length && (route === path || path?.startsWith(route + '/'))) match = route
    }
  }
  const accepts = (n: Line) => match ? n.routes?.includes(match) : !n.routes?.length
  const lines = available.filter(accepts)
  const scope = match ? createHash('sha256')
    .update(s.numbers.filter(accepts).map(n => n.id).sort().join(',')).digest('hex') + ':' : ''
  return { match, lines, scope, accepts }
}

function message(n: Line, q: Record<string, unknown>) {
  const lang = typeof q.lang === 'string' ? q.lang.toLowerCase() : 'en'
  const path = clickPath(q)
  const report = path === '/report' && (q.intent === 'report' ||
    q.entry === 'report-result-top' || q.entry === 'report-result-body')
  const greetings = report ? reportGreeting : generic
  const greeting = path === '/dental-implant' ? implant : Object.hasOwn(greetings, lang) ? greetings[lang] : greetings.en
  // Only the short public code is visible to customers. Never include raw acquisition data.
  return sourceCode(q) + ' ' + (n.message || greeting)
}

export function preview(s: Settings, q: Record<string, unknown>) {
  const { match, lines } = matchRoutes(s, clickPath(q))
  const weight = (n: Line) => s.mode === 'weighted' ? n.weight : 1
  const total = lines.reduce((sum, n) => sum + weight(n), 0)
  return {
    match,
    lines: lines.map(n => ({ name: n.name, phone: n.phone, weight: weight(n), total, text: message(n, q) })),
  }
}

function destination(n: Line, q: Record<string, unknown>) {
  return 'https://wa.me/' + n.phone + '?' + new URLSearchParams({ text: message(n, q) })
}
export async function allocate(db: PoolClient, visitor: string, q: Record<string, unknown>) {
  const a = attribution(q)
  // Serialize rule changes, binding checks and cursor advancement across processes.
  const {
    settings: s,
    turn,
    credits,
  } = (await db.query('select * from wa_rules where id=1 for update')).rows[0] as {
    settings: Settings
    turn: number
    credits: Record<string, number>
  }
  const { lines, scope } = matchRoutes(s, clickPath(q))
  const binding = scope + visitor
  const prior = (
    await db.query(
      `select *,clock_timestamp()-last_click < interval '3 seconds' as rapid from wa_binding where visitor=$1`,
      [binding],
    )
  ).rows[0]
  // Even rapid and returning clicks must match the operator's current route and fixed line.
  let line = lines.find((n) => n.id === prior?.line && n.phone === prior.phone)
  if (line && prior.expires && new Date(prior.expires).getTime() <= Date.now()) line = undefined
  if (line && prior.rapid) return destination(line, q)
  let kind = line ? 'return' : 'failed'
  if (!line && lines.length) {
    if (s.mode === 'weighted') {
      // Smooth weighted round robin avoids long runs for large equal weights.
      let best = lines[0],
        total = 0
      for (const n of lines) {
        total += n.weight
        credits[scope + n.id] = (credits[scope + n.id] || 0) + n.weight
        if (credits[scope + n.id] > credits[scope + best.id]) best = n
      }
      credits[scope + best.id] -= total
      line = best
      await db.query('update wa_rules set credits=$1 where id=1', [credits])
    } else {
      const cursor = (scope ? credits[scope + 'turn'] || 0 : turn) % lines.length
      line = lines[cursor]
      if (scope) {
        credits[scope + 'turn'] = cursor + 1
        await db.query('update wa_rules set credits=$1 where id=1', [credits])
      } else await db.query('update wa_rules set turn=$1 where id=1', [cursor + 1])
    }
    kind = 'new'
    await db.query(
      `insert into wa_binding(visitor,line,phone,expires) values($1,$2,$3,clock_timestamp()+$4::int * interval '24 hours')
   on conflict(visitor) do update set line=excluded.line,phone=excluded.phone,expires=excluded.expires,last_click=clock_timestamp()`,
      [binding, line.id, line.phone, s.days],
    )
  } else if (line)
    await db.query('update wa_binding set last_click=clock_timestamp() where visitor=$1', [binding])
  else if (prior?.rapid && !prior.line) return
  else
    await db.query(
      `insert into wa_binding(visitor) values($1) on conflict(visitor) do update set line=null,phone=null,last_click=clock_timestamp()`,
      [binding],
    )
  await db.query(
    `insert into wa_event(visitor,kind,line,name,phone,src,page,entry,utm_source,utm_medium,utm_campaign,source_context)
     values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [visitor, kind, line?.id, line?.name, line?.phone, a.src, a.page, a.entry,
      a.utm_source, a.utm_medium, a.utm_campaign, a.source_context],
  )
  return line ? destination(line, q) : undefined
}

import { z } from 'zod'
import type { PoolClient } from 'pg'
import { randomUUID } from 'node:crypto'

const number = z
  .object({
    id: z.string().uuid(),
    name: z.string().trim().min(1).max(60),
    phone: z.string().regex(/^[1-9]\d{6,14}$/),
    status: z.enum(['active', 'paused', 'backup', 'restricted']),
    weight: z.number().int().min(1).max(1000),
    note: z.string().max(500),
    message: z.string().trim().max(800),
    confirmed: z.boolean(),
  })
  .strict()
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
    if (s.numbers.some((n) => ['active', 'backup'].includes(n.status) && !n.confirmed))
      c.addIssue({ code: 'custom', message: '启用或备用前必须确认双向收发' })
    if (s.mode === 'fixed' && !s.fixed) c.addIssue({ code: 'custom', message: '请选择固定号码' })
  })
export type Settings = z.infer<typeof schema>
type Line = Settings['numbers'][number]
export const initial: Settings = {
  numbers: [
    {
      id: randomUUID(),
      phone: '639672862651',
      name: 'WA01',
      weight: 1,
      status: 'active',
      confirmed: true,
      note: '',
      message: '',
    },
  ],
  mode: 'round',
  fixed: null,
  days: 7,
  auto: false,
  emails: [],
}
export const active = (s: Settings) => s.numbers.filter((n) => n.status === 'active' && n.confirmed)
export const enabled = (s: Settings) => active(s).filter((n) => s.mode !== 'fixed' || s.fixed === n.id)
export const layout = (s: Settings) =>
  JSON.stringify([s.mode, s.fixed, enabled(s).map((n) => [n.id, n.weight, n.phone])])
// Only an explicitly reported technical failure can promote a tested standby.
export function promote(old: Settings, s: Settings, fault?: string) {
  if (!fault || !s.auto || old.mode !== s.mode || old.fixed !== s.fixed) return
  const before = enabled(old).find((n) => n.id === fault)
  const failed = s.numbers.find((n) => n.id === fault)
  if (!before || failed?.status !== 'paused' || failed.phone !== before.phone) return
  const spare = s.numbers.find((n) => n.status === 'backup' && n.confirmed)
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
export function attribution(q: Record<string, unknown>) {
  const token = (k: string, def: string) =>
    typeof q[k] === 'string' && /^[a-z0-9_-]{1,90}$/i.test(q[k]) ? q[k] : def
  const src = q.src === 'landing' ? 'landing' : q.src === 'site' ? 'site' : 'direct'
  const page = src === 'direct' ? 'direct' : token('page', 'site')
  const entry = src === 'direct' ? 'direct' : token('entry', 'unknown')
  const lang = token('lang', 'en')
  const utm = ['utm_source', 'utm_medium', 'utm_campaign'].map((k) =>
    typeof q[k] === 'string' && /^[\p{L}\p{N}_. -]{1,80}$/u.test(q[k]) ? q[k] : '',
  )
  const channel = token('channel', 'unknown')
  const paths = ['landing', 'contact_path'].flatMap((key) => {
    const path = q[key]
    return typeof path === 'string' && /^\/[a-z0-9/-]{0,128}$/.test(path) ? [key + '=' + path] : []
  })
  const source = [
    'HY1',
    'lang=' + lang,
    ...(src === 'landing' ? ['topic=dental'] : []),
    'page=' + page,
    'entry=' + entry,
    'channel=' + (src === 'landing' && channel === 'unknown' ? 'meta' : channel),
    ...paths,
    ...utm
      .map((x, i) => (x ? ['utm_source', 'utm_medium', 'utm_campaign'][i] + '=' + x : ''))
      .filter(Boolean),
  ].join(' | ')
  return { src, page, entry, utm, source, lang }
}
function destination(n: Line, a: ReturnType<typeof attribution>) {
  const text =
    n.message ||
    (a.src === 'landing' ? implant : Object.hasOwn(generic, a.lang) ? generic[a.lang] : generic.en)
  return 'https://wa.me/' + n.phone + '?' + new URLSearchParams({ text: text + '\nSource: ' + a.source })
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
  const lines = enabled(s)
  const prior = (
    await db.query(
      `select *,clock_timestamp()-last_click < interval '3 seconds' as rapid from wa_binding where visitor=$1`,
      [visitor],
    )
  ).rows[0]
  let line = lines.length ? active(s).find((n) => n.id === prior?.line && n.phone === prior.phone) : undefined
  if (line && prior.rapid) return destination(line, a)
  if (line && prior.expires && new Date(prior.expires).getTime() <= Date.now()) line = undefined
  let kind = line ? 'return' : 'failed'
  if (!line && lines.length) {
    if (s.mode === 'weighted') {
      // Smooth weighted round robin avoids long runs for large equal weights.
      let best = lines[0],
        total = 0
      for (const n of lines) {
        total += n.weight
        credits[n.id] = (credits[n.id] || 0) + n.weight
        if (credits[n.id] > credits[best.id]) best = n
      }
      credits[best.id] -= total
      line = best
      await db.query('update wa_rules set credits=$1 where id=1', [credits])
    } else {
      line = lines[turn % lines.length]
      await db.query('update wa_rules set turn=$1 where id=1', [(turn % lines.length) + 1])
    }
    kind = 'new'
    await db.query(
      `insert into wa_binding(visitor,line,phone,expires) values($1,$2,$3,clock_timestamp()+$4::int * interval '24 hours')
   on conflict(visitor) do update set line=excluded.line,phone=excluded.phone,expires=excluded.expires,last_click=clock_timestamp()`,
      [visitor, line.id, line.phone, s.days],
    )
  } else if (line)
    await db.query('update wa_binding set last_click=clock_timestamp() where visitor=$1', [visitor])
  else if (prior?.rapid && !prior.line) return
  else
    await db.query(
      `insert into wa_binding(visitor) values($1) on conflict(visitor) do update set line=null,phone=null,last_click=clock_timestamp()`,
      [visitor],
    )
  await db.query(
    `insert into wa_event(visitor,kind,line,name,phone,src,page,entry,utm_source,utm_medium,utm_campaign) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [visitor, kind, line?.id, line?.name, line?.phone, a.src, a.page, a.entry, ...a.utm],
  )
  return line ? destination(line, a) : undefined
}

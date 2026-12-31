import { transport, unseal } from './smtp.js'
import pg, { type PoolClient } from 'pg'
import { initial, active, enabled, layout, promote, type Settings } from './routing.js'
import { describeSource, trackingSource } from './source.js'
import nodemailer from 'nodemailer'
export const pool = new pg.Pool({
  connectionString: process.env.WA_DATABASE_URL,
  connectionTimeoutMillis: 4000,
  statement_timeout: 12000,
})
export async function tx<T>(fn: (db: PoolClient) => Promise<T>) {
  const db = await pool.connect()
  try {
    await db.query('begin')
    const value = await fn(db)
    await db.query('commit')
    return value
  } catch (err) {
    await db.query('rollback')
    throw err
  } finally {
    db.release()
  }
}
export async function setup() {
  if (!process.env.WA_DATABASE_URL) throw Error('WA_DATABASE_URL required')
  await tx(async (db) => {
    await db.query(`
 create table if not exists wa_rules(id int primary key check(id=1),settings jsonb not null,revision int default 1,turn int default 0);
 alter table wa_rules add column if not exists credits jsonb not null default '{}';
 create table if not exists wa_binding(visitor text primary key,line uuid,phone text,expires timestamptz,last_click timestamptz default clock_timestamp());
 create table if not exists wa_event(id bigserial primary key,at timestamptz default clock_timestamp(),visitor text,kind text,line uuid,name text,phone text,src text,page text,entry text,utm_source text,utm_medium text,utm_campaign text);
 alter table wa_event add column if not exists source_context jsonb;
 create index if not exists wa_event_at on wa_event(at);
 create index if not exists wa_event_line on wa_event(line,at);
 create table if not exists wa_log(id bigserial primary key,at timestamptz default now(),actor text,action text,old jsonb,current jsonb);
 create table if not exists wa_alert(id bigserial primary key,at timestamptz default now(),body text);
 create table if not exists wa_mail(id bigserial primary key,alert bigint references wa_alert,recipient text,attempt int default 0,due timestamptz default now(),sent timestamptz);
 create table if not exists wa_sender(id int primary key check(id=1),config jsonb not null,secret bytea not null);
 create table if not exists wa_admin(login text primary key,salt text,hash text);
 create table if not exists wa_session(token text primary key,login text references wa_admin,expires timestamptz);
 `)
    await db.query('insert into wa_rules(id,settings) values(1,$1) on conflict do nothing', [initial])
  })
}
export async function change(db: PoolClient, actor: string, revision: number, s: Settings, fault?: string) {
  const row = (await db.query('select * from wa_rules where id=1 for update')).rows[0]
  if (row.revision !== revision) return false
  const old: Settings = row.settings
  promote(old, s, fault)
  // Preserve uninterrupted activation order. New, replaced or re-enabled
  // destinations join at the end, regardless of their original table row.
  const previous = active(old)
  const rank = (n: Settings['numbers'][number]) => {
    const i = previous.findIndex((x) => x.id === n.id && x.phone === n.phone)
    return i < 0 ? previous.length : i
  }
  const ordered = active(s).sort((a, b) => rank(a) - rank(b))
  let index = 0
  s.numbers = s.numbers.map((n) => (n.status === 'active' ? ordered[index++] : n))
  const current = enabled(s)
  let turn = layout(old) === layout(s) ? row.turn : 0
  const beforeGlobal = previous.filter(n => !n.routes?.length)
  const afterGlobal = current.filter(n => !n.routes?.length)
  if (old.mode === 'round' && s.mode === 'round' && row.turn && beforeGlobal.length && afterGlobal.length) {
    const last = (row.turn + beforeGlobal.length - 1) % beforeGlobal.length
    for (let step = 0; step < beforeGlobal.length; step++) {
      const prior = beforeGlobal[(last - step + beforeGlobal.length) % beforeGlobal.length]
      const position = afterGlobal.findIndex((n) => n.id === prior.id && n.phone === prior.phone)
      if (position >= 0) {
        turn = position + 1
        break
      }
    }
  }
  const removed = active(old).filter((n) => !active(s).some((x) => x.id === n.id && x.phone === n.phone))
  if (removed.length)
    await db.query('delete from wa_binding where line=any($1::uuid[])', [removed.map((n) => n.id)])
  await db.query('update wa_rules set settings=$1,revision=revision+1,turn=$2,credits=$3 where id=1', [
    s,
    turn,
    layout(old) === layout(s) ? row.credits : {},
  ])
  await db.query('insert into wa_log(actor,action,old,current) values($1,$2,$3,$4)', [
    actor,
    fault ? '技术故障 ' + fault : '更新接待配置',
    old,
    s,
  ])
  if (!current.length && (enabled(old).length || s.emails.join() !== old.emails.join())) {
    const body =
      'WhatsApp 无可用接待号码，已停止跳转。影响范围：广告直链、种植牙落地页、全站咨询按钮。请投手立即暂停相关广告并核对停投状态。'
    const { id } = (await db.query('insert into wa_alert(body) values($1) returning id', [body])).rows[0]
    for (const email of s.emails)
      await db.query('insert into wa_mail(alert,recipient) values($1,$2)', [id, email])
  }
  return true
}
export async function deliver(send?: (to: string, text: string) => Promise<void>) {
  if (!send) {
    if (
      !(await pool.query('select 1 from wa_mail where sent is null and due<=now() and attempt<8 limit 1'))
        .rowCount
    )
      return
    const stored = (await pool.query('select config,secret from wa_sender where id=1')).rows[0]
    const from = stored?.config.from || process.env.WA_FROM
    const url = process.env.WA_SMTP_URL
    if (!from || (!stored && !url)) return
    const smtp = stored
      ? await transport(stored.config, unseal(stored.config, stored.secret))
      : nodemailer.createTransport(url!, { disableFileAccess: true, disableUrlAccess: true })
    send = async (to, text) => {
      await smtp.sendMail({ to, from, subject: '[紧急] WhatsApp 接待已停止', text })
    }
  }
  const pending =
    await pool.query(`with batch as (select id from wa_mail where sent is null and due<=now() and attempt<8 order by id limit 50 for update skip locked)
 update wa_mail m set attempt=attempt+1,due=now()+interval '3 minutes' * (attempt+1)
 from wa_alert a,batch where m.id=batch.id and m.alert=a.id returning m.id,m.recipient,a.at,a.body`)
  await Promise.all(
    pending.rows.map(async (r) => {
      try {
        await send!(r.recipient, new Date(r.at).toISOString() + '\n' + r.body)
        await pool.query('update wa_mail set sent=now() where id=$1', [r.id])
      } catch {
        console.error('WhatsApp alert pending', r.id)
      }
    }),
  )
}
// Phase 1 has no inbound message feed. Never derive this field from clicks.
const counts = `count(*) filter(where kind!='failed')::int as clicks,count(*) filter(where kind='new')::int as fresh,
 count(*) filter(where kind='return')::int as reused,count(*) filter(where kind='failed')::int as failed,
 count(distinct visitor) filter(where kind!='failed')::int as visitors,'未接入' as inquiries`
export async function report(db: PoolClient, q: Record<string, string>, csv = false) {
  const period = ['today', 'yesterday', '7', '30'].includes(q.period) ? q.period : 'today'
  const day = `date_trunc('day',now() at time zone 'Asia/Shanghai')`
  const params: (number | string)[] = [
    period === 'yesterday' ? 1 : period === 'today' ? 0 : Number(period) - 1,
    period === 'yesterday' ? 0 : 1,
  ]
  const where = [
    `at >= ((${day} - $1::int * interval '1 day') at time zone 'Asia/Shanghai') and at < ((${day} + $2::int * interval '1 day') at time zone 'Asia/Shanghai')`,
  ]
  for (const key of ['src', 'phone', 'line', 'utm_source', 'utm_campaign', 'utm_medium', 'page', 'entry'])
    if (q[key] && typeof q[key] === 'string') where.push(key + '::text=$' + params.push(q[key]))
  const from = ' from wa_event where ' + where.join(' and ')
  await db.query('set transaction isolation level repeatable read, read only')
  const summary = (await db.query('select ' + counts + from, params)).rows[0]
  const groups = (
    await db.query(
      'select phone,src,page,entry,utm_source,utm_medium,utm_campaign,(array_agg(name order by id desc))[1] as name,' +
        // Keep existing totals and groups. A shared label is valid only if all
        // clicks in the group supplied the same value, including legacy rows.
        `jsonb_build_object(
           'lang', case when count(distinct coalesce(source_context->>'lang',''))=1 then max(source_context->>'lang') end,
           'channel', case when count(distinct coalesce(source_context->>'channel',''))=1 then max(source_context->>'channel') end
         ) as source_context,` + counts +
        from +
        ' group by 1,2,3,4,5,6,7 order by clicks desc',
      params,
    )
  ).rows
  const totals = (
    await db.query(
      'select phone,(array_agg(name order by id desc))[1] as name,' +
        counts +
        from +
        ' group by 1 order by clicks desc',
      params,
    )
  ).rows
  const offset = Math.max(0, Math.min(100000000, parseInt(q.offset) || 0))
  const details = (
    await db.query(
      `select to_char(at at time zone 'Asia/Shanghai','YYYY-MM-DD HH24:MI:SS') as time,name,phone,src,page,entry,utm_source,utm_medium,utm_campaign,source_context,kind,'未接入' as inquiries` +
        from +
        ' order by at desc,id desc' +
        (csv ? '' : ' limit 50 offset ' + offset),
      params,
    )
  ).rows
  for (const row of groups) row.description = describeSource(row)
  for (const row of details) {
    row.description = describeSource(row)
    row.tracking = trackingSource(row)
  }
  return { summary, groups, totals, details }
}
export function exportRows(data: Awaited<ReturnType<typeof report>>) {
  const quote = (v: unknown) =>
    '"' +
    String(v ?? '')
      .replace(/^\s*[=+@\-\t\r]/, "'$&")
      .replaceAll('"', '""') +
    '"'
  const keys = [
    'name',
    'phone',
    'src',
    'page',
    'entry',
    'utm_source',
    'utm_medium',
    'utm_campaign',
    'clicks',
    'fresh',
    'reused',
    'visitors',
    'failed',
    'inquiries',
    'time',
    'kind',
  ]
  const rows = [{ name: '总计', ...data.summary }, ...data.totals, ...data.groups, ...data.details]
  return (
    '\uFEFF名称,号码,入口,页面,按钮,广告来源,媒介,活动,有效点击,新分配,回访复用,独立访客,失败,实际询盘,时间（北京时间）,结果,来源说明,原始追踪串\r\n' +
    rows.map((r) => [
      ...keys.map((k) => quote(r[k])),
      quote(r.description?.summary.replaceAll('\n', ' · ')),
      quote(r.tracking),
    ].join(',')).join('\r\n')
  )
}

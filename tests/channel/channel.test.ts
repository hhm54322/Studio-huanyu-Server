import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { setup } from './setup.js'
const { pass, base, transact, seed } = await setup()
await seed()
const client = () => {
  let cookie = ''
  return async (
    path: string,
    data?: any,
    status = 200,
    proof = false,
    key = randomUUID(),
  ) => {
    let body: any = data && JSON.stringify(data)
    if (proof) {
      body = new FormData()
      body.append('payload', JSON.stringify(data))
      body.append('file', new Blob(['%PDF-1.4\n%%EOF']), 'test.pdf')
    }
    const r = await fetch(base + path, {
      headers: {
        'X-HY': '1',
        cookie,
        'Idempotency-Key': key,
        ...(proof ? {} : { 'Content-Type': 'application/json' }),
        ...(path === 'site/leads'
          ? { Authorization: 'Bearer ' + process.env.SITE_SECRET }
          : {}),
      },
      body,
      method: data ? 'POST' : 'GET',
    })
    cookie = r.headers.get('set-cookie')?.split(';')[0] || cookie
    if (path.startsWith('files/') && r.ok) return r.arrayBuffer()
    const json: any = await r.json()
    assert.equal(r.status, status, JSON.stringify(json).slice(0, 160))
    return json
  }
}
test('双渠道、多角色、独立站、收款与结算', async (t) => {
  const admin = client(),
    a = client(),
    b = client(),
    guide = client(),
    srv = client(),
    fin = client()
  await a('state', undefined, 401)
  await admin('login', { email: 'admin@example.com', pass })
  const write = async (op: string, d: any) =>
    (await admin('actions/' + op, d)).id
  const A = await write('partner', {
    code: 'AAA',
    name: 'A',
    region: 'MY',
    rate: 1000,
  })
  const B = await write('partner', {
    code: 'BBB',
    name: 'B',
    region: 'TH',
    rate: 1200,
  })
  const user = async (
    role: string,
    name: string,
    c: ReturnType<typeof client>,
    partner?: string,
  ) => {
    const email = name + '@example.com'
    const id = await write('user', { email, name, pass, role, partner })
    await c('login', { email, pass })
    return id
  }
  await user('partner', 'a', a, A)
  await user('partner', 'b', b, B)
  const g = await user('guide', 'local', guide),
    s = await user('service', 'service', srv)
  await user('finance', 'finance', fin)
  const lead = {
    contact: '+60123456789',
    country: 'MY',
    need: 'Dental',
    name: 'Demo',
  }
  const { id: p } = await a('actions/patient', { ...lead, partner: B })
  assert.equal((await b('state')).patients.length, 0)
  await b('actions/patient', { ...lead, contact: '0060 123456789' }, 400)
  await b('actions/transfer', { id: p, partner: B, note: 'override' }, 400)
  const event = {
    ...lead,
    eventId: 'web-form',
    ref: 'bbb',
    contact: 'demo@example.com',
  }
  await admin('site/leads', event)
  await admin('site/leads', event)
  assert.equal((await b('state')).patients.length, 1)
  await write('assign', { id: p, owners: [s, g] })
  await srv('actions/follow', { id: p, note: 'Internal', visible: false })
  await srv('actions/follow', { id: p, note: 'Public', visible: true })
  assert.deepEqual(
    (await a('state')).patients[0].history.map((h: any) => h.note),
    ['Public'],
  )
  const { id } = await srv('actions/plan', {
    patient: p,
    title: 'T',
    city: '上海',
    period: '7d',
    terms: 'terms',
    total: 100000,
    deposit: 20000,
  })
  const pay = (
    type: string,
    amount: number,
    status = 200,
    proof = false,
    key = randomUUID(),
    ref: string = randomUUID(),
  ) =>
    fin(
      'actions/payment',
      {
        id,
        type,
        amount,
        ref,
        payee: 'ops',
        date: '2026-01-01',
        verified: true,
      },
      status,
      proof,
      key,
    )
  await pay('定金', 20000, 400)
  await srv('actions/confirm', { id, note: 'phone' })
  await fin('actions/close', { id }, 400)
  await pay('尾款', 50000, 400, true)
  await pay('定金', 20000)
  await pay('尾款', 50000, 400)
  const key = randomUUID()
  await pay('尾款', 50000, 200, true, key)
  await pay('尾款', 50000, 200, true, key)
  await pay('尾款', 40000, 400, true)
  await pay('尾款', 30000, 200, true)
  const prepaid = (await fin('state')).orders[0]
  assert.equal(prepaid.stage, 0)
  assert.equal(prepaid.balance.tailState, '已支付')
  for (let stage = 1; stage <= 3; stage++)
    await srv('actions/journey', { id, stage, note: 'service update' })
  await pay('退款', 10000)
  await pay('开票', 90000)
  await srv('actions/close', { id, note: 'done' }, 400)
  for (let index = 0; index < 4; index++)
    await srv('actions/task', {
      id,
      index,
      owner: g,
      status: '已完成',
      date: '2026-01-01',
      note: 'private note',
    })
  const doc = await guide('state')
  assert.equal(doc.orders[0].total, undefined)
  assert.equal(JSON.stringify(await a('state')).includes('private note'), false)
  const f = (await fin('state')).orders[0].payments[1].file
  await a('files/' + f, undefined, 400)
  await fin('files/' + f)
  for (let stage = 4; stage <= 5; stage++)
    await guide('actions/journey', { id, stage, note: 'service update' })
  await srv('actions/discharge', { id, note: '已发布交接' })
  await fin('actions/close', { id, note: 'done' })
  await fin('actions/close', { id, note: 'again' }, 400)
  assert.equal((await a('state')).commissions[0].patientName, lead.name)
  await write('rate', { id: A, rate: 2000 })
  await write('transfer', { id: p, partner: B, note: 'approved' })
  assert.equal((await a('state')).patients.length, 0)
  assert.equal(
    (await transact((db) => db.all('patient'))).find((x) => x.id === p)?.first,
    A,
  )
  const c = (await a('state')).commissions[0]
  assert.equal(c.patientName, undefined)
  assert.equal(c.amount, 10000)
  assert.equal(c.base, 100000)
  assert.equal(c.rate, 1000)
  assert.equal((await b('state')).commissions.length, 0)
  await pay('退款', 1000)
  assert.equal((await a('state')).commissions[0].amount, 10000)
  await fin('actions/settle', { id: c.id, ref: 'bank-01' }, 200, true)
  await fin('actions/settle', { id: c.id, ref: 'bank-01' }, 400, true)
  await pay('退款', 10000)
  const settled = (await a('state')).commissions
  assert.equal(settled.length, 1)
  assert.equal(settled[0].status, '已结算')
  assert.equal(settled[0].amount, 10000)
  assert.equal((await b('state')).commissions.length, 0)
  await admin('site/leads', { ...event, eventId: 'repeat', ref: 'AAA' })
  assert.equal((await a('state')).patients.length, 0)
  await write('togglePartner', { id: B })
  await b('state', undefined, 401)
})

import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { setup } from './setup.js'

const { server, seed, pool, transact, action, root, pass } = await setup()
await seed()
const admin = (op: string, data: any) =>
  transact((db) => action(db, root, op, data))
const team = (
  await admin('partner', {
    name: 'Team',
    region: 'MY',
    code: 'QA1',
    rate: 1000,
  })
).id
let clientIp = 0
const submit = (input: Record<string, unknown>) =>
  server.inject({
    method: 'POST',
    url: '/api/consultations',
    payload: input,
    remoteAddress: `192.0.2.${++clientIp}`,
  })
const input = {
  requestId: randomUUID(),
  country: 'MY',
  name: 'QA',
  contact: '+12025550125',
  topic: 'dental',
  concern: 'Private request',
  channelRef: 'QA1',
}
const login = (email: string, secret = pass, space = 'crm') =>
  server.inject({
    method: 'POST',
    url: '/api/login?space=' + space,
    headers: { 'x-hy': '1' },
    payload: { email, pass: secret },
  })
const ops = await login('admin@example.com')
const cookie = ops.headers['set-cookie']!.toString().split(';')[0]
const mutate = (op: string, payload: object, key = randomUUID()) =>
  server.inject({
    method: 'POST',
    url: '/api/actions/' + op + '?space=crm',
    headers: { cookie, 'x-hy': '1', 'idempotency-key': key },
    payload,
  })

test('官网并发提交只生成一条线索和一条咨询，渠道看不到咨询内容', async () => {
  const results = await Promise.all(
    Array.from({ length: 5 }, () => submit(input)),
  )
  assert.equal(results.filter((r) => r.statusCode === 201).length, 1)
  assert.ok(results.every((r) => [200, 201].includes(r.statusCode)))
  const { rows } = await pool.query(
    `SELECT p.partner_id,t.doc FROM consultation_submissions s
    JOIN channel_patients p ON p.id=s.channel_patient_id
    JOIN channel_tickets t ON t.id=s.channel_ticket_id AND t.patient_id=p.id
    WHERE s.request_id=$1`,
    [input.requestId],
  )
  assert.equal(rows.length, 1)
  assert.equal(rows[0].partner_id, team)
  assert.equal(rows[0].doc.question, input.concern)
  assert.equal((await pool.query('SELECT id FROM channel_tickets')).rowCount, 1)
  const state = await server.inject({
    url: '/api/state?space=crm',
    headers: { cookie },
  })
  assert.equal(state.json().tickets[0].question, input.concern)
  await admin('user', {
    email: 'partner@qa.test',
    name: 'Team QA',
    pass,
    role: 'partner',
    partner: team,
  })
  const partner = await login('partner@qa.test', pass, 'partner')
  assert.equal(partner.json().patients.length, 1)
  assert.ok(!partner.body.includes(input.concern))
  assert.equal((await submit({ ...input, topic: 'general' })).statusCode, 409)
})

test('自然流量、新的重复咨询和无效渠道码不会错误变更归属', async () => {
  const post = (contact: string, channelRef?: string) =>
    submit({ ...input, contact, channelRef, requestId: randomUUID() })
  assert.equal((await post(input.contact)).statusCode, 201)
  assert.equal((await post('+12025550126')).statusCode, 201)
  assert.equal((await post('+12025550127', 'BAD')).statusCode, 201)
  const patients = await transact((db) => db.all('patient'), true)
  assert.equal(patients.length, 2)
  assert.equal(patients.find((p) => p.contact === input.contact)?.partner, team)
  assert.equal(
    patients.find((p) => p.contact === '+12025550126')?.partner,
    undefined,
  )
  assert.equal(
    (
      await pool.query(
        'SELECT id FROM consultation_submissions WHERE channel_sync_at IS NULL',
      )
    ).rowCount,
    1,
  )
})

test('相同请求并发重试只记一次定金，失败后重试不会留下半笔账', async () => {
  const patient = (
    await admin('patient', {
      name: 'Billing',
      country: 'TH',
      contact: '+12025550128',
      need: 'A',
    })
  ).id
  const id = (
    await admin('plan', {
      patient,
      title: 'Plan',
      terms: 'terms',
      city: 'City',
      period: 'Week',
      total: 2000,
      deposit: 500,
    })
  ).id
  await admin('confirm', { id, note: 'ok' })
  const payment = {
    id,
    type: '定金',
    ref: 'QA-1',
    amount: 500,
    verified: true,
    date: '2024-01-01',
    payee: 'QA',
  }
  const key = randomUUID()
  assert.equal(
    (await mutate('payment', { ...payment, amount: 501 }, key)).statusCode,
    400,
  )
  const results = await Promise.all(
    Array.from({ length: 6 }, () => mutate('payment', payment, key)),
  )
  assert.ok(results.every((r) => r.statusCode === 200))
  assert.equal(new Set(results.map((r) => r.body)).size, 1)
  const order = await transact((db) => db.get('order', id), true)
  assert.equal(order.payments.length, 1)
  assert.equal(
    (await pool.query('SELECT id FROM channel_payments')).rowCount,
    1,
  )
})

test('管理员重置密码后旧会话和旧密码失效，新密码可登录', async () => {
  const email = 'reset@qa.test'
  const { id } = await admin('user', {
    email,
    name: 'Reset',
    pass,
    role: 'finance',
  })
  const old = (await login(email)).headers['set-cookie']!.toString().split(
    ';',
  )[0]
  const fresh = randomUUID()
  assert.equal((await mutate('reset', { id, pass: fresh })).statusCode, 200)
  assert.equal(
    (
      await server.inject({
        url: '/api/state?space=crm',
        headers: { cookie: old },
      })
    ).statusCode,
    401,
  )
  assert.equal((await login(email)).statusCode, 400)
  assert.equal((await login(email, fresh)).statusCode, 200)
})

test('两笔独立的并发定金登记只有一笔能使订单生效', async () => {
  const { id: patient } = await admin('patient', {
    name: 'Check',
    country: 'MY',
    contact: '+12025550181',
    need: 'B',
  })
  const { id } = await admin('plan', {
    patient,
    title: 'B',
    terms: 'terms',
    city: 'City',
    period: 'Week',
    total: 3000,
    deposit: 1000,
  })
  await admin('confirm', { id, note: 'ok' })
  const pay = {
    id,
    type: '定金',
    amount: 1000,
    verified: true,
    date: '2024-01-01',
    payee: 'QA',
  }
  const results = await Promise.all(
    ['B1', 'B2'].map((ref) => mutate('payment', { ...pay, ref })),
  )
  assert.deepEqual(results.map((r) => r.statusCode).sort(), [200, 400])
  const { rows } = await pool.query(
    'SELECT doc FROM channel_payments WHERE order_id=$1',
    [id],
  )
  assert.equal(rows.length, 1)
  assert.equal(rows[0].doc.amount, 1000)
})

test('不同咨询同时使用同一联系方式时保留全部工单且仅生成一个患者', async () => {
  const contact = '+12025550182'
  const requests = Array.from({ length: 4 }, () => ({
    ...input,
    requestId: randomUUID(),
    contact,
  }))
  const responses = await Promise.all(requests.map(submit))
  assert.ok(responses.every((r) => r.statusCode === 201))
  const { rows } = await pool.query(
    'SELECT channel_patient_id,channel_ticket_id FROM consultation_submissions WHERE contact=$1',
    [contact],
  )
  assert.equal(rows.length, 4)
  assert.equal(new Set(rows.map((x) => x.channel_ticket_id)).size, 4)
  assert.equal(new Set(rows.map((x) => x.channel_patient_id)).size, 1)
})

test('旧推荐接口拒绝未签名请求，已经受理的旧请求不会被重放', async () => {
  const eventId = randomUUID()
  const payload = {
    eventId,
    ref: 'QA1',
    country: 'TH',
    need: 'dental',
    contact: '+12025550183',
    name: 'Prior',
  }
  const denied = await server.inject({
    method: 'POST',
    url: '/api/site/leads',
    payload,
  })
  assert.equal(denied.statusCode, 403)
  const result = await server.inject({
    method: 'POST',
    url: '/api/site/leads',
    payload,
    headers: { authorization: 'Bearer ' + process.env.SITE_SECRET },
  })
  assert.equal(result.statusCode, 200)
  assert.equal(
    (await submit({ ...input, contact: payload.contact, requestId: eventId }))
      .statusCode,
    201,
  )
  const { rows } = await pool.query(
    "SELECT id FROM channel_tickets WHERE doc->>'phone'=$1",
    [payload.contact],
  )
  assert.equal(rows.length, 1)
})

test('官网游客填写相同联系方式不会向已有患者账号披露咨询内容', async () => {
  const contact = '+12025550184'
  const email = 'private@qa.test'
  const { id: patient } = await admin('patient', {
    country: 'MY',
    name: 'QA',
    contact,
    need: 'QA',
  })
  await admin('user', { name: 'QA', email, role: 'patient', pass, patient })
  const response = await submit({ ...input, contact, requestId: randomUUID() })
  assert.equal(response.statusCode, 201)
  const account = await login(email, pass, 'patient')
  assert.equal(account.statusCode, 200)
  assert.equal(account.json().tickets.length, 0)
  assert.ok(!account.body.includes(input.concern))
  const result = await pool.query(
    'SELECT channel_patient_id FROM consultation_submissions WHERE id=$1',
    [response.json().submissionId],
  )
  assert.equal(result.rows[0].channel_patient_id, patient)
})

test('官网咨询队列和运营后台双向更新工单状态，保留交接标记及回复', async () => {
  const { updateConsultationStatus, getConsultationSubmission } = await import(
    '../../src/db/patientSubmissions.js'
  )
  const submitted = await submit({
    ...input,
    requestId: randomUUID(),
    contact: '+12025550185',
  })
  assert.equal(submitted.statusCode, 201, submitted.body)
  const id = submitted.json().submissionId
  const ticketId = (
    await pool.query(
      'SELECT channel_ticket_id FROM consultation_submissions WHERE id=$1',
      [id],
    )
  ).rows[0].channel_ticket_id
  const readTicket = () => transact((db) => db.get('ticket', ticketId), true)
  await updateConsultationStatus(id, 'handoff')
  assert.equal((await readTicket()).status, '跟进中')
  const review = (status: string) =>
    mutate('review', {
      id: ticketId,
      reply: 'QA reply',
      status,
    })
  assert.equal((await review('跟进中')).statusCode, 200)
  assert.equal((await getConsultationSubmission(id)).status, 'handoff')
  assert.equal((await review('已完成')).statusCode, 200)
  assert.equal((await getConsultationSubmission(id)).status, 'resolved')
  await updateConsultationStatus(id, 'closed')
  const ticket = await readTicket()
  assert.equal(ticket.status, '已关闭')
  assert.equal(ticket.replies.length, 2)
})

test('补录已处理的旧推荐咨询时沿用其状态，重复补录不会重开工单', async () => {
  const { linkConsultation } = await import('../../src/channel/site.js')
  const { rows } = await pool.query(
    `INSERT INTO consultation_submissions
       (request_id, name, contact, channel_ref, status)
     VALUES ($1, 'QA', '+12025550186', 'QA1', 'resolved') RETURNING id`,
    [randomUUID()],
  )
  const link = () => transact((db) => linkConsultation(db, rows[0].id))
  assert.equal(await link(), true)
  assert.equal(await link(), false)
  const result = await pool.query(
    `SELECT doc->>'status' AS status FROM channel_tickets
     WHERE doc->>'phone'='+12025550186'`,
  )
  assert.deepEqual(result.rows, [{ status: '已完成' }])
})

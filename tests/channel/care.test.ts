import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
process.env.PROTOTYPE_ESTIMATES = 'true'
import { setup } from './setup.js'
const { pass, base, transact, seed } = await setup()
await seed()
const client = () => {
  let cookie = ''
  return async (
    path: string,
    data?: any,
    status = 200,
    proof: boolean | number = false,
    key = randomUUID(),
  ) => {
    let body: any = data && JSON.stringify(data)
    if (proof) {
      body = new FormData()
      body.append('payload', JSON.stringify(data))
      for (let i = 0; i < Number(proof); i++)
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
    if (path.startsWith('files/') && r.ok) {
      assert.equal(status, 200, 'unexpected file disclosure')
      return r.arrayBuffer()
    }
    const json: any = await r.json()
    assert.equal(r.status, status, JSON.stringify(json).slice(0, 160))
    return json
  }
}
import { before } from 'node:test'
const ops = client(),
  patient = client(),
  partner = client(),
  service = client(),
  other = client(),
  finance = client()
const api = (
  clientFn: ReturnType<typeof client>,
  op: string,
  data: any,
  status = 200,
  proof: number | boolean = false,
) => clientFn('actions/' + op, data, status, proof)
const act = async (
  c: ReturnType<typeof client>,
  op: string,
  data: any,
  proof = false,
) => (await api(c, op, data, 200, proof)).id
const user = (n: string) => ({ email: n + '@example.com', pass })
const lead = {
  country: 'MY',
  name: 'Test',
  need: '牙科',
  contact: '+60123450000',
}
const profile = {
  ...lead,
  email: 'self@example.com',
  gender: '女',
  nationality: '马来西亚',
  birth: '1990-01-01',
  insurance: '自费',
  docNo: 'DEMO-PRIVATE',
  complaint: '测试用牙科资料说明',
}
const grant = async (
  c: ReturnType<typeof client>,
  role: string,
  partner?: string,
) => {
  const id = await act(ops, 'user', {
    name: role,
    role,
    ...user(role),
    partner,
  })
  await c('login', user(role))
  return id
}
let owner = '',
  pid = '',
  team = ''
before(async () => {
  await ops('login', user('admin'))
  team = await act(ops, 'partner', {
    code: 'REF01',
    name: 'Referral',
    rate: 1250,
    region: 'MY',
  })
  await grant(partner, 'partner', team)
  owner = await grant(service, 'service')
  await grant(finance, 'finance')
  for (const [i, c] of [patient, other].entries()) {
    const name = 'patient' + i
    await c('register', {
      ...lead,
      contact: lead.contact + i,
      ...user(name),
      ref: i ? undefined : 'REF01',
      consent: true,
    })
    const state = await c('login', user(name))
    if (i === 0) {
      pid = state.patients[0].id
      await act(ops, 'assign', { id: pid, owners: [owner] })
      await act(patient, 'profile', profile)
    }
  }
})
const getState = () => patient('state')
test('患者注册、角色绑定、同一联系方式不可冒领、档案敏感字段隔离', async () => {
  assert.equal((await partner('state')).patients.length, 1)
  assert.equal((await partner('state')).patients[0].nationality, '马来西亚')
  const denied = await client()(
    'register',
    { ...lead, ...user('repeat'), consent: true },
    400,
  )
  assert.ok(denied.error)
  await api(
    ops,
    'user',
    { name: 'dup', role: 'patient', patient: pid, ...user('duplicate') },
    400,
  )
  await api(other, 'profile', {
    ...profile,
    contact: '+60123450001',
    name: 'Another',
    patient: pid,
  })
  assert.equal((await getState()).patients[0].name, 'Test')
  for (const c of [partner, finance])
    assert.ok(!JSON.stringify(await c('state')).includes('DEMO-PRIVATE'))
  await api(patient, 'profile', { ...profile, birth: '2099-04-30' }, 400)
  await api(patient, 'profile', { ...profile, insurance: '其他保险公司' }, 400)
})
test('咨询受理、状态、关联负责人及多次回复', async () => {
  const id = await act(patient, 'consult', {
    topic: '牙科',
    question: '请问如何预约',
    name: 'Q',
    phone: lead.contact,
    country: 'MY',
  })
  await api(partner, 'review', { id, status: '已完成', reply: 'no' }, 400)
  await act(service, 'review', { id, status: '跟进中', reply: '已收到', owner })
  await act(service, 'review', { id, status: '已完成', reply: '请提交预约' })
  const t = (await getState()).tickets.find((r: any) => r.id === id)
  assert.equal(t.replies.length, 2)
  assert.equal(t.status, '已完成')
  assert.equal((await other('state')).tickets.length, 0)
})
for (const type of ['简易询价', '专业评估', '二次意见', '牙科评估']) {
  test(type + ' · 五项费用、对比、原始快照与附件审核', async () => {
    const params = {
      type,
      project: type === '牙科评估' ? '种植牙' : undefined,
      regions: ['美国', '英国'],
      diagnosis: '测试输入',
      visit: 'next month',
    }
    if (type !== '简易询价') await api(patient, 'assessment', params, 400)
    const id = await act(patient, 'assessment', params, true)
    await act(patient, 'profile', { ...profile, insurance: 'Bupa' })
    const t = (await getState()).tickets.find((x: any) => x.id === id)
    assert.equal(
      t.items.reduce((a: number, b: number) => a + b),
      t.total,
    )
    assert.equal(t.comparisons.length, 2)
    assert.equal(t.profile.insurance, '自费')
    await act(patient, 'profile', profile)
    const doc = (await service('state')).documents.find(
      (f: any) => f.parent === id,
    )
    for (const c of [finance, partner, other])
      await c('files/' + doc.file, undefined, 400)
    assert.ok((await service('files/' + doc.file)).byteLength)
    await act(service, 'fileReview', {
      id: doc.id,
      status: '待补充',
      note: '请补交第二页',
    })
    await api(other, 'attachment', { id, kind: 'assessment' }, 400, true)
    await act(patient, 'attachment', { id, kind: 'assessment' }, true)
    assert.equal(
      (await getState()).documents.filter((f: any) => f.parent === id).length,
      2,
    )
    await act(service, 'review', {
      id,
      status: '已反馈',
      reply: '测试评估反馈',
    })
    assert.equal(
      (await getState()).tickets.find((x: any) => x.id === id).reply,
      '测试评估反馈',
    )
  })
}
const booking = {
  name: 'A',
  phone: '111',
  language: '英语',
  country: 'MY',
  need: '线上咨询',
  date: '2099-04-06',
  slot: '10:00 UTC',
}
const candidate = {
  name: 'Doctor Secret',
  hospital: 'Internal Hospital',
  department: 'Dentistry',
  owner: 'ops',
  availability: 'Thu',
  status: '确认接诊',
  note: 'Internal only',
}
const arrange = async (id: string) => {
  await act(service, 'candidate', { id, ...candidate })
  await act(service, 'arrange', {
    id,
    date: booking.date,
    slot: booking.slot,
    note: '按时参会',
  })
  await act(patient, 'accept', { id })
}
test('线上面诊 · 候选、换人、重新协调、改期、会议、完成及信息边界', async () => {
  await api(patient, 'booking', { ...booking, date: '2001-01-01' }, 400)
  const id = await act(patient, 'booking', booking, true)
  await api(
    service,
    'candidate',
    { id, status: '确认接诊', owner: '负责人', note: 'no' },
    400,
  )
  await act(service, 'candidate', {
    id,
    status: '待沟通',
    owner: '负责人',
    note: 'pending',
  })
  await act(service, 'candidate', { id, ...candidate, status: '无档期' })
  await api(
    service,
    'arrange',
    { id, date: booking.date, slot: booking.slot, note: 'no' },
    400,
  )
  await arrange(id)
  await act(patient, 'change', { id, type: '取消', note: 'test' })
  await act(service, 'decide', { id, accept: false, note: '请核实' })
  await act(patient, 'change', {
    id,
    type: '改期',
    date: '2099-05-04',
    slot: 'PM',
    note: 'test',
  })
  await act(service, 'decide', { id, accept: true, note: '重新安排' })
  await api(
    service,
    'publish',
    { id, url: 'https://example.org', note: 'no' },
    400,
  )
  await arrange(id)
  await act(service, 'candidate', {
    id,
    ...candidate,
    name: 'Another Private Doctor',
  })
  await api(
    service,
    'publish',
    { id, url: 'javascript:void(0)', note: 'no' },
    400,
  )
  await act(service, 'publish', {
    id,
    url: 'https://example.org/meeting',
    note: '会议说明',
  })
  await act(service, 'complete', { id, note: '完成' })
  await api(patient, 'change', { id, type: '取消', note: 'late' }, 400)
  const p = (await getState()).meetings[0],
    a = (await partner('state')).meetings[0]
  assert.equal(p.status, '已完成')
  assert.ok(p.url)
  assert.equal(a.url, undefined)
  assert.equal((await service('state')).meetings[0].coordination.length, 5)
  assert.doesNotMatch(
    JSON.stringify([p, a]),
    /Doctor Secret|Another Private Doctor|Internal Hospital|assigned|coordination/,
  )
  assert.equal((await other('state')).meetings.length, 0)
})
test('预约取消获批，无权替他人确认', async () => {
  const id = await act(patient, 'booking', booking)
  await api(other, 'accept', { id }, 400)
  await act(patient, 'change', { id, type: '取消', note: 'test' })
  await act(service, 'decide', { id, accept: true, note: '取消已核实' })
  assert.equal((await getState()).meetings[0].status, '已取消')
})
const payment = (id: string, type: string, amount: number) => ({
  id,
  date: '2026-01-01',
  type,
  amount,
  payee: '模拟收款',
  ref: randomUUID(),
  verified: true,
})
async function newPlan() {
  const report = await act(patient, 'assessment', { type: '简易询价' })
  await act(patient, 'requestPlan', { id: report })
  const data = {
    id: report,
    items: [40000, 1000, 3000, 4000, 2000],
    deposit: 10000,
    title: '服务方案',
    city: '上海',
    terms: '说明',
    period: '14天',
    refund: '退款条件',
  }
  const id = await act(service, 'issuePlan', data)
  await api(service, 'issuePlan', data, 400)
  await api(service, 'confirm', { id, version: 2, note: '历史版本' }, 400)
  await api(patient, 'confirmPlan', { id, version: 2, agree: true }, 400)
  await api(other, 'confirmPlan', { id, version: 1, agree: true }, 400)
  await act(patient, 'confirmPlan', { id, version: 1, agree: true })
  await api(patient, 'confirmPlan', { id, version: 1, agree: true }, 400)
  return id
}
test('后台代录面诊绑定指定患者，渠道无权代录', async () => {
  const id = await act(service, 'booking', { ...booking, patient: pid })
  const visible = (await getState()).meetings.find((m: any) => m.id === id)
  assert.equal(visible.status, '待协调')
  await api(partner, 'booking', { ...booking, patient: pid }, 400)
  await api(
    service,
    'booking',
    { ...booking, patient: (await other('state')).patients[0].id },
    400,
  )
})
test('方案确认、无款取消、并行订单与全额退款', async () => {
  const a = await newPlan(),
    b = await newPlan()
  const id = await act(patient, 'refundRequest', {
    id: a,
    type: '取消订单',
    note: '取消',
  })
  await api(finance, 'payment', payment(a, '定金', 10000), 400)
  await act(finance, 'refundDecision', {
    id,
    decision: '无款取消',
    note: '确认',
  })
  await act(finance, 'payment', payment(b, '定金', 10000))
  const refund = await act(patient, 'refundRequest', {
    id: b,
    type: '申请退款',
    note: '申请',
  })
  await api(
    finance,
    'refundDecision',
    { id: refund, decision: '全额退款', note: '确认' },
    400,
  )
  await act(
    finance,
    'refundDecision',
    {
      ...payment(b, '退款', 10000),
      id: refund,
      decision: '全额退款',
      note: '确认',
    },
    true,
  )
  const rows = (await getState()).orders.filter((o: any) =>
    [a, b].includes(o.id),
  )
  assert.equal(rows.length, 2)
  assert.ok(rows.every((o: any) => o.status === '已取消' && !o.balance.net))
})
test('多次收款、多凭证、退款驳回与部分退款、履约、结案分佣及随访', async () => {
  const id = await newPlan()
  const state = async () =>
    (await getState()).orders.find((o: any) => o.id === id)
  assert.equal((await state()).status, '待定金')
  await act(finance, 'payment', payment(id, '定金', 10000))
  await api(finance, 'payment', payment(id, '尾款', 5000), 400)
  await api(service, 'journey', { id, stage: 4, note: 'skip' }, 400)
  for (let stage = 1; stage <= 3; stage++)
    await act(service, 'journey', { id, stage, note: '服务动态' })
  await api(finance, 'payment', payment(id, '尾款', 5000), 400, 4)
  await api(finance, 'payment', payment(id, '尾款', 15000), 200, 3)
  assert.equal((await state()).balance.due, 25000)
  assert.equal((await state()).balance.tailState, '部分支付')
  const paymentRow = (await finance('state')).orders.find(
    (o: any) => o.id === id,
  ).payments[1]
  assert.equal(paymentRow.proofs.length, 3)
  assert.equal((await state()).payments[1].file, undefined)
  await patient('files/' + paymentRow.file, undefined, 400)
  await act(finance, 'payment', payment(id, '尾款', 25000), true)
  const req = () =>
    act(patient, 'refundRequest', { id, type: '申请退款', note: '取消一项' })
  await act(finance, 'refundDecision', {
    id: await req(),
    decision: '驳回',
    note: '资料不全',
  })
  const partial = await req()
  await api(finance, 'close', { id, note: 'pending' }, 400)
  await act(
    finance,
    'refundDecision',
    {
      ...payment(id, '退款', 10000),
      id: partial,
      decision: '部分退款',
      note: '核准',
    },
    true,
  )
  assert.equal((await state()).balance.net, 40000)
  await api(patient, 'followup', { id, note: 'early' }, 400)
  await act(patient, 'attachment', { kind: 'order', id }, true)
  for (let index = 0; index < 4; index++)
    await act(service, 'task', {
      id,
      index,
      owner,
      date: '2099-01-01',
      status: '已完成',
      note: '私密',
      external: '对外进度',
    })
  await api(service, 'close', { id, note: '无结案权限' }, 400)
  for (let stage = 4; stage <= 5; stage++)
    await act(service, 'journey', { id, stage, note: '服务动态' })
  await api(service, 'close', { id }, 400)
  await act(service, 'discharge', { id, note: '出院资料交接' })
  await act(finance, 'close', { id, note: '已交接' })
  assert.equal((await state()).handover, '已交接')
  assert.doesNotMatch(JSON.stringify(await state()), /私密/)
  assert.equal((await partner('state')).commissions[0].amount, 6250)
  const f = await act(patient, 'followup', { id, note: '回国' })
  await act(service, 'review', { id: f, status: '已完成', reply: '随访反馈' })
  assert.equal((await getState()).tickets[0].reply, '随访反馈')
})
test('网站资源、栏目发布与下架、门户预览边界', async () => {
  for (const category of ['医生', '医院', '签证', '新闻与资讯']) {
    const value = {
      category,
      title: '公开示例',
      body: '公开介绍',
      published: false,
    }
    const id = await act(ops, 'content', value)
    assert.equal((await client()('directory')).length, 0)
    await api(service, 'content', { ...value, id, published: true }, 400)
    await act(ops, 'content', { ...value, id, published: true })
    assert.equal((await getState()).content[0].id, id)
    await act(ops, 'content', { ...value, id })
    assert.equal((await getState()).content.length, 0)
    await act(ops, 'removeContent', { id })
  }
  await partner('state?portal=' + team, undefined, 400)
  const preview = await ops('state?portal=' + team)
  assert.equal(preview.me.preview, true)
  assert.equal(preview.users.length, 0)
  assert.equal(preview.documents.length, 0)
})
test('修订报价、旧版本冲突、线下核验失败重试和服务生效', async () => {
  const id = await act(service, 'plan', {
    patient: pid,
    title: '方案',
    total: 90000,
    deposit: 5000,
    city: '上海',
    period: '一周',
    terms: '演示',
  })
  const fields = {
    id,
    version: 1,
    title: '修订',
    items: [60000, 1000, 2000, 3000, 4000],
    deposit: 2000,
    terms: '线下',
    refund: '核准',
    city: '深圳',
    period: '10天',
  }
  await act(service, 'revise', fields)
  await api(service, 'revise', fields, 400)
  await api(patient, 'confirmPlan', { id, version: 1, agree: true }, 400)
  await act(patient, 'confirmPlan', { id, version: 2, agree: true })
  await api(service, 'revise', { ...fields, version: 2 }, 400)
  const notice = { id, ref: 'wire', note: '已汇款' }
  await act(patient, 'depositNotice', notice)
  await api(patient, 'depositNotice', notice, 400)
  await act(finance, 'depositCheck', {
    id,
    status: '支付失败',
    note: '未查到款项',
  })
  await api(service, 'journey', { id, stage: 1, note: '不可启动' }, 400)
  await act(patient, 'depositNotice', notice)
  await act(finance, 'payment', payment(id, '定金', 2000))
  const o = (await getState()).orders.find((x: any) => x.id === id)
  assert.equal(o.total, 70000)
  assert.equal(o.notices.length, 3)
  assert.equal(o.status, '服务中')
  assert.equal(o.depositState, '已到账')
})
test('历史凭证补录仅一次，不改变实收；取消、复用角色与门户隔离', async () => {
  const id = await newPlan()
  await act(finance, 'payment', payment(id, '定金', 10000))
  for (let stage = 1; stage <= 3; stage++)
    await act(service, 'journey', { id, stage, note: '进度' })
  await act(finance, 'payment', payment(id, '尾款', 40000), true)
  const o = await transact((db) => db.get('order', id)),
    entry = o.payments[1]
  delete entry.file
  delete entry.proofs
  await transact((db) => db.save('order', o))
  await act(finance, 'receipt', { id, payment: entry.id }, true)
  await api(finance, 'receipt', { id, payment: entry.id }, 400, true)
  assert.equal(
    (await getState()).orders.find((x: any) => x.id === id).balance.net,
    50000,
  )
  const acct = await act(ops, 'user', {
    role: 'guide',
    name: 'g',
    ...user('g'),
  })
  await act(ops, 'account', {
    id: acct,
    role: 'partner',
    name: '团队',
    email: 'g@example.com',
    partner: team,
  })
  await act(ops, 'editPartner', {
    id: team,
    code: 'MY2026',
    name: '新名称',
    region: 'MY',
  })
  assert.equal((await partner('state')).partners[0].name, '新名称')
})
test('三个独立入口与会话：同一浏览器登录互不覆盖', async () => {
  const jar = new Map<string, string>()
  async function request(space: string, account?: string) {
    const r = await fetch(
      base + (account ? 'login' : 'state') + '?space=' + space,
      {
        method: account ? 'POST' : 'GET',
        headers: {
          cookie: [...jar.values()].join('; '),
          'X-HY': '1',
          'Content-Type': 'application/json',
        },
        body: account ? JSON.stringify(user(account)) : undefined,
      },
    )
    if (r.headers.has('set-cookie'))
      jar.set(space, r.headers.get('set-cookie')!.split(';')[0])
    return { code: r.status, data: (await r.json()) as any }
  }
  assert.equal((await request('patient', 'admin')).code, 400)
  for (const [space, account] of [
    ['patient', 'patient0'],
    ['crm', 'admin'],
    ['partner', 'partner'],
  ])
    assert.equal((await request(space, account)).code, 200)
  for (const space of ['patient', 'crm', 'partner'])
    assert.equal(
      (await request(space)).data.me.role,
      space === 'crm' ? 'admin' : space,
    )
})
test('正式配置无模拟报价，单据历史不可借接口覆盖', async () => {
  const previous = process.env.PROTOTYPE_ESTIMATES
  try {
    process.env.PROTOTYPE_ESTIMATES = 'false'
    const id = await act(patient, 'assessment', {
      type: '简易询价',
      total: 1,
      patient: 'another',
    })
    const report = (await getState()).tickets.find((t: any) => t.id === id)
    assert.equal(report.patient, pid)
    assert.equal(report.total, null)
    assert.equal(report.items.length, 0)
  } finally {
    process.env.PROTOTYPE_ESTIMATES = previous
  }
})
test('无效附件不能创建评估记录，二次上传不可读取他人资料', async () => {
  const before = (await getState()).tickets.length
  await api(
    patient,
    'assessment',
    { type: '牙科评估', project: '种植牙' },
    400,
    21,
  )
  assert.equal((await getState()).tickets.length, before)
  const doc = (await getState()).documents[0]
  await api(
    other,
    'fileReview',
    { id: doc.id, status: '已通过', note: '越权' },
    400,
  )
  await client()('files/' + doc.file, undefined, 401)
})
test('定金到账后即可结案分佣，服务按实际进度推进，回国前不能发起随访', async () => {
  const id = await newPlan()
  const order = async (client: typeof patient) =>
    (await client('state')).orders.find((o: any) => o.id === id)
  await act(finance, 'payment', payment(id, '定金', 10000))
  await act(ops, 'close', { id })
  const closed = await order(patient)
  assert.equal(closed.status, '已结案')
  assert.equal(closed.stage, 0)
  assert.equal(closed.balance.tailState, '未支付')
  const commissions = async () => (await partner('state')).commissions
    .filter((c: any) => c.number === closed.number)
  const first = await commissions()
  assert.equal(first.length, 1)
  assert.equal(first[0].amount, 6250)
  await api(patient, 'followup', { id, note: '尚未回国' }, 400)
  await api(finance, 'close', { id }, 400)
  await act(service, 'task', {
    id, index: 0, owner, date: '2026-01-01', status: '已完成', note: '签证完成',
  })
  for (const client of [patient, service, partner, finance]) {
    assert.equal((await order(client)).stage, 1)
  }
  await api(service, 'journey', { id, stage: 3, note: '跳过启程' }, 400)
  for (let stage = 2; stage <= 5; stage++) {
    await act(service, 'journey', { id, stage, note: '服务动态' })
    const current = await order(patient)
    assert.equal(current.stage, stage === 5 ? 6 : stage)
    assert.equal(current.status, '已结案')
  }
  await act(patient, 'followup', { id, note: '已回国' })
  assert.deepEqual(await commissions(), first)
})
test('已回国即可确认结案并分佣，补录任务、交接和分次尾款不重复分佣', async () => {
  const id = await newPlan()
  const order = async (client: typeof patient) =>
    (await client('state')).orders.find((o: any) => o.id === id)
  const task = (index: number, status: string) =>
    act(service, 'task', { id, index, owner, date: '2026-01-01', status, note: '内部安排' })
  await act(finance, 'payment', payment(id, '定金', 10000))
  await task(1, '已完成')
  assert.equal((await order(patient)).stage, 0)
  await task(0, '已完成')
  // The persisted manual milestone is still 0, as on historical orders.
  assert.equal((await transact((db) => db.get('order', id))).stage, 0)
  for (const client of [patient, service, partner, finance]) {
    const current = await order(client)
    assert.equal(current.stage, 1)
    assert.equal(current.tasks[0].status, '已完成')
    if (client === partner) assert.equal(current.balance, undefined)
    else assert.equal(current.balance.tailState, '未支付')
  }
  await task(0, '待补资料')
  assert.equal((await order(patient)).stage, 0)
  await task(0, '无需办理')
  assert.equal((await order(patient)).stage, 1)
  await api(service, 'journey', { id, stage: 3, note: '不能跳过启程' }, 400)
  await act(service, 'journey', { id, stage: 2, note: '出发' })
  await task(0, '已完成')
  assert.equal((await order(patient)).stage, 2)
  for (let stage = 3; stage <= 5; stage++)
    await act(service, 'journey', { id, stage, note: '服务动态' })
  await api(partner, 'close', { id }, 400)
  await act(finance, 'close', { id })
  await api(finance, 'close', { id }, 400)
  const closed = await order(patient)
  assert.equal(closed.status, '已结案')
  assert.equal(closed.tasks[2].status, '待处理')
  assert.equal(closed.tasks[3].status, '待处理')
  assert.equal(closed.discharge, undefined)
  assert.equal(closed.handover, undefined)
  assert.equal(closed.balance.tailState, '未支付')
  assert.equal(closed.balance.tailDue, 40000)
  const commissions = async () => (await partner('state')).commissions
    .filter((c: any) => c.number === closed.number)
  const before = await commissions()
  assert.equal(before.length, 1)
  assert.equal(before[0].amount, 6250)
  assert.equal(before[0].status, '待结算')
  await task(2, '已完成')
  await task(3, '无需办理')
  await act(service, 'discharge', { id, note: '补录交接说明' })
  const updated = await order(patient)
  assert.equal(updated.tasks[2].status, '已完成')
  assert.equal(updated.tasks[3].status, '无需办理')
  assert.equal(updated.discharge, '补录交接说明')
  assert.equal(updated.stage, 6)
  assert.deepEqual(await commissions(), before)
  await api(service, 'payment', payment(id, '尾款', 10000), 400, true)
  await api(finance, 'payment', payment(id, '尾款', 10000), 400)
  await act(finance, 'payment', payment(id, '尾款', 10000), true)
  assert.equal((await order(patient)).balance.tailState, '部分支付')
  await api(finance, 'payment', payment(id, '尾款', 30001), 400, true)
  await act(finance, 'payment', payment(id, '尾款', 30000), true)
  const paid = await order(patient)
  assert.equal(paid.balance.tailState, '已支付')
  assert.equal(paid.balance.tailPaid, 40000)
  assert.equal(paid.balance.tailDue, 0)
  assert.equal(paid.stage, 6)
  assert.equal(paid.status, '已结案')
  assert.deepEqual(paid.events, closed.events)
  assert.deepEqual(await commissions(), before)
})
test('停用账号使原会话立即失效，恢复后需重新认证', async () => {
  const a = client(),
    email = 'revocable@example.com'
  const id = await act(ops, 'user', {
    name: 'QA',
    role: 'service',
    email,
    pass,
  })
  await a('login', { email, pass })
  await act(ops, 'toggleUser', { id })
  await a('state', undefined, 401)
  await act(ops, 'toggleUser', { id })
  await a('state', undefined, 401)
  await a('login', { email, pass })
  assert.equal((await a('state')).patients.length, 0)
})

import { randomUUID } from 'node:crypto'
import { z } from 'zod/v4'
import { assert, password, type Store, type Row } from './db.js'
import { action, balance, contactKey, serviceStage } from './domain.js'

const id = z.string().uuid(),
  txt = z.string().trim().min(1).max(2000),
  short = txt.max(120)
const optional = z.string().trim().max(500).optional(),
  date = z.string().date()
const now = () => new Date().toISOString()
const today = () => new Date(Date.now() + 28800000).toISOString().slice(0, 10)
const number = (prefix: string) =>
  prefix + '-' + randomUUID().slice(0, 12).replace('-', '').toUpperCase()
const roles = z.enum([
  'admin',
  'service',
  'finance',
  'guide',
  'partner',
  'patient',
])
const currency = z.number().int().positive().max(1000000000)
const profile = z.object({
  name: short,
  gender: short,
  nationality: optional,
  birth: z.union([date, z.literal('')]).optional(),
  country: short,
  docType: optional,
  docNo: optional,
  contact: short,
  email: z.string().email().max(254).optional(),
  city: optional,
  language: optional,
  need: short,
  complaint: optional,
  insurance: short,
  insuranceOther: optional,
})
const target = z.enum(['assessment', 'meeting', 'order'])
export const categories = [
  '医生',
  '医院',
  '首页',
  '为什么选择中国',
  '信任与常见问题',
  '医疗服务',
  '专科诊疗',
  '疾病中心',
  '治疗方法',
  '牙科',
  '患者案例',
  '保险指南',
  '新闻与资讯',
  '关于我们',
  '赴华流程',
  '签证',
  '网站公告',
] as const
export const stages = [
  '签证办理中',
  '待启程',
  '已启程',
  '已抵达',
  '治疗中',
  '已回国',
  '已结案',
]
export const forms = {
  depositNotice: z.object({ id, ref: short, note: txt }),
  depositCheck: z.object({
    id,
    status: z.enum(['到账确认中', '支付失败', '支付已取消']),
    note: txt,
  }),
  discharge: z.object({ id, note: txt }),
  profile: profile.extend({ patient: id.optional() }),
  consult: z.object({
    topic: short,
    question: txt,
    phone: short,
    country: short,
    name: short,
  }),
  assessment: z.object({
    type: z.enum(['简易询价', '专业评估', '二次意见', '牙科评估']),
    diagnosis: optional,
    stage: optional,
    pathology: optional,
    imaging: optional,
    treatment: optional,
    allergy: optional,
    budget: optional,
    desiredCity: optional,
    visit: optional,
    project: optional,
    preference: optional,
    notes: optional,
    regions: z
      .array(z.enum(['美国', '英国', '澳大利亚']))
      .max(3)
      .optional(),
  }),
  review: z.object({ id, reply: txt, status: short, owner: id.optional() }),
  requestPlan: z.object({ id }),
  revise: z.object({
    id,
    version: z.number().int().positive(),
    title: short,
    city: short,
    period: short,
    terms: txt,
    refund: txt,
    deposit: currency,
    items: z.array(z.number().int().min(0).max(1000000000)).length(5),
  }),
  issuePlan: z.object({
    id,
    title: short,
    city: short,
    period: short,
    terms: txt,
    refund: txt,
    deposit: currency,
    items: z.array(z.number().int().min(0).max(1000000000)).length(5),
  }),
  confirmPlan: z.object({
    id,
    version: z.number().int().positive(),
    agree: z.literal(true),
  }),
  booking: z.object({
    patient: id.optional(),
    date,
    slot: short,
    language: short,
    name: short,
    phone: short,
    email: z.string().email().optional(),
    country: short,
    need: txt,
  }),
  candidate: z.object({
    id,
    name: optional,
    hospital: optional,
    department: optional,
    title: optional,
    contact: optional,
    availability: optional,
    note: txt,
    owner: short,
    status: z.enum(['待沟通', '沟通中', '无档期', '确认接诊', '重新协调']),
  }),
  arrange: z.object({ id, date, slot: short, note: txt }),
  accept: z.object({ id }),
  change: z.object({
    id,
    type: z.enum(['改期', '取消']),
    note: txt,
    date: date.optional(),
    slot: optional,
  }),
  decide: z.object({ id, accept: z.boolean(), note: txt }),
  publish: z.object({
    id,
    url: z.string().url().max(1000).startsWith('https://'),
    note: txt,
  }),
  complete: z.object({ id, note: txt }),
  attachment: z.object({ id, kind: target }),
  fileReview: z.object({
    id,
    status: z.enum(['已通过', '待补充', '未通过']),
    note: txt,
  }),
  journey: z.object({ id, stage: z.number().int().min(0).max(5), note: txt }),
  followup: z.object({ id, note: txt }),
  refundRequest: z.object({
    id,
    type: z.enum(['取消订单', '申请退款']),
    note: txt,
  }),
  refundDecision: z.object({
    id,
    decision: z.enum(['驳回', '无款取消', '部分退款', '全额退款']),
    note: txt,
    amount: currency.optional(),
    ref: short.optional(),
    payee: short.optional(),
    date: date.optional(),
    verified: z.boolean().optional(),
    file: id.optional(),
  }),
  receipt: z.object({ id, payment: id, file: id }),
  content: z.object({
    id: id.optional(),
    category: z.enum(categories),
    title: short,
    city: optional,
    hospital: optional,
    specialty: optional,
    position: optional,
    language: optional,
    years: optional,
    institutionType: optional,
    body: txt,
    published: z.boolean(),
  }),
  removeContent: z.object({ id }),
  account: z.object({
    id,
    name: short,
    email: z.string().email().toLowerCase(),
    role: roles,
    partner: id.optional(),
    patient: id.optional(),
  }),
  editPartner: z.object({
    id,
    name: short,
    region: short,
    rate: z.number().int().min(0).max(10000).optional(),
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9_-]{3,30}$/),
  }),
}
const patientFields = [
  'name',
  'gender',
  'nationality',
  'birth',
  'country',
  'docType',
  'docNo',
  'contact',
  'email',
  'city',
  'language',
  'need',
  'complaint',
  'insurance',
  'insuranceOther',
]
const pick = (o: Row, fields: string[]) =>
  Object.fromEntries(
    fields.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]),
  )
const staff = (u: Row, p: Row) =>
  u.role === 'admin' || (u.role === 'service' && p.owners.includes(u.id))
const self = (u: Row, p: Row) => u.role === 'patient' && u.patient === p.id
const patientOf = async (db: Store, r: Row) =>
  await db.get('patient', r.patient)
const financial = (u: Row) => ['finance', 'admin'].includes(u.role)
const requirePatient = async (db: Store, u: Row) => {
  assert(u.role === 'patient')
  return await db.get('patient', u.patient)
}
export async function bindAccount(
  db: Store,
  role: string,
  patient?: string,
  ignore?: string,
) {
  if (role !== 'patient') return undefined
  assert(patient, '请选择患者')
  await db.get('patient', patient)
  assert(
    !(
      await db.sql.query(
        'SELECT 1 FROM channel_accounts WHERE patient_id=$1 AND id IS DISTINCT FROM $2',
        [patient, ignore || null],
      )
    ).rowCount,
    '该患者已有登录账号',
  )
  return patient
}
export async function register(db: Store, data: unknown) {
  const v = z
    .object({
      name: short,
      contact: short,
      country: short,
      need: short,
      email: z.string().email().max(254).toLowerCase(),
      pass: z.string().min(12).max(128),
      ref: short.optional(),
      consent: z.literal(true),
    })
    .parse(data)
  const partner = v.ref
    ? (await db.all('partner')).find(
        (c) => c.active && c.code === v.ref!.toUpperCase(),
      )
    : undefined
  assert(!v.ref || partner, '推荐码无效或已停用')
  const { id: patient } = await action(
    db,
    { id: 'portal', role: 'admin', name: '患者注册', created: now() },
    'patient',
    { ...v, partner: partner?.id },
  )
  await db.save('patient', {
    ...(await db.get('patient', patient)),
    email: v.email,
    source: '患者注册',
  })
  await db.save('user', {
    role: 'patient',
    name: v.name,
    email: v.email,
    secret: await password(v.pass),
    patient,
    active: true,
  })
  return { registered: true }
}
function estimate(need: string, regions?: string[]) {
  const total = /牙|dental/i.test(need)
    ? 1280000
    : /肿瘤/.test(need)
      ? 2850000
      : 1480000
  const items = [70, 1.5, 10, 12].map((x) => Math.round((total * x) / 100))
  items.push(total - items.reduce((s, n) => s + n, 0))
  return {
    total: process.env.PROTOTYPE_ESTIMATES === 'true' ? total : null,
    items: process.env.PROTOTYPE_ESTIMATES === 'true' ? items : [],
    period: '7–14 天',
    comparisons:
      process.env.PROTOTYPE_ESTIMATES === 'true'
        ? ['美国', '英国', '澳大利亚'].flatMap((name, i) =>
            !regions?.length || regions.includes(name)
              ? [{ name, amount: Math.round(total * [2.7, 2.2, 2.1][i]) }]
              : [],
          )
        : [],
  }
}
export type Upload = { file: string; name: string; size: number }
async function attach(db: Store, kind: string, r: Row, files: Upload[]) {
  assert(files.length > 0, '请上传资料')
  const n = (
    await db.sql.query(
      "SELECT count(*)::int AS n FROM channel_documents WHERE doc->>'parent'=$1",
      [r.id],
    )
  ).rows[0].n
  assert(n + files.length <= 20, '每条记录最多 20 份资料')
  const docs: Row[] = []
  for (const f of files)
    docs.push(
      await db.save('document', {
        ...f,
        kind,
        parent: r.id,
        number: r.number,
        patient: r.patient,
        status: '待审核',
      }),
    )
  return docs
}
async function history(db: Store, r: Row, note: string) {
  const p = await patientOf(db, r)
  p.history.unshift({ at: now(), by: '服务中心', note, visible: false })
  await db.save('patient', p)
}
export async function care(
  db: Store,
  u: Row,
  op: string,
  input: unknown,
  files: Upload[] = [],
) {
  assert(Object.hasOwn(forms, op), '未知操作')
  const d: any = forms[op as keyof typeof forms].parse(input)
  let r: Row
  if (files.length) assert(['assessment', 'booking', 'attachment'].includes(op))
  switch (op) {
    case 'profile': {
      const p =
        u.role === 'patient'
          ? await requirePatient(db, u)
          : await db.get('patient', d.patient || '')
      assert(self(u, p) || staff(u, p))
      assert(!d.birth || d.birth <= today(), '出生日期不能晚于今天')
      assert(
        d.insurance !== '其他保险公司' || d.insuranceOther,
        '请填写保险公司',
      )
      const clean = Object.fromEntries(patientFields.map((k) => [k, d[k]]))
      if (!d.nationality) clean.nationality = p.nationality
      r = await db.save('patient', {
        ...p,
        ...clean,
        key: contactKey(d.contact),
      })
      break
    }
    case 'consult':
    case 'followup': {
      const p = await requirePatient(db, u)
      if (op === 'followup') {
        const o = await db.get('order', d.id)
        assert(
          o.patient === p.id &&
            serviceStage(o) >= 5 &&
            o.status !== '已取消',
          '回国后可发起随访',
        )
      }
      const { id: order, ...fields } = d
      r = await db.save('ticket', {
        ...fields,
        order,
        patient: p.id,
        type: op,
        number: number(op === 'consult' ? 'C' : 'FU'),
        status: op === 'consult' ? '待顾问联系' : '待受理',
      })
      await history(db, r, r.number + ' · ' + (d.question || d.note))
      break
    }
    case 'assessment': {
      const p = await requirePatient(db, u)
      assert(p.gender && p.insurance, '请先完善个人资料和保险信息')
      if (['专业评估', '二次意见'].includes(d.type))
        assert(
          p.email &&
            p.complaint?.length >= 6 &&
            d.regions?.length &&
            files.length,
          '请填写邮箱、至少 6 字病情说明，选择对比地区并上传资料',
        )
      if (d.type !== '牙科评估') delete d.project
      if (d.type === '牙科评估')
        assert(d.project && files.length, '请选择牙科项目并上传影像')
      r = await db.save('ticket', {
        ...d,
        patient: p.id,
        profile: pick(p, patientFields),
        type: 'assessment',
        assessment: d.type,
        number: number('R'),
        status: '待受理',
        ...estimate(d.project ? '牙科' : p.need, d.regions),
      })
      if (files.length) await attach(db, 'assessment', r, files)
      break
    }
    case 'review': {
      r = await db.get('ticket', d.id)
      const p = await patientOf(db, r)
      assert(staff(u, p))
      const states: Record<string, string[]> = {
        consult: ['待顾问联系', '跟进中', '已联系', '已完成', '已关闭'],
        assessment: ['受理中', '资料待补充', '已反馈'],
        followup: ['已受理', '跟进中', '已回复', '已完成'],
      }
      assert(states[r.type]?.includes(d.status), '无效处理状态')
      if (d.owner) {
        const a = await db.get('user', d.owner)
        assert(a.active && staff(a, p), '请先分配该负责人')
      }
      r = await db.save('ticket', {
        ...r,
        ...d,
        owner: d.owner || u.id,
        updated: now(),
        replies: [
          ...(r.replies || []),
          { status: d.status, reply: d.reply, at: now() },
        ],
      })
      if (r.source === 'website' && r.type === 'consult') {
        // The expert queue has two separate states for an open follow-up.
        // Keep its handoff flag when staff add a reply without closing it.
        const queueStatus: Record<string, string> = {
          待顾问联系: 'submitted',
          跟进中: 'in_progress',
          已联系: 'waiting_user',
          已完成: 'resolved',
          已关闭: 'closed',
        }
        await db.sql.query(
          `UPDATE consultation_submissions
             SET status=CASE WHEN status='handoff' AND $2='in_progress' THEN status ELSE $2 END
           WHERE channel_ticket_id=$1`,
          [r.id, queueStatus[r.status]],
        )
      }
      await history(db, r, r.number + ' · ' + d.status + ' · ' + d.reply)
      break
    }
    case 'requestPlan': {
      r = await db.get('ticket', d.id)
      assert(
        r.type === 'assessment' &&
          self(u, await patientOf(db, r)) &&
          !r.planStatus,
      )
      r = await db.save('ticket', {
        ...r,
        planStatus: '待制定',
        requested: now(),
      })
      break
    }
    case 'issuePlan': {
      const t = await db.get('ticket', d.id)
      assert(
        t.type === 'assessment' &&
          t.planStatus === '待制定' &&
          staff(u, await patientOf(db, t)),
      )
      const total = d.items.reduce((a: number, b: number) => a + b, 0)
      const { id: report, ...fields } = d
      const o = await action(db, u, 'plan', {
        ...fields,
        total,
        patient: t.patient,
      })
      r = await db.save('order', {
        ...(await db.get('order', o.id)),
        ...fields,
        report,
        profile: t.profile,
        version: 1,
      })
      await db.save('ticket', { ...t, planStatus: '已发送', order: r.id })
      break
    }
    case 'revise': {
      const o = await db.get('order', d.id)
      assert(
        staff(u, await patientOf(db, o)) &&
          o.status === '待确认' &&
          !o.pending &&
          d.version === (o.version || 1),
        '方案已确认或版本已改变',
      )
      const total = currency.parse(
        d.items.reduce((a: number, b: number) => a + b, 0),
      )
      assert(total >= d.deposit, '定金不能超过总价')
      const prior = pick(o, [
        'version',
        'title',
        'city',
        'period',
        'terms',
        'refund',
        'deposit',
        'total',
        'items',
        'created',
      ])
      r = await db.save('order', {
        ...o,
        ...d,
        total,
        version: d.version + 1,
        versions: [...(o.versions || []), prior],
        updated: now(),
      })
      break
    }
    case 'confirmPlan': {
      const o = await db.get('order', d.id)
      assert(
        self(u, await patientOf(db, o)) &&
          o.status === '待确认' &&
          !o.pending &&
          d.version === (o.version || 1),
      )
      r = await db.save('order', {
        ...o,
        status: '待定金',
        confirmation: '患者本人确认 · ' + now(),
        confirmedVersion: d.version,
      })
      break
    }
    case 'booking': {
      const p =
        u.role === 'patient'
          ? await requirePatient(db, u)
          : await db.get('patient', d.patient || '')
      assert(self(u, p) || staff(u, p))
      if (d.patient) assert(d.patient === p.id)
      assert(d.date >= today(), '期望日期已过')
      r = await db.save('meeting', {
        ...d,
        patient: p.id,
        number: number('AP'),
        status: '待协调',
        events: [],
      })
      if (files.length) await attach(db, 'meeting', r, files)
      break
    }
    case 'candidate': {
      const m = await db.get('meeting', d.id)
      assert(
        staff(u, await patientOf(db, m)) &&
          !['已完成', '已取消'].includes(m.status),
      )
      if (d.status === '确认接诊')
        assert(
          d.name && d.hospital && d.department && d.availability,
          '请补齐接诊医生、医院、科室和可约时间',
        )
      const { id: meeting, ...values } = d
      r = await db.save('coordination', { meeting, ...values, by: u.name })
      if (['确认接诊', '重新协调'].includes(d.status)) {
        if (d.status === '重新协调') {
          assert(!m.request, '请先处理变更申请')
          delete m.url
          delete m.instructions
          m.status = '待协调'
        }
        await db.save('meeting', {
          ...m,
          assigned: d.status === '确认接诊' ? r.id : null,
        })
      }
      break
    }
    case 'arrange':
    case 'accept':
    case 'change':
    case 'decide':
    case 'publish':
    case 'complete': {
      const m = await db.get('meeting', d.id),
        p = await patientOf(db, m)
      assert(['accept', 'change'].includes(op) ? self(u, p) : staff(u, p))
      assert(
        !['已完成', '已取消'].includes(m.status) &&
          (!m.request || op === 'decide'),
        '当前状态不可操作',
      )
      if (op === 'arrange') {
        assert(
          ['待协调', '待患者确认'].includes(m.status) &&
            d.date >= today() &&
            m.assigned,
          '请先确认接诊并检查预约日期',
        )
        Object.assign(m, d, { status: '待患者确认' })
      } else if (op === 'accept') {
        assert(
          m.status === '待患者确认' && m.assigned && m.date >= today(),
          '请联系顾问更新过期预约',
        )
        m.status = '已预约'
      } else if (op === 'change') {
        if (d.type === '改期')
          assert(d.date >= today() && d.slot, '请选择新的期望日期与时段')
        m.request = { ...d, at: now(), prior: m.status }
        m.status = d.type + '申请中'
      } else if (op === 'decide') {
        const req = m.request
        assert(req)
        if (!d.accept) m.status = req.prior
        else if (req.type === '取消') m.status = '已取消'
        else
          Object.assign(m, {
            status: '待协调',
            date: req.date,
            slot: req.slot,
            assigned: null,
          })
        if (d.accept) {
          delete m.url
          delete m.instructions
          delete m.assigned
        }
        m.request = null
        m.note = d.note
      } else if (op === 'publish') {
        assert(
          m.status === '已预约' && m.assigned,
          '请等待患者确认并完成医生协调',
        )
        m.url = d.url
        m.instructions = d.note
        m.status = '会议已发布'
      } else {
        assert(m.status === '会议已发布' && m.assigned)
        m.completion = d.note
        m.status = '已完成'
      }
      m.events.push({
        at: now(),
        status: m.status,
        note: d.note,
        date: m.date,
        slot: m.slot,
      })
      r = await db.save('meeting', m)
      break
    }
    case 'attachment': {
      const obj = await db.get(
        d.kind === 'assessment' ? 'ticket' : d.kind,
        d.id,
      )
      assert(
        self(u, await patientOf(db, obj)) &&
          (d.kind !== 'assessment' || obj.type === 'assessment'),
      )
      r = (await attach(db, d.kind, obj, files))[0]
      break
    }
    case 'fileReview': {
      const f = await db.get('document', d.id)
      assert(staff(u, await patientOf(db, f)))
      r = await db.save('document', { ...f, ...d, updated: now() })
      break
    }
    case 'depositNotice':
    case 'depositCheck': {
      const o = await db.get('order', d.id)
      assert(o.status === '待定金' && !o.pending, '当前订单无需登记定金')
      if (op === 'depositNotice')
        assert(
          self(u, await patientOf(db, o)) && o.depositState !== '到账确认中',
        )
      else assert(financial(u))
      const status = op === 'depositNotice' ? '到账确认中' : d.status
      r = await db.save('order', {
        ...o,
        depositState: status,
        notices: [
          ...(o.notices || []),
          { status, ref: d.ref, note: d.note, at: now() },
        ],
      })
      break
    }
    case 'discharge': {
      const o = await db.get('order', d.id)
      assert(
        staff(u, await patientOf(db, o)) &&
          ['服务中', '已结案'].includes(o.status) &&
          o.stage >= 4,
      )
      r = await db.save('order', { ...o, discharge: d.note })
      break
    }
    case 'journey': {
      const o = await db.get('order', d.id)
      const currentStage = serviceStage(o)
      assert(
        staff(u, await patientOf(db, o)) ||
          (u.role === 'guide' && o.tasks.some((t: Row) => t.owner === u.id)),
      )
      assert(
        ['服务中', '已结案'].includes(o.status) &&
          !o.pending &&
          d.stage >= currentStage &&
          d.stage <= currentStage + 1,
        '请依次推进服务阶段',
      )
      r = await db.save('order', {
        ...o,
        stage: d.stage,
        events: [
          ...(o.events || []),
          { stage: stages[d.stage], note: d.note, at: now() },
        ],
      })
      break
    }
    case 'refundRequest': {
      const o = await db.get('order', d.id)
      assert(
        self(u, await patientOf(db, o)) && !o.pending && o.status !== '已取消',
      )
      assert(
        d.type === '取消订单' ? o.status !== '已结案' : balance(o).net > 0,
        '当前无法提交该申请',
      )
      const ticket = await db.save('refund', {
        patient: o.patient,
        order: o.id,
        number: o.number,
        type: d.type,
        note: d.note,
        status: '待处理',
      })
      await db.save('order', { ...o, pending: ticket.id })
      r = ticket
      break
    }
    case 'refundDecision': {
      assert(financial(u))
      const ticket = await db.get('refund', d.id)
      const o = await db.get('order', ticket.order)
      assert(ticket.status === '待处理' && o.pending === ticket.id)
      const net = balance(o).net
      const full = d.decision === '全额退款'
      if (full || d.decision === '部分退款') {
        assert(
          net && d.file && d.verified && d.ref && d.payee && d.date,
          '请核实退款并上传凭证',
        )
        if (!full) assert(d.amount && d.amount < net, '请填写部分退款金额')
        await action(
          db,
          u,
          'payment',
          { ...d, id: o.id, type: '退款', amount: full ? net : d.amount },
          true,
        )
      } else if (d.decision === '无款取消') assert(!net, '尚有实收款项')
      const next = await db.get('order', o.id)
      delete next.pending
      if ((full && next.status !== '已结案') || d.decision === '无款取消') {
        next.status = '已取消'
        next.reason = d.note
      }
      await db.save('order', next)
      r = await db.save('refund', {
        ...ticket,
        status: d.decision,
        reply: d.note,
        amount: full ? net : d.decision === '部分退款' ? d.amount : 0,
        updated: now(),
      })
      break
    }
    case 'receipt': {
      assert(financial(u))
      const o = await db.get('order', d.id)
      const payment = o.payments.find((x: Row) => x.id === d.payment)
      assert(
        payment && payment.type === '尾款' && !payment.file,
        '仅支持补录缺失的尾款凭证',
      )
      payment.file = d.file
      await db.save('payment', payment)
      r = await db.save('order', o)
      break
    }
    case 'content': {
      assert(u.role === 'admin')
      if (d.id) await db.get('content', d.id)
      r = await db.save('content', { ...d, updated: now() })
      break
    }
    case 'removeContent': {
      assert(u.role === 'admin')
      r = await db.get('content', d.id)
      await db.sql.query('DELETE FROM channel_content WHERE id=$1', [d.id])
      break
    }
    case 'account': {
      assert(u.role === 'admin')
      const a = await db.get('user', d.id)
      assert(a.id !== u.id || d.role === 'admin')
      if (d.role === 'partner')
        assert(d.partner && (await db.get('partner', d.partner)).active)
      r = await db.save('user', {
        ...a,
        ...d,
        partner: d.role === 'partner' ? d.partner : undefined,
        patient: await bindAccount(db, d.role, d.patient, d.id),
      })
      await db.revoke(a.id)
      break
    }
    case 'editPartner': {
      assert(u.role === 'admin')
      r = await db.save('partner', { ...(await db.get('partner', d.id)), ...d })
      break
    }
    default:
      throw new Error('未知操作')
  }
  await db.save('audit', { operator: u.name, uid: u.id, op, target: r.id })
  return { id: r.id }
}
export async function visibleContent(db: Store, user?: Row) {
  return (await db.all('content')).filter(
    (x) => user?.role === 'admin' || x.published,
  )
}
export async function careState(db: Store, u: Row, patients: Row[]) {
  const ids = patients.map((p) => p.id)
  const internal = ['admin', 'service'].includes(u.role),
    patient = u.role === 'patient'
  const permitted = internal || patient
  // A contact match routes anonymous website inquiries to staff. It does
  // not establish that the signed-in patient submitted the inquiry.
  const tickets = permitted ? await db.byPatients('ticket', ids) : []
  const meetings = await db.byPatients('meeting', ids)
  const coordination: Row[] =
    internal && meetings.length
      ? (
          await db.sql.query(
            'SELECT doc FROM channel_coordination WHERE meeting_id=ANY($1::uuid[]) ORDER BY seq DESC',
            [meetings.map((m) => m.id)],
          )
        ).rows.map((x) => x.doc)
      : []
  return {
    stages,
    categories,
    content: permitted ? await visibleContent(db, u) : [],
    tickets: patient ? tickets.filter((t) => t.source !== 'website' || t.patientSubmitted) : tickets,
    consultations: permitted
      ? patients.flatMap((p) =>
          p.history
            .filter((h: Row) => h.visible)
            .map((h: Row) => ({ patient: p.id, note: h.note, at: h.at })),
        )
      : [],
    meetings: meetings.flatMap((m): Row[] => {
      if (internal)
        return [
          {
            ...m,
            coordination: coordination.filter((c) => c.meeting === m.id),
          },
        ]
      if (patient) {
        const { assigned, ...external } = m
        return [external]
      }
      if (u.role === 'partner')
        return [
          pick(m, [
            'id',
            'created',
            'number',
            'patient',
            'date',
            'slot',
            'status',
          ]) as Row,
        ]
      return []
    }),
    documents: permitted ? await db.byPatients('document', ids) : [],
    refunds:
      patient || internal || financial(u)
        ? await db.byPatients('refund', ids)
        : [],
  }
}
export async function patientState(db: Store, u: Row, space: 'patient' | 'portal' = 'patient') {
  const p = await requirePatient(db, u)
  const orders = (await db.byPatients('order', [p.id])).map((o) => ({
    created: o.created,
    stage: serviceStage(o),
    ...pick(o, [
      'id',
      'number',
      'title',
      'terms',
      'total',
      'deposit',
      'period',
      'city',
      'items',
      'version',
      'report',
      'refund',
      'status',
      'handover',
      'closed',
      'reason',
      'pending',
      'events',
      'effectiveAt',
      'notices',
      'depositState',
      'simulated',
      'discharge',
    ]),
    tasks: o.tasks.map((t: Row) =>
      pick(t, ['title', 'by', 'status', 'date', 'external']),
    ),
    payments: o.payments.map((x: Row) => ({
      ...pick(x, ['id', 'type', 'amount', 'date', 'ref', 'payee', 'created', 'simulated']),
      file: space === 'portal' || x.type === '退款' ? x.file : undefined,
      proofs: space === 'portal' ? x.proofs : undefined,
    })),
    balance: balance(o),
  }))
  return {
    ...(await careState(db, u, [p])),
    me: pick(u, ['name', 'role', 'email', 'id']),
    patients: [pick(p, ['id', 'created', ...patientFields])],
    orders,
    partners: [],
    users: [],
    commissions: [],
    audit: [],
  }
}
export async function canDownload(db: Store, u: Row, file: string, space: string) {
  const doc = (
    await db.sql.query(
      "SELECT doc FROM channel_documents WHERE doc->>'file'=$1",
      [file],
    )
  ).rows[0]?.doc
  if (doc) {
    const p = await patientOf(db, doc)
    if (self(u, p) || staff(u, p)) return true
    if (u.role === 'guide' && doc.kind === 'task') {
      const order = await db.get('order', doc.parent)
      return order.tasks?.[Number(doc.taskIndex)]?.owner === u.id
    }
    return false
  }
  if (financial(u)) return true
  if (u.role !== 'patient') return false
  const result = await db.sql.query(
    `SELECT 1 FROM channel_payments p JOIN channel_orders o ON p.order_id=o.id
    WHERE o.patient_id=$2 AND (
      (p.doc->>'type'='退款' AND p.doc->>'file'=$1)
      OR ($3 AND (p.doc->>'file'=$1 OR (p.doc->'proofs') ? $1))
    ) LIMIT 1`,
    [file, u.patient, space === 'portal'],
  )
  return !!result.rowCount
}

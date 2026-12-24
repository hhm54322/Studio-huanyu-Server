import { bindAccount, careState, patientState } from './care.js'
import { randomUUID } from 'node:crypto'
import { assert, password, publicUser, type Store, type Row } from './db.js'
import { z } from 'zod/v4'
const str = z.string().trim().min(1).max(500)
const id = z.string().uuid()
const cents = z.number().int().min(1).max(1000000000)
const rate = z.number().int().min(0).max(10000)
const attachment = z.object({
  file: id,
  name: z.string().trim().min(1).max(160),
  size: z.number().int().positive().max(50 * 1024 * 1024),
})
const roles = z.enum([
  'admin',
  'service',
  'guide',
  'finance',
  'partner',
  'patient',
])
export const tasks = ['签证', '机票酒店', '医院预约', '地陪']
const lead = {
  name: str.max(120),
  contact: str.max(160),
  country: str.max(80),
  nationality: str.max(80).optional(),
  email: z.string().email().optional(),
  need: str,
  partner: id.optional(),
}
const memo = str.max(2000)
const schemas = {
  partner: z.object({
    name: str,
    region: str,
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9_-]{3,30}$/),
    rate,
  }),
  rate: z.object({ id, rate }),
  togglePartner: z.object({ id }),
  user: z.object({
    name: str,
    email: z.string().trim().email().toLowerCase(),
    role: roles,
    patient: id.optional(),
    partner: id.optional(),
    pass: z.string().min(12).max(128),
  }),
  toggleUser: z.object({ id }),
  reset: z.object({ id, pass: z.string().min(12).max(128) }),
  patient: z.object(lead),
  transfer: z.object({ id, partner: id, note: memo }),
  assign: z.object({ id, owners: z.array(id).min(1).max(10) }),
  follow: z.object({
    id,
    note: memo,
    visible: z.boolean(),
    next: z.string().date().optional(),
  }),
  plan: z.object({
    patient: id,
    title: str,
    city: str,
    period: str,
    terms: memo,
    total: cents,
    items: z
      .array(z.number().int().min(0).max(1000000000))
      .length(5)
      .optional(),
    refund: memo.optional(),
    deposit: cents,
  }),
  confirm: z.object({
    id,
    note: memo,
    version: z.number().int().positive().optional(),
  }),
  simulateDeposit: z.object({
    id,
    result: z.enum(['success', 'pending', 'failure', 'cancel']),
  }),
  payment: z.object({
    id,
    type: z.enum(['定金', '尾款', '退款', '开票']),
    amount: cents,
    ref: str,
    payee: str,
    date: z.string().date(),
    verified: z.literal(true),
    file: id.optional(),
    proofs: z.array(id).max(3).optional(),
  }),
  task: z.object({
    id,
    external: z.string().max(1000).optional(),
    index: z.number().int().min(0).max(3),
    owner: id,
    date: z.string().date(),
    note: memo,
    status: z.enum(['待处理', '进行中', '待补资料', '已完成', '无需办理']),
    attachments: z.array(attachment).max(10).optional(),
  }),
  cancel: z.object({ id, note: memo }),
  close: z.object({ id, note: memo.optional() }),
  settle: z.object({ id, ref: str, file: id }),
}
// Derive the pre-departure step for existing orders too. Only a journey
// update can confirm departure or a later milestone.
export function serviceStage(o: Row): number {
  // Older closed orders may have no recorded journey. New orders retain
  // their actual milestone, even when the commission has already been issued.
  const stage = o.stage ?? (o.status === '已结案' ? 6 : 0)
  if (o.status === '已结案' && stage === 5) return 6
  if (!['服务中', '已结案'].includes(o.status) || stage > 0) return stage
  const visa = o.tasks.find((task: Row) => task.title === '签证')
  return ['已完成', '无需办理'].includes(visa?.status) ? 1 : 0
}

export function balance(o: Row) {
  const sum = (type: string) =>
    o.payments.reduce(
      (n: number, x: Row) => n + (x.type === type ? x.amount : 0),
      0,
    )
  const depositPaid = sum('定金'),
    tailPaid = sum('尾款'),
    paid = depositPaid + tailPaid,
    refund = sum('退款')
  const tailDue = o.status === '已取消' ? 0 : Math.max(0, o.total - o.deposit - tailPaid)
  let tailState = '未支付'
  if (o.status === '已取消') tailState = '已停止'
  else if (o.total === o.deposit) tailState = '无需尾款'
  else if (!tailDue) tailState = '已支付'
  else if (tailPaid > 0) tailState = '部分支付'
  return {
    paid,
    refund,
    due: o.total - paid,
    net: paid - refund,
    invoiced: sum('开票'),
    depositPaid,
    tailPaid,
    tailDue,
    tailState,
  }
}
const partnerOK = async (db: Store, pid: string) => {
  const c = await db.get('partner', pid)
  assert(c.active, '渠道已停用')
  return c
}
const staff = (u: Row) => ['admin', 'service'].includes(u.role)
const owns = (u: Row, p: Row) =>
  u.role === 'admin' || (u.role === 'service' && p.owners.includes(u.id))

export function contactKey(contact: string) {
  const s = contact.trim().toLowerCase()
  if (s.includes('@')) return z.string().email().parse(s)
  const digits = s.replace(/[ ()-]/g, '').replace(/^00/, '+')
  assert(
    /^\+?[0-9]{7,16}$/.test(digits),
    '请填写带区号的电话或邮箱 / Invalid phone or email',
  )
  return digits.replace(/^\+/, '')
}
export async function action(
  db: Store,
  u: Row,
  op: string,
  input: any,
  reviewed = false,
) {
  assert(Object.hasOwn(schemas, op), '未知操作')
  const d: any = schemas[op as keyof typeof schemas].parse(input)
  const admin = u.role === 'admin',
    finance = admin || u.role === 'finance'
  let r: Row
  switch (op) {
    case 'partner':
      assert(admin)
      r = await db.save('partner', { ...d, active: true })
      break
    case 'rate':
    case 'togglePartner': {
      assert(admin)
      const c = await db.get('partner', d.id)
      if (op === 'togglePartner' && c.active)
        await db.sql.query(
          'DELETE FROM channel_sessions WHERE uid IN (SELECT id FROM channel_accounts WHERE partner_id=$1)',
          [c.id],
        )
      r = await db.save('partner', {
        ...c,
        ...(op === 'rate' ? { rate: d.rate } : { active: !c.active }),
      })
      break
    }
    case 'user': {
      assert(admin)
      const { pass, ...v } = d
      if (v.role === 'partner') await partnerOK(db, v.partner || '')
      else delete v.partner
      v.patient = await bindAccount(db, v.role, v.patient)
      r = await db.save('user', {
        ...v,
        active: true,
        secret: await password(pass),
      })
      break
    }
    case 'reset':
    case 'toggleUser': {
      assert(admin)
      const a = await db.get('user', d.id)
      assert(op === 'reset' || u.id !== a.id, '不能停用当前账号')
      r = await db.save('user', {
        ...a,
        ...(op === 'reset'
          ? { secret: await password(d.pass) }
          : { active: !a.active }),
      })
      await db.revoke(a.id)
      break
    }
    case 'patient': {
      assert(staff(u) || u.role === 'partner' || u.role === 'site')
      const partner = u.role === 'partner' ? u.partner : d.partner
      if (partner) await partnerOK(db, partner)
      const key = contactKey(d.contact)
      if (u.role === 'site') {
        const existing = await db.patientFor(key)
        if (existing) {
          existing.history.unshift({
            at: new Date().toISOString(),
            by: '独立站',
            visible: false,
            note:
              '再次咨询 · ' +
              d.need +
              ' · 推荐来源 ' +
              (partner ? (await partnerOK(db, partner)).name : '官网') +
              '，原归属不变',
          })
          r = await db.save('patient', existing)
          break
        }
      }
      assert(
        !(await db.patientFor(key)),
        '联系方式已登记，请联系运营 / Contact already registered',
      )
      r = await db.save('patient', {
        ...d,
        key,
        partner,
        first: partner,
        source:
          u.role === 'site'
            ? partner
              ? '推广链接'
              : '官网咨询'
            : u.role === 'partner'
              ? '渠道录入'
              : '后台录入',
        owners: u.role === 'service' ? [u.id] : [],
        history: [],
      })
      break
    }
    case 'transfer':
    case 'assign':
    case 'follow': {
      const p = await db.get('patient', d.id)
      assert(admin || (op === 'follow' && owns(u, p)))
      let note = d.note
      if (op === 'transfer') {
        assert(p.partner !== d.partner, '已归属当前渠道')
        await partnerOK(db, d.partner)
        note =
          (p.partner ? (await db.get('partner', p.partner)).name : '直属') +
          ' → ' +
          (await db.get('partner', d.partner)).name +
          ' · ' +
          note
        p.partner = d.partner
      }
      if (op === 'assign') {
        p.owners = [...new Set(d.owners)]
        const names: string[] = []
        for (const owner of p.owners) {
          const a = await db.get('user', owner)
          assert(a.active && ['service', 'guide'].includes(a.role))
          names.push(a.name)
        }
        note = '分配负责人：' + names.join('、')
      }
      p.history.unshift({
        at: new Date().toISOString(),
        by: u.name,
        note,
        next: d.next,
        visible: op === 'follow' && d.visible,
      })
      r = await db.save('patient', p)
      break
    }
    case 'plan': {
      const p = await db.get('patient', d.patient)
      assert(owns(u, p))
      if (d.items)
        assert(
          d.items.reduce((sum: number, cost: number) => sum + cost, 0) ===
            d.total,
          '费用合计不符',
        )
      assert(d.total >= d.deposit, '定金不能超过总价')
      r = await db.save('order', {
        ...d,
        number: 'HY' + randomUUID().slice(0, 8).toUpperCase(),
        version: 1,
        stage: 0,
        status: '待确认',
        payments: [],
        tasks: tasks.map((title) => ({ title, status: '待处理' })),
      })
      break
    }
    case 'confirm':
    case 'simulateDeposit':
    case 'payment':
    case 'task':
    case 'cancel':
    case 'close': {
      const o = await db.get('order', d.id),
        p = await db.get('patient', o.patient),
        b = balance(o)
      assert(
        !o.pending || reviewed || op === 'task',
        '请先处理患者的取消或退款申请',
      )
      const afterClose =
        o.status === '已结案' &&
        (op === 'task' || (op === 'payment' && d.type !== '定金'))
      assert(
        afterClose || !['已取消', '已结案'].includes(o.status),
        '订单已结束',
      )
      if (op === 'confirm') {
        assert(owns(u, p) && o.status === '待确认')
        assert(
          !d.version || d.version === (o.version || 1),
          '方案版本已改变，请重新核对',
        )
        o.confirmation = d.note
        o.confirmedVersion = o.version || 1
        o.status = '待定金'
      }
      if (op === 'simulateDeposit') {
        assert(process.env.PORTAL_SIMULATED_PAYMENTS === 'true', '模拟支付未启用')
        assert(u.role === 'patient' && u.patient === p.id && o.status === '待定金' && o.confirmedVersion,
          '请先确认本人方案，已生效订单无需重复支付')
        const status = { success: '已到账', pending: '到账确认中', failure: '支付失败', cancel: '支付已取消' }[d.result as string]
        const ref = 'SIM-' + randomUUID()
        const at = new Date().toISOString()
        o.depositState = status
        o.simulated = true
        o.notices = [...(o.notices || []), { status, ref, at, note: '模拟支付' }]
        if (d.result === 'success') {
          o.status = '服务中'
          o.effectiveAt = at
          const entry = await db.save('payment', {
            order: o.id, type: '定金', amount: o.deposit, ref, payee: '模拟支付',
            simulated: true, date: at.slice(0, 10), by: u.name,
          })
          o.payments.push(entry)
        }
      }
      if (op === 'payment') {
        assert(finance && o.status !== '待确认')
        assert(
          d.date <= new Date(Date.now() + 28800000).toISOString().slice(0, 10),
          '日期不正确',
        )
        if (d.type === '定金') {
          assert(
            o.status === '待定金' && d.amount === o.deposit,
            '请足额登记定金',
          )
          o.status = '服务中'
          o.depositState = '已到账'
          o.effectiveAt = new Date().toISOString()
        } else assert(o.status === '服务中' || afterClose, '请先确认定金到账')
        if (d.type === '尾款')
          assert(
            d.file && d.amount <= b.tailDue,
            '请上传尾款凭证并核对剩余尾款',
          )
        if (d.type === '退款') assert(d.amount <= b.net, '退款超过净收款')
        if (d.type === '开票')
          assert(d.amount <= b.net - b.invoiced, '开票金额超过可开金额')
        const { id: order, ...fields } = d
        const entry = await db.save('payment', { ...fields, order, by: u.name })
        o.payments.push(entry)
        if (afterClose && d.type === '退款') {
          const ledger: Row[] = (
            await db.sql.query(
              'SELECT doc FROM channel_commissions WHERE order_id=$1',
              [o.id],
            )
          ).rows.map((x) => x.doc)
          const source = ledger.find((c) => !c.adjustment)
          // Preserve the original refund rules only for historical net-based settlements.
          if (source && source.basis !== 'confirmedQuote') {
            const base = b.net - d.amount
            const amount =
              Math.round((base * source.rate) / 10000) -
              ledger.reduce((v, c) => v + c.amount, 0)
            if (!source.settled) {
              // Keep the original settlement basis and a dated history for any pre-payout deductions.
              await db.save('commission', {
                ...source,
                originalBase: source.originalBase ?? source.base,
                originalAmount: source.originalAmount ?? source.amount,
                reductions: [
                  ...(source.reductions || []),
                  { payment: entry.id, amount, at: entry.created },
                ],
                base,
                amount: source.amount + amount,
              })
            } else if (amount !== 0)
              await db.save('commission', {
                order: o.id,
                number: o.number,
                partner: source.partner,
                channel: source.channel,
                rate: source.rate,
                base: -d.amount,
                amount,
                status: '待追回',
                adjustment: source.id,
                refund: entry.id,
              })
          }
        }
      }
      if (op === 'task') {
        assert(o.status === '服务中' || afterClose)
        const task = o.tasks[d.index],
          a = await db.get('user', d.owner)
        assert(task, '服务任务不存在')
        assert(
          owns(u, p) ||
            (u.role === 'guide' && task.owner === u.id && d.owner === u.id),
        )
        assert(a.active && ['guide', 'service', 'admin'].includes(a.role))
        const uploaded = d.attachments || []
        if (uploaded.length) {
          const count = (
            await db.sql.query(
              `SELECT count(*)::int AS n
               FROM channel_documents
               WHERE doc->>'parent'=$1
                 AND doc->>'kind'='task'
                 AND doc->>'taskIndex'=$2`,
              [o.id, String(d.index)],
            )
          ).rows[0].n
          assert(count + uploaded.length <= 10, '每个服务任务最多 10 个附件')
          for (const file of uploaded)
            await db.save('document', {
              ...file,
              kind: 'task',
              parent: o.id,
              taskIndex: d.index,
              number: o.number,
              patient: o.patient,
              status: '已上传',
              uploadedBy: u.id,
            })
        }
        o.tasks[d.index] = {
          title: task.title,
          owner: a.id,
          by: a.name,
          external: d.external,
          status: d.status,
          note: d.note,
          date: d.date,
          attachments: [...(task.attachments || []), ...uploaded],
        }
      }
      if (op === 'cancel') {
        assert(finance && b.net === 0, '请先退清已收款项')
        o.status = '已取消'
        o.reason = d.note
      }
      if (op === 'close') {
        assert(finance && o.status === '服务中')
        assert(b.net > 0, '请核对全额退款记录')
        o.status = '已结案'
        if (d.note) o.handover = d.note
        o.closed = new Date().toISOString()
        if (p.partner) {
          const c = await db.get('partner', p.partner)
          await db.save('commission', {
            order: o.id,
            version: o.confirmedVersion || 1,
            contractTotal: o.total,
            number: o.number,
            partner: c.id,
            channel: c.name,
            rate: c.rate,
            basis: 'confirmedQuote',
            simulated: o.simulated || undefined,
            base: o.total,
            amount: Math.round((o.total * c.rate) / 10000),
            status: '待结算',
          })
        }
      }
      r = await db.save('order', o)
      break
    }
    case 'settle': {
      assert(finance)
      const c = await db.get('commission', d.id)
      assert(!c.settled, '已结算')

      r = await db.save('commission', {
        ...c,
        ref: d.ref,
        file: d.file,
        status: c.adjustment ? '已冲抵' : '已结算',
        settled: new Date().toISOString(),
      })
      break
    }
    default:
      throw new Error('未知操作')
  }
  await db.save('audit', {
    operator: u.name,
    uid: u.id,
    op,
    target: r.id,
    detail: op === 'rate' ? d.rate : op === 'transfer' ? d.note : undefined,
  })
  return { id: r.id }
}
export async function snapshot(db: Store, u: Row): Promise<any> {
  if (u.role === 'patient') return await patientState(db, u)
  const admin = u.role === 'admin',
    partner = u.role === 'partner',
    guide = u.role === 'guide',
    finance = u.role === 'finance'
  const partners = partner
    ? [await partnerOK(db, u.partner)]
    : guide
      ? []
      : await db.all('partner')
  const users = staff(u) || partner ? await db.accountDirectory(admin) : []
  const patients = await db.assignedPatients(u)
  const orders = await db.byPatients(
    'order',
    patients.map((p) => p.id),
  )
  const visible = guide
    ? orders.filter((o) => o.tasks.some((t: Row) => t.owner === u.id))
    : orders
  const commissions = partner
    ? await db.forTeam('commission', u.partner)
    : admin || finance
      ? await db.all('commission')
      : []
  const names = new Map(patients.map((p) => [p.id, p.name]))
  const visibleOrderNames = new Map(
    visible.map((o) => [o.id, names.get(o.patient)]),
  )
  return {
    ...(await careState(db, u, patients)),
    me: publicUser(u),
    users: admin
      ? users
      : staff(u)
        ? users
            .filter(
              (a) => a.active && ['admin', 'service', 'guide'].includes(a.role),
            )
            .map(({ id, name, role, active }) => ({ id, name, role, active }))
        : [],
    partners: partners.map((c) =>
      u.role === 'service' ? { id: c.id, name: c.name, active: c.active } : c,
    ),
    patients: patients.map((p) => {
      const { id, name, contact, country, need, created } = p
      if (guide) return { id, name, contact }
      if (finance) return { id, name, partner: p.partner, created }
      if (partner)
        return {
          id,
          name,
          contact,
          email: p.email,
          nationality: p.nationality,
          country,
          need,
          created,
          history: p.history.filter((h: Row) => h.visible),
          owners: p.owners.map(
            (x: string) => users.find((a) => a.id === x)?.name,
          ),
        }
      return p
    }),
    orders: visible.map((o) => {
      const stage = serviceStage(o)
      const {
        id,
        patient,
        title,
        city,
        period,
        total,
        deposit,
        number,
        status,
        created,
      } = o
      if (guide)
        return {
          id,
          patient,
          number,
          stage,
          status,
          tasks: o.tasks
            .map((t: Row, index: number) => ({ ...t, index }))
            .filter((t: Row) => t.owner === u.id),
        }
      if (partner)
        return {
          id,
          patient,
          stage,
          simulated: o.simulated,
          events: o.events,
          ...(o.confirmedVersion ||
          ['待定金', '服务中', '已结案'].includes(status)
            ? {
                confirmedVersion: o.confirmedVersion || 1,
                total,
                items: o.items,
              }
            : {}),
          title,
          city,
          period,
          number,
          status,
          created,
          tasks: o.tasks.map(({ title, status, date, by, external }: Row) => ({
            external,
            title,
            status,
            date,
            by,
          })),
        }
      if (!admin && !finance)
        return {
          id,
          patient,
          stage,
          events: o.events,
          title,
          city,
          period,
          total,
          deposit,
          number,
          status,
          created,
          versions: o.versions,
          version: o.version,
          report: o.report,
          effectiveAt: o.effectiveAt,
          terms: o.terms,
          refund: o.refund,
          items: o.items,
          discharge: o.discharge,
          depositState: o.depositState,
          simulated: o.simulated,
          pending: o.pending,
          tasks: o.tasks,
          balance: balance(o),
        }
      return { ...o, stage, balance: balance(o) }
    }),
    commissions: commissions.map((c) =>
      partner
        ? {
            id: c.id,
            patientName: visibleOrderNames.get(c.order),
            created: c.created,
            settled: c.settled,
            number: c.number,
            channel: c.channel,
            version: c.version,
            basis: c.basis,
            amount: c.amount,
            simulated: c.simulated,
            rate: c.rate,
            base: c.base,
            status: c.status,
          }
        : { ...c, patientName: visibleOrderNames.get(c.order) },
    ),
    audit: admin ? await db.all('audit', 300) : [],
  }
}

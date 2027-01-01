import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { randomUUID } from 'node:crypto'
import Fastify from 'fastify'
import multipart from '@fastify/multipart'
import { config } from '../../src/config.js'
import { pool, closePool } from '../../src/db/pool.js'
import { baseMigrationSql } from '../../src/db/migrate.js'
import { consultationMigrationSql } from '../../src/db/consultationsMigration.js'
import { channelMigrationSql } from '../../src/channel/migration.js'
import { migrateExpertReview } from '../../src/expert/migration.js'
import { partnerSql } from '../../src/partners/directory.js'
import { orderSql } from '../../src/partners/orders.js'
import { transact } from '../../src/channel/db.js'
import { channelRoutes } from '../../src/channel/routes.js'
import { care } from '../../src/channel/care.js'
import { action } from '../../src/channel/domain.js'
import { portalRoutes } from '../../src/routes/portal.js'
import { registerReportSubmissionRoutes } from '../../src/routes/reportSubmissions.js'

assert.equal(new URL(config.databaseUrl).pathname, '/huanyu_channel_qa')
const app = Fastify({ logger: false })
const origin = 'http://127.0.0.1:5173'
const responseCookies = (response: { headers: Record<string, unknown> }) => {
  const value = response.headers['set-cookie']
  return Array.isArray(value) ? value.map(String) : [String(value || '')]
}
const cookieValue = (cookies: string[], name: string) =>
  cookies.find(cookie => cookie.startsWith(name + '='))?.split(';')[0]
const fakeReport = {
  id: 'fake-report', date: '2026年12月', generatedAt: new Date().toISOString(),
  title: 'QA report', subtitle: 'QA', disease: 'QA', score: 80,
  treatment: 'QA', plan: { totalCost: 'USD 100', duration: '7 days', direction: 'QA', preparation: [], timeline: [], costBreakdown: { summary: { chinaTotal: 'USD 100' } } },
  hospitals: [], technologies: [], concerns: [], paymentAndInsurance: [],
}
let schema = ''

before(async () => {
  const url = new URL(config.databaseUrl)
  schema = 'qa_portal_' + randomUUID().replaceAll('-', '')
  url.searchParams.set('options', '-c search_path=' + schema)
  pool.options.connectionString = url.toString()
  config.corsOrigin = origin
  await pool.query('CREATE SCHEMA ' + schema)
  await pool.query(baseMigrationSql)
  await pool.query(consultationMigrationSql)
  await pool.query(channelMigrationSql)
  await migrateExpertReview(pool)
  await pool.query(partnerSql)
  await pool.query(orderSql)
  await app.register(multipart)
  await registerReportSubmissionRoutes(app, async () => fakeReport)
  await app.register(channelRoutes)
  await app.register(portalRoutes)
  await app.ready()
})

after(async () => {
  await app.close()
  await pool.query('DROP SCHEMA ' + schema + ' CASCADE')
  await closePool()
})

test('免费报告生成自动创建邮箱账号并绑定我的服务记录', async () => {
  const response = await app.inject({
    method: 'POST', url: '/api/report-submissions', headers: { origin, 'x-hy': '1' },
    payload: {
      locale: 'zh', basicInfo: {
        fullName: 'Portal QA', gender: 'female', email: 'portal.qa@example.com',
        nationality: 'MY', visitPurpose: 'dental', careNeed: '', careNeedOther: '',
        expectedTreatmentTime: '', chiefComplaint: '', phone: '', city: '', preferredLanguage: '',
      }, selectedRegions: ['southeast_asia'],
    },
  })
  assert.equal(response.statusCode, 201, response.body)
  const cookies = responseCookies(response)
  assert.ok(cookieValue(cookies, 'hy_upgrade'))
  const cookie = cookieValue(cookies, 'hy_portal')
  assert.ok(cookie)
  const reportNo = response.json().submissionNo
  const services = await app.inject({ method: 'GET', url: '/api/portal/me', headers: { cookie } })
  assert.equal(services.statusCode, 200)
  assert.equal(services.json().signedIn, true)
  assert.equal(services.json().reports[0].submissionNo, reportNo)
  const report = await app.inject({ method: 'GET', url: '/api/report-submissions/' + reportNo, headers: { cookie } })
  assert.equal(report.statusCode, 200)
  const anonymous = await app.inject({ method: 'GET', url: '/api/report-submissions/' + reportNo })
  assert.equal(anonymous.statusCode, 404)
  const account = await pool.query("SELECT doc->>'email' AS email, doc->>'role' AS role FROM channel_accounts")
  assert.deepEqual(account.rows, [{ email: 'portal.qa@example.com', role: 'patient' }])
})

test('异步免费评估完成后原浏览器自动登录，任务标识不能代替会话', async () => {
  const accepted = await app.inject({
    method: 'POST', url: '/api/report-submissions', headers: { origin, 'x-hy': '1', prefer: 'respond-async' },
    payload: {
      locale: 'zh', basicInfo: {
        fullName: 'Async QA', gender: 'female', email: 'async.qa@example.com',
        nationality: 'MY', visitPurpose: 'dental', careNeed: '', careNeedOther: '',
        expectedTreatmentTime: '', chiefComplaint: '', phone: '', city: '', preferredLanguage: '',
      }, selectedRegions: ['southeast_asia'],
    },
  })
  assert.equal(accepted.statusCode, 202)
  const { submissionNo, submissionId } = accepted.json()
  const cookies = responseCookies(accepted)
  assert.ok(cookieValue(cookies, 'hy_upgrade'))
  const cookie = cookieValue(cookies, 'hy_portal')
  assert.ok(cookie)
  const url = '/api/report-submissions/' + submissionNo
  const headers = { cookie, 'x-report-job': submissionId }
  let result = await app.inject({ method: 'GET', url, headers })
  for (let i = 0; i < 100 && result.statusCode === 202; i++) {
    assert.deepEqual(result.json(), {status:'generating',step:'preparing'})
    await new Promise(resolve => setTimeout(resolve, 20))
    result = await app.inject({ method: 'GET', url, headers })
  }
  assert.equal(result.statusCode, 200)
  assert.equal(result.json().report.id, fakeReport.id)
  const services = await app.inject({ method: 'GET', url: '/api/portal/me', headers: { cookie } })
  assert.equal(services.json().reports[0].submissionNo, submissionNo)
  const anonymous = await app.inject({ method: 'GET', url, headers: { 'x-report-job': submissionId } })
  assert.equal(anonymous.statusCode, 404)
})

async function submitReport(email: string, phone: string, cookie?: string) {
  const response = await app.inject({
    method: 'POST', url: '/api/report-submissions',
    headers: { origin, 'x-hy': '1', ...(cookie ? { cookie } : {}) },
    payload: {
      locale: 'zh', basicInfo: {
        fullName: 'Portal QA', gender: 'female', email, phone,
        nationality: 'MY', visitPurpose: 'dental', careNeed: '', careNeedOther: '',
        expectedTreatmentTime: '', chiefComplaint: '', city: '', preferredLanguage: '',
      }, selectedRegions: ['southeast_asia'],
    },
  })
  assert.equal(response.statusCode, 201, response.body)
  return {
    cookie: cookie || cookieValue(responseCookies(response), 'hy_portal')!,
    number: response.json().submissionNo,
  }
}

test('相同邮箱的自动登录按浏览器隔离，重复评估保留历史记录', async () => {
  const email = 'same.browser@example.com'
  const first = await submitReport(email, '')
  const second = await submitReport(email, '', first.cookie)
  const other = await submitReport(email, '')
  for (const [cookie, expected] of [
    [first.cookie, [second.number, first.number]],
    [other.cookie, [other.number]],
  ] as const) {
    const services = await app.inject({ method: 'GET', url: '/api/portal/me', headers: { cookie } })
    assert.equal(services.statusCode, 200)
    assert.deepEqual(services.json().reports.map((report: { submissionNo: string }) => report.submissionNo), expected)
  }
  const forbidden = await app.inject({
    method: 'GET', url: '/api/report-submissions/' + first.number, headers: { cookie: other.cookie },
  })
  assert.equal(forbidden.statusCode, 404)
})

test('重复的手机号不能让新邮箱账号绑定其他患者的档案', async () => {
  const phone = '+60123456789'
  const patient = await transact(db => action(db, { id: 'admin', name: 'QA', role: 'admin', created: '' }, 'patient', {
    name: 'Existing Patient', country: 'MY', contact: phone, email: 'existing@example.com', need: 'dental',
  }))
  const different = await submitReport('different@example.com', phone)
  const matching = await submitReport('existing@example.com', phone)
  const { rows } = await pool.query(`
    SELECT doc->>'email' AS email,patient_id FROM channel_accounts
    WHERE doc->>'email'=ANY($1) ORDER BY email
  `, [['different@example.com', 'existing@example.com']])
  assert.deepEqual(rows, [
    { email: 'different@example.com', patient_id: null },
    { email: 'existing@example.com', patient_id: patient.id },
  ])
  for (const report of [different, matching]) {
    const services = await app.inject({ method: 'GET', url: '/api/portal/me', headers: { cookie: report.cookie } })
    assert.equal(services.statusCode, 200)
    assert.deepEqual(services.json().reports.map((row: { submissionNo: string }) => row.submissionNo), [report.number])
  }
})

function portalPost(cookie: string, op: string, payload: Record<string, unknown>, key = randomUUID()) {
  return app.inject({ method: 'POST', url: `/api/actions/${op}?space=portal`,
    headers: { origin, cookie, 'x-hy': '1', 'idempotency-key': key }, payload })
}
async function servicesFor(cookie: string) {
  const response = await app.inject({ method: 'GET', url: '/api/portal/me', headers: { cookie } })
  assert.equal(response.statusCode, 200, response.body)
  return response.json()
}

test('新患者可预约、咨询和修改档案，报告快照保留原始资料，同邮箱其他浏览器无权操作', async () => {
  const email = 'profile.qa@example.com'
  const { cookie } = await submitReport(email, '+60123456700')
  const first = await servicesFor(cookie)
  assert.equal(first.patient.nationality, 'MY')
  assert.equal(first.reports[0].estimate, 'USD 100')
  const profile = await portalPost(cookie, 'profile', { ...first.patient, email: 'invalid@example.com',
    nationality: 'SG', insurance: '自费', name: 'Changed Name' })
  assert.equal(profile.statusCode, 200, profile.body)
  const contact = { name: 'Changed Name', country: 'MY', phone: '+60123456700' }
  const consult = await portalPost(cookie, 'consult', { ...contact, topic: '资料', question: '如何提交？' })
  assert.equal(consult.statusCode, 200, consult.body)
  const booking = await portalPost(cookie, 'booking', { ...contact, date: '2099-01-01', slot: '上午', language: '中文', need: '牙科' })
  assert.equal(booking.statusCode, 200, booking.body)
  const updated = await servicesFor(cookie)
  assert.equal(updated.patient.email, email)
  assert.equal(updated.patient.nationality, 'SG')
  assert.equal(updated.reports[0].profile.nationality, 'MY')
  assert.equal(updated.tickets[0].question, '如何提交？')
  assert.equal(updated.meetings[0].status, '待协调')
  const other = await submitReport(email, '+60123456700')
  const restricted = await servicesFor(other.cookie)
  assert.equal(restricted.patient, undefined)
  assert.equal(restricted.meetings, undefined)
  assert.equal((await portalPost(other.cookie, 'requestPlan', { id: first.reports[0].ticketId })).statusCode, 401)
  assert.equal((await portalPost('', 'requestPlan', { id: first.reports[0].ticketId })).statusCode, 401)
})

test('模拟定金仅限本人已确认的方案，重试和并发支付只产生一笔服务端金额的流水', async (t) => {
  const previous = process.env.PORTAL_SIMULATED_PAYMENTS
  t.after(() => {
    if (previous === undefined) delete process.env.PORTAL_SIMULATED_PAYMENTS
    else process.env.PORTAL_SIMULATED_PAYMENTS = previous
  })
  delete process.env.PORTAL_SIMULATED_PAYMENTS
  const { cookie } = await submitReport('deposit.qa@example.com', '+60123456701')
  const other = await submitReport('another.qa@example.com', '+60123456702')
  const report = (await servicesFor(cookie)).reports[0]
  const request = await portalPost(cookie, 'requestPlan', {id:report.ticketId})
  assert.equal(request.statusCode, 200, request.body)
  const { id } = await transact(db => care(db, { id: 'admin', name: 'QA', role:'admin', created:'' }, 'issuePlan', {
    id: report.ticketId, title:'测试方案', city:'上海', period:'7 天', terms:'服务范围', refund:'退款规则',
    items:[50000,1000,2000,3000,4000], deposit:10000,
  }))
  const payment = { id, result:'success', amount:1 }
  process.env.PORTAL_SIMULATED_PAYMENTS = 'true'
  assert.equal((await portalPost(cookie, 'simulateDeposit', payment)).statusCode, 400)
  assert.equal((await portalPost(cookie, 'confirmPlan', {id, version:2, agree:true})).statusCode, 400)
  const confirm = await portalPost(cookie, 'confirmPlan', {id, version:1, agree:true})
  assert.equal(confirm.statusCode, 200, confirm.body)
  delete process.env.PORTAL_SIMULATED_PAYMENTS
  assert.equal((await portalPost(cookie, 'simulateDeposit', payment)).statusCode, 400)
  process.env.PORTAL_SIMULATED_PAYMENTS = 'true'
  assert.equal((await portalPost(other.cookie, 'simulateDeposit', payment)).statusCode, 400)
  for (const [result, status] of [['pending','到账确认中'],['failure','支付失败'],['cancel','支付已取消']]) {
    const response = await portalPost(cookie, 'simulateDeposit', {id,result})
    assert.equal(response.statusCode, 200, response.body)
    const order = (await servicesFor(cookie)).orders[0]
    assert.equal(order.depositState, status)
    assert.equal(order.status, '待定金')
    assert.equal(order.payments.length, 0)
  }
  const key = randomUUID()
  const attempts = await Promise.all([portalPost(cookie,'simulateDeposit',payment,key),portalPost(cookie,'simulateDeposit',payment,key)])
  for (const attempt of attempts) assert.equal(attempt.statusCode, 200, attempt.body)
  assert.equal((await portalPost(cookie, 'simulateDeposit', payment)).statusCode, 400)
  const order = (await servicesFor(cookie)).orders[0]
  assert.equal(order.status, '服务中')
  assert.equal(order.payments.length, 1)
  assert.equal(order.payments[0].simulated, true)
  assert.match(order.payments[0].ref, /^SIM-/)
  assert.equal(order.balance.depositPaid, 10000)
  assert.equal(order.balance.due, 50000)
})

test('我的服务可预览本人订单的单份及多份凭证，其他患者不能读取', async () => {
  const { cookie } = await submitReport('proofs.qa@example.com', '+60123456703')
  const other = await submitReport('proofs.other@example.com', '+60123456704')
  const { patient } = await servicesFor(cookie)
  const admin = { id: 'admin', name: 'QA', role: 'admin', created: '' }
  const deposit = randomUUID()
  const proofs = [randomUUID(), randomUUID(), randomUUID()]
  const pdf = Buffer.from('%PDF-1.4\n%%EOF')
  await transact(async db => {
    const { id } = await action(db, admin, 'plan', {
      patient: patient.id, title: '测试方案', city: '上海', period: '7 天',
      terms: '服务范围', total: 50000, deposit: 10000,
    })
    await action(db, admin, 'confirm', { id, note: '已确认' })
    for (const file of [deposit, ...proofs]) await db.file(file, 'application/pdf', pdf)
    const fields = { id, payee: 'QA', date: '2025-01-01', verified: true }
    await action(db, admin, 'payment', {
      ...fields, type: '定金', amount: 10000, ref: randomUUID(), file: deposit,
    })
    for (let stage = 1; stage <= 3; stage++) {
      await care(db, admin, 'journey', { id, stage, note: '进度' })
    }
    await action(db, admin, 'payment', {
      ...fields, type: '尾款', amount: 40000, ref: randomUUID(), file: proofs[0], proofs,
    })
  })
  const { payments } = (await servicesFor(cookie)).orders[0]
  assert.equal(payments[0].file, deposit)
  assert.deepEqual(payments[1].proofs, proofs)
  for (const file of [deposit, ...proofs]) {
    const url = `/api/files/${file}?space=portal`
    const preview = await app.inject({ url: url + '&preview=1', headers: { cookie } })
    assert.equal(preview.statusCode, 200)
    assert.equal(preview.headers['content-disposition'], undefined)
    assert.deepEqual(preview.rawPayload, pdf)
    const download = await app.inject({ url, headers: { cookie } })
    assert.match(String(download.headers['content-disposition']), /^attachment/)
    assert.equal((await app.inject({ url, headers: { cookie: other.cookie } })).statusCode, 400)
    assert.equal((await app.inject({ url })).statusCode, 401)
  }
})

test('English report after explicit account switch, empty phone and preferred language', async () => {
  const first = await submitReport('prior.qa@example.com', '')
  const headers = { origin, 'x-hy': '1', cookie: first.cookie }
  const payload = {
    locale: 'en', basicInfo: {
      fullName: 'QA Example', gender: 'other', email: 'switch.qa@example.com', phone: '',
      preferredLanguage: '', visitPurpose: 'nasopharyngeal_cancer',
      chiefComplaint: 'Example history.\n'.repeat(24).slice(0,405),
    }, selectedRegions: ['north_america'],
  }
  const url = '/api/report-submissions'
  const conflict = await app.inject({ method:'POST', url, headers, payload })
  assert.equal(conflict.statusCode, 409)
  assert.equal(conflict.json().error, 'EMAIL_MISMATCH')
  const translation = url + '/' + first.number + '/translations/en'
  assert.equal((await app.inject({ method:'POST', url:translation, headers })).statusCode, 404)
  const original = await app.inject({ method:'GET', url:url+'/'+first.number, headers })
  assert.equal(original.json().locale, 'zh')
  const logout = await app.inject({ method:'POST', url:'/api/portal/logout', headers })
  assert.equal(logout.statusCode, 200)
  const submitted = await app.inject({ method:'POST', url, headers, payload })
  assert.equal(submitted.statusCode, 201, submitted.body)
  assert.equal(submitted.json().locale, 'en')
  const cookie = cookieValue(responseCookies(submitted), 'hy_portal')!
  const read = await app.inject({ method:'GET', url:url+'/'+submitted.json().submissionNo+'?lang=zh', headers:{cookie, 'accept-language':'zh'} })
  assert.equal(read.json().locale, 'en')
})

test('old unbound reports and mismatched task IDs cannot return patient details', async () => {
  const { cookie, number } = await submitReport('unlinked.qa@example.com', '+601232116813')
  const url = '/api/report-submissions/' + number
  const badJob = await app.inject({ method: 'GET', url, headers: { cookie, 'x-report-job': randomUUID() } })
  assert.equal(badJob.statusCode, 404)
  await pool.query('UPDATE report_submissions SET portal_account_id=NULL,portal_scope=NULL WHERE submission_no=$1',[number])
  for (const value of ['', cookie]) {
    const response = await app.inject({ method: 'GET', url, headers: { cookie: value } })
    assert.equal(response.statusCode, 404)
    assert.equal(response.json().basicInfo, undefined)
  }
})

test('async progress follows the real task, reveals no content and cannot overwrite the final result',async()=>{
  const {noteReportProgress}=await import('../../src/db/reportSubmissions.js')
  const service=Fastify({logger:false})
  let resume!:()=>void
  let ready!:()=>void
  const hold=new Promise<void>(resolve=>{resume=resolve})
  const started=new Promise<void>(resolve=>{ready=resolve})
  await service.register(multipart)
  await registerReportSubmissionRoutes(service,async(_input,_key,options)=>{
    await options?.onProgress?.('planning')
    await options?.onProgress?.('writing')
    ready()
    await hold
    await options?.onProgress?.('checking')
    return fakeReport
  })
  const {cookie}=await submitReport('progress.qa@example.com','+601232117613')
  const headers={origin,cookie,prefer:'respond-async'}
  const payload={locale:'en', basicInfo:{fullName:'Progress QA',gender:'female',email:'progress.qa@example.com',
    visitPurpose:'other',chiefComplaint:'Only this browser should see this.'},selectedRegions:['europe']}
  const post=await service.inject({method:'POST',url:'/api/report-submissions',headers,payload})
  const {submissionNo,submissionId}=post.json()
  const url='/api/report-submissions/'+submissionNo
  try{
    assert.equal(post.statusCode,202)
    await started
    const read=await service.inject({method:'GET',url,headers:{'x-report-job':submissionId}})
    assert.equal(read.statusCode,202)
    assert.deepEqual(read.json(),{status:'generating',step:'writing'})
    assert.equal((await service.inject({method:'GET',url,headers:{cookie}})).statusCode,404)
    assert.equal((await service.inject({method:'GET',url,headers:{...headers,'x-report-job':randomUUID()}})).statusCode,404)
  }finally{
    resume()
    await service.close()
  }
  await noteReportProgress(submissionNo,'planning')
  const saved=await app.inject({method:'GET',url,headers:{cookie,'x-report-job':submissionId}})
  assert.equal(saved.statusCode,200)
  assert.equal(saved.json().report.id,fakeReport.id)
  assert.equal(saved.json().basicInfo.chiefComplaint,payload.basicInfo.chiefComplaint)
})

test('signing out during a signed-in assessment cannot attach it to a newly active session',async()=>{
  const service=Fastify({logger:false})
  let resume!:()=>void
  const hold=new Promise<void>(resolve=>{resume=resolve})
  await service.register(multipart)
  await registerReportSubmissionRoutes(service,async()=>{await hold;return fakeReport})
  const email='pending.qa@example.com'
  const {cookie}=await submitReport(email,'+601232114653')
  const headers={origin,cookie,'x-hy':'1',prefer:'respond-async'}
  const payload={locale:'zh', basicInfo:{fullName:'Pending QA',gender:'other',email,
    visitPurpose:'other',chiefComplaint:'Session-bound data'},selectedRegions:['europe']}
  const post=await service.inject({method:'POST',url:'/api/report-submissions',headers,payload})
  const {submissionNo,submissionId}=post.json()
  const url='/api/report-submissions/'+submissionNo
  try{
    assert.equal(post.statusCode,202)
    const left=await app.inject({method:'POST',url:'/api/portal/logout',headers})
    assert.equal(left.statusCode,200)
  }finally{
    resume()
    await service.close()
  }
  const other=await submitReport('after.logout@example.com','+601232114652')
  for(const value of [cookie,other.cookie]){
    assert.equal((await app.inject({method:'GET',url,headers:{cookie:value}})).statusCode,404)
    const progress=await app.inject({method:'GET',url,headers:{cookie:value,'x-report-job':submissionId}})
    assert.equal(progress.statusCode,500)
    assert.equal(progress.json().category,'account')
    assert.equal(progress.json().report,undefined)
    assert.equal(progress.json().basicInfo,undefined)
  }
})

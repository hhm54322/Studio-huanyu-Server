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
import { transact } from '../../src/channel/db.js'
import { action } from '../../src/channel/domain.js'
import { portalRoutes } from '../../src/routes/portal.js'
import { registerReportSubmissionRoutes } from '../../src/routes/reportSubmissions.js'

assert.equal(new URL(config.databaseUrl).pathname, '/huanyu_channel_qa')
const app = Fastify({ logger: false })
const origin = 'http://127.0.0.1:5173'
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
  config.databaseUrl = url.toString()
  config.corsOrigin = origin
  await pool.query('CREATE SCHEMA ' + schema)
  await pool.query(baseMigrationSql)
  await pool.query(consultationMigrationSql)
  await pool.query(channelMigrationSql)
  await app.register(multipart)
  await registerReportSubmissionRoutes(app, async () => fakeReport)
  await portalRoutes(app, { sendCode: async () => undefined })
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
  const cookie = response.headers['set-cookie']!.toString().split(';')[0]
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
    cookie: cookie || response.headers['set-cookie']!.toString().split(';')[0],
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

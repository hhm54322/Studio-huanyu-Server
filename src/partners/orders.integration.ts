// Run before other suites on a disposable, already migrated local PostgreSQL database.
import Fastify from 'fastify'
import multipart from '@fastify/multipart'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { pool } from '../db/pool.js'
import { registerProfessionalReportSubmissionRoutes } from '../routes/professionalReportSubmissions.js'
import {
  registerOrders,
  claimOrder,
  beginGeneration,
  finishGeneration,
  releaseOrder,
  bindUpgrade,
} from './orders.js'
import { tokenHash, cookieName } from '../expert/security.js'
import { publicReport, unlockedExperts } from './freeView.js'
import { partnerMatches } from './match.js'
const db = new URL(process.env.DATABASE_URL || '')
assert.equal(db.hostname, '127.0.0.1')
assert.equal(db.pathname, '/huanyu_expert_qa')
assert.equal(process.env.HUANYU_ENV_FILE, '/dev/null')
process.env.EXPERT_REVIEW_ENABLED = 'true'
delete process.env.PRO_REPORT_PRICE
delete process.env.PRO_REPORT_CURRENCY
const app = Fastify()
try {
  await app.register(multipart)
  await registerOrders(app)
  await registerProfessionalReportSubmissionRoutes(app)
  const no = 'rpt_20261222_1234abcd'
  const second = 'rpt_20261222_efab5678'
  for (const n of [no, second])
    await pool.query(
      "INSERT INTO report_submissions(submission_no,locale,full_name,gender,visit_purpose,report_status) VALUES($1,'zh','Synthetic','other','Other','generated')",
      [n],
    )
  app.post('/qa', async (req, reply) => {
    for (const n of [no, second].slice(
      req.headers.cookie ? 1 : 0,
      req.headers.cookie ? 2 : 1,
    ))
      await bindUpgrade(req, reply, n)
    return { ok: true }
  })
  const cookie = String(
    (await app.inject({ method: 'POST', url: '/qa' })).headers['set-cookie'],
  ).split(';')[0]
  assert.match(cookie, /^hy_upgrade=[a-f0-9]{64}$/)
  await app.inject({ method: 'POST', url: '/qa', headers: { cookie } })
  const post = (
    url: string,
    payload: object,
    headers: Record<string, string> = { cookie },
  ) => app.inject({ method: 'POST', url, payload, headers })
  const request = { submissionNo: no },
    root = '/api/report-orders',
    admin = '/api/expert/report-orders',
    pro = '/api/professional-report-submissions'
  assert.equal((await post(root, request, {})).statusCode, 404)
  const [a, b] = await Promise.all([post(root, request), post(root, request)])
  assert.equal(a.statusCode, 200, a.body)
  const { id } = a.json()
  assert.equal(b.json().id, id)
  assert.equal(a.json().amount, null)
  assert.equal((await app.inject(root + '/' + id)).statusCode, 404)
  assert.equal(
    (await post(root + '/' + id + '/paid-notice', {})).statusCode,
    200,
  )
  const h = { cookie, 'x-report-order': id }
  assert.equal((await post(pro, {}, h)).statusCode, 403)
  assert.equal((await app.inject(admin)).statusCode, 401)
  const tok = randomBytes(32).toString('hex')
  await pool.query(
    "WITH a AS (INSERT INTO expert_accounts(username,display_name,password_hash,role) VALUES('qa_ops','QA','disabled','admin') RETURNING id) INSERT INTO expert_sessions SELECT $1,id,'test-csrf',now()+interval '1 hour',now() FROM a",
    [tokenHash(tok)],
  )
  const ah = {
    cookie: cookieName + '=' + tok,
    origin: 'http://127.0.0.1:5190',
    'x-expert-csrf': 'test-csrf',
  }
  const confirm = {
    action: 'confirm',
    receipt: 'TEST-ONLY',
    amount: '12.00',
    currency: 'USD',
  }
  assert.equal(
    (await post(admin + '/' + id, confirm, { cookie: ah.cookie })).statusCode,
    403,
  )
  const results = await Promise.all([
    post(admin + '/' + id, confirm, ah),
    post(admin + '/' + id, confirm, ah),
  ])
  assert.deepEqual(results.map((r) => r.statusCode).sort(), [200, 409])
  assert.equal(
    (await post(pro, { parsedFiles: [{ text: 'forged' }] }, h)).statusCode,
    400,
  )
  assert.equal((await post(pro, {}, { ...h, cookie: '' })).statusCode, 403)
  const attempts = await Promise.allSettled([
    claimOrder({ headers: h } as any),
    claimOrder({ headers: h } as any),
  ])
  assert.equal(attempts.filter((a) => a.status === 'fulfilled').length, 1)
  const old = attempts.find((a) => a.status === 'fulfilled')!.value
  await releaseOrder(old)
  const claim = await claimOrder({ headers: h } as any)
  const pn = 'pro-test-order'
  await pool.query(
    "INSERT INTO professional_report_submissions(submission_no,locale,full_name,gender,visit_purpose) VALUES($1,'zh','Synthetic','other','Other')",
    [pn],
  )
  await beginGeneration(claim, pn)
  await assert.rejects(finishGeneration(old, pn, {}))
  const matches = await partnerMatches('乳腺癌', '')
  const experts = await unlockedExperts(matches, 'zh')
  assert.ok(experts.length)
  const safe = await publicReport(
    {
      previewPeople: matches.map((m) => ({
        person: m.personId,
        hospitalIndex: 0,
      })),
      expertMatches: experts,
      aning: { team: { hospitals: [] } },
    },
    'zh',
  )
  assert.ok(safe.expertPreviews[0].locked)
  assert.ok(!JSON.stringify(safe).includes(experts[0].name))
  const path = pro + '/' + pn
  assert.equal((await app.inject({ url: path, headers: h })).statusCode, 404)
  await finishGeneration(claim, pn, { expertMatches: experts })
  assert.equal((await app.inject(path)).statusCode, 404)
  assert.equal(
    (await app.inject({ url: path, headers: h })).json().report.expertMatches[0]
      .name,
    experts[0].name,
  )
  assert.equal((await post(pro, {}, h)).statusCode, 403)
  process.env.PRO_REPORT_PRICE = '10'
  process.env.PRO_REPORT_CURRENCY = 'USD'
  const another = (await post(root, { submissionNo: second })).json()
  assert.equal(another.amount, '10.00')
  assert.equal(
    (await post(admin + '/' + another.id, confirm, ah)).json().error,
    'AMOUNT_MISMATCH',
  )
  assert.equal(
    (
      await post(admin + '/' + another.id, { ...confirm, amount: '10' }, ah)
    ).json().error,
    'RECEIPT_USED',
  )
  assert.equal(
    (await post(admin + '/' + another.id, { action: 'cancel' }, ah)).statusCode,
    200,
  )
  console.log(
    'Offline upgrade, access, duplicate confirmation, retry, receipt, projection and delivery PASS',
  )
} finally {
  await app.close()
  await pool.end()
}

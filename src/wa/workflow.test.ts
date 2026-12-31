import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID, randomBytes } from 'node:crypto'
import pg from 'pg'
import { campaignSettings } from './preset.js'
import { implant } from './routing.js'

test('isolated WhatsApp workflow', async (t) => {
  const url = process.env.WA_TEST_DATABASE_URL
  if (!url || !['localhost', '127.0.0.1'].includes(new URL(url).hostname))
    throw Error('Set WA_TEST_DATABASE_URL to a local test DB')
  const ns = 'qa_' + randomBytes(10).toString('hex')
  const root = new pg.Client({ connectionString: url })
  await root.connect()
  await root.query('create schema ' + ns)
  const testUrl = new URL(url)
  testUrl.searchParams.set('options', '-c search_path=' + ns)
  process.env.WA_DATABASE_URL = testUrl.href
  delete process.env.WA_SMTP_URL
  const { setup, pool, deliver } = await import('./storage.js')
  const { appFor, account } = await import('./app.js')
  const origin = 'http://127.0.0.1:3096',
    app = await appFor(origin)
  t.after(async () => {
    await app.close()
    await pool.end()
    await root.query('drop schema ' + ns + ' cascade')
    await root.end()
  })
  await setup()
  const password = randomUUID()
  await account('qa', password)
  const prefix = '/admin/whatsapp/'
  const auth = { origin, 'x-wa-admin': '1', cookie: '' }
  const get = (path: string) => app.inject({ url: prefix + 'api/' + path, headers: auth })
  const post = (path: string, payload: object) =>
    app.inject({ method: 'POST', url: prefix + path, headers: auth, payload })
  assert.equal((await get('stats')).statusCode, 401)
  assert.equal((await get('export')).statusCode, 401)
  assert.equal(
    (await app.inject({ method: 'POST', url: prefix + 'login', payload: { login: 'qa', password } }))
      .statusCode,
    403,
  )
  const l = await post('login', { login: 'qa', password })
  assert.equal(l.statusCode, 200)
  auth.cookie = 'wa_session=' + l.cookies[0].value
  const state = async () => (await get('state')).json()
  process.env.WA_MAIL_KEY = randomBytes(32).toString('hex')
  const { seal, unseal } = await import('./smtp.js')
  const sender = {
    host: 'smtp.example.invalid',
    port: 465 as const,
    from: 'ops@example.org',
    user: 'admin',
    password: randomUUID(),
  }
  const block = seal(sender)
  assert.equal(unseal(block.config, block.secret), sender.password)
  assert.throws(() => unseal({ ...block.config, host: 'other.example.org' }, block.secret))
  assert.equal((await post('api/sender', sender)).statusCode, 404)
  await pool.query('insert into wa_sender values(1,$1,$2)', [block.config, block.secret])
  const shown = await state()
  assert.equal(shown.smtp, true)
  assert.equal(shown.sender, undefined)
  assert(!JSON.stringify(shown).includes(sender.from))
  assert(!JSON.stringify(shown).includes(sender.password))
  await pool.query('delete from wa_sender')
  const cfg = (await state()).settings
  assert.deepEqual(cfg.numbers, [])
  const save = async (fault?: string) => {
    const response = await post('api/save', { settings: cfg, revision: (await state()).revision, fault })
    assert.equal(response.statusCode, 200, response.body)
    Object.assign(cfg, (await state()).settings)
  }
  const go = (cookie = '', path = '', ua = 'Mozilla/5.0') =>
    app.inject({ url: '/go/wa' + path, headers: { cookie, 'user-agent': ua, 'sec-fetch-user': '?1' } })
  assert.equal((await go('', '', 'facebookexternalhit')).statusCode, 204)
  assert.equal((await app.inject({ method: 'HEAD', url: '/go/wa' })).statusCode, 204)
  assert.equal((await app.inject({ url: '/go/wa', headers: { 'sec-purpose': 'prefetch' } })).statusCode, 204)
  const [a, b, c, d] = ['A', 'B', 'C', 'D'].map((name, i) => ({
    message: '',
    note: '',
    name,
    id: randomUUID(),
    phone: '1202555010' + i,
    weight: i ? 1 : 2,
    status: i === 3 ? 'backup' : 'active',
  }))
  cfg.numbers = [a, b, c, d]
  cfg.emails = ['a@example.com', 'b@example.com']
  cfg.auto = true
  await save()
  const link = '/go/wa?src=landing&entry=hero&utm_source=meta&age=secret&text=secret'
  const preview = await app.inject({ url: link, headers: { 'user-agent': 'Mozilla/5.0', cookie: 'hy_wa=' + 'a'.repeat(64) } })
  assert.equal(preview.statusCode, 200)
  assert.match(preview.body, /http-equiv="refresh"/)
  assert.doesNotMatch(preview.body, /secret|wa\.me/)
  assert.equal(preview.cookies.length, 0)
  assert.equal(preview.headers.location, undefined)
  for (const ua of ['curl/8.1', 'Wget/1.0', 'facebookexternalhit']) {
    assert.equal((await go('', '?wa_continue=1', ua)).statusCode, 204)
  }
  assert.equal((await get('stats')).json().summary.clicks, 0)
  assert.equal((await pool.query('select count(*) from wa_binding')).rows[0].count, '0')
  const next = preview.body.match(/href="([^"]+)"/)![1].replaceAll('&amp;', '&')
  const first = await app.inject({ url: next, headers: { 'user-agent': 'Mozilla/5.0' } })
  assert.equal(first.statusCode, 302)
  assert.match(String(first.headers['cache-control']), /no-store/)
  const dest = new URL(first.headers.location!)
  assert.equal(dest.pathname, '/' + a.phone)
  assert.equal(first.headers['referrer-policy'], 'no-referrer')
  assert.equal(dest.origin, 'https://wa.me')
  assert.deepEqual([...dest.searchParams], [['text', '[UK-IMP] ' + implant]])
  assert(!dest.href.includes('secret'))
  const id = 'hy_wa=' + first.cookies[0].value
  const seeded = await app.inject({ url: link, headers: { cookie: 'hy_wa_seed=' + first.cookies[0].value } })
  assert.equal(seeded.statusCode, 302)
  assert.equal(seeded.headers.location, first.headers.location)
  const path = async (cookie = '') => new URL((await go(cookie)).headers.location!).pathname.slice(1)
  assert.deepEqual(await Promise.all(Array.from({ length: 15 }, () => path(id))), Array(15).fill(a.phone))
  assert.deepEqual([await path(), await path(), await path()], [b.phone, c.phone, a.phone])
  await pool.query("update wa_binding set last_click=now()-interval '4 seconds'")
  assert.equal(await path(id), a.phone)
  assert.equal((await get('stats')).json().summary.reused, 1)
  cfg.mode = 'weighted'
  await save()
  const batch = await Promise.all(Array.from({ length: 40 }, () => path()))
  assert.deepEqual(
    [a, b, c].map((n) => batch.filter((x) => x === n.phone).length),
    [20, 10, 10],
  )
  cfg.mode = 'fixed'
  cfg.fixed = b.id
  await save()
  assert.equal(await path(id), b.phone)
  await pool.query(
    "update wa_binding set last_click=now()-interval '4 seconds',expires=now()-interval '1 second'",
  )
  assert.equal(await path(id), b.phone)
  cfg.numbers[1].status = 'paused'
  await save(b.id)
  assert.equal(await path(id), d.phone)
  cfg.numbers[3].status = 'restricted'
  cfg.numbers[0].status = 'backup'
  await save(d.id)
  const stop = await go(id)
  assert.equal(stop.statusCode, 503)
  assert(!stop.headers.location)
  assert.equal((await state()).alerts.length, 1)
  const mails: string[] = []
  await deliver(async (to, text) => {
    assert.match(text, /暂停相关广告/)
    mails.push(to)
  })
  assert.deepEqual(mails.sort(), cfg.emails)
  assert.equal((await state()).alerts[0].sent, 2)
  const stats = (await get('stats?src=landing&utm_source=meta')).json()
  assert.equal(stats.summary.clicks, 1)
  assert.equal(stats.summary.inquiries, '未接入')
  assert.equal(stats.details[0].entry, 'hero')
  assert.match(stats.details[0].tracking, /^HY1 .*channel=meta.*utm_source=meta$/)
  assert.equal(stats.groups[0].description.summary, stats.details[0].description.summary)
  const csv = (await get('export?src=landing&utm_source=meta')).body
  assert(csv.includes('未接入') && !csv.includes('secret'))
  assert.equal((await get('stats?period=yesterday')).json().summary.clicks, 0)
  assert.equal((await get('stats?period=30')).json().summary.failed, 1)
  // The old visitor was reassigned immediately on the switch to fixed mode.
  assert.equal((await get('stats?period=7')).json().summary.clicks, 48)
  assert.equal((await post('api/save', { settings: cfg, revision: 1 })).statusCode, 409)
  assert((await get('audit')).json().length >= 5)
  // Recovery, activation order, and reassignment to a different phone under one account.
  cfg.mode = 'round'
  cfg.fixed = null
  cfg.numbers = []
  await save()
  assert.equal((await go()).statusCode, 503)
  cfg.numbers = [{ ...a, status: 'paused' }, b, c]
  await save()
  assert.equal(await path(), b.phone)
  cfg.numbers.find((n: any) => n.id === a.id).status = 'active'
  await save()
  assert.deepEqual([await path(), await path(), await path()], [c.phone, a.phone, b.phone])
  const before = (await state()).lines.find((n: any) => n.phone === b.phone).total
  const newPhone = '12025550199'
  cfg.numbers.find((n: any) => n.id === b.id).phone = newPhone
  await save()
  assert.equal(
    (await state()).lines.find((n: any) => n.phone === newPhone),
    undefined,
  )
  assert.equal((await state()).lines.find((n: any) => n.phone === b.phone).total, before)
  cfg.mode = 'fixed'
  cfg.fixed = b.id
  await save()
  assert.equal(await path(), newPhone)
  cfg.numbers.find((n: any) => n.id === b.id).name = 'Renamed'
  await save()
  assert.equal(await path(), newPhone)
  const renamed = (await get('stats?phone=' + newPhone)).json()
  assert.equal(renamed.totals.length, 1)
  assert.equal(renamed.totals[0].clicks, 2)
  assert.equal(renamed.totals[0].name, 'Renamed')
  const campaign = '1218-my-dental-landing'
  const tags = '?src=landing&page=patient-dental-implant-landing&entry=implant-landing-booking' +
    '&landing=/dental-implant&contact_path=/dental-implant&channel=paid&utm_source=facebook&utm_medium=cpc&utm_campaign=' + campaign
  const expected = '【独立站】Facebook 付费广告\n种植牙落地页（英文） → 右上角咨询按钮\n广告活动 · ' + campaign
  const urlForAd = new URL((await go('', tags + '&lang=en')).headers.location!)
  assert.deepEqual([...urlForAd.searchParams], [['text', '[UK-IMP] ' + implant]])
  assert.equal(urlForAd.hash, '')
  const adFilter = '?utm_campaign=' + campaign
  const click = (await get('stats' + adFilter)).json()
  assert.equal(click.details[0].description.summary, expected)
  assert.equal(click.groups[0].description.summary, expected)
  assert.equal(click.details[0].tracking,
    'HY1 | lang=en | topic=dental | code=[UK-IMP] | page=patient-dental-implant-landing | entry=implant-landing-booking | channel=paid | landing=/dental-implant | contact_path=/dental-implant | utm_source=facebook | utm_medium=cpc | utm_campaign=' + campaign)
  const adCsv = (await get('export' + adFilter)).body
  assert(adCsv.includes(expected.replaceAll('\n', ' · ')) && adCsv.includes(click.details[0].tracking))
  // Older rows do not identify a language. Do not invent it or split their group.
  await pool.query('update wa_event set source_context=null where utm_campaign=$1', [campaign])
  await go('', tags + '&lang=zh')
  const mixed = (await get('stats' + adFilter)).json()
  assert.equal(mixed.groups.length, 1)
  assert.equal(mixed.groups[0].clicks, 2)
  assert.equal(mixed.groups[0].description.summary, expected.replace('（英文）', ''))
  assert.equal(mixed.details[1].tracking, '')
  assert.match(mixed.details[0].description.place, /中文/)
  for (const [lang, greeting] of Object.entries({
    en: 'Hello, I would like more information about your services.',
    zh: '您好，我想了解更多服务信息。',
    ms: 'Hai, saya ingin mengetahui lebih lanjut tentang perkhidmatan anda.',
    id: 'Halo, saya ingin mengetahui lebih lanjut tentang layanan Anda.',
    pt: 'Olá, gostaria de saber mais sobre os seus serviços.',
  })) {
    const params = '&lang=' + lang + '&utm_source=google&utm_medium=organic&utm_campaign=private-tag'
    const site = await go('', '?src=site&page=patient-home&entry=m08-direct' + params)
    const direct = await go('', '?src=direct' + params)
    for (const response of [site, direct]) {
      assert.equal(response.statusCode, 302)
      assert.deepEqual([...new URL(response.headers.location!).searchParams], [['text', '[' + ({ en: 'UK', id: 'ID', ms: 'MY', zh: 'CN', pt: 'PT' } as Record<string, string>)[lang] + '-GEN] ' + greeting]])
    }
  }
  const operators = (await get('stats?utm_campaign=private-tag')).json()
  assert.equal(operators.details.length, 10)
  assert(operators.details.every((r: any) => r.description.summary.includes('Google 自然搜索')))
  cfg.numbers.find((n: any) => n.id === b.id).message = 'My custom greeting'
  await save()
  const custom = await go('', '?src=site&page=patient-home&entry=floating&lang=en')
  assert.deepEqual([...new URL(custom.headers.location!).searchParams], [['text', '[UK-GEN] My custom greeting']])
  const repeated = await go('hy_wa=' + custom.cookies[0].value, tags)
  assert.deepEqual([...new URL(repeated.headers.location!).searchParams], [['text', '[UK-IMP] My custom greeting']])
  assert.equal((await get('stats?entry=floating')).json().details[0].description.place, '首页（英文） → 悬浮咨询按钮')
  await pool.query(
    "update wa_event set at=(date_trunc('day',now() at time zone 'Asia/Shanghai') at time zone 'Asia/Shanghai') - interval '12 hours' where id=(select min(id) from wa_event)",
  )
  for (const period of ['today', 'yesterday', '7', '30']) {
    const r = (await get('stats?period=' + period)).json()
    const exported = (await get('export?period=' + period)).body.split('\r\n')
    const cells = exported[1]
      .split(',')
      .slice(8, 14)
      .map((x) => x.slice(1, -1))
    assert.deepEqual(
      cells,
      ['clicks', 'fresh', 'reused', 'visitors', 'failed', 'inquiries'].map((key) => String(r.summary[key])),
    )
    assert.equal(exported.length - 2 - r.totals.length - r.groups.length, r.summary.clicks + r.summary.failed)
  }
  // Configure an isolated synthetic roster. No external messages are sent.
  const plan = campaignSettings({ ...cfg, numbers: [] })
  assert.ok(plan.numbers.every(n => n.status === 'paused' && !('confirmed' in n)))
  const [lumi, stellar, iris1, iris2] = plan.numbers
  plan.numbers.forEach(n => { n.status = 'active' })
  stellar.weight = 3
  iris2.weight = 3
  lumi.routes = ['/zh/dental/', '/en/dental', '/dental-implant']
  Object.assign(cfg, plan)
  await save()
  assert.deepEqual(cfg.numbers[0].routes, ['/dental', '/dental-implant'])
  assert.equal((await post('api/save', { revision: (await state()).revision, settings: {
    ...cfg, numbers: [{ ...lumi, routes: ['/report?token=private'] }],
  } })).statusCode, 400)
  const snapshot = async () => (await pool.query(
    'select credits,turn,(select count(*) from wa_event) as clicks,(select count(*) from wa_binding) as bindings from wa_rules',
  )).rows[0]
  const beforePreview = await snapshot()
  const result = (await post('api/preview', { path: '/zh/dental/implants', lang: 'zh', country: 'us' })).json()
  assert.equal(result.match, '/dental')
  assert.deepEqual(result.lines.map((n: any) => n.weight), [1,3])
  assert.ok(result.lines.every((n: any) => n.text.startsWith('[US-IMP] ')))
  assert.deepEqual(await snapshot(), beforePreview)
  const visit = async (p: string, visitor = '', extra = '') => {
    const response = await go(visitor, '?src=site&contact_path=' + encodeURIComponent(p) + '&lang=id' + extra)
    assert.equal(response.statusCode, 302)
    const url = new URL(response.headers.location!)
    return { cookie: 'hy_wa=' + response.cookies[0].value, phone: url.pathname.slice(1), text: url.searchParams.get('text')! }
  }
  const groupA = [], groupB = []
  for (let i = 0; i < 4; i++) {
    groupA.push((await visit(i % 2 ? '/dental-implant' : '/en/dental/doctors/wan-qiancheng')).phone)
    groupB.push((await visit(i % 2 ? '/why-china' : '/')).phone)
  }
  assert.deepEqual(groupA.sort(), [lumi.phone, stellar.phone, stellar.phone, stellar.phone].sort())
  assert.deepEqual(groupB.sort(), [iris1.phone, iris2.phone, iris2.phone, iris2.phone].sort())
  const home = await visit('/')
  const dental = await visit('/dental/implants', home.cookie, '&country=uk')
  assert.match(dental.text, /^\[UK-IMP\] /)
  assert.notEqual(home.phone, dental.phone)
  assert.equal((await visit('/dental-implant', home.cookie)).phone, dental.phone)
  const why = await visit('/zh/why-china', home.cookie)
  assert.match(why.text, /^\[ID-ONC\] /)
  assert.equal(why.phone, home.phone)
  assert.equal((await visit('/dentalist', home.cookie)).phone, home.phone)
  cfg.numbers[1].routes.push('/dental/implants')
  await save()
  assert.equal((await visit('/dental/implants')).phone, stellar.phone)
  cfg.numbers[1].status = 'paused'
  await save()
  assert.equal((await visit('/dental/implants')).phone, lumi.phone)
  cfg.numbers.find((n: any) => n.id === lumi.id).status = 'paused'
  await save()
  assert.equal((await visit('/dental/implants', home.cookie)).phone, home.phone)
  // No confirmation field or legacy false setting may override saved availability.
  cfg.numbers = [{ ...a, status: 'active', routes: [] },
    { ...b, status: 'active', routes: ['/report'], confirmed: false }]
  await save()
  assert.ok(cfg.numbers.every((n: any) => !('confirmed' in n)))
  const ordinary = await visit('/')
  assert.equal(ordinary.phone, a.phone)
  for (const [lang, greeting] of Object.entries({
    zh: '[CN-GEN] 您好，我看过来华就医评估报告',
    en: '[UK-GEN] Hi, I’ve read my assessment report',
    id: '[ID-GEN] Halo, saya sudah membaca laporan',
    ms: '[MY-GEN] Hai, saya sudah membaca laporan',
    pt: '[PT-GEN] Olá, já li meu relatório',
  })) {
    for (const entry of ['report-result-top', 'report-result-body', 'footer-report']) {
      const clicked = await go(ordinary.cookie, '?src=site&page=patient-report&entry=' + entry +
        '&lang=' + lang + '&intent=report&landing=/dental-implant&name=private&reportId=private')
      assert.equal(clicked.statusCode, 302)
      const target = new URL(clicked.headers.location!)
      assert.equal(target.origin, 'https://wa.me')
      assert.equal(target.pathname, '/' + b.phone)
      assert.ok(target.searchParams.get('text')!.startsWith(greeting))
      assert.ok(!target.href.includes('private'))
    }
  }
  cfg.numbers.find((n: any) => n.id === b.id).message = 'Custom message'
  await save()
  assert.equal((await visit('/report', ordinary.cookie)).text, '[ID-GEN] Custom message')
  cfg.numbers.find((n: any) => n.id === b.id).status = 'paused'
  await save()
  assert.equal((await visit('/report', ordinary.cookie)).phone, a.phone)
  await post('api/logout', {})
  assert.equal((await get('stats')).statusCode, 401)
  assert.equal((await get('export')).statusCode, 401)
  assert.equal((await post('api/save', { settings: cfg, revision: 1 })).statusCode, 401)
  assert.equal((await get('state')).statusCode, 401)
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SourceStore, refreshInterval, schedule } from './pricing/refresh.js'
import { complete, plausible, selectSources, valid } from './pricing/retrieve.js'
import {
  sources,
  readTariffs,
  type SourceId,
  type Evidence,
  type Tariff,
} from './pricing/catalog.js'
import { applies, annualExpiry } from './pricing/projects.js'
import { auditComponents, attachEvidence, charge, guardTotals } from './pricing/check.js'
import { sectionConflict } from './serviceScope.js'
import { checklist } from './aningSchema.js'
import { total } from './aningBudget.js'

const row = (id: SourceId, items: Tariff[]) => ({
  id,
  url: sources[id].url,
  checkedAt: new Date().toISOString(),
  date: sources[id].date,
  scope: sources[id].scope,
  issuer: sources[id].name,
  digest: 'abc',
  items,
})
const evidence = (...records: Evidence['records']): Evidence => ({
  records,
  status: 'matched',
  flags: [],
  missing: [],
})
const line = (item: string) => ({ item, cny: [8000, 12400] as [number, number], note: '参考' })
const regions = ['north_america', 'europe', 'southeast_asia']
test('topic and destination filters keep departments, techniques and payer groups separate', () => {
  for (const disease of [
    '鼻咽癌',
    '头颈部肿瘤',
    '前列腺癌',
    '乳腺癌',
    '肺癌',
    '胰腺癌',
    'pancreatic cancer',
  ]) {
    assert.deepEqual(selectSources(disease, false, regions), ['bj', 'cd', 'yy', 'ah', 'fj'])
  }
  assert.deepEqual(selectSources('other total hip replacement', false), ['zjuHip', 'nk'])
  assert.deepEqual(selectSources('机器人辅助全膝关节置换', false, regions), [
    'zjuKnee',
    'nk',
    'summit',
    'ramsay',
    'hje',
    'sgKnee',
  ])
  assert.deepEqual(selectSources('腰椎椎间孔镜', false, regions), [
    'nk',
    'summit',
    'oss',
    'victoria',
    'sgFusion',
  ])
  assert.deepEqual(selectSources('CAR-T therapy', false, regions), ['whAxi', 'shRelma', 'smc'])
  assert.deepEqual(selectSources('其他 胃病', true, regions), [])
  assert.equal(applies('interbody', '颈椎融合'), false)
  assert.equal(applies('decompression', '腰椎微创减压'), true)
  assert.equal(applies('fixedArch', '下颌四枚植体固定修复'), true)
  assert.equal(applies('fixedArch', '单颗种植牙'), false)
  assert.equal(applies('singleImplant', '单颌四植体固定修复'), false)
  assert.equal(applies('axi', '瑞基奥仑赛'), false)
})

test('package source requires both components, exclusions and published expiry', () => {
  const text =
    'Total Knee Replacement Standard: 36,000 CNY (Excludes implant) Robot‑Assisted: 61,000 CNY (Includes robotic activation fee, excludes implant) Four nights of hospital stay in a standard room. The package price excludes the implant but includes standard consumables. Prices are valid until December 31st, 2026.'
  const parse = (s: string) => row('zjuKnee', readTariffs('zjuKnee', s))
  assert.ok(complete('zjuKnee', parse(text)))
  assert.equal(parse(text.replace('excludes implant', 'includes implant')).items.length, 0)
  assert.equal(parse(text + text).items.length, 0)
  assert.equal(complete('zjuKnee', row('zjuKnee', Array(2).fill(parse(text).items[0]))), false)
  assert.equal(plausible(parse(text.replace('36,000', '37,000'))), true)
  assert.equal(plausible(parse(text.replace('36,000', '14,000'))), false)
  assert.equal(annualExpiry(text.replace('2026', '2027')), '2027-12-31')
  assert.equal(valid('zjuKnee', '2026-12-31', annualExpiry(text)), true)
  assert.equal(valid('zjuKnee', '2027-01-01', annualExpiry(text)), false)
})
test('retired codes and paediatric add-ons cannot supply base operations', () => {
  const head =
    '价格政策自2026年4月1日起执行 附件8规范整合后的骨骼肌肉系统类医疗服务价格项目表使用说明 椎间盘镜、关节镜等常规内镜下手术已包含在价格构成中 计价单位在昌省直医院价格（元）计价说明'
  const op =
    '手术费013315000160000腰椎椎管减压费（常规）物质资源消耗。次3500 1.跨胸腰节段只收取一次费用。2.不与“腰椎椎管减压融合内固定费”同时收取。'
  const end = '附件9废止现行的骨骼肌肉系统类医疗服务价格项目表' + op.replace('3500', '8888')
  assert.equal(readTariffs('nk', head + op + end)[0].amount, 3500)
  for (const active of [
    '',
    op + op,
    op.replace('160000', '160001'),
    op.replace('次3500', '天3500'),
  ])
    assert.deepEqual(readTariffs('nk', head + active + end), [])
})

test('domestic carbon indication cap stays in CNY, drug listings and components cannot become totals', () => {
  const fj =
    '福建省外照射治疗（重离子放疗）医疗服务价格项目及在榕省属公立医院价格表 省属三甲公立医院价格（元） 013401030060000外照射治疗（重离子放疗）基本物耗.次第二次起按16500元/次，每疗程最高不超过198000元；6个月内同一适应症再次治疗费用纳入同一疗程收费管理。49500'
  const ion = readTariffs('fj', fj)[0]
  assert.equal(charge(ion, 2), 66000)
  assert.equal(charge(ion, 30), 198000)
  assert.deepEqual(readTariffs('fj', fj.replace('6个月', '3个月')), [])
  const b = {
    standard: '质子放疗',
    alternative: '重离子放疗',
    medical: [],
    reminders: [],
    alternativeCny: [198000, 198000],
  } as unknown as Parameters<typeof guardTotals>[0]
  const w = { routes: [], interpretation: [] } as unknown as Parameters<typeof guardTotals>[1]
  const e = evidence(row('fj', [ion]))
  guardTotals(b, w, e, 'zh')
  assert.equal(b.alternativeCny, null)
  const report = { budget: b, world: w } as Parameters<typeof attachEvidence>[0]
  attachEvidence(report, e, 'en')
  assert.ok(b.reminders.some((s) => s.includes('Carbon ion CNY 49,500')))
  assert.ok(!b.reminders.some((s) => /[\u4e00-\u9fff]/.test(s)))
  const qd = evidence(
    row('qd', [
      {
        method: 'axi',
        source: 'qd',
        code: '68mL',
        currency: 'CNY',
        unit: 'piece',
        amount: 1200000,
      },
    ]),
  )
  const budget = { standard: 'CAR-T治疗', medical: [line('采集与制备')] }
  auditComponents(budget, qd, 'zh')
  assert.equal(total(budget.medical), null)
  assert.ok(qd.flags.includes('drug_cost_unconfirmed'))
})
test('separate competing procedures, allow combined operations and independent materials', () => {
  const conflict = (...items: string[]) =>
    sectionConflict('budget', { medical: items.map(line), standardNote: '含手术' }, '')
  assert.ok(conflict('椎间孔镜微创减压', '腰椎融合术'))
  assert.ok(conflict('机器人全膝关节置换', '常规全膝关节置换'))
  assert.equal(conflict('减压融合内固定', '住院', '融合器耗材'), '')
  assert.equal(
    checklist.parse([{ title: '报告', description: '最近一次' }, '核对']),
    '报告 — 最近一次 · 核对',
  )
})
test('five-hour clock runs at boot, skips overlap and stops cleanly', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] })
  let calls = 0
  let resolve!: () => void
  const stop = schedule(
    () =>
      new Promise<void>((done) => {
        calls++
        resolve = done
      }),
  )
  assert.equal(calls, 1)
  assert.equal(refreshInterval, 18000000)
  t.mock.timers.tick(refreshInterval)
  assert.equal(calls, 1)
  resolve()
  await Promise.resolve()
  t.mock.timers.tick(refreshInterval - 1)
  assert.equal(calls, 1)
  t.mock.timers.tick(1)
  assert.equal(calls, 2)
  stop()
  resolve()
  await Promise.resolve()
  t.mock.timers.tick(refreshInterval)
  assert.equal(calls, 2)
})
test('a dated fee needs two matching reads and cannot be rolled back by an older publication',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'huanyu-dated-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  type Price={checkedAt:string;digest:string;month:string}
  const create=()=>new SourceStore<Price>(()=>dir,Date.now,x=>x.month)
  let current=create()
  const refresh=(...list:string[])=>current.get('fee',async()=>{
    const value=list.shift()
    return value ? {checkedAt:new Date().toISOString(),digest:value,month:value.slice(0,7)} : null
  },true,r=>r.digest)
  const first='2026-08-a',next='2026-09-b',revision='2026-09-c'
  assert.equal(await refresh(first),null)
  assert.equal((await refresh(first,first))?.digest,first)
  assert.equal(await refresh(next,first),null)
  assert.equal(current.current('fee'),null)
  assert.equal((await refresh(next,next))?.digest,next)
  assert.equal(await refresh(revision,next),null)
  assert.equal((await refresh(revision,revision))?.digest,revision)
  current=create()
  assert.equal(await refresh(first,first),null)
  assert.equal(current.current('fee'),null)
  assert.equal(JSON.parse(await readFile(join(dir,'fee.json'),'utf8')).reason,'older_publication')
  assert.equal(await refresh(revision),null)
  assert.equal((await refresh(revision,revision))?.digest,revision)
})
test('single flight, expiry, failed verification, recovery, change confirmation and audit retention', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'huanyu-pricing-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  let clock = 0,
    calls = 0
  type Sample = { checkedAt: string; digest: string }
  const store = new SourceStore<Sample>(
    () => dir,
    () => clock,
  )
  const get = (force: boolean, ...values: string[]) =>
    store.get(
      'source',
      async () => {
        calls++
        const digest = values.shift()
        return digest ? { checkedAt: new Date(clock).toISOString(), digest } : null
      },
      force,
      (r) => r.digest,
    )
  const state = async () => JSON.parse(await readFile(join(dir, 'source.json'), 'utf8'))
  await Promise.all([get(false, '100'), get(true, '100')])
  await get(false)
  assert.equal(calls, 1)
  assert.equal(await get(true, '110', '115'), null)
  assert.equal((await state()).lastGood.digest, '100')
  assert.equal((await state()).reason, 'inconsistent_change')
  assert.equal(await get(false, '100'), null)
  clock += 60001
  assert.equal((await get(false, '100'))?.digest, '100')
  assert.equal((await state()).status, 'recovered')
  await get(true, '110', '110')
  assert.equal((await state()).previous.digest, '100')
  assert.equal((await state()).lastGood.digest, '110')
  clock += 21600001
  assert.equal(await get(false), null)
  assert.equal((await state()).status, 'failed')
})

test('assessment mentioned inside a treatment package is distinct from evaluation only', () => {
  const conflict = (standardNote: string) =>
    sectionConflict('budget', { standardNote, medical: [line('手术费')] }, '')
  assert.equal(conflict('仅含下颌，检查与手术均在内'), '')
  assert.equal(conflict('仅含下颌评估、植入与固定修复'), '')
  assert.ok(conflict('仅含下颌评估与检查，不含手术'))
})

test('delayed refresh cannot stall a report, successful background result remains usable', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'huanyu-source-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const store = new SourceStore<{ digest: string; checkedAt: string }>(() => dir)
  const sample = { checkedAt: new Date().toISOString(), digest: 'sample' }
  let finish!: (value: typeof sample) => void
  const hold = new Promise<typeof sample>((resolve) => {
    finish = resolve
  })
  const refresh = store.get('temporary', () => hold, true)
  const report = store.get('temporary', async () => null)
  t.mock.timers.tick(9001)
  assert.equal(await report, null)
  assert.equal(store.current('temporary'),null)
  finish(sample)
  assert.deepEqual(await refresh, sample)
  assert.deepEqual(store.current('temporary'),sample)
  assert.deepEqual(await store.get('temporary', async () => null), sample)
})

import { movedSource } from './pricing/publicDocument.js'
import { matchesReference } from './pricing/references.js'
import { sourceIds, retiredPrices } from './pricing/catalog.js'

test('only permanent same origin HTTPS migrations are followed, with a hop limit', () => {
  const from = 'https://hospital.example/prices/2025'
  assert.equal(movedSource(from, 301, '2026'), 'https://hospital.example/prices/2026')
  assert.equal(movedSource(from, 308, '/current'), 'https://hospital.example/current')
  for (const url of [
    '//other.example/url',
    'https://user@hospital.example/',
    'http://hospital.example/',
    '//hospital.example:8443/',
    '/prices/2025#same',
  ])
    assert.equal(movedSource(from, 301, url), undefined)
  assert.equal(movedSource(from, 302, '2026'), undefined)
  assert.equal(movedSource(from, 301, '2026', 2), undefined)
})
test('new sources must retain scope, dates, units and identity', () => {
  for (const id of retiredPrices) assert.ok(!sourceIds.includes(id))
  const doc = '2025-08-21 医保药品目录 120万元／针的复星凯特阿基仑赛注射液'
  const found = readTariffs('whAxi', doc)
  assert.equal(found[0].amount, 1200000)
  assert.ok(plausible(row('whAxi', found)))
  assert.equal(readTariffs('whAxi', doc.replace('万元', '元')).length, 0)
  assert.equal(readTariffs('whAxi', doc.replace('2025', '2026')).length, 0)
  assert.equal(plausible(row('whAxi', readTariffs('whAxi', doc.replace('120', '130')))), false)
  const budget = { standard: 'CAR-T 治疗', medical: [line('阿基仑赛药品费'), line('回输')] }
  const prices = evidence(row('whAxi', found))
  auditComponents(budget, prices, 'zh')
  assert.ok(prices.flags.some((x) => x.includes('component_difference:whAxi')))
  assert.equal(total(budget.medical), null)
  assert.ok(
    sectionConflict(
      'budget',
      {
        standard: 'CAR-T治疗',
        standardNote: '仅含评估与筛查，不含细胞制备、药品及治疗',
        medical: [line('CAR-T细胞制备与回输')],
      },
      '',
    ),
  )
  assert.ok(matchesReference('shBreastPelvic', '乳腺癌 质子'))
  assert.ok(!matchesReference('shBreastPelvic', '肺癌 质子'))
  assert.ok(!matchesReference('jlFixedSix', '单颌 All-on-4 固定种植修复'))
  assert.ok(!matchesReference('usCourse', '多发性骨髓瘤 CAR-T'))
  assert.ok(
    sectionConflict(
      'budget',
      { standard: '第二诊疗意见评估', standardNote: '含检查与手术', medical: [line('手术费')] },
      '',
    ),
  )
})
test('a full table does not bypass the unconfirmed product hold', () => {
  const budget = {
    standard: 'CAR-T治疗',
    medical: [line('制备与回输'), ...Array.from({ length: 11 }, (_, i) => line('检查' + i))],
  }
  auditComponents(budget, evidence(), 'zh')
  assert.equal(budget.medical.length, 12)
  assert.equal(total(budget.medical), null)
})

import { readReference } from './pricing/references.js'
test('substitute publications cannot inherit the original amounts, identity or geography', async () => {
  let calls = 0
  const doc =
    '发布时间：2023-05-03 牙冠原材料品牌，平均价格为327元，最高不超过656元 系统中选产品平均价格降至900余元，最低中选价格仅为548元'
  const get = async (url: string) => {
    calls++
    if (url.startsWith('https://www.nhsa.gov.cn/')) throw Error('unreachable')
    return { doc, digest: 'datong', checkedAt: '2026-12-21' }
  }
  const result = await readReference('dentalSupply', get)
  assert.equal(calls, 2)
  assert.ok(result?.url.startsWith('https://www.dt.gov.cn/'))
  assert.match(result!.summary, /大同/)
  assert.doesNotMatch(result!.summary, /1855/)
  calls = 0
  const invalid = await readReference('dentalSupply', async () => {
    calls++
    return { doc: 'changed rates', digest: 'new', checkedAt: '2026-12-21' }
  })
  assert.equal(invalid, null)
  assert.equal(calls, 1)
})

import { packageEntry, approvedUrl } from './pricing/directory.js'
import { intervalVerified } from './pricing/refresh.js'
import { evidencedProviders } from './pricing/providers.js'

test('catalogue renewal accepts only a unique matching package and same-origin ID', () => {
  const path = '/list/' + 'a'.repeat(32) + '.html'
  const root = 'https://en.z2hospital.com'
  const entry =
    '<a href="' +
    root +
    '/' +
    path +
    '"><span>Total Knee Replacement</span></a> ￥36,000 ~ 61,000 Package prices are valid until December 31, 2027.'
  assert.deepEqual(packageEntry('zjuKnee', entry), {
    url: root + path,
    amounts: [36000, 61000],
    expiry: '2027-12-31',
  })
  assert.equal(packageEntry('zjuHip', entry), null)
  assert.equal(packageEntry('zjuKnee', entry + entry.replace('aaaa', 'bbba')), null)
  assert.equal(packageEntry('zjuKnee', entry.replace('2027', 'expired')), null)
  for (const invalid of [
    'https://en.z2hospital.com.example',
    '//example.com',
    root + ':8443',
    root + '@example.com',
    root + '/../',
    'http://en.z2hospital.com',
  ]) {
    assert.equal(packageEntry('zjuKnee', entry.replace(root, invalid)), null)
    assert.equal(approvedUrl('zjuKnee', invalid + path), false)
  }
  assert.equal(approvedUrl('zjuKnee', root + path + '?ref=unknown'), false)
  assert.equal(approvedUrl('smc', root + path), false)
})
test('only a full scheduled period qualifies as interval evidence', () => {
  const run = {
    trigger: 'interval',
    processStartedAt: '2026-12-21T01:00:00Z',
    previousStartedAt: '2026-12-21T01:00:00Z',
    startedAt: '2026-12-21T06:00:00Z',
    finishedAt: '2026-12-21T06:00:25Z',
    intervalMs: refreshInterval,
  }
  assert.equal(intervalVerified(run), true)
  for (const extra of [
    { trigger: 'startup' },
    { previousStartedAt: undefined },
    { startedAt: '2026-12-21T01:00:45Z' },
    { processStartedAt: '2026-12-21T02:00:45Z' },
    { intervalMs: 100 },
  ])
    assert.equal(intervalVerified({ ...run, ...extra }), false)
})
test('verified provider profiles derive from checked evidence and preserve partner-only dentistry', () => {
  const ref = (id: string) => ({
    id,
    summary: id,
    summaryEn: id,
    url: 'https://example.org/',
    checkedAt: '2026-12-21',
    digest: 'fixture',
  })
  assert.deepEqual(evidencedProviders({ records: [], references: [ref('xmuDental')] }), [])
  assert.deepEqual(
    evidencedProviders({
      records: [],
      references: ['shParticle', 'shPancreas', 'pkuAbdomen'].map(ref),
    }).map((v) => v.name),
    ['上海市质子重离子医院', '北京大学肿瘤医院'],
  )
  assert.equal(matchesReference('pkuHead', 'proton for breast cancer'), false)
  assert.equal(matchesReference('sgProton', 'carbon ion only'), false)
  assert.equal(matchesReference('ukFusion', 'Lumbar decompression only'), false)
  assert.equal(matchesReference('pkuAbdomen', 'pancreatic carcinoma proton therapy'), true)
})

import { currentBenchmark } from './pricing/references.js'
test('live benchmarks update only within the reviewed payer, period, price and unit', () => {
  const usd = 'Hybridgeis$18,500*perarchwhenyouneedfourimplantsandnoextractionsorbonegrafts'
  assert.equal(currentBenchmark('usArch', usd, '2026-12-21')?.('USD 18,000'), 'USD 18,500')
  for (const bad of [usd + usd, usd.replace('18,500', '58,500'), usd.replace('four', 'six')])
    assert.equal(currentBenchmark('usArch', bad, '2026-12-21'), null)
  const sg =
    'averagefeesfortheperiodfrom1January2026to31December2026NationalDentalCentreofSingapore$523$720$1,012$1,199$5,600$1,237$1,407$5,237'
  assert.equal(
    currentBenchmark('sgImplant', sg, '2027-02-01')?.('2025 · SGD 5,568'),
    '2026 · SGD 5,600',
  )
  for (const bad of [sg.replace('2026', '2025'), sg.replace('$720', '-'), sg + '$800'])
    assert.equal(currentBenchmark('sgImplant', bad, '2027-02-01'), null)
  assert.equal(matchesReference('usArch', '上颌半口种植固定修复 All-on-6'), false)
  assert.equal(matchesReference('ukFusion', '颈椎脊柱融合手术'), false)
})

test('never compare evaluation or treatment planning against irradiation fees', () => {
  const e = evidence(
    row('bj', [
      {
        method: 'proton',
        source: 'bj',
        code: 'fixture',
        currency: 'CNY',
        unit: 'session',
        amount: 10000,
        cap: 200000,
      },
    ]),
  )
  const b = {
    standard: '质子放疗',
    medical: [
      '质子治疗可行性评估',
      '质子放疗计划与验证',
      'Proton therapy consultation',
      '质子照射治疗费',
    ].map(line),
  }
  auditComponents(b, e, 'zh')
  assert.deepEqual(e.flags, ['public_component_compared:3:bj.fixture'])
})

test('study cohorts and non-comparable modalities remain distinct', () => {
  assert.equal(matchesReference('cnTrialNhl', 'CAR-T 急性淋巴细胞白血病'), false)
  assert.equal(matchesReference('cnTrialNhl', 'CAR-T 弥漫大B细胞淋巴瘤'), true)
  assert.equal(matchesReference('cnOropharynx', '鼻咽癌 质子治疗'), false)
  assert.equal(matchesReference('cnOropharynx', '口咽鳞癌 质子治疗'), true)
  assert.equal(matchesReference('usLung', '小细胞肺癌 质子治疗'), false)
  assert.equal(matchesReference('cnMisFusion', '多节段腰椎融合'), false)
  assert.equal(matchesReference('cnMisFusion', '单节段腰椎融合'), true)
  assert.equal(matchesReference('cnTeld', '颈部手术'), false)
  for (const id of ['sgArch', 'usArch']) {
    assert.equal(matchesReference(id, '单颌固定种植修复 All-on-4'), true)
    assert.equal(matchesReference(id, '单颌固定种植修复 All-on-6'), false)
  }
  assert.equal(matchesReference('jlFixedSix', '单颌固定种植修复 All-on-4'), false)
  assert.equal(matchesReference('jlFixedSix', '单颌固定种植修复 All-on-6'), true)
})
test('two public price statements must agree before a live benchmark changes', () => {
  const quote =
    'CasaDentalstartsfromS$21,000+GSTperarchforafour-implantcase.All-on-4startsfrom$21,000+GSTperarchforsuitablefour-implantcases'
  assert.equal(currentBenchmark('sgArch', quote, '2026-12-21')?.('SGD 20,000'), 'SGD 21,000')
  assert.equal(currentBenchmark('sgArch', quote.replace('21,000', '23,000'), '2026-12-21'), null)
  assert.equal(currentBenchmark('sgArch', quote.replace('four', 'six'), '2026-12-21'), null)
  assert.equal(
    currentBenchmark('ukLung', '£51,000to£103,000 £51,000to£104,000', '2026-12-21'),
    null,
  )
  assert.equal(
    currentBenchmark(
      'ukLung',
      '£51,000to£103,000 £51,000to£103,000',
      '2026-12-21',
    )?.('GBP 50,000–100,000'),
    'GBP 51,000–103,000',
  )
})

test('international drug notice preserves product, infusion cutoff and scope', async () => {
  const id = 'shRelmaIntl'
  assert.equal(matchesReference(id, '复发淋巴瘤 CAR-T'), true)
  assert.equal(matchesReference(id, 'CAR-T for myeloma'), false)
  assert.equal(matchesReference(id, 'CAR-T lymphoma axi-cel only'), false)
  const article = '2026-11-18 Carteyva® (relmacabtagene autoleucel, relma-cel) the medication cost is expected to decrease to approximately RMB 300,000, the adjusted price will apply to infusions administered on or after January 1, 2027, and is also available to international patients.'
  const indications=' three indications in adult patients: relapsed or refractory large B-cell lymphoma (r/r LBCL), relapsed or refractory follicular lymphoma (r/r FL), and relapsed or refractory mantle cell lymphoma (r/r MCL).'
  const read = (doc: string) => readReference(id, async () => ({
    doc, digest: 'test', checkedAt: '2026-12-21',
  }))
  const ref = await read(article+indications)
  assert.match(ref!.summary, /2027 年 1 月 1 日起回输/)
  assert.match(ref!.summaryEn, /Drug only/)
  assert.equal(await read(article),null)
  assert.equal(await read(article+indications+' Notice withdrawn.'),null)
  for (const key of ['300,000', '2027', 'relma-cel', 'international patients','adult patients','r/r LBCL','r/r FL','r/r MCL']) {
    assert.equal(await read((article+indications).replace(key, 'changed')), null)
  }
})

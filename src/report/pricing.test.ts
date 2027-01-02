import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  type Evidence,
  type Tariff,
  readTariffs,
  sources,
} from './pricing/catalog.js'
import { retrieve, selectSources } from './pricing/retrieve.js'
import {
  attachEvidence,
  charge,
  checkLine,
  guardTotals,
} from './pricing/check.js'
import type { aningSchema } from './aningSchema.js'
import type { z } from 'zod'
const imrt: Tariff = {
  source: 'bj',
  method: 'imrt',
  amount: 1900,
  unit: 'session',
  currency: 'CNY',
  maxUnits: 24,
  code: 'LADZ0003',
}
const proton: Tariff = {
  source: 'bj',
  method: 'proton',
  amount: 35000,
  unit: 'session',
  currency: 'CNY',
  cap: 170000,
  next: 15000,
  code: 'LADZ0005',
}
const record: Evidence['records'][number] = {
  id: 'bj',
  url: sources.bj.url,
  issuer: 'BJ',
  scope: 'public',
  date: '2026-07-11',
  digest: 'fixture',
  checkedAt: '2026-12-15',
  items: [imrt, proton],
}
function sample(): Evidence {
  return { status: 'matched', records: [record], flags: [], missing: [] }
}
type Report = z.infer<typeof aningSchema>
const report = () =>
  ({
    budget: {
      standard: 'IMRT',
      alternative: '质子',
      alternativeCny: [170000, 170000],
      medical: [{ item: 'IMRT照射', cny: [90000, 110000], note: 'test' }],
      reminders: [],
    },
    world: {
      routes: [
        { country: '中国' },
        { country: '中国' },
        {
          country: '日本',
          currency: 'JPY',
          method: '重离子',
          local: [5280000, 5786000],
          usd: [35000, 38000],
          scores: [8],
        },
      ],
      interpretation: ['总额3万元', 'test'],
    },
  }) as unknown as Report
test('Beijing billing caps apply only to their items', () => {
  assert.equal(charge(imrt, 1), 1900)
  assert.equal(charge(imrt, 35), 45600)
  assert.equal(charge(proton, 2), 50000)
  assert.equal(charge(proton, 25), 170000)
  assert.throws(() => charge(imrt, 0))
  assert.throws(() => charge(imrt, 3.2))
})
test('tariff drift, extra fees and wrong units fail closed', () => {
  const row =
    'LADZ0003外照射治疗（光子线-调强）标准基本物耗。次19001.每疗程最高收费24次，第25次及以上不再计费'
  assert.deepEqual(readTariffs('bj', row), [imrt])
  for (const invalid of [
    row.replace('1900', '2000'),
    row.replace('24次', '25次'),
    row.replace('次1900', '天1900'),
    row.replace('0003', '0003JSX'),
  ])
    assert.deepEqual(readTariffs('bj', invalid), [])
})
test('query scope is constrained to preapproved URLs, Japan is opt-in', () => {
  assert.deepEqual(selectSources('鼻咽癌', true), ['bj','cd','yy','ah','qst','osaka','fj'])
  assert.deepEqual(selectSources('肺癌', false), ['bj', 'cd', 'yy', 'ah','fj'])
  assert.deepEqual(selectSources('牙科', true), ['sz', 'sh','hb'])
  assert.deepEqual(selectSources('Other full-arch implant placement', false), ['sz', 'sh','hb'])
  assert.deepEqual(selectSources('其他 调强放疗', false), ['bj', 'cd', 'yy', 'ah','fj'])
  assert.deepEqual(selectSources('其他', false), [])
  assert.ok(
    Object.values(sources).every((s) => new URL(s.url).protocol === 'https:'),
  )
})
test('partial and unavailable lookups never invent data', async () => {
  const partial = await retrieve(['bj', 'cd'], async (id) => {
    if (id === 'bj') return record
    throw Error('timeout')
  })
  assert.deepEqual(partial.missing, ['cd'])
  assert.equal(partial.status, 'partial')
  const unavailable = await retrieve(['cd'], async () => null)
  assert.equal(unavailable.status, 'unavailable')
  const a = attachEvidence(report(), unavailable)
  assert.deepEqual(a.budget.reminders, [])
  assert.equal(a.pricing?.status,'unavailable')
  assert.deepEqual(a.pricing?.missing,['cd'])
  assert.equal(a.pricing?.records.length, 0)
})
test('only compare standalone beam charges and do not overwrite estimates', () => {
  const e = sample(),
    r = report(),
    row = r.budget.medical[0]
  assert.deepEqual(checkLine({ ...row, item: 'IMRT定位与计划' }, 30, e), [])
  assert.deepEqual(checkLine({ ...row, cny: null }, 30, e), [])
  assert.deepEqual(checkLine(row,30,e),[])
  r.budget.standard='北京公立医院普通部常规 IMRT'
  r.budget.imrtSessions=30
  assert.deepEqual(checkLine(row,30,e,r.budget),[
    {id:imrt.source,value:charge(imrt,30),above:true,below:false},
  ])
  const questions=['本次费用包括哪些服务？','价格会受哪些因素影响？','还有哪些费用？']
  r.budget.reminders=[...questions]
  const result = attachEvidence(r, e)
  assert.deepEqual(row.cny, [90000, 110000])
  assert.equal(row.note, 'test')
  assert.equal(result.pricing?.flags[0], 'scoped_price_change:imrt:bj')
  assert.deepEqual(result.budget.reminders,questions)
  assert.equal(result.pricing?.records[0].url,sources.bj.url)
})
test('do not promote a component cap or two foreign single-item prices to treatment totals', () => {
  const e = sample(),
    r = report()
  for (const [id, amount] of [
    ['osaka', 5280000],
    ['qst', 5786000],
  ] as const)
    e.records.push({
      ...record,
      id,
      items: [
        {
          source: id,
          amount,
          code: 'CIRT',
          unit: 'course',
          method: 'carbon',
          currency: 'JPY',
        },
      ],
    })
  guardTotals(r.budget, r.world, e, 'zh')
  assert.equal(r.budget.alternativeCny, null)
  assert.equal(r.world.routes[2].local, null)
  assert.equal(r.world.routes[2].usd, null)
  assert.equal(r.world.routes[2].scores[0], null)
  assert.doesNotMatch(r.world.interpretation[0], /3万/)
  assert.equal(r.world.interpretation[1], 'test')
  assert.equal(e.flags.length, 2)
})

for (const lang of ['zh','en','id','ms','pt']) {
  test(lang + ' billing caps remain internal even with a count and a recommended city', () => {
    for (const count of [undefined, 12, 24, 35]) {
      for (const name of ['IMRT照射', '质子照射', 'IMRT course including planning']) {
        const r = report()
        r.budget.imrtSessions = count
        r.budget.standardNote = '北京普通部，按 30 次估算'
        r.team = {hospitals:[{city:'北京',fee:''}]} as Report['team']
        r.budget.medical[0]={item:name,note:'No estimate',cny:null}
        r.budget.alternativeCny = null
        const e = sample()
        attachEvidence(r,e)
        guardTotals(r.budget,r.world,e,lang)
        assert.equal(r.budget.medical[0].cny,null)
        assert.equal(r.budget.alternativeCny,null)
        assert.doesNotMatch(r.budget.medical[0].note,/45,?600|170,?000|19,?00/)
        assert.doesNotMatch(r.budget.alternativeNote ?? '',/170,?000/)
      }
    }
  })
}

test('arch service rows are unit checked, not multiplied per implant or added to a package', () => {
  const fixture = '深圳市中西医结合医院信息提供日期：2023-03-15' +
    '331800002种植体植入（全牙弓）手术例上下颌分别进行桥式修复的，分别计价收费9300自费' +
    '331800005种植牙冠修复置入（固定咬合重建）修复件“件”为半口9980自费'
  const items = readTariffs('sz', fixture)
  assert.deepEqual(items.map(i => [i.amount, i.unit]), [[9300, 'case'], [9980, 'piece']])
  assert.throws(() => charge(items[0], 4))
  for (const corrupt of ['9301', '19300', '9.3']) {
    assert.equal(readTariffs('sz', fixture.replace('9300', corrupt)).length, 1)
  }
  assert.equal(readTariffs('sz', fixture.replace('半口','单颗')).length, 1)
  assert.equal(readTariffs('sz', fixture.repeat(2)).length, 0)
  const raw: Evidence = { ...sample(), records: [{ ...record, id: 'sz', items, url: sources.sz.url }] }
  const d = report()
  d.budget.standard = '单颌固定种植修复'
  d.budget.medical[0].item = '下颌种植体植入'
  const before = structuredClone(d.budget.medical)
  attachEvidence(d, raw)
  assert.equal(d.pricing?.records[0].items.length, 2)
  assert.deepEqual(d.budget.reminders, [])
  assert.deepEqual(d.pricing?.records[0].items,items)
  assert.deepEqual(d.budget.medical, before)
  d.budget.standard = '单颗种植'
  attachEvidence(d, raw)
  assert.equal(d.pricing?.status, 'no_match')
  assert.equal(raw.records.length, 1)
  d.budget.standard = '牙周系统检查加基础治疗'
  d.budget.medical[0].item = '全口洁治'
  d.budget.alternative = '种植修复评估'
  attachEvidence(d, raw)
  assert.equal(d.pricing?.records.length, 0)
})

test('Shanghai published ceilings need both the expected table and the right code', () => {
  const header = '口腔种植类医疗服务价格项目序号编码项目名称项目内涵除外内容计价单位价格标准（元）'
  const body = '330609015 种植体植入费（全牙弓）服务例 8889 上下颌分别' +
    '310523010 种植牙冠修复置入费（固定咬合重建）服务件 9988 即刻修复置入加收'
  assert.deepEqual(readTariffs('sh', body), [])
  assert.deepEqual(readTariffs('sh', header + body).map(t => t.amount), [8889, 9988])
  assert.equal(readTariffs('sh', header + body.replace('330609015', '330609014')).length, 1)
})

test('keep itinerary evidence for the selected specialty across generated languages', () => {
  const e = sample()
  e.references = [{
    id: 'consultationStay', checkedAt: '2026-12-28', digest: 'fixture',
    url: 'https://chinamedservices.com/pre-china-hospital-consult-checklist/',
    summary: '初诊及按需检查', summaryEn: 'Initial visit', planningDays: [3,7],
  }]
  const r = report()
  r.budget.disease = 'Lung lesion or cancer, type and stage unconfirmed'
  assert.deepEqual(attachEvidence(r, e, '', '肺癌').pricing?.references, e.references)
  // Stay covers initial consultations generally. Oncology staging is separate.
  assert.deepEqual(attachEvidence(r, e, '', '牙科').pricing?.references, e.references)
  e.references[0].id = 'oncologyArrival'
  assert.deepEqual(attachEvidence(r, e, '', '牙科').pricing?.references, [])
})

test('one local outpatient tariff cannot price a second opinion, a package or another city',async()=>{
  const {auditComponents}=await import('./pricing/check.js')
  for (const [plan,name,compared] of [
    ['北京三级医院普通部','普通门诊医事服务费',true],
    ['北京三级医院普通部','多学科门诊与方案讨论',false],
    ['上海三级医院普通部','普通门诊医事服务费',false],
    ['北京国际部','普通门诊医事服务费',false],
    ['Beijing general outpatient','Second opinion clinic visit',false],
    ['Beijing rawat jalan umum','Konsultasi opini kedua',false],
    ['Beijing pesakit luar biasa','Konsultasi pendapat kedua',false],
    ['Beijing consulta geral','Consulta e segunda opinião',false],
  ] as const) {
    const e=sample()
    e.records=[{...record,id:'bjVisit',items:[{source:'bjVisit',code:'AAAA0005',currency:'CNY',unit:'case',method:'visit',amount:50}]}]
    const row={item:name,note:'',cny:[50,50] as [number,number]}
    auditComponents({medical:[row],standard:plan},e,'zh')
    assert.equal(e.flags.some(x=>x.startsWith('scoped_component:')),compared)
    assert.deepEqual(row.cny,[50,50])
  }
})

test('an assessment, an excluded procedure and an independent treatment have separate totals in either language',async()=>{
  const {separateVisit}=await import('./pricing/separateVisit.js')
  const {alignEstimateNarrative}=await import('./pricing/estimateNarrative.js')
  for(const lang of ['zh','en']){
    const zh=lang==='zh'
    const assessment={item:zh?'门诊评估':'Outpatient assessment',note:'',cny:[230,430] as [number,number]}
    const intervention={item:zh?'放疗实施费':'Radiotherapy delivery',note:'',cny:[8500,12900] as [number,number]}
    const b={standard:assessment.item,standardNote:zh?'只做评估，不含治疗。':'Assessment only. Treatment is separate.',
      medical:[assessment,intervention],alternative:intervention.item,alternativeNote:zh?'单独疗程':'Separate course',
      alternativeCny:intervention.cny,planComparison:'',costAdvice:''}
    assert(separateVisit(b,lang))
    assert.deepEqual(b.medical,[assessment])
    assert.deepEqual(b.alternativeCny,intervention.cny)
    assert(!separateVisit(b,lang))
    const symptom={item:zh?'对症用药':'Routine supportive medicines',note:'',cny:[99,205]}
    const draft={...b,medical:[assessment,symptom],standardNote:zh?'按合作机构自费估算，含评估和支持，不含药费。':
      'A partner clinic estimate. Excludes medication costs.'} as unknown as Parameters<typeof alignEstimateNarrative>[0]
    alignEstimateNarrative(draft,lang)
    assert.doesNotMatch(draft.standardNote,/合作机构|partner clinic|不含药费/i)
    assert.match(draft.standardNote,/明细以外的药费|medicines beyond those itemised/)
    assert.deepEqual(draft.medical.map(r=>r.cny),[assessment.cny,symptom.cny])
    draft.standardNote=zh?'不含出院后用药。':'Excludes targeted treatment after discharge.'
    const kept=draft.standardNote
    alignEstimateNarrative(draft,lang)
    assert.equal(draft.standardNote,kept)
  }
})

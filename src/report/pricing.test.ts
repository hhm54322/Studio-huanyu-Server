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
  applyLocalExample,
  attachEvidence,
  charge,
  checkLine,
  guardTotals,
  reviewTariffs,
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
  const a = attachEvidence(report(), unavailable, 'zh')
  assert.match(a.budget.reminders[0], /未取得/)
  assert.equal(a.pricing?.records.length, 0)
})
test('only compare standalone beam charges and do not overwrite estimates', () => {
  const e = sample(),
    r = report(),
    row = r.budget.medical[0]
  assert.deepEqual(checkLine({ ...row, item: 'IMRT定位与计划' }, 30, e), [])
  assert.deepEqual(checkLine({ ...row, cny: null }, 30, e), [])
  assert.deepEqual(checkLine(row, 30, e), [
    { id: 'bj', value: 45600, above: true, below: false },
  ])
  assert.equal(reviewTariffs([row], 30, e).length, 1)
  const result = attachEvidence(r, e, 'zh')
  assert.deepEqual(row.cny, [90000, 110000])
  assert.match(row.note, /45,600/)
  assert.equal(result.pricing?.flags[0], 'imrt_difference:bj')
  assert.ok(result.budget.reminders.some((n) => n.includes(sources.bj.url)))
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

test('a missing beam fee gets a labelled public example only with matching city and explicit count', () => {
  const r = report(),
    e = sample()
  const row = r.budget.medical[0]
  row.cny = null
  r.budget.standardNote = 'test'
  const hospitals = [
    { city: '上海', fee: '15万' },
  ] as Report['team']['hospitals']
  applyLocalExample(r.budget, { hospitals }, e, 'zh')
  assert.equal(row.cny, null)
  assert.doesNotMatch(hospitals[0].fee, /15万/)
  r.budget.imrtSessions = 30
  applyLocalExample(r.budget, { hospitals }, e, 'zh')
  assert.equal(row.cny, null)
  hospitals[0].city = '北京市'
  applyLocalExample(r.budget, { hospitals }, e, 'zh')
  assert.deepEqual(row.cny, [45600, 45600])
  assert.match(row.note, /计费 24 次/)
  assert.match(r.budget.standard, /北京照射计价示例/)
  assert.deepEqual(e.flags, ['illustration:bj'])
})

test('only a single unambiguous budget count in the stated scope can supply a missing count', () => {
  for (const [note, expected] of [
    ['含33次IMRT照射', 45600],
    ['约30-33次IMRT', null],
    ['含30次IMRT、33次IMRT', null],
    ['含33次IMRT大分割', null],
  ] as const) {
    const r = report(),
      row = r.budget.medical[0]
    row.cny = null
    r.budget.standardNote = note
    applyLocalExample(
      r.budget,
      { hospitals: [{ city: '北京', fee: '' }] as Report['team']['hospitals'] },
      sample(),
      'zh',
    )
    assert.equal(row.cny?.[0] ?? null, expected)
  }
})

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
  attachEvidence(d, raw, 'zh')
  assert.equal(d.pricing?.records[0].items.length, 2)
  assert.match(d.budget.reminders.join(''), /历史.*9,300.*9,980/)
  assert.deepEqual(d.budget.medical, before)
  d.budget.standard = '单颗种植'
  attachEvidence(d, raw, 'zh')
  assert.equal(d.pricing?.status, 'no_match')
  assert.equal(raw.records.length, 1)
  d.budget.standard = '牙周系统检查加基础治疗'
  d.budget.medical[0].item = '全口洁治'
  d.budget.alternative = '种植修复评估'
  attachEvidence(d, raw, 'zh')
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

test('an applicable unit cap is named separately and never counted as a full course quote',()=>{
 const r=report()
 r.budget.alternativeCny=null
 guardTotals(r.budget,r.world,sample(),'zh')
 assert.equal(r.budget.alternativeCny,null)
 assert.match(r.budget.alternativeNote,/单项疗程上限.*170,000/)
 const other=report()
 other.budget.alternativeCny=null
 other.budget.alternative='other service'
 guardTotals(other.budget,other.world,sample(),'zh')
 assert.doesNotMatch(other.budget.alternativeNote??'',/170,000/)
})

test('isolated treatment charge in a note needs explicit scope and separate planning',()=>{
  for (const [note, separate, applies] of [
    ['基础照射预算单列。请医院确认定位、计划是否另收。', true,true],
    ['基础照射预算单列。',false,false],
    ['全疗程费用，含计划与定位。',true,false],
    ['单列基础照射，费用还包括定位。',true,false],
    ['按全疗程预估。',true,false],
  ] as const) {
    const r=report(),e=sample()
    const row={item:'调强放疗全疗程', note, cny:null}
    Object.assign(r.budget,{standard:'常规IMRT',disease:'鼻咽癌',standardNote:'按预算假设',imrtSessions:33,
      medical:separate?[row,{item:'放疗定位与计划',note:'按次核算',cny:[500,1500]}]:[row]})
    const hospitals=[{city:'北京',fee:'待确认'}] as Report['team']['hospitals']
    applyLocalExample(r.budget,{hospitals},e,'zh')
    assert.deepEqual(row.cny,applies?[45600,45600]:null)
  }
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
  assert.deepEqual(attachEvidence(r, e, 'en', '', '肺癌').pricing?.references, e.references)
  // Stay covers initial consultations generally. Oncology staging is separate.
  assert.deepEqual(attachEvidence(r, e, 'en', '', '牙科').pricing?.references, e.references)
  e.references[0].id = 'oncologyArrival'
  assert.deepEqual(attachEvidence(r, e, 'en', '', '牙科').pricing?.references, [])
})

test('a public tariff never overrides a quoted range or an incompatible service',()=>{
  const hospitals = [{city:'北京',fee:''}] as Report['team']['hospitals']
  for (const label of ['普通部','国际部','SBRT']) {
    const r=report(),e=sample(),row=r.budget.medical[0]
    Object.assign(r.budget,{standardNote:label,disease:'鼻咽癌',imrtSessions:33})
    applyLocalExample(r.budget,{hospitals},e,'zh')
    assert.deepEqual(row.cny,[90000,110000])
    row.cny=null
    if(label==='普通部') r.budget.imrtSessions=null
    applyLocalExample(r.budget,{hospitals},e,'zh')
    assert.equal(row.cny,null)
  }
})

test('a conventional course illustration requires matching scope, place and stable charges',()=>{
  for (const [diagnosis,course,expected] of [
    ['鼻咽癌','IMRT约6至7周',45600],['鼻咽癌','IMRT约3-4周',null],
    ['鼻咽癌复发','IMRT约6至7周',null],['肺癌','IMRT约6至7周',null],
    ['鼻咽癌','IMRT约20–30次',null],['鼻咽癌','总在华6至7周',null],
  ] as const) {
    const r=report(),e=sample(),row=r.budget.medical[0]
    row.cny=null
    Object.assign(r.budget,{standard:'完整IMRT疗程',disease:diagnosis,standardNote:'普通部全额自费',course})
    applyLocalExample(r.budget,{hospitals:[{city:'北京',fee:''}] as Report['team']['hospitals']},e,'zh')
    assert.equal(row.cny?.[0]??null,expected)
    assert.ok(!r.budget.imrtSessions)
    if (expected) assert.match(row.note,/30–35 次，计费 24 次/)
  }
})

test('localized beam examples use the same unit calculation. Proton caps stay separate',()=>{
  for (const [lang,item] of [['zh','照射'],['en','irradiation'],['ms','penyinaran'],['id','penyinaran'],['pt','irradiação']]) {
    for (const method of ['IMRT','Proton']){
      const r=report(),e=sample(),row=r.budget.medical[0]
      Object.assign(r.budget,{standard:method,imrtSessions:30,standardNote:''})
      Object.assign(row,{item:method+' '+item,cny:null})
      const team={hospitals:[{city:'Beijing',fee:''}] as Report['team']['hospitals']}
      applyLocalExample(r.budget,team,e,lang)
      assert.deepEqual(row.cny,method==='IMRT'?[45600,45600]:null)
      if (method==='Proton') assert.match(row.note,/35,000.*15,000.*170,000/)
      if (lang!=='zh') assert.doesNotMatch(row.note,/\p{Script=Han}/u)
    }
  }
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
    e.records=[{...record,id:'bjVisit',items:[{source:'bjVisit',code:'OPD',currency:'CNY',unit:'case',method:'visit',amount:50}]}]
    const row={item:name,note:'',cny:[50,50] as [number,number]}
    auditComponents({medical:[row],standard:plan},e,'zh')
    assert.equal(e.flags.some(x=>x.startsWith('public_component_compared:')),compared)
    assert.deepEqual(row.cny,[50,50])
  }
})

test('city-specific proton tariffs cannot stand in for the total or override bundled charges',()=>{
  for (const [channel,item,note,price,allowed] of [
    ['普通部','质子照射','按一疗程计',[120000,260000],false],
    ['普通部','质子照射','按一疗程计',[120000,170000],true],
    ['普通部','质子照射','含定位、计划、住院与复查',[260000,310000],true],
    ['普通部','质子照射','分多个疗程',[260000,310000],true],
    ['国际部','质子照射','按一疗程计',[260000,310000],true],
  ] as const) {
    const r=report(), e=sample()
    const row={item,note,cny:[...price] as [number,number]}
    Object.assign(r.budget,{standard:'质子放疗',standardNote:channel,medical:[row,{item:'放疗定位与计划',note:'分项',cny:[4000,5000]}]})
    const hospitals=[{city:'上海',fee:''},{city:'北京',fee:''}] as Report['team']['hospitals']
    applyLocalExample(r.budget,{hospitals},e,'zh')
    assert.deepEqual(row.cny,allowed?price:null)
    if (!allowed) {
      assert.match(row.note,/北京普通部.*35,000.*15,000.*170,000/)
      assert.match(row.note,/上海普通部.*40,000.*15,000.*170,000/)
    }
  }
})

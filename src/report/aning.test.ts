import { test } from 'node:test'
import assert from 'node:assert/strict'
import { aningSchema, world } from './aningSchema.js'
import { total, reconcile } from './aning.js'
import { z } from 'zod'
import { estimate, finalizeEstimate, normalizeBudgetDraft, review } from './aningBudget.js'
import { team, checklist } from './aningSchema.js'

const line = (cny: [number, number] | null) => ({
  cny,
  item: 'test',
  note: 'example',
})
const route = (country: string, usd: [number, number] | null = null) => ({
  country,
  method: 'A',
  currency: 'USD',
  local: usd,
  usd,
  tech: 'A',
  days: null,
  wait: '待核实',
  outcome: '待核实',
  experience: 'A',
  scores: [4, 5, 6, 7, 8],
})
const example = () =>
  ({
    rate: 7.2,
    budget: {
      standard: 'IMRT',
      alternative: 'B',
      alternativeCny: [330000, 450000],
      medical: [
        line([6500, 14400]),
        line([72000, 158400]),
        line([28800, 64800]),
        line([14400, 36000]),
      ],
      living: [line([21600, 50400])],
      costAdvice: '合计99万元。按医院核实。',
      reminders: ['核实报价'],
    },
    world: {
      routes: [
        route('中国'),
        route('中国'),
        route('美国', [40000, 70000]),
        route('日本', [40000, 70000]),
      ],
      interpretation: ['local和usd固定为null'],
    },
  }) as unknown as z.infer<typeof aningSchema>
test('PDF p5 medical subtotal excludes living and alternative, with one conversion basis', () => {
  const x = reconcile(example())
  assert.deepEqual(x.world.routes[0].local, [121700, 273600])
  assert.deepEqual(x.world.routes[0].usd, [18210, 40939])
  assert.deepEqual(x.world.routes[1].local, [330000, 450000])
  assert.equal(x.budget.costAdvice, '按医院核实。')
  assert.equal(x.world.interpretation[0], '核实报价')
})
test('CNY totals retain cents and the domestic comparison uses the same subtotals', () => {
  const a = example()
  a.budget.medical = [line([4864.8,4864.99]),line([0.1,2.02])]
  assert.deepEqual(total(a.budget.medical),[4864.9,4867.01])
  assert.deepEqual(reconcile(a).world.routes[0].local,[4864.9,4867.01])
  assert.equal(estimate.shape.alternativeCny.safeParse([0.001,1]).success,false)
  assert.deepEqual(estimate.shape.alternativeCny.parse(['4,864.80',4864.8]),[4864.8,4864.8])
})
test('missing expense is unknown, not zero', () => {
  assert.equal(total([line(null), line([10, 20])]), null)
  assert.equal(total([]), null)
})
test('reused overseas quotes are not scored; no unsupported prognosis or waiting score', () => {
  const x = reconcile(example())
  for (const r of x.world.routes.slice(2)) {
    assert.equal(r.local, null)
    assert.equal(r.usd, null)
    assert.deepEqual(r.scores, [null, null, null, null, 8])
  }
})
test('reject inverted ranges and retain unknown prices on partial responses', () => {
  const r = {
    routes: [route('中国'), route('中国')],
    warning: '条件',
    interpretation: ['a', 'b', 'c'],
  }
  assert.ok(
    !world.safeParse({ ...r, routes: [route('美国', [11, 10]), route('中国')] })
      .success,
  )
  assert.equal(
    world.parse({
      ...r,
      routes: [{ ...route('美国'), local: [null, null] }, route('中国')],
    }).routes[0].local,
    null,
  )
})

const fixture = () =>
  estimate.parse({
    stayDays: 1,
    disease: 'test',
    message: 'message',
    next: 'next',
    uncertainty: 'unknown',
    stay: 'days',
    firstVisit: 'visit',
    course: 'course',
    standard: 'base',
    standardNote: 'note',
    alternative: 'other',
    alternativeNote: 'other note',
    alternativeCny: [200000, 300000],
    factors: { access: 30, pathway: 25, logistics: 17, readiness: 5 },
    medical: Array.from({ length: 5 }, (_, i) => ({
      ...line([100, 150]),
      item: 'base' + i,
      note: 'Covers one visit.',
    })),
    living: Array.from({ length: 4 }, (_, i) => ({
      ...line([10, 20]),
      item: ['Accommodation', 'Local transit', 'Meals','Travel insurance'][i],
      note: ['Per night','Local fares per day','Daily meals','One trip'][i],
    })),
    extras: [
      { ...line([40, 60]), item: 'extra1' },
      { ...line([200, 300]), item: 'extra2' },
    ],
    costAdvice: 'Ask whether a repeat visit would cost extra.',
    reminders: ['One hospital visit.', 'Repeat tests may cost extra.', 'Travel costs are separate.'],
  })
test('draft amounts decode a second JSON array envelope without changing units or decimals', () => {
  const v = fixture()
  const raw = {
    ...v,
    medical: [{ ...v.medical[0], cny:' [ 105.05, 200 ] ' }],
    alternativeCny:'[220,330.70]',
    extras:[{ ...v.extras[0],cny:'null' }],
    living:v.living.map(row=>({...row,cny:JSON.stringify(row.cny)})),
  }
  normalizeBudgetDraft(raw)
  const once=structuredClone(raw)
  normalizeBudgetDraft(raw)
  assert.deepEqual(raw,once)
  const valid=estimate.parse(raw)
  assert.deepEqual(total(valid.medical),[105.05,200])
  assert.deepEqual(valid.alternativeCny,[220,330.7])
  assert.deepEqual(valid.living,v.living)
  assert.equal(valid.extras[0].cny,null)
  const wrapped={...v,alternativeCny:[[4000,6000]],medical:[{...v.medical[0],cny:[[125.5,245.5]]}]}
  normalizeBudgetDraft(wrapped)
  assert.deepEqual(estimate.parse(wrapped).alternativeCny,[4000,6000])
  assert.deepEqual(estimate.parse(wrapped).medical[0].cny,[125.5,245.5])
  for(const broken of [[100],[100,null],[100,250,290],[[100,200],[300,400]]]){
    const draft={...v,alternativeCny:broken}
    normalizeBudgetDraft(draft)
    assert(!estimate.safeParse(draft).success)
  }
  for (const cny of ['[80,90', '[120,100]', '2-3万', 'USD [12,20]', '3,000', '[100,200,300]',
    '[100,null]', '[00,20]', '[]', '[0,100]', '[55.007,60]', '[1e3,2e4]', '[100, 200] / month',
    '[1,200,2,400]','[99999999999999999,99999999999999999]','[-1,100]','["40","50"]']) {
    const bad={...v,medical:[{...v.medical[0],cny}]}
    normalizeBudgetDraft(bad)
    assert(!estimate.safeParse(bad).success,cny)
  }
})

test('repairs cannot turn an echoed block of optional services into charges or alter preserved fields',()=>{
  const v=fixture()
  const treatment={...v.medical[0],cny:'[60000,120000]'}
  const options=Array.from({length:11},(_,i)=>({
    item:'Further test '+i, note:'Only if ordered after the visit.', cny:null, billing:'conditional',
  }))
  const staged={...v,medical:[treatment,...options], extras:options.slice(0,3)}
  normalizeBudgetDraft(staged)
  const patient=estimate.parse(staged)
  assert.deepEqual(total(patient.medical),[60000,120000])
  assert.deepEqual(patient.extras,options)
  const patch={...v,medical:[treatment,...options],extras:options}
  normalizeBudgetDraft(patch,['medical'])
  assert.deepEqual(estimate.parse(patch).medical,patient.medical)
  assert.deepEqual(patch.extras,options)
  const invalid={...v,medical:[treatment,...options],extras:options.slice(1)}
  normalizeBudgetDraft(invalid,['medical'])
  assert(!estimate.safeParse(invalid).success)
  assert.deepEqual(invalid.extras,options.slice(1))
  const over={...v,medical:Array(10).fill(treatment)}
  normalizeBudgetDraft(over)
  assert(!estimate.safeParse(over).success)
  const priced={...v,medical:[treatment,...options.map(row=>({...row,cny:[5,20]}))]}
  normalizeBudgetDraft(priced)
  assert(!estimate.safeParse(priced).success)
})

test('draft validation identifies blank budget copy without rejecting a medical identifier', () => {
  const valid=fixture()
  for(const [key,bad] of [
    ['reminders',['一','二','三']],
    ['reminders',['估算范围','波动因素','不含项目']],
    ['reminders',['Check fees.','Check fees.','Check fees.']],
    ['medical',[{...valid.medical[0],note:'示例'}]],
    ['living',valid.living.map((row,i)=>({...row,item:'Living '+i}))],
    ['living',valid.living.map(row=>({...row,note:'示例'}))],
    ['living',valid.living.map(row=>({...row,note:'含一次专科初诊和已有资料解读。'}))],
    ['living',valid.living.map(row=>({...row,note:'Includes a specialist consultation.'}))],
    ['living',valid.living.map(row=>({...row,note:'Total for 7 nights'}))],
    ['costAdvice','Price on request.'],
  ] as const) {
    const result=estimate.safeParse({...valid,[key]:bad})
    assert.equal(result.success,false,key)
    if(!result.success)assert.deepEqual(result.error.issues.map(e=>e.path),[[key]])
  }
  const unordered=valid.living.map((row,i)=>({...row,cny:[10*(i+1),50]})).reverse()
  const parsed=estimate.parse({...valid,living:unordered})
  assert.deepEqual(parsed.living.map(r=>r.item),valid.living.map(r=>r.item))
  assert.deepEqual(parsed.living.map(r=>r.cny?.[0]),[10,20,30,40])
  assert.ok(estimate.safeParse({...valid,medical:[{...valid.medical[0],item:'HLA-B27'}]}).success)
})

test('model factors cannot set the score, independent extras never stack', () => {
  const x = fixture(),
    b = finalizeEstimate(x, 'zh')
  assert.equal(b.score, 0)
  assert.equal(b.factors, undefined)
  assert.deepEqual(total(b.medical), [500, 750])
  assert.deepEqual(b.reminders,x.reminders)
  assert.equal(b.schedule?.dailyLiving,true)
  assert.deepEqual(b.extras,x.extras.map(r=>({...r,cny:null})))
  assert.doesNotMatch(b.reminders.join(' '),/540–810|700–1,050/)
  assert.equal(
    estimate.safeParse({ ...x, factors: { ...x.factors, access: 36 } }).success,
    false,
  )
})
test('range width cannot invalidate, reprice or add warnings to an otherwise valid estimate', () => {
  for (const locale of ['zh','en','pt','ms','id']) {
    for (const high of [100, 250, 251, 3000]) {
      const x = fixture()
      x.medical[0].cny = [100, high]
      x.alternativeCny = [100, high]
      x.living[0].cny = [100, high]
      x.extras[0].cny = [100, high]
      assert.deepEqual(review(x), [])
      const b = finalizeEstimate(x, locale)
      assert.deepEqual(b.medical,x.medical)
      assert.deepEqual(b.alternativeCny,x.alternativeCny)
      assert.equal(b.extras?.[0].cny,null)
      assert.deepEqual(b.living[0].cny,x.living[0].cny)
      assert.deepEqual(total(b.medical), [500, 600+high])
      assert.doesNotMatch(b.reminders.join(' '), /区间较宽|Wide range|Rentang besar|Julat luas|Faixa ampla/)
    }
  }
})
test('duplicate charges are rejected regardless of width', () => {
  const x = fixture()
  x.extras[0].item = x.medical[0].item
  assert.throws(() => finalizeEstimate(x, 'en'), /Overlapping/)
})
test('unknown amount propagates only to related subtotals', () => {
  const x = fixture()
  x.extras[0].cny = null
  x.living[0].cny = null
  const b = finalizeEstimate(x, 'en')
  assert.doesNotMatch(b.reminders.join(' '), /To confirm|Medical and living costs/)
  assert.deepEqual(b.extras,x.extras.map(r=>({...r,cny:null})))
  assert.deepEqual(b.reminders,x.reminders)
  assert.doesNotMatch(b.reminders.join(' '), /Medical total|700–1,050/)
  assert.deepEqual(total(b.medical), [500, 750])
})

test('unconfirmed days never multiply daily rates or the one-time reserve', () => {
  const x = fixture()
  x.stayDays = 50
  x.extras.push({ ...line([300000, 500000]), item: '质子治疗' })
  const b = finalizeEstimate(x, 'zh')
  assert.deepEqual(total(b.living.slice(0,3)), [30, 60])
  assert.equal(b.extras?.length, 2)
  assert.doesNotMatch(b.living[0].note, /× 50 天/)
  assert.deepEqual(b.living[3].cny, [10, 20])
  assert.deepEqual(x.living[0].cny, [10, 20])
})
test('provider checklists remain readable and optional documents can be absent', () => {
  assert.equal(checklist.parse(['病理', '影像']), '病理 · 影像')
  assert.equal(team.shape.optional.parse(null), '')
  assert.equal(team.shape.optional.parse(['既往报告']), '既往报告')
})
test('a treatment interval is not a booked length of stay or a hotel bill', () => {
  const x = fixture()
  x.stayDays = 35
  x.standard = '常规IMRT'
  x.course = '常规IMRT约6-7周、每周5次'
  const b = finalizeEstimate(x, 'zh')
  assert.equal(b.stay,x.stay)
  assert.deepEqual(b.living[0].cny, [10, 20])
  assert.deepEqual(total(b.medical), [500, 750])
  assert.equal(finalizeEstimate({ ...x, stayDays: 60 }, 'zh').stay, x.stay)
})

test('PET-CT cannot be priced twice when already inside the staging line', () => {
  const x = fixture()
  x.medical[1].item = '分期影像（CT或PET-CT）'
  x.extras[0].item = '额外PET/CT'
  assert.match(review(x)[0], /重复/)
  assert.equal(finalizeEstimate(x, 'zh').extras?.length, 1)
})

import { mergeRepair } from './feeReview.js'
import {
  knowledgeFor,
  protectNarrative,
  qualifyComparisons, verifyClinical,
} from './clinicalReferences.js'
test('clinical source checks never write dates and URLs into patient reminders',()=>{
  for(const locale of ['zh','en']) {
    const a=example()
    a.team={hospitals:[],duration:'',optional:'available'} as unknown as typeof a.team
    const before=[...a.budget.reminders]
    verifyClinical(a,'鼻咽癌',locale)
    assert.deepEqual(a.budget.reminders,before)
    assert.ok(knowledgeFor('鼻咽癌').summary)
  }
})
test('a field repair cannot rewrite other validated prices or the score', () => {
  assert.deepEqual(
    mergeRepair({message:'A',medical:[line([1,1000])]},['message'],{message:'B',medical:[line([3,4])]}),
    {message:'B',medical:[line([1,1000])]},
  )
  assert.deepEqual(
    mergeRepair({ score: 70, medical: [] }, ['medical'], {
      score: 95,
      medical: ['a'],
    }),
    { score: 70, medical: ['a'] },
  )
})
test('known reference data is separate from the patient, no invented staging or numerical prognosis', () => {
  assert.match(protectNarrative('你目前是三期。', '分期未知'), /核实/)
  assert.match(protectNarrative('患者已确诊为Ⅲ期。', '尚未分期'), /核实/)
  assert.equal(protectNarrative('你目前是三期。', '主诉三期'), '你目前是三期。')
  assert.match(protectNarrative('若患者是三期，需复核。', ''), /若患者/)
  assert.doesNotMatch(protectNarrative('你的治愈率为90%。', ''), /90/)
  const k = knowledgeFor('鼻咽癌')
  assert.equal(k.centres?.length, 3)
  k.centres![0].city = 'test'
  assert.equal(knowledgeFor('鼻咽癌').centres![0].city, '广州')
  assert.equal(knowledgeFor('牙科').centres, undefined)
})
test('model gets a single self-pay scope, without historic or cross-site figures', async () => {
  const { budgetTask } = await import('./aningBudget.js')
  const budgetPrompt = budgetTask()
  assert.match(budgetPrompt,/同院同渠道/)
  assert.match(budgetPrompt,/自费/)
  assert.doesNotMatch(budgetPrompt,/benchmarkOnly|45,?600|170,?000|999,?000/)
})

test('different payer channels and different techniques must not produce a comparable cost score', () => {
  const a = example()
  a.budget.standardNote = '普通部/国际医疗门诊自费'
  a.budget.alternative = 'IMRT'
  a.budget.alternativeNote = '调强放疗'
  a.world.routes[3].method = 'SBRT'
  a.world.warning = '情景'
  qualifyComparisons(a, 'zh')
  assert.match(a.budget.standardNote, /分别/)
  assert.equal(a.world.routes[0].scores[0], null)
  assert.equal(a.world.routes[3].scores[0], null)
  assert.match(a.world.routes[3].tech, /不宜直接比价/)
})

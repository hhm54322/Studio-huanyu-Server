import { test } from 'node:test'
import assert from 'node:assert/strict'
import { aningSchema, world } from './aningSchema.js'
import { total, reconcile } from './aning.js'
import { z } from 'zod'
import { estimate, finalizeEstimate, review } from './aningBudget.js'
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
  assert.deepEqual(x.world.routes[0].usd, [16903, 38000])
  assert.deepEqual(x.world.routes[1].local, [330000, 450000])
  assert.equal(x.budget.costAdvice, '按医院核实。')
  assert.equal(x.world.interpretation[0], '核实报价')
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
    })),
    living: Array.from({ length: 4 }, (_, i) => ({
      ...line([10, 20]),
      item: 'living' + i,
    })),
    extras: [
      { ...line([40, 60]), item: 'extra1' },
      { ...line([200, 300]), item: 'extra2' },
    ],
    costAdvice: 'verify',
    reminders: ['a', 'b', 'c'],
  })
test('model factors cannot set the score, independent extras never stack', () => {
  const x = fixture(),
    b = finalizeEstimate(x, 'zh')
  assert.equal(b.score, 0)
  assert.equal(b.factors, undefined)
  assert.deepEqual(total(b.medical), [500, 750])
  assert.match(b.reminders[0], /540–830/)
  assert.deepEqual(b.reminders.slice(1),x.reminders)
  assert.deepEqual(b.extras,x.extras)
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
      assert.deepEqual(b.extras?.[0].cny,x.extras[0].cny)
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
  assert.deepEqual(b.extras,x.extras)
  assert.deepEqual(b.reminders,x.reminders)
  assert.doesNotMatch(b.reminders.join(' '), /Medical total|700–1,050/)
  assert.deepEqual(total(b.medical), [500, 750])
})

test('the same stay multiplies only daily expenses, not one-time fees', () => {
  const x = fixture()
  x.stayDays = 50
  x.extras.push({ ...line([300000, 500000]), item: '质子治疗' })
  const b = finalizeEstimate(x, 'zh')
  assert.deepEqual(total(b.living), [1510, 3020])
  assert.equal(b.extras?.length, 2)
  assert.match(b.living[0].note, /× 50 天/)
  assert.deepEqual(b.living[3].cny, [10, 20])
  assert.deepEqual(x.living[0].cny, [10, 20])
})
test('provider checklists remain readable and optional documents can be absent', () => {
  assert.equal(checklist.parse(['病理', '影像']), '病理 · 影像')
  assert.equal(team.shape.optional.parse(null), '')
  assert.equal(team.shape.optional.parse(['既往报告']), '既往报告')
})
test('calendar stay covers the stated continuous radiotherapy course without changing medical fees', () => {
  const x = fixture()
  x.stayDays = 35
  x.standard = '常规IMRT'
  x.course = '常规IMRT约6-7周、每周5次'
  const b = finalizeEstimate(x, 'zh')
  assert.match(b.stay, /49 天/)
  assert.deepEqual(b.living[0].cny, [490, 980])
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
  sharedScope,
  qualifyComparisons,
} from './clinicalReferences.js'
import { applyLocalExample } from './pricing/check.js'
import type { Evidence } from './pricing/catalog.js'
const noReferences: Evidence = {
  status: 'no_match',
  records: [],
  missing: [],
  flags: [],
}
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
  assert.doesNotMatch(
    sharedScope('乳腺癌', '刚确诊但已发生转移'),
    /假设经评估可手术/,
  )
  assert.match(sharedScope('肺癌', '未提供病理报告'), /假设/)
})
test('an explicit billing assumption in course is usable, conflicting numbers cannot be used', () => {
  const ref: Evidence = {
    ...noReferences,
    status: 'matched',
    flags: [],
    records: [
      {
        id: 'bj',
        url: 'https://www.beijing.gov.cn/',
        issuer: 'fixture',
        scope: 'test',
        date: '2026-07-11',
        checkedAt: '2026-12-15',
        digest: 'test',
        items: [
          {
            method: 'imrt',
            unit: 'session',
            amount: 1900,
            maxUnits: 24,
            code: 'LADZ0003',
            currency: 'CNY',
            source: 'bj',
          },
        ],
      },
    ],
  }
  for (const conflict of [true, false]) {
    const b = fixture()
    b.standard = 'IMRT'
    b.medical[0] = { item: 'IMRT基础照射', cny: null, note: '收费示例' }
    b.course = '完整IMRT约6至7周；本预算按33次、约7周建模。'
    b.imrtSessions = conflict ? 30 : null
    applyLocalExample(
      b,
      {
        hospitals: [{ city: '北京', fee: '' }] as z.infer<
          typeof team
        >['hospitals'],
      },
      ref,
      'zh',
    )
    assert.deepEqual(b.medical[0].cny, conflict ? null : [45600, 45600])
  }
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

import {applyRouteReview} from './routeReview.js'
test('route review preserves known values and refuses currency or method changes',()=>{
 const w={routes:[route('China'),route('China'),route('Canada'),route('Australia',[100,200])]} as z.infer<typeof world>
 const valid=route('Canada',[30,60])
 for(const bad of [{...valid,method:'B'},{...valid,currency:'EUR'},{...valid,local:[200,800]}]){
   applyRouteReview(w,{routes:[bad]})
   assert.equal(w.routes[2].usd,null)
 }
 applyRouteReview(w,{routes:[valid,route('Australia',[1,2]),route('China',[1,3])]})
 assert.deepEqual(w.routes.map(r=>r.usd),[null,null,[30,60],[100,200]])
})

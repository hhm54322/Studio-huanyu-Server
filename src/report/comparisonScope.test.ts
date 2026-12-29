import assert from 'node:assert/strict'
import { test } from 'node:test'
import { comparisonRows, evaluationOnly, lungScope, scopeConflict } from './comparisonScope.js'
import { assessmentFeeConflict } from './serviceScope.js'
import { readReference, timeScope } from './pricing/references.js'

const assessment = {
  standard: '国际专科初诊',
  alternative: '补充分期评估',
  standardNote: '问诊与已有资料复核',
  alternativeNote: '初诊后按需补充检查',
  medical: [{item: '初诊门诊费'}],
}

test('unconfirmed lung cancer does not imply a treatment or new tests', () => {
  const scope = lungScope('肺癌', '肺癌，想了解来华就医流程和费用。')
  assert.equal(scope?.evaluation, true)
  assert.equal(lungScope('肺癌', '既往放疗，只想初诊')?.evaluation, true)
  assert.equal(lungScope('肺癌', '不考虑手术，未做化疗')?.evaluation, true)
  assert.equal(lungScope('肺癌', '肺叶切除手术多少钱')?.evaluation, false)
  assert.equal(lungScope('肺癌', 'How much does targeted therapy cost?')?.evaluation, false)
  assert.equal(lungScope('乳腺癌', '咨询'), undefined)
  assert.equal(scopeConflict(scope, assessment), false)
  for (const item of ['PET-CT', '化疗', '肺叶切除', 'IMRT', '基因检测']) {
    assert.equal(scopeConflict(scope, {...assessment, medical: [{item}]}), true)
  }
  for (const standard of ['Initial visit', 'International consultation', 'Konsultasi awal', 'Penilaian awal', 'Avaliação inicial']) {
    assert.equal(evaluationOnly(standard), true)
  }
  const radiation = {...assessment, standard: '常规调强放疗', alternative: 'SBRT'}
  assert.equal(scopeConflict(lungScope('肺癌', '想知道治疗总费用'), radiation), true)
  assert.equal(scopeConflict(lungScope('肺癌', '请比较IMRT和SBRT'), radiation), false)
})

test('even a split country batch receives the two actual budget scopes', () => {
  const rows = ['美国', '英国'].flatMap(country => ['常规', '备选'].map(kind => ({country, kind})))
  assert.deepEqual(comparisonRows(rows,assessment).map(r=>[r.method,r.scope]),
    [0,1].flatMap(()=>[[assessment.standard,assessment.standardNote],[assessment.alternative,assessment.alternativeNote]]))
})

test('hospital examples require the exact source context and are never course evidence', async () => {
  const get = (doc: string) => async () => ({ doc, digest: 'a'.repeat(64), checkedAt: new Date().toISOString() })
  for (const id of ['oncologyArrival', 'consultationStay'] as const) {
    assert.equal(await readReference(id,get('肺癌门诊 3–7天')),null)
    assert.deepEqual(timeScope(id,'肺癌','初诊'),[])
  }
  const publisher='FENGLIN INTERNATIONAL MEDICAL SERVICES '
  const arrival = publisher + 'Cancer Treatment Wait Times in China. Video: video consultation. Your first in-person consultation happens within 2–4 days of arrival.'
  const stay = publisher + 'Pre-Consultation Checklist for Chinese Hospitals. Arrival, in-person consultation, additional testing if needed 5-8 days in China Week 9+ Surgery or treatment'
  assert.deepEqual((await readReference('oncologyArrival',get(arrival)))?.planningDays,[2,4])
  const withTests = arrival + ' Additional staging tests—PET-CT, MRI, blood panels—are typically completed within 48–72 hours.'
  assert.deepEqual((await readReference('oncologyArrival',get(withTests)))?.stagingDays,[2,3])
  for (const text of [arrival, withTests.replace('48–72','72–48'), withTests.replace('48–72','34–56'), withTests.replace('staging tests','therapies')])
    assert.equal((await readReference('oncologyArrival',get(text)))?.stagingDays,undefined)
  assert.deepEqual((await readReference('consultationStay',get(stay)))?.planningDays,[5,8])
  assert.equal(await readReference('oncologyArrival',get(arrival.replace('arrival.', 'submitting records.'))),null)
  assert.equal(await readReference('oncologyArrival',get(arrival.replace('2–4','5–2'))),null)
  assert.equal(await readReference('consultationStay',get(arrival)),null)
})

test('included English first visit items must not turn a quoted visit into an unknown total', () => {
  const plan = {standard: 'International first consultation and record review',medical: [
    { item:'First visit', cny:[1200,3800] as [number,number], note:'One visit' },
    { item:'Record review', cny:null, note:'Included in the first visit. No separate charge.' },
  ]}
  assert.equal(assessmentFeeConflict(plan), undefined)
  plan.medical.push({...plan.medical[0], item:'Specialist visit'})
  assert.ok(assessmentFeeConflict(plan))
  plan.medical.pop()
  plan.medical[1].note = 'Price to confirm'
  assert.equal(assessmentFeeConflict(plan), undefined)
})

import { describeItinerary } from './visitPlanning.js'
import type { GeneratedReport } from './types.js'

test('the cover, timeline and domestic visit share the same verified intervals without inventing a slot', () => {
  const arrival = {id:'oncologyArrival', url:'https://chinamedservices.com/cancer-treatment-wait-times-china/',
    checkedAt:'2026-12-28',planningDays:[2,4],stagingDays:[1,2]}
  const stay = {id:'consultationStay',url:'https://chinamedservices.com/pre-china-hospital-consult-checklist/',
    checkedAt:'2026-12-28',planningDays:[4,8]}
  const input = () => ({
    countries:[{wait:'ask'}], plan:{timeline:[{},{}]},
    aning:{budget:{schedule:{reviewOnly:true,arrival:null,trips:[],treatmentDays:null}},
      world:{routes:[{wait:'ask',days:null},{wait:'other'}]},team:{timeline:[{},{}]},
      pricing:{references:[arrival,stay]}},
  }) as unknown as GeneratedReport
  const r=input()
  describeItinerary(r,'zh')
  const a=r.aning!
  assert.equal(a.budget.firstVisit,'抵达后约2–4天')
  assert.equal(r.plan.timeline?.[1].time,a.budget.firstVisit)
  assert.match(r.plan.duration,/4–8天/)
  assert.match(a.budget.course,/1–2天/)
  assert.equal(a.world.routes[0].wait,r.countries[0].wait)
  assert.equal(a.world.routes[1].wait,'other')
  assert.equal(a.world.routes[0].days,null)
  assert.equal(a.budget.schedule?.treatmentDays,null)
  const treatment=input()
  delete treatment.aning!.budget.schedule!.reviewOnly
  describeItinerary(treatment,'en')
  assert.match(treatment.aning!.budget.firstVisit,/2–4 days/)
  assert.equal(treatment.plan.duration,undefined)
  const wrong=input()
  wrong.aning!.pricing!.references![0]={...wrong.aning!.pricing!.references![0],url:stay.url}
  describeItinerary(wrong,'zh')
  assert.equal(wrong.aning!.budget.firstVisit,undefined)
})

test('international visits start on arrival, independent of surgery and appointment slots', async () => {
  const publisher = 'FENGLIN INTERNATIONAL MEDICAL SERVICES Medical Visa for Treatment in China. confirm hospital appointment. '
  const read = (row: string) => readReference('consultationArrival', async () => ({
    doc: publisher + row, checkedAt: new Date().toISOString(), digest: 'b'.repeat(64),
  }))
  const row = 'Arrive in China; first in-person consultation 2–5 days after arrival'
  assert.deepEqual((await read(row))?.planningDays, [2, 5])
  assert.equal(await read(row.replace('arrival', 'submitting records')), null)
  assert.equal(await read(row.replace('2–5','5–2')), null)
  assert.deepEqual(timeScope('consultationArrival', '脊柱外科', '融合术'), [])
})

test('unpriced treatment stays treatment when the exclusions concern another procedure',async()=>{
  const {budgetScope}=await import('./comparisonScope.js')
  for(const [item,standardNote] of [
    ['质子照射治疗费','含评估、定位、计划、照射与复查，不含手术与化疗'],
    ['Proton irradiation','Includes irradiation. Excludes surgery.'],
    ['Irradiação','Inclui irradiação. Não inclui cirurgia.'],
    ['Penyinaran','Termasuk penyinaran. Tidak termasuk operasi.'],
    ['Penyinaran','Merangkumi penyinaran. Tidak termasuk pembedahan.'],
  ]) {
    const medical=[{item:'放疗定位与计划',cny:[100,250]},{item,cny:null}]
    assert.equal(budgetScope({standard:'放疗评估与疗程',standardNote,medical}),'treatment')
    assert.equal(budgetScope({standard:'放疗评估与计划',standardNote:'仅评估与计划，不含照射',medical}),'planning')
  }
})

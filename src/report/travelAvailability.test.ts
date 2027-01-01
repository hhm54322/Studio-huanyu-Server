import test from 'node:test'
import assert from 'node:assert/strict'
import { availableStay, answerTravelWindow } from './travelAvailability.js'
import { describeHospitalCost } from './hospitalCosts.js'
import { assembleFaq, readFaq } from './writePatientGuide.js'
import { createMedicalLlmUsageMetrics, runWithMedicalLlmUsageMetrics, medicalLlmUsageTotals, recordRepair } from './medicalLlmProvider.js'
import { patientQuestions } from './patientQuestions.js'
import type { GeneratedReport } from './types.js'

test('time off belongs to the traveller, not the treatment or its bill',()=>{
  for(const [s,count,weeks]of [
    ['之前治疗半年，我想请十二天假，能安排好吗？',12,false],
    ['我只能在中国待两周，能看完吗？',2,true],
    ['去中国，我能请 ２０ 天的假。',20,false],
    ['I had treatment for six weeks. I can only stay 14 days in China.',14,false],
    ['Last injection five months ago. I can take a week off work.',1,true],
    ['The biopsy was last year, we have two weeks for the trip.',2,true],
    ['Could I do this in 8 days off work?',8,false],
  ] as const) assert.deepEqual(availableStay(s),{count,weeks},s)
  for(const s of ['化疗需要四周吗？','上次住院三周，四周后复查','在中国三周前做了检查','放疗要持续五周吗','我三周前请假做的检查',
    'Pain for three weeks, getting worse.', 'Had surgery 3 weeks ago. When can I work again?',
    'I have five weeks of treatment left.', 'I could get 2-3 weeks off work.',
    'I have 12 days off work or two weeks off work.', '一个月复诊一次，半年了',
    'I cannot take two weeks off work.', 'I had a week off steroids.', '上次请了两周假。'
  ])assert.equal(availableStay(s),undefined,s)
  assert(patientQuestions('I need to fly back again to finish it. How much is it?').some(v=>v.name==='visits'))
})

test('travel planning follows the selected stage in either language, never authorizes a flight or changes a charge',()=>{
  for (const [lang,labels] of [
    ['zh',['肺段切除手术','全髋关节置换','人工晶体手术','乳房切除手术','下颌种植修复','骨科门诊初诊','调强放疗']],
    ['en',['Segmentectomy','Hip replacement','Spinal fusion surgery','Lumpectomy','Dental implant','First consultation','Radiotherapy']],
  ] as const){
    for(const [i,standard]of labels.entries()){
      const data={aning:{budget:{standard,medical:[{item:standard,cny:[500,600]}],living:[],message:lang==='zh'?'先带现有资料。':'Bring available records.',
        guide:{faq:Array.from({length:7},()=>['',''])},stay:'',schedule:{reviewOnly:i===5,treatmentDays:i===6?[30,35]:null}},team:{duration:''}}} as unknown as GeneratedReport
      const b=data.aning.budget,before=structuredClone(b)
      const prompt=lang==='zh'?'我只能请10天假，能安排吗？':'I have ten days off work.'
      answerTravelWindow(data,lang,prompt)
      const once=structuredClone(b)
      answerTravelWindow(data,lang,prompt)
      assert.deepEqual(b,once)
      assert.deepEqual(b.medical,before.medical)
      assert.deepEqual(b.schedule,before.schedule)
      assert.match(b.guide!.faq[6][1],lang==='zh'?/10 天/:/10 days/)
      assert.match(b.message,i<4?/出院|discharge/i:i===4?/最终|restoration/:i===5?/初诊|consultation/:/疗程|course/)
    }
  }
})

test('an enquiry about an extra fee remains a question, never a confirmed surcharge or sentence fragment',()=>{
  for(const [lang,service,item]of [
    ['zh','影像复核','加急阅片'],['zh','单侧置换','假体升级'],['zh','质子治疗','定位'],
    ['en','Specialist visit','new scans'],['en','Radiotherapy','planning'],['en','Hip replacement','an implant'],
  ]as const) {
    const a={budget:{standard:service,medical:[{item:service,cny:[100,200]}]}} as unknown as GeneratedReport['aning']
    const zh=lang==='zh'
    for(const raw of (zh?['请问'+item+'是否另收费','能否确认'+item+'另计','先确认'+item+'是否',item+'是否另收费？']:
      ['Check whether '+item+' is charged separately','Can you confirm if '+item+' is extra','Ask if','Does this fee include '+item+'?'])){
      const card={fee:raw,feeLabel:zh?'可能另收费的项目':'Possible extra charges'} as GeneratedReport['aning']['team']['hospitals'][number]
      describeHospitalCost(card,a,lang)
      assert.equal(card.feeLabel,zh?'费用咨询':'Fees to ask about',raw)
      assert.match(card.fee,/[?？]$/)
      const first=card.fee
      describeHospitalCost(card,a,lang)
      assert.equal(card.fee,first)
    }
  }
})

test('preserve labelled answers and use an available itinerary without shifting a missing clinical question',async()=>{
  const q=['language','estimate','extras','matching','technology','followUp']
  const named=Object.fromEntries(q.map(key=>[key,{q:key+'?',a:key+'!'}]))
  const trip:[string,string]=['Travel?','Records and review']
  const pairs=q.map(k=>[k+'?',k+'!'])
  assert.deepEqual(readFaq(named,trip),[...pairs,trip])
  assert.deepEqual(readFaq(pairs,trip),[...pairs,trip])
  const gap={...named};delete gap.technology
  assert(!Array.isArray(readFaq(gap,trip)))
  for(const i of [0,1,2,3,4,5]){
    const others={...named}
    delete others[q[i]]
    const supplied:number[]=[]
    const restored=assembleFaq(others,trip,j=>{supplied.push(j);return [q[j]+'?',q[j]+'!']})
    assert.deepEqual(restored,[...pairs,trip])
    assert.deepEqual(supplied,[i])
  }
  const verbose={...named,matching:{q:'x'.repeat(101),a:'Full reply'},follow_up:named.followUp}
  delete (verbose as Record<string,unknown>).followUp
  assert.deepEqual(assembleFaq(verbose,trip,i=>i===3?['Which hospital?','Ask the team.']:undefined),
    [...pairs.slice(0,3),['Which hospital?','Ask the team.'],...pairs.slice(4),trip])
  for(const invalid of [undefined, {},{...gap,unrelated:'text'},pairs.slice(1)]){
    assembleFaq(invalid,trip,()=>{throw Error('cannot locate missing answer')})
  }
  const metrics=createMedicalLlmUsageMetrics()
  await runWithMedicalLlmUsageMetrics(metrics,async()=>{recordRepair('guide',['faq','family'])})
  assert.deepEqual(medicalLlmUsageTotals(metrics).repairs,{guide:1})
  assert.deepEqual(medicalLlmUsageTotals(metrics).guideRepairFields,[['faq','family']])
})

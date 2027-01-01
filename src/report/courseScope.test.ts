import test from 'node:test'
import assert from 'node:assert/strict'
import { reconcileInclusions, reconcilePackageFees } from './includedServices.js'
import { resourceFacts, timeScope } from './pricing/references.js'
import { scoringService } from './comparisonScope.js'
import { proposedCourse } from './travelAvailability.js'
import { companionCards, companionPlan } from './guideReview.js'
import { comparisonFromPlan } from './patientComparison.js'
import { readCards } from './guideCards.js'
import type { Budget, ReportContent } from './patientContext.js'
import { alignDischargeCosts } from './treatmentCharges.js'
import { recordsBeforeTreatment } from './serviceScope.js'
import { patientScope } from './pricing/patientScope.js'

test('sending records before travel and pricing a treatment are independent questions',()=>{
  for(const s of [
    '我能先把片子发过去看看吗？单侧关节置换手术加住院费用多少？',
    '手术住院大概要准备多少钱？能先发片子听听意见吗？',
    '想先把检查报告寄给医生看看。放疗全程预算大概多少？',
    'Can I send my MRI for review before I travel? How much is the surgery including the hospital stay?',
    'Can you review my CT before I travel? What would I pay for treatment in China?',
  ]){
    assert.equal(recordsBeforeTreatment(s),true,s)
    assert.equal(recordsBeforeTreatment(s,'second_opinion'),false)
  }
  for(const s of [
    '能不能先发片子听听意见？这个需要另付费吗？换关节手术要多少钱？',
    '能不能先把资料发过去？请分别估算初诊和手术费用。',
    '能不能先把影像发来看看？我想比较两种手术的价格。',
    '能先发病历听听意见吗？麻烦给两个治疗方案的预算。',
    '手术大概多少钱？能不能直接来院面诊？',
    'Can I send scans for a written opinion? What would treatment cost?',
    'Can I share my reports for review? Is that free? How much is surgery?',
    'Could I send my MRI in advance for review? What is the cost for a consultation and surgery?',
    'Can I send my scan for review before I travel? How much is it?',
  ])assert.equal(recordsBeforeTreatment(s),false,s)
})

test('expanded exclusions go in the existing reminder, keeping other conditions and the original billing rows',()=>{
  for(const [lang,short,details,extra] of [
    ['zh','特殊耗材、出院后用药和复查按需另计。',['术中特殊耗材或器械加收','出院后用药与复查'],'急诊处置'],
    ['en','Special supplies and follow-up cost extra.',['Special supplies during surgery','follow-up after discharge'],'emergency care']
  ] as const){
    const data={budget:{standard:'Procedure',medical:[],living:[],reminders:['Basis','Factors',short],
      extras:details.map(item=>({item,note:item,cny:null,billing:'conditional'}))}} as unknown as ReportContent
    const more=structuredClone(data)
    more.budget.reminders[2]+=extra
    patientScope(data,lang)
    const joined=data.budget.reminders[2].toLowerCase()
    for(const s of details)assert(joined.includes(s.toLowerCase()))
    assert(!joined.includes(short.toLowerCase()))
    patientScope(more,lang)
    assert(more.budget.reminders[2].includes(extra))
  }
})

test('only shorten the label for a discharge medication when the bill documents that boundary',()=>{
  for(const lang of ['en','zh'] as const){
    const zh=lang==='zh'
    const item=zh?'术后用药及复查':'Postoperative medications and follow-up'
    const note=zh?'出院后用药和复查另计。':'Medicines after discharge are extra.'
    const reminder=zh?'术后用药及复查费用另计。':'Postoperative medications and follow-up cost extra.'
    const standardNote=zh?'含住院期间常规检查和用药。':'Includes routine inpatient tests and medicines.'
    const data={standardNote,medical:[{item:'Operation',cny:[200,400],note:''}],
      extras:[{item,note,cny:null}],reminders:[reminder],patientReminders:[reminder]} as unknown as Budget
    for(const patch of [{note:''},{note:'请先咨询医生。'},{cny:[20,40]}]){
      const original=structuredClone(data)
      Object.assign(original.extras![0],patch)
      const copy=structuredClone(original)
      alignDischargeCosts(copy,lang)
      assert.deepEqual(copy,original)
    }
    alignDischargeCosts(data,lang)
    assert.match(data.extras![0].item,/出院后|after discharge/i)
    assert.match(data.reminders[0],/出院后|after discharge/i)
    assert.deepEqual(data.patientReminders,data.reminders)
    assert.equal(data.standardNote,standardNote)
    const once=structuredClone(data)
    alignDischargeCosts(data,lang)
    assert.deepEqual(data,once)
  }
})

const row=(item:string,note:string,cny:[number,number]=[100,200])=>({item,note,cny,billing:'separate' as const})
test('a course price excludes contingent per-visit charges from the sum even when the returned label says separate',()=>{
  const base=row('Complete outpatient radiotherapy course including target delineation and plan verification','One complete course.',[42000,68000])
  const fees=[base,
    row('Planning and target delineation','Charged once if the hospital bills planning separately.'),
    row('Image guidance during treatment','Charged per image when the clinic does not include guidance in the fee.'),
    row('On-treatment clinic reviews','Charged per visit if the hospital charges reviews separately from treatment.')]
  const b={medical:fees,standardNote:'Includes routine on-treatment reviews.',extras:[]}
  assert(reconcilePackageFees(b,'en'))
  assert.deepEqual(b.medical,[base])
  assert.equal(b.extras.length,1)
  assert.deepEqual((b.extras as Budget['medical']).map(r=>[r.item,r.cny]),[['Image guidance during treatment',null]])
  assert(!reconcilePackageFees(b,'en'))
})

test('an explicit bundle does not absorb mandatory services, repeat visits, or independently priced units',()=>{
  for(const [lang,first,second,third] of [
    ['zh',row('住院手术整项（含麻醉）','住院手术按整项计费。'),row('设备使用费','仅在医院单独收费时发生。'),row('术后复诊','本次手术不含复诊，两次单独计费。')],
    ['en',row('Surgical package including anaesthesia','One admission.'),row('Equipment fee','Billed only if the hospital charges for equipment separately.'),row('Additional review','Charged for the extra visit after discharge.')],
  ] as const){
    const b={medical:[first,second,third],standardNote:'',extras:[]}
    assert(reconcilePackageFees(b,lang))
    assert.deepEqual(b.medical,[first,third])
    const unit={medical:[row('Delivery per session','Per visit.'),second],standardNote:'',extras:[]}
    assert(!reconcilePackageFees(unit,lang))
    assert.equal(unit.medical.length,2)
  }
  const lines=[row('Surgical package including anaesthesia','One admission.'),row('Anaesthesia','During surgery.'),row('Repeat anaesthesia','For a separate procedure.')]
  assert(reconcileInclusions(lines,'en'))
  assert.deepEqual(lines.map(r=>r.item),['Surgical package including anaesthesia','Repeat anaesthesia'])
})

test('evidence follows the delivered modality and disease, never an alternative, preliminary plan or unrelated site',()=>{
  const standard='External beam radiotherapy course'
  const forRow=(item:string)=>scoringService({standard,medical:[{item,cny:[35000,62000]}]}).standard
  assert.match(forRow('Outpatient IMRT delivery and verification'),/IMRT/)
  assert.doesNotMatch(forRow('IMRT planning only'),/IMRT/)
  assert.doesNotMatch(forRow('Course excluding IMRT delivery'),/IMRT/)
  assert.deepEqual(resourceFacts('szHeadNeckImrt','Tonsillar carcinoma','IMRT delivery'),['institution'])
  assert.deepEqual(resourceFacts('szHeadNeckImrt','鼻咽癌','调强放射治疗'),['institution'])
  assert.deepEqual(resourceFacts('szHeadNeckImrt','乳腺癌','调强放疗'),[])
  assert.deepEqual(resourceFacts('szHeadNeckImrt','口咽癌','质子放疗'),[])
  assert.deepEqual(timeScope('headNeckExternalTime','Cancer of the right tonsil',standard),['course','cadence'])
  assert.deepEqual(timeScope('headNeckExternalTime','鼻咽癌','IMRT'),[])
  assert.deepEqual(timeScope('headNeckExternalTime','口咽癌','质子放疗'),[])
})

test('time away requires a proposed course, the same plan, and supporting evidence',()=>{
  const plan='Six-week course of external beam radiotherapy'
  assert.equal(proposedCourse('My doctor suggested six weeks of radiation.',plan,[4,7]),6)
  assert.equal(proposedCourse('医生推荐做五周放疗。','五周外照射放疗',[4,7]),5)
  for(const s of ['I finished six weeks of radiotherapy.','Radiation was suggested. I can take six weeks off work.','Seven weeks of radiotherapy.','Radiotherapy ended 6 weeks ago.'])
    assert.equal(proposedCourse(s,plan,[4,7]),undefined)
  assert(!proposedCourse('I was offered a six-week radiation course.',plan,[2,5]))
})

test('companion notes and comparison use the submitted plan without inventing care or another price',()=>{
  const daily='Help keep a record of which movements make it harder to walk.'
  const b={standard:'Hip surgery',medical:[{item:'Hip surgery',cny:[300,600]}],
    planComparison:'An initial consultation can help decide whether surgery is appropriate.',
    alternative:'Initial consultation',disease:'Hip arthritis'}
  const home={country:'China',currency:'CNY',method:b.standard}
  const row={country:'United States',currency:'USD',method:b.standard}
  const data={budget:b,team:{family:daily},world:{routes:[home,home,row]}} as unknown as ReportContent
  assert.equal(companionPlan(data,'en')?.[1][1],daily)
  assert.equal(companionPlan(data,'zh'),undefined)
  for(const atHome of ['家人可记录每天症状的变化，方便复诊时医生了解情况。','记下医生交代的事项，陪同走动，留意行动变化。']){
    data.team.family=atHome
    assert.equal(companionPlan(data,'zh')?.[1][1],atHome)
  }
  for(const [lang,notes] of [
    ['en',"You can help by noting the specialist's advice and questions during the visit."],
    ['zh','面诊时请帮忙记下医生的建议，回家再一起讨论。'],
  ] as const){
    data.team.family=notes
    const cards=companionPlan(data,lang)!
    assert.equal(cards[0][1],notes)
    assert.match(cards[1][1],/餐食|meals/)
  }
  data.team.family='Guaranteed cure if you follow these directions.'
  assert.equal(companionPlan(data,'en'),undefined)
  const comparison=comparisonFromPlan(data,'en')
  assert.equal(comparison?.length,3)
  assert.match(comparison![1],/China.+Cleveland Clinic/)
  assert.match(comparison![2],/at the initial consultation.*findings.*cost/i)
  assert.doesNotMatch(comparison![2],/worth considering/)
  assert.doesNotMatch(comparison!.join(' '),/300|600|cheaper|faster/)
  row.currency='JPY'
  assert.equal(comparisonFromPlan(data,'en'),undefined)
})

test('each companion card remains paired, including when one response exceeds the field limit',()=>{
  const data={team:{family:'Help with meals and travel between appointments.'}} as ReportContent
  const value=readCards('family',{
    rest:{heading:'Rest',body:['Take breaks.','Take turns.']},at_visit:{title:'At the visit',advice:'Write down the follow-up plan.'},
    daily:{title:'Care',advice:'x'.repeat(385)},
  })
  const cards=companionCards(value,data,'en') as string[][]
  assert.deepEqual(cards[0],['At the visit','Write down the follow-up plan.'])
  assert.equal(cards[1][1],data.team.family)
  assert.deepEqual(cards[2],['Rest','Take breaks. Take turns.'])
  const invalid=[['Visit','Record questions.'],['Tips','Ask the clinic.']]
  assert.equal(companionCards(invalid,data,'en'),invalid)
})

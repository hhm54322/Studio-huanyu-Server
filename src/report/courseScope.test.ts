import test from 'node:test'
import assert from 'node:assert/strict'
import { reconcileInclusions, reconcilePackageFees } from './includedServices.js'
import { resourceFacts, timeScope } from './pricing/references.js'
import { scoringService } from './comparisonScope.js'
import { proposedCourse } from './travelAvailability.js'
import { companionCards } from './guideReview.js'
import { readCards } from './guideCards.js'
import type { Budget, ReportContent } from './patientContext.js'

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

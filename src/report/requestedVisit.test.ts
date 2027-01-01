import assert from 'node:assert/strict'
import test from 'node:test'
import { caseFacts, markerConflict } from './caseFacts.js'
import { assessmentRequested, sectionConflict, separateVisitAndTreatment, treatmentBudgetRequested } from './serviceScope.js'
import { selectRequestedVisit } from './requestedVisit.js'
import { budgetScope } from './comparisonScope.js'
import type { Budget } from './patientContext.js'

test('the price question can target a review even when surgery was advised, deferred or never performed',()=>{
  for(const text of [
    '检查提示肿块。还没动过手术。建议开刀。先不安排治疗，光这趟看诊和补查大概花多少？',
    '医生说可能要手术。现在只看一下门诊和必要检查，需要多少钱？',
    '想带片去问问意见，暂时不做手术。初诊和复查要花多少钱？',
    '我的医生建议手术。这次先不做，只想咨询和检查，要花多少钱？',
    'They advised a knee replacement. I just need a review of my scans and possible tests. What is the cost?',
    'The surgeon mentioned an operation. We are not booking surgery. How much is the specialist consultation?',
    'I have not had surgery. I only want another opinion for now. What should I budget for this visit?',
  ]){
    assert(assessmentRequested(text),text)
    assert(!treatmentBudgetRequested(text),text)
    assert(!separateVisitAndTreatment(text),text)
    assert(sectionConflict('budget',{standard:'手术',medical:[{item:'手术费'}]},text))
  }
})

test('bind the amount to the requested service across narrative, visits and treatment options',()=>{
  for(const s of [
    'We were offered an operation and radiotherapy. What would a first visit cost?',
    'My specialist discussed surgery and medication. What would I pay for that consultation?',
    'They mentioned chemotherapy and surgery. Can I get a second opinion? Would that visit cost much?',
    '医生提到手术和放疗，暂时拿不定主意。想请专科医生再看看，初诊费多少？',
    'My dentist suggested implants. What would we pay for an assessment?',
  ]){
    assert(assessmentRequested(s),s)
    assert(!treatmentBudgetRequested(s),s)
  }
  for(const s of [
    'What should we expect to pay for a hip replacement including the hospital stay?',
    'Could I have dental implants? What will I be charged for the treatment?',
    'One dentist mentioned All on 6. What would we pay for that in China?',
    'What would it cost to have All‑on‑4 in one jaw?',
    'What will the specialist visit cost? What would I pay for surgery as well?',
  ]){
    assert(treatmentBudgetRequested(s),s)
    assert(!assessmentRequested(s),s)
  }
})

test('a deferred booking is distinct from a request for an estimate of treatment',()=>{
  for(const text of [
    '还没做过手术，想了解手术费。','还没决定，想咨询换膝盖要多少钱？','看诊后再说，暂时不安排手术，手术要花多少钱？',
    'The surgeon suggested treatment. I am not ready for surgery. How much would the operation cost?',
  ]){
    assert(treatmentBudgetRequested(text),text)
    assert(!assessmentRequested(text),text)
  }
  for(const s of ['这次只看门诊，请把门诊和手术费用分别估算。','Please price the appointment, consultation and surgery separately.'])
    assert(separateVisitAndTreatment(s),s)
})

test('distinguish a possible finding, a negative surgical history and a site-specific marker from a diagnosis or planned care',()=>{
  const f=caseFacts('影像考虑低级别胶质瘤。没动过手术。先不安排手术。')
  assert.deepEqual(f.suspected,['glioma'])
  assert.deepEqual(f.reported,[])
  assert.deepEqual(f.notReceived,['surgery'])
  assert.deepEqual(f.requested,[])
  assert.deepEqual(caseFacts('MRI suspicious for a meningioma.').suspected,['meningioma'])
  assert.deepEqual(caseFacts('考虑做乳腺癌手术。').suspected,[])
  const pathology=caseFacts('Biopsy shows squamous cell carcinoma of the left tonsil, p16 positive.')
  assert.deepEqual(pathology.reported,['oropharynx'])
  assert.deepEqual(pathology.stage,[])
  assert.deepEqual(pathology.markers,['p16 positive'])
  assert(markerConflict('p16+','P16 negative'))
})

test('a separate appointment keeps its own charge and cannot inherit inpatient extras or price a formal opinion',()=>{
  const original={standard:'关节置换手术',standardNote:'含手术住院',medical:[{item:'关节置换手术费',cny:[50000,85000]}],
    alternative:'骨科专科初诊',alternativeDescription:'门诊评估',alternativeCny:[500,1200],alternativeBasis:'independent',
    alternativeNote:'包括问诊与阅片，新增检查另付费。',extras:[{item:'术中影像',cny:null},{item:'膝部磁共振检查',cny:[600,900]}],
    schedule:{continuous:true,trips:[],treatmentDays:[5,8]}} as unknown as Budget
  const request='一位医生建议手术，我想先带资料看诊，暂不安排手术。只看门诊要花多少钱？'
  const b=structuredClone(original)
  assert(selectRequestedVisit(b,'zh',request))
  assert.deepEqual(b.medical.map(r=>[r.item,r.cny]),[['骨科专科初诊',[500,1200]]])
  assert.equal(budgetScope(b),'consultation')
  assert.equal(b.alternativeCny,null)
  assert.deepEqual(b.extras?.map(r=>[r.item,r.cny]),[['膝部磁共振检查',null]])
  assert.equal(b.schedule!.treatmentDays,null)
  for(const [question,override] of [[request,{alternativeCny:null}],[request,{alternativeBasis:'basePlus'}],
    ['做手术要花多少钱？',{}],['只想要一份书面第二意见，先不安排手术，门诊费算在里面吗？',{}]] as const){
    const other={...structuredClone(original),...override}
    assert(!selectRequestedVisit(other,'zh',question))
    assert.deepEqual(other.medical,original.medical)
  }
})

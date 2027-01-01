import { assessmentRequested, interventionCharge, operationService, visitCharge } from './serviceScope.js'
import { budgetScope, evaluationOnly, opinionService, requestedOpinion } from './comparisonScope.js'
import { triageOnly, type Budget } from './patientContext.js'
import { recoverPurpose } from './clinicalPurpose.js'
import { clearUnsupportedOffer, outsideService } from './patientComparison.js'
import type { GeneratedReport } from './types.js'
import type { ArchiveIntake } from './archiveReadiness.js'
import { restoreTests } from './pricing/examScope.js'

// If both services were estimated independently but the writer picked the
// wrong visit, keep the complete quote for the requested visit. Never infer
// a consultation cost from an admission, an add-on, or a different hospital.
const workup=/查体|化验|检查|检测|影像|扫描|磁共振|核磁|超声|成像|心电图|血常规|阅片|\b(?:[a-z-]+ (?:test|scan)s?|MRI|CT|X-ray|ultrasound|imaging|ECG|bloodwork)\b/i
const later=/术中|术后|术前|病房|住院|出院|康复|麻醉|用药|并发症|活检|手术费|放疗|化疗|预交金|病理切片|implant|surg(?:ery|ical)|post[- ]?op|pre[- ]?op|intraoperative|admission|inpatient|biopsy|ana?esthe|rehabilitation|complication|after treatment/i

export function selectRequestedVisit(b:Budget,lang:'zh'|'en',request:string,careNeed?:string|null){
  if(!assessmentRequested(request)||budgetScope(b)!=='treatment'||b.alternativeBasis!=='independent'||
      !b.alternativeCny?.[0]||!b.alternativeNote||!evaluationOnly(b.alternative)||!visitCharge(b.alternative)||
      !b.medical.some(row=>interventionCharge(row.item)))return false
  const note=b.alternativeNote, title=b.alternative
  if(requestedOpinion(request,careNeed)&&!opinionService.test(title))return false
  const zh=lang==='zh'
  const checks=(b.extras??[]).filter(x=>workup.test(x.item)&&!later.test(x.item)&&!interventionCharge(x.item))
  // A check previously listed under an admission is not a tariff for a
  // stand-alone outpatient check, even when the test names coincide.
  const names=checks.slice(0,3).map(x=>x.item).join(zh?'、':', ')
  const question=zh
    ? '先请医生判断已有资料能否回答你的问题。'+(names?'如需'+names+'，请先问清各项费用和出结果的时间。':'如需补查，先问清检查费和出结果的时间。')
    : 'Ask whether your existing records are enough. '+(names?'If the specialist suggests further tests such as '+names+', check the fees and when results will be ready.':'If tests are needed, check fees and when results will be ready.')
  const scope=zh?'本次先看门诊、听取专科意见。需要哪些补查取决于医生对已有资料的判断。'
    :'This visit is for a specialist opinion. The clinician can decide whether additional tests will help after reviewing your records.'
  const excluded=zh?'如需进一步治疗，医生会另行说明选择和费用。':'Any subsequent treatment would be planned and priced separately.'
  b.standard=title
  b.standardNote=note
  b.standardDescription=b.alternativeDescription||scope
  b.medical=[{item:title,note,cny:b.alternativeCny,billing:'separate'}]
  b.extras=checks.map(x=>({item:x.item,cny:null,billing:'conditional',note:zh?'医生认为需要时再安排。':'Only if the clinician recommends it.'}))
  b.alternativeCny=null
  b.alternativeBasis='variable'
  b.alternative=zh?'按需补充检查':'Additional testing if needed'
  b.alternativeDescription=scope
  b.alternativeNote=question
  b.singlePlan=true
  b.planComparison=scope
  const followUp=zh?'若检查结果在初诊后才出来，预约时问清是否要另挂复诊号、是否收取解读费。'
    :'If results come back after the appointment, ask whether a follow-up visit or results review carries a separate fee.'
  b.reminders=[note,followUp,excluded]
  b.patientReminders=[...b.reminders]
  b.costAdvice=question
  delete b.imrtSessions
  if(b.schedule){
    delete b.schedule.reference
    delete b.schedule.planningOnly
    b.schedule.reviewOnly=true
    b.schedule.treatmentDays=null
    b.schedule.trips=[]
    b.schedule.continuous=false
  }
  return true
}

export function restoreRequestedVisit(report:GeneratedReport,lang:string,request:string,input?:ArchiveIntake){
  const {budget:b,world,team,alert,pricing}=report.aning
  if((lang!=='en'&&lang!=='zh')||alert||triageOnly(b)||input?.visitPurpose==='premium_checkup'||
    pricing?.budgetBasis?.source||pricing?.screeningExample||pricing?.consultationPair)return false
  const exams=!input?.hasRecords&&restoreTests(report.aning,lang,request)
  if(!exams&&!selectRequestedVisit(b,lang,request,input?.careNeed))return false
  const zh=lang==='zh'
  b.message=exams?b.standardDescription!:recoverPurpose(b,lang,line=>later.test(line)||/费用|报价|手术费|cost|price|fees?/i.test(line))||b.planComparison!
  if(!exams)b.next=zh?'可以把已有资料和最想解决的问题发给我们，我们会帮你核对接诊科室、门诊费用和检查安排。'
    :'Send us the records you have and what you want to clarify. We can check the department, visit fee and possible tests.'
  b.course=exams?b.standard:zh?'专科初诊与意见复核':'Consultation and review'
  if(exams||!b.uncertainty||later.test(b.uncertainty))b.uncertainty=b.costAdvice
  if(b.guide){
    b.guide.courseTitle=b.course
    if(exams)b.guide.captions[0]=b.standard
    for(const i of [1,2,4,6])b.guide.faq[i]=['','']
  }
  const focus=zh?'请医生比较不同建议的依据，说明哪些检查结果会改变下一步选择。'
    :'Ask the specialist to compare prior advice and explain which findings would change the next step.'
  team.advancedQuestion=zh?'这次门诊能帮我判断什么？':'What can the specialist clarify at this visit?'
  team.advancedAnswer=b.standardDescription||focus
  team.costFactors=zh?'提供检查日期和已有结果，有助于医生判断哪些资料可以沿用，减少重复检查的开支。'
    :'Share the dates and results of previous tests so the specialist can see which ones may still be useful and avoid unnecessary repeats.'
  team.duration=zh?'预约时确认阅片或看诊时间，若要补查，问清何时能看结果、回国后能否远程复诊。'
    :'Confirm the visit date and ask when results can be discussed and whether you can follow up remotely.'
  for(const h of team.hospitals){
    h.fee=h.feeLabel=''
    if(h.fit&&(later.test(h.fit)||operationService.test(h.fit)))h.fit=b.standardDescription||b.planComparison!
    if(h.choiceSummary&&(later.test(h.choiceSummary)||operationService.test(h.choiceSummary)))h.choiceSummary=''
  }
  world.interpretation=[b.costAdvice,focus,team.advancedAnswer]
  world.waitSummary=''
  for(const [i,row] of world.routes.entries()){
    clearUnsupportedOffer(row)
    delete row.visitQuote
    const service=i%2?b.alternative:b.standard
    row.method=i<2?service:outsideService(service,true,i%2===1,lang)
    if(i===0){row.local=exams?null:b.medical[0].cny;row.currency='CNY'}
  }
  report.advantages=[{label:b.standard,value:b.standardNote}]
  report.concerns=[{concern:team.advancedQuestion,solution:team.advancedAnswer}]
  if(report.plan)report.plan.duration=team.duration
  report.treatment=b.message
  return true
}

import {alignEstimateNarrative} from './pricing/estimateNarrative.js'
import {renderSeparateQuote} from './pricing/planView.js'
import {explainCellVisit} from './pricing/cellVisit.js'
import {alignBillNarrative,alignTreatmentCharges,alignMedicationWindow} from './treatmentCharges.js'
import {showStudyPhase,showStudyOutcome} from './studyPhase.js'
import { reconcileDecision } from './decisionIntegrity.js'
import { clarifySelfPayChannel } from './serviceScope.js'
import { consultationFocus } from './knowledgeScope.js'
import { alignTopicEnquiry } from './selectionOnly.js'
import type { ArchiveIntake } from './archiveReadiness.js'
import { safetyAdvice } from './clinicalPurpose.js'
import { alignCarePlan, alignDecisionFacts } from './carePlan.js'
import { applyScreeningMenu } from './screening.js'
import { alignComparison } from './patientComparison.js'
import { alignProviders } from './providerGuidance.js'
import { alignIncludedCharges } from './patientCostText.js'
import { completeGuide } from './guideReview.js'
import { syncBillingSummary } from './billingNotes.js'
import { showVisitAtClinic } from './pricing/visitExample.js'
import { explainPair } from './pricing/consultationPair.js'
import { alignOrderGuidance } from './pricing/orderGuidance.js'
import { explainPublishedCourse } from './pricing/publishedCourse.js'
import { describeService } from './pricing/serviceGuide.js'
import { explainEpisode } from './archiveEstimates.js'
import { particleQuestion } from './pricing/courseBudget.js'
import { edentulousSite, extraction } from './implantSite.js'
import { alignTravelParty } from './pricing/living.js'
import { answerTravelWindow } from './travelAvailability.js'
import { alignVisitRecords } from './visitRecords.js'
import { patientLanguage, triageOnly, visitStage } from './patientContext.js'
import type { Evidence } from './pricing/catalog.js'
import type { GeneratedReport } from './types.js'

// The introduction and the labelled explanation are adjacent on both
// screen and paper. Omit only a description already given in full. Keep
// separate options and any distinct qualification in the original wording.
export function compactPlanExplanation(b:Pick<GeneratedReport['aning']['budget'],
    'standardDescription'|'planComparison'|'message'|'singlePlan'|'alternativeCny'>) {
  if(!b.singlePlan||b.alternativeCny||!b.standardDescription)return
  const clean=(text?:string)=>text?.replace(/\s+/gu,' ').trim()??''
  const detail=clean(b.standardDescription)
  const introduction=clean(b.message)
  const start=introduction.indexOf(detail)
  const repeated=start>=0&&(start===0||/[。！？.!?]$/u.test(introduction.slice(0,start).trimEnd()))&&
    (start+detail.length===introduction.length||/[。！？.!?]$/u.test(detail))
  if(detail&&(detail===clean(b.planComparison)||repeated))delete b.standardDescription
}

// Both newly generated and reopened reports use these same sections, after
// localization, evidence matching, cost reconciliation and itinerary planning.
export function applyPatientContent(report: GeneratedReport, locale: string, volumes?: Evidence['volumes'], request=report.need,
  input?: ArchiveIntake, references: NonNullable<Evidence['references']>=[]) {
  if (patientLanguage(locale) && !triageOnly(report.aning.budget)) {
    const b=report.aning.budget
    if(locale==='zh'||locale==='en')alignVisitRecords(report,locale,request||'')
    if((locale==='zh'||locale==='en')&&!report.aning.alert)
      alignDecisionFacts(report.aning,locale,request||'',input?.hasRecords)
    const safety=safetyAdvice(b.message,locale)
    const enquiry=alignTopicEnquiry(report,locale,input)
    // A broad label from an initial assessment must not erase the requested
    // specialty. An exact intake title can supply the subject, never a diagnosis.
    if (!enquiry && !report.aning.alert && !input?.hasRecords && visitStage(b)==='consultation') {
      const title=consultationFocus(request || '',b.disease,locale)
      if (title && title!==b.disease) report.disease=b.disease=title
    }
    const executive=report.aning.pricing?.screeningExample
    if(!executive)applyScreeningMenu(report,locale,request,input?.dateOfBirth)
    alignIncludedCharges(b.medical,locale)
    if (clarifySelfPayChannel(b,locale))
      for (const row of report.aning.world.routes.slice(0,2)) if (row.scores) row.scores[0]=null
    alignTreatmentCharges(report,locale)
    alignComparison(report, locale)
    alignProviders(report, locale, volumes, input?.dateOfBirth)
    completeGuide(report.aning, locale)
    alignCarePlan(report, locale, request, enquiry)
    explainPair(report.aning,locale)
    showVisitAtClinic(report,locale,references)
    reconcileDecision(report,locale,request)
    if(locale==='zh'||locale==='en'){
      alignTravelParty(b,locale,request)
      alignBillNarrative(b,locale)
      alignEstimateNarrative(b,locale,report.aning.pricing)
      alignMedicationWindow(b,locale)
    }
    showStudyPhase(report,locale,references,request,input?.dateOfBirth,input?.gender)
    showStudyOutcome(report,locale,references,request,input?.dateOfBirth)
    if(locale==='zh'||locale==='en') {
      // Historical titles can already say "estimate". Preserve the charge
      // label and amount while avoiding a second verb in the introduction.
      if(b.message && locale==='zh')b.message=b.message.replace(/按“([^”\n]+)估算”估算/g,'按“$1”估算')
      // The archive refresh may only contain appointment references. Keep
      // the checked clinical sources saved with the plan, preferring updates.
      answerTravelWindow(report,locale,request||'',[...references,...(report.aning.pricing?.references??[])])
      explainPublishedCourse(report,locale)
      explainCellVisit(report,locale,request||'',references,input?.dateOfBirth)
      describeService(report,locale)
      explainEpisode(report.aning,locale,request||'')
      alignOrderGuidance(report,locale,request||'')
      particleQuestion(report.aning,locale,request||'')
      if(!input?.hasRecords&&!report.aning.alert&&visitStage(b)==='consultation')
        renderSeparateQuote(b,locale,request||'',input?.dateOfBirth)
      compactPlanExplanation(b)
      if(edentulousSite(request||'',b.standard)){
        for(const role of report.aning.team.roles??[]){
          if(extraction.test(role.description)&&/拔牙|种植|口腔外科|implant|oral surg/iu.test(role.title+' '+role.description)){
            role.description=locale==='zh'?'评估骨量，规划植体的位置和手术步骤。':'Review bone support and plan implant placement and surgical steps.'
          }
        }
      }
    }
    if(executive)applyScreeningMenu(report,locale,request,input?.dateOfBirth,input)
    if(safety&&!b.message?.toLowerCase().includes(safety.toLowerCase().slice(0,-1)))b.message+='\n'+safety
  }
  if(locale==="zh"||locale==="en")alignTravelQuestion(report,request||"")
  syncBillingSummary(report)
}

// Only normalize the patient's side of the conversation. Addresses,
// referral centres and centre-specific itineraries must keep their cities.
export function alignTravelQuestion(report:GeneratedReport,request:string){
  if(!/来华|在中国|留在国内|在国内|中国境内|留在中国|\b(?:in|to|throughout|leave) (?:mainland )?China\b/i.test(request))return
  const {team,budget}=report.aning
  const cities=new Set((team.hospitals??[]).map(h=>h.city?.trim()).filter(Boolean))
  const places=[['北京','Beijing','京'],['上海','Shanghai','沪'],['广州','Guangzhou','穗'],['深圳','Shenzhen','深'],
    ['成都','Chengdu','蓉'],['杭州','Hangzhou','杭'],['天津','Tianjin','津'],['武汉','Wuhan','汉']]
  for(const city of cities){
    if(/^[\p{Script=Han}]{2,8}$/u.test(city)&&!places.some(p=>p.includes(city)))places.push([city,'',''])
    if(/^[A-Za-z]{3,24}$/u.test(city)&&!places.some(p=>p.includes(city)))places.push(['',city,''])
  }
  const clean=(line:string)=>{
    let value=line
    for(const [cn,en,abbr] of places){
      if((cn&&request.includes(cn))||(abbr&&request.includes('留'+abbr))||(en&&request.toLowerCase().includes(en.toLowerCase())))continue
      if(abbr)value=value.replaceAll('留'+abbr,'留在中国')
      if(cn)value=value.replace(new RegExp('(留在|待在|逗留在|停留在|住在)'+cn+'市?(?!医院|大学|协和|市第)','g'),'$1中国')
      if(en)value=value.replace(new RegExp('\\b((?:stay|staying|remain|remaining|wait|waiting|be) in )'+en+'\\b(?! (?:hospital|university|clinic|centre|center))','gi'),'$1China')
    }
    return value
  }
  for(const key of ['upgradeIntro','advancedQuestion'] as const)if(team[key])team[key]=clean(team[key])
  for(const entry of report.concerns??[])entry.concern=clean(entry.concern)
  for(const pair of budget.guide?.faq??[])pair[0]=clean(pair[0])
}

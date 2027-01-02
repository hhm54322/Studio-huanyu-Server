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
      explainCellVisit(report,locale,request||'',references)
      describeService(report,locale)
      explainEpisode(report.aning,locale,request||'')
      alignOrderGuidance(report,locale,request||'')
      particleQuestion(report.aning,locale,request||'')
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
  syncBillingSummary(report)
}

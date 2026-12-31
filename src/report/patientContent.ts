import { alignTopicEnquiry } from './selectionOnly.js'
import type { ArchiveIntake } from './archiveReadiness.js'
import { safetyAdvice } from './clinicalPurpose.js'
import { alignCarePlan } from './carePlan.js'
import { applyScreeningMenu } from './screening.js'
import { alignComparison } from './patientComparison.js'
import { alignProviders } from './providerGuidance.js'
import { completeGuide } from './guideReview.js'
import { syncBillingSummary } from './billingNotes.js'
import { explainPair } from './pricing/consultationPair.js'
import { patientLanguage, triageOnly } from './patientContext.js'
import type { Evidence } from './pricing/catalog.js'
import type { GeneratedReport } from './types.js'

// Both newly generated and reopened reports use these same sections, after
// localization, evidence matching, cost reconciliation and itinerary planning.
export function applyPatientContent(report: GeneratedReport, locale: string, volumes?: Evidence['volumes'], request=report.need, input?: ArchiveIntake) {
  if (patientLanguage(locale) && !triageOnly(report.aning.budget)) {
    const b=report.aning.budget
    const safety=safetyAdvice(b.message,locale)
    const enquiry=alignTopicEnquiry(report,locale,input)
    const executive=report.aning.pricing?.screeningExample
    if(!executive)applyScreeningMenu(report,locale,request,input?.dateOfBirth)
    alignComparison(report, locale)
    alignProviders(report, locale, volumes)
    completeGuide(report.aning, locale)
    alignCarePlan(report, locale, request, enquiry)
    explainPair(report.aning,locale)
    if(executive)applyScreeningMenu(report,locale,request,input?.dateOfBirth,input)
    if(safety&&!b.message?.toLowerCase().includes(safety.toLowerCase().slice(0,-1)))b.message+='\n'+safety
  }
  syncBillingSummary(report)
}

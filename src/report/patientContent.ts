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
export function applyPatientContent(report: GeneratedReport, locale: string, volumes?: Evidence['volumes'], request=report.need, birth?: string|null) {
  if (patientLanguage(locale) && !triageOnly(report.aning.budget)) {
    const b=report.aning.budget
    const safety=safetyAdvice(b.message,locale)
    applyScreeningMenu(report,locale,request,birth)
    alignComparison(report, locale)
    alignProviders(report, locale, volumes)
    completeGuide(report.aning, locale)
    alignCarePlan(report, locale, request)
    explainPair(report.aning,locale)
    if(safety&&!b.message?.toLowerCase().includes(safety.toLowerCase().slice(0,-1)))b.message+='\n'+safety
  }
  syncBillingSummary(report)
}

import {documentedIntervals} from './courseEvidence.js'
import { withoutVisitScore } from './visitScore.js'
import { assessmentRequest } from './archiveAssessment.js'
import { scoringService } from './comparisonScope.js'
import { consultationTopic } from './consultationTopics.js'
import { briefSpecialty, requestedSpecialty, serviceInquiry } from './briefCatalogue.js'
import type { Evidence } from './pricing/catalog.js'
import { readiness } from './readiness.js'
import type { GeneratedReport } from './types.js'

type References = NonNullable<Evidence['references']>
export type ArchiveIntake = {
  hasRecords?: boolean
  insurance?: string|null
  expectedTreatmentTime?: string|null
  gender?: string | null
  dateOfBirth?: string | null
  visitPurpose?: string | null
  chiefComplaint?: string | null
  careNeed?: string | null
  careNeedOther?: string | null
}

// Use the submitted request. Never import a diagnosis, specialty or treatment
// from an alternative, the hospital list, a translated paragraph or a test case.
export function scoreRequest(raw: unknown, input?: ArchiveIntake) {
  const r = raw as GeneratedReport | undefined
  const b = r?.aning?.budget
  // The old form could preselect an oncology specialty for a symptom-
  // only enquiry. Its list of facilities cannot support a treatment score.
  const symptomOnly=/^症状评估（([^）]+)咨询）$/.exec(b?.disease || '')?.[1]
  const basis = b?.scoreBasis
  if (!b?.standard || r?.aning?.alert || (basis && 'status' in basis &&
      (basis.status==='urgent'||basis.status==='mismatch'))) return
  const chiefComplaint = (input?.chiefComplaint ?? r?.need ?? '').trim()
  const careNeedOther = input?.careNeedOther?.trim() ?? ''
  const complaint = [chiefComplaint, careNeedOther].join(' ').trim()
  const selected=requestedSpecialty(input?.visitPurpose,complaint)
  // A matching intake selection can identify the department for a single
  // visit. Never borrow a treatment, fee or prognosis from that selection.
  const serviceSelected=symptomOnly && briefSpecialty(selected)?.label===symptomOnly
  const specialty = symptomOnly && !serviceSelected ? 'other' : selected
  const disease = briefSpecialty(specialty)!.label
  const service=scoringService(b,!!symptomOnly || !!assessmentRequest(r,input))
  const review=service.assessment
  const inquiry = review && !symptomOnly && basis?.version!==5 ? b.disease : undefined
  const topic = review ? serviceInquiry(consultationTopic(complaint),inquiry) : complaint
  // Very old headings sometimes specify only a payment channel and "one
  // course". Resolve those from the charged primary procedures, never from
  // an add-on, a candidate hospital, the comparison or surgical supplies.
  let standard=service.standard
  if (!review && /one complete (?:standard )?course|一次完整疗程|um ciclo completo|satu (?:siklus|kursus) penuh/i.test(standard)){
    const delivered=b.medical?.filter(x=>x.cny && x.cny[0]>0 && (!x.billing||x.billing==='separate') &&
      /手术|切除|置换|照射|IMRT|resection|surgery|surgical procedure|cirurgia|pembedahan|operasi|reseksi/i.test(x.item) &&
      !/术前|术后|评估|麻醉|耗材|计划|assessment|supplies|anesthesia|planning|simulation|preoperative|postoperative/i.test(x.item))
    if(delivered?.length)standard+=' '+delivered.map(x=>x.item).join(' ')
  }
  return {
    basicInfo: { chiefComplaint, careNeedOther, ...(input?.dateOfBirth ? {dateOfBirth: input.dateOfBirth} : {}) },
    disease, specialty, standard, inquiry, intent: disease+' '+topic,
    migrate:basis?.version!==5,
  }
}

// Recompute all public scores on a detached copy from the intake and
// in-scope evidence. An old number is not an input to the calculation.
export function restoreReadiness(report: GeneratedReport, fresh: References, input?: ArchiveIntake, rates?:Evidence) {
  const request = scoreRequest(report, input)
  if (!request) {
    const b=report.aning?.budget
    if(b && (report.aning.alert || b.scoreBasis && 'status' in b.scoreBasis &&
       ['urgent','mismatch'].includes(b.scoreBasis.status)))report.score=b.score=0
    return
  }
  const a = report.aning
  const prior = a.pricing
  const refs = new Map((prior?.references ?? []).map(r => [r.id, r]))
  for (const r of fresh) refs.set(r.id, r)
  const evidence: Evidence = {
    status: rates?.status ?? prior?.status ?? 'no_match', records: rates?.records ?? prior?.records ?? [],
    missing: rates?.missing ?? prior?.missing ?? [], studySamples: prior?.studySamples,
    flags: [...new Set([...(prior?.flags ?? []),...(rates?.flags ?? [])])].filter(f => !fresh.some(r => f === 'missing_reference:' + r.id)),
    references: [...refs.values()],
  }
  const basis = a.budget.scoreBasis
  const {verified}=documentedIntervals(evidence,request.disease,request.standard)
  const saved=basis && 'spans' in basis ? basis.spans ?? [] : []
  const spans=[...verified,...saved.filter(s=>!verified.some(v=>v.id===s.id && v.kind===s.kind))]
  const result = readiness(request, evidence, false, Date.now(), {
    inquiry: request.inquiry, specialty: request.specialty, disease: request.disease, standard: request.standard,
    spans,
  })
  // One numeric authority, in the header. Old prose may repeat a stale
  // number or a different score definition and is never used for the card.
  if(a.budget.message)a.budget.message=withoutVisitScore(a.budget.message)
  if(report.treatment)report.treatment=withoutVisitScore(report.treatment)
  Object.assign(a.budget, result)
  report.score = result.score
}

import { withoutVisitScore } from './visitScore.js'
import { assessmentRequest } from './archiveAssessment.js'
import { budgetScope, evaluationOnly } from './comparisonScope.js'
import { consultationTopic } from './consultationTopics.js'
import { diseases } from './knowledgeBase.js'
import type { Evidence } from './pricing/catalog.js'
import { readiness } from './readiness.js'
import type { GeneratedReport } from './types.js'

type References = NonNullable<Evidence['references']>
export type ArchiveIntake = {
  hasRecords?: boolean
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
  if (b?.score == null && /^症状评估（[^）]+咨询）$/.test(b?.disease || '')) return
  const basis = b?.scoreBasis
  if (!b?.standard || r?.aning?.alert || (basis && 'status' in basis &&
      (basis.status==='urgent'||basis.status==='mismatch'))) return
  if (basis?.version===4 && (b.score!==null || basis.status!=='insufficient'))return
  const chiefComplaint = (input?.chiefComplaint ?? r?.need ?? '').trim()
  const careNeedOther = input?.careNeedOther?.trim() ?? ''
  const complaint = [chiefComplaint, careNeedOther].join(' ').trim()
  if (!complaint) return
  const specialty = input?.visitPurpose && Object.hasOwn(diseases, input.visitPurpose)
    ? input.visitPurpose : 'other'
  const disease = diseases[specialty].label
  const review=!!assessmentRequest(r,input) || evaluationOnly(b.standard) || (b.medical?.length && budgetScope(b)!=='treatment')
  const topic = review ? consultationTopic(complaint) : complaint
  // Very old headings sometimes specify only a payment channel and "one
  // course". Resolve those from the charged primary procedures, never from
  // an add-on, a candidate hospital, the comparison or surgical supplies.
  let standard=review&&!evaluationOnly(b.standard)?'专科初诊与资料复核':b.standard
  if (!review && /one complete (?:standard )?course|一次完整疗程|um ciclo completo|satu (?:siklus|kursus) penuh/i.test(standard)){
    const delivered=b.medical?.filter(x=>x.cny && x.cny[0]>0 && (!x.billing||x.billing==='separate') &&
      /手术|切除|置换|照射|IMRT|resection|surgery|surgical procedure|cirurgia|pembedahan|operasi|reseksi/i.test(x.item) &&
      !/术前|术后|评估|麻醉|耗材|计划|assessment|supplies|anesthesia|planning|simulation|preoperative|postoperative/i.test(x.item))
    if(delivered?.length)standard+=' '+delivered.map(x=>x.item).join(' ')
  }
  return {
    basicInfo: { chiefComplaint, careNeedOther },
    disease, specialty, standard, intent: disease+' '+topic,
    migrate:basis?.version!==4,
  }
}

// Keep current generated scores and the stored source unchanged. Re-evaluate
// old point systems on the detached copy with the same criteria as today.
export function restoreReadiness(report: GeneratedReport, fresh: References, input?: ArchiveIntake) {
  const request = scoreRequest(report, input)
  if (!request) return
  const a = report.aning
  const prior = a.pricing
  const refs = new Map((prior?.references ?? []).map(r => [r.id, r]))
  for (const r of fresh) refs.set(r.id, r)
  const evidence: Evidence = {
    status: prior?.status ?? 'no_match', records: prior?.records ?? [], missing: prior?.missing ?? [],
    studySamples: prior?.studySamples,
    flags: (prior?.flags ?? []).filter(f => !fresh.some(r => f === 'missing_reference:' + r.id)),
    references: [...refs.values()],
  }
  const basis = a.budget.scoreBasis
  const result = readiness(request, evidence, false, Date.now(), {
    specialty: request.specialty, disease: request.disease, standard: request.standard,
    spans: basis?.version === 4 ? basis.spans : undefined,
  })
  if (result.score === null || !result.scoreBasis.audit.sourceIds.length) {
    if(!request.migrate)return
    // No verified route means no score. Never reuse an old questionnaire
    // completion score as a measure of available care.
    result.score=null
    result.scoreBasis.status='insufficient'
  }
  const old=a.budget.score
  if(result.score===null && a.budget.message)a.budget.message=withoutVisitScore(a.budget.message)
  else if(old!=null && old!==result.score && a.budget.message){
    const token=new RegExp('(?:可行性(?:评分|暂评)|得分|评分|我们给了|feasibility score|score|China|Tiongkok|rawatan|pontuação|skor)(?:[：:，, ]|为|是|约|is |é |adalah ){0,6}('+old+')(?![0-9])','ig')
    a.budget.message=a.budget.message.replace(token, s=>s.slice(0,-String(old).length)+result.score)
  }
  Object.assign(a.budget, result)
  report.score = result.score
}

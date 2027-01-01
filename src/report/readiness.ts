import { paediatricRequest } from './pricing/serviceTopics.js'
import { consultationTopic } from './consultationTopics.js'
import { chinaDay, isConsultationDepartment, isVisitListing } from './pricing/internationalVisits.js'
import { evaluationOnly } from './comparisonScope.js'
import { gradeResources } from './resourceGrade.js'
import { methodMatches } from './pricing/clinicalResources.js'
import { dentalPartner, partnerEstimate } from './dentalKnowledge.js'
import type { CourseSpan } from './courseEvidence.js'
import type { ReportSubmissionInput } from '../validators/reportSubmission.js'
import { sources, type Evidence } from './pricing/catalog.js'
import {
  applicableClinic,
  approvedReference,
  benchmarkInDate,
  isScheduleExample,
  isProfile,
  matchesReference,
  resourceFacts,
  monitorIds,
} from './pricing/references.js'
import { selectSources, valid } from './pricing/retrieve.js'
import { applies, methods } from './pricing/projects.js'
import {briefSpecialty,serviceInquiry} from './briefCatalogue.js'
import { caseFacts } from './caseFacts.js'
import { specialtySubject } from './clinicalIntent.js'
import { cohorts, isCohort, studyMatchesTreatment } from './pricing/cohorts.js'

export function readiness(
  input: { basicInfo: Pick<ReportSubmissionInput['basicInfo'], 'chiefComplaint' | 'careNeedOther'> & { dateOfBirth?: string | null } },
  evidence: Evidence,
  listedPartner: boolean,
  now = Date.now(),
  context: {
    spans?: CourseSpan[]
    standard?: string
    disease?: string
    specialty?: string
    inquiry?:string
    urgent?: boolean
    mismatch?: boolean
  } = {},
) {
  const standard = context.standard ?? ''
  const specialty = context.specialty
  const category = specialty ? briefSpecialty(specialty) : undefined
  const consultation = !!category && evaluationOnly(standard)
  // A translated draft, incidental diagnosis or alternative must not select
  // another department. The intake classifier supplies the canonical label.
  const complaint = [input.basicInfo.chiefComplaint, input.basicInfo.careNeedOther].join(' ').trim()
  const subject = consultation
    ? serviceInquiry(specialtySubject(consultationTopic(complaint)),context.inquiry)
    : specialtySubject(complaint)
  const intent = [consultation ? category.label : context.disease, subject].join(' ')
  // A named condition under Other needs its own source. A general
  // medicine profile can support triage only when that is what was requested.
  // An anatomic qualifier may be more specific than a catalogue label.
  // Use it only for the single reported diagnosis, never for a comorbidity.
  const reported=consultation && complaint ? caseFacts(complaint).reported : []
  const precise=reported.length===1 && reported[0]===specialty &&
    subject.includes(category?.label ?? '') && subject.length>(category?.label.length??0)
  const categoryTopic=category && serviceInquiry(category.label)
  const selectedDepartment=category && ['spine_surgery','neurosurgery'].includes(specialty || '') &&
    subject.includes(category.label) && subject!==category.label
  const child = paediatricRequest(input.basicInfo.dateOfBirth, intent, now)
  const topic = ((specialty === 'other' || child) && complaint) || precise || selectedDepartment ? subject : categoryTopic
  const plan = intent + ' ' + standard
  const fresh = (item: { checkedAt: string; digest: string }) => {
    const elapsed = now - Date.parse(item.checkedAt)
    return elapsed >= 0 && /^[a-f0-9]{64}$/i.test(item.digest)
  }
  const documents = (evidence.references ?? []).filter((r) => {
    const id = monitorIds.find((k) => k === r.id)
    return (
      id &&
      approvedReference(id, r.url) && benchmarkInDate(r, now) &&
      fresh(r) &&
      !evidence.flags.includes('missing_reference:' + id)
    )
  })
  // Only the reviewed primary path counts. Neither alternative rows nor
  // generic policy, foreign comparators or patient demographics earn points.
  const relevant = documents.filter((r) => {
    if ((isProfile(r.id) || isVisitListing(r.id) || isConsultationDepartment(r.id)) &&
        !applicableClinic(r.id, intent, child)) return false
    if (isCohort(r.id) || isScheduleExample(r.id)) return false
    if (consultation) {
      if (!topic || !matchesReference(r.id, topic) || !matchesReference(r.id, intent)) return false
      if (isVisitListing(r.id)) return Array.isArray(r.visitRates)
      return (
        isProfile(r.id) ||
        isConsultationDepartment(r.id) ||
        resourceFacts(r.id, intent, standard).includes('consultationStudy')
      )
    }
    return !isVisitListing(r.id) && !isConsultationDepartment(r.id) && matchesReference(r.id, plan)
  })
  const evidenceTags = relevant.map((r) => ({
    id: r.id,
    tags:
      consultation && (isVisitListing(r.id) || isConsultationDepartment(r.id) || isProfile(r.id))
        ? ['consultationService']
        : resourceFacts(r.id, intent, standard),
  }))
  const has = (tag: string) => evidenceTags.some((r) => r.tags.includes(tag))
  const studies = consultation
    ? []
    : documents.filter(
        (r) =>
          isCohort(r.id) &&
          cohorts[r.id].country === 'CN' &&
          studyMatchesTreatment(r.id, intent, standard) &&
          evidence.studySamples?.some((s) => s.country === 'CN' && s.url === r.url),
      )
  const domesticStudy = studies.length > 0
  // No optional comparison regions: this also excludes foreign records mislabeled CNY.
  const domestic = new Set(selectSources(plan, false, []))
  const scopes = new Map<string, string>()
  let courseRate = false
  let cappedRate = false
  const issuers = new Map<string, Set<string>>()
  const packages = new Set<string>()
  let fullQuote = false
  for (const r of consultation ? [] : evidence.records) {
    if (
      !domestic.has(r.id) ||
      !valid(r.id, new Date(now + 8 * 3600000).toISOString().slice(0, 10), r.validThrough) ||
      r.url !== sources[r.id].url ||
      !fresh(r) ||
      (r.validThrough && !Number.isFinite(Date.parse(r.validThrough))) ||
      evidence.missing.includes(r.id) ||
      evidence.flags.includes('historical_drug_only:' + r.id)
    )
      continue
    for (const x of r.items) {
      const m = x.method
      if (
        x.source !== r.id ||
        x.currency !== 'CNY' ||
        !(x.amount > 0) ||
        !Number.isFinite(x.amount) ||
        ['visit', 'implantSystem', 'axi', 'relma'].includes(m)
      )
        continue
      const matched =
        methodMatches(m, standard) ??
        (Object.hasOwn(methods, m) && applies(m as keyof typeof methods, standard))
      if (!matched) continue
      scopes.set(r.digest, r.scope)
      if (x.unit === 'course') courseRate = true
      if (x.cap || x.maxUnits) cappedRate = true
      const scope: { packageScope?: string } & { url: string } = sources[r.id]
      if (scope.packageScope) {
        packages.add(r.id)
        if (scope.packageScope === 'complete' && r.validThrough && x.unit === 'course') fullQuote = true
      }
      const hosts = issuers.get(m) ?? new Set<string>()
      hosts.add(new URL(r.url).hostname)
      issuers.set(m, hosts)
    }
  }
  const catalog = specialty !== 'other' ? category : undefined
  const partnerInCatalog = catalog?.hospitals.some(
    (h) => h.name === dentalPartner.name && h.city === dentalPartner.city,
  )
  const catalogSite = !!catalog?.hospitals.length
  // Cross-check a catalogued department's own scope. A fee listing alone
  // does not demonstrate that a matching hospital offers the procedure.
  const catalogScope =
    catalogSite &&
    [...issuers.keys()].some((m) => {
      const scope = [
        catalog.treatment,
        catalog.direction,
        ...catalog.hospitals.map((h) => h.reason),
      ].join(' ')
      return (
        methodMatches(m, scope) ??
        (Object.hasOwn(methods, m) && applies(m as keyof typeof methods, scope))
      )
    })
  const partnerService =
    partnerInCatalog &&
    /种植|implant|implan gigi|gigi implan/i.test(standard) &&
    /种植/.test(dentalPartner.department)
  const institutional = partnerService || has('delivery') || has('institution') || packages.size > 0
  const service = has('specialtyProfile') || has('consultationService')
  const visitFee = relevant.some(
    (r) =>
      isVisitListing(r.id) &&
      r.visitRates?.some(
        ({ date, cny }) =>
          date >= chinaDay(now) &&
          date <= chinaDay(now + 7 * 86400000) &&
          Number.isSafeInteger(cny) &&
          cny > 0,
      ),
  )
  const tariff = issuers.size > 0 || visitFee

  const site = listedPartner || catalogSite || service || institutional
  // A matching clinical service can provide an assessment, never proof
  // of a particular operation, radiation course or drug being available.
  const procedure = consultation
    ? service
    : domesticStudy || institutional || catalogScope || (has('clinicalFamily') && site)
  const secondIssuer = [...issuers.values()].some((hosts) => hosts.size >= 2)
  // Stage windows and course length are different. Never use a healing period,
  // time to load or a package stay as the duration of the entire treatment.
  const spans = (consultation ? [] : (context.spans ?? [])).filter((span) => {
    const ref = relevant.find((r) => r.id === span.id && r.digest === span.digest)
    return ref
      ? (ref.summary + ' ' + ref.summaryEn).includes(span.quote)
      : evidence.records.some(
          (r) =>
            r.id === span.id && r.digest === span.digest && scopes.get(r.digest)?.includes(span.quote),
        )
  })
  const course = spans.some((s) => s.kind === 'course')
  const phase = spans.some((s) => s.kind === 'phase')
  const cadence = spans.some((s) => s.kind === 'cadence')
  // Identical consultations have the same care pathway regardless of
  // whether the form sent a department or a more precise catalogue key.
  // A generic department's treatment, fees and timings never follow it.
  const department=consultation && service ?
    ['spine_surgery','neurosurgery'].map(briefSpecialty).find(d=>d && subject.includes(d.label)) : undefined
  const pathwayText = [
    (department ?? catalog)?.direction,
    (department ?? catalog)?.treatment,
    ...relevant.flatMap((r) => [r.summary, r.summaryEn]),
  ].join(' ')

  const itinerary =
    consultation &&
    documents.find((r) => r.id === 'oncologyArrival' && matchesReference(r.id, intent))
  const validRange = (range?: number[]) =>
    !!range &&
    range.length === 2 &&
    range.every((day) => Number.isSafeInteger(day) && day > 0) &&
    range[1] >= range[0]
  const firstVisit = !!itinerary && validRange(itinerary.planningDays)
  const workup = !!itinerary && firstVisit && validRange(itinerary.stagingDays)
  const partner = !consultation && partnerInCatalog && partnerEstimate(standard)
  const route =
    !!catalog?.direction || packages.size > 0 || has('direction') || service || phase || course
  const clinical =
    (consultation && has('consultationStudy')) ||
    domesticStudy ||
    has('clinicalFamily') ||
    has('technicalReport')
  const price = fullQuote
    ? 'complete'
    : partner || packages.size
      ? 'partner'
      : has('inpatient')
        ? 'historical'
        : visitFee || courseRate || cappedRate || has('component')
          ? 'component'
          : 'unknown'
  const assessment =
    has('assessment') || /评估|复核|检查|分期|影像|assessment|evaluation/i.test(pathwayText)
  const coordination =
    has('followup') ||
    /复诊|随访|管理|MDT|康复|复查|疗效评估|follow.up|rehabilitation/i.test(pathwayText) ||
    packages.size > 0
  // A valid specialist service without evidence of the proposed operation
  // only supports a consultation. Never carry the operation's price, timing
  // or technical evidence across to that scope.
  const referral = !consultation && !procedure && service && site
  const assessmentScope = consultation || referral
  const grade = gradeResources({
    site,
    specialty: catalogSite || service || listedPartner || institutional,
    contact: !!(listedPartner || partnerInCatalog || service || packages.size || has('contact')),
    procedure: procedure || referral,
    // A matching, current institutional service page documents the
    // consultation regardless of which menu entry the visitor used.
    application: assessmentScope ? service : institutional || catalogScope,
    clinical: referral ? false : clinical,
    related: !domesticStudy && has('clinicalFamily'),
    direction: route,
    assessment: assessment || (assessmentScope && service),
    coordination,
    rate: !referral && tariff,
    second: !referral && secondIssuer,
    price: referral ? 'unknown' : price,
    phase: !referral && phase,
    course: !referral && course,
    cadence: !referral && cadence,
    consultation: assessmentScope ? { firstVisit, workup } : undefined,
    urgent: context.urgent,
    mismatch: context.mismatch,
  })
  const checks = {
    site,
    technology: procedure || referral,
    pathway: route,
    tariff: !referral && tariff,
    secondIssuer: !referral && secondIssuer,
    timing: !referral && (firstVisit || workup || phase || course || cadence),
    international: true,
  }
  const gaps = Object.entries(grade.states)
    .filter(([, state]) => state !== 'supported')
    .map(([key]) => key)
  const audit = {
    scope: assessmentScope ? ('consultation' as const) : ('treatment' as const),
    earned: grade.earned,
    available: grade.available,
    gaps,
    price: referral ? 'unknown' : price,
    states: grade.states,
    sourceIds: [
      ...new Set([
        ...(itinerary && firstVisit ? [itinerary.id] : []),
        ...evidenceTags.filter((x) => x.tags.length).map((x) => x.id),
        ...(!referral ? spans.map((x) => x.id) : []),
        ...evidence.records.filter((r) => !referral && scopes.has(r.digest)).map((r) => r.id),
        ...studies.map((r) => r.id),
      ]),
    ].sort(),
    partnerEstimate: partner ? partner.item : undefined,
  }
  return {
    factors: grade.factors,
    score: grade.score,
    scoreBasis: {
      version: 5 as const,
      focus: context.urgent || context.mismatch ? 'hold' as const :
        grade.status==='limited' ? 'resources' as const : audit.scope,
      status: grade.status,
      checks,
      detail: grade.detail,
      spans,
      audit,
    },
  }
}

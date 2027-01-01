// This is a resource and logistics assessment. No model-supplied points, score
// targets, randomized offsets or reward for completing an intake form.
type Facts = {
  site: boolean
  specialty: boolean
  contact: boolean
  procedure: boolean
  application: boolean
  clinical: boolean
  related?: boolean
  direction: boolean
  assessment: boolean
  coordination: boolean
  rate: boolean
  second: boolean
  price: 'unknown' | 'component' | 'historical' | 'partner' | 'complete'
  phase: boolean
  course: boolean
  cadence: boolean
  cadenceApplicable?: boolean
  // Published planning windows are weaker than confirmed treatment schedules.
  consultation?: { firstVisit: boolean; workup: boolean }
  urgent?: boolean
  mismatch?: boolean
  contradicted?: boolean
}
export const weights = {
  access: 25,
  technology: 30,
  pathway: 20,
  cost: 10,
  timing: 10,
  support: 5,
} as const
const total = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0)
export function gradeResources(f: Facts) {
  const na = f.cadenceApplicable === false
  // Multiple tariffs only corroborate the component, not the whole episode.
  const base = f.rate ? (f.second ? 6 : 3) : 0
  const price =
    f.price === 'complete'
      ? 10
      : f.price === 'partner'
        ? 9
        : f.price === 'historical'
          ? f.rate
            ? 8
            : 5
          : f.price === 'component'
            ? f.rate
              ? 7
              : 3
            : base
  // If a documented phase is already part of a complete course, attribute
  // one point to the phase instead of counting the same evidence twice.
  const embeddedPhase = f.phase && f.course && (na || f.cadence) ? 1 : 0
  const timing: Record<string, number> = f.consultation
    ? {
        firstVisit: f.consultation.firstVisit ? 3 : 0,
        workup: f.consultation.workup ? 3 : 0,
      }
    : {
        course: f.course ? (na ? 10 : 8) - embeddedPhase : 0,
        phase: f.phase ? (f.course ? 1 : 3) : 0,
        cadence: f.cadence && !na ? (f.course ? 2 : 3) : 0,
      }
  const detail = {
    access: {
      facility: f.site ? 10 : 0,
      specialty: f.specialty ? 10 : 0,
      contactRoute: f.contact ? 5 : 0,
    },
    technology: {
      procedure: f.procedure ? 15 : 0,
      institutional: f.application ? 8 : 0,
      clinicalEvidence: f.clinical ? (f.related ? 4 : 7) : 0,
    },
    pathway: {
      direction: f.direction ? 8 : 0,
      assessment: f.assessment ? 6 : 0,
      coordination: f.coordination ? 6 : 0,
    },
    cost: {
      procedureRate: f.rate ? 3 : 0,
      independentIssuer: f.rate && f.second ? 3 : 0,
      courseOrPackage: price - base,
    },
    timing,
    support: { interpretation: 2, appointmentAssistance: 2, accompaniment: 1 },
  }
  // Report readiness to arrange the next visit. If arranging travel is
  // currently on hold, no component can imply a positive travel signal.
  const hold=!!(f.urgent || f.mismatch || f.contradicted)
  if(hold)for(const group of Object.values(detail))for(const k of Object.keys(group))
    (group as Record<string,number>)[k]=0
  const factors = {
    access: total(detail.access),
    technology: total(detail.technology),
    pathway: total(detail.pathway),
    cost: total(detail.cost),
    timing: total(detail.timing),
    support: total(detail.support),
  }
  const states = Object.fromEntries(
    (Object.keys(weights) as (keyof typeof weights)[]).map((k) => [
      k,
      factors[k] === weights[k] ? 'supported' : factors[k] ? 'partial' : 'unknown',
    ]),
  )
  const status = f.urgent
    ? ('urgent' as const)
    : f.mismatch
      ? ('mismatch' as const)
      : !f.site || !f.procedure || f.contradicted
        ? ('limited' as const)
        : ('scored' as const)
  // Unknowns cannot raise the score. New, positive evidence must never
  // lower it by moving the denominator. All displayed scores use 100.
  const available = total(weights)
  const earned = total(factors)
  const score = earned
  return { detail, factors, states, status, score, earned, available }
}

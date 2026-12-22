import type { ReportSubmissionInput } from '../validators/reportSubmission.js'
import { sourceIds, sources, type Evidence } from './pricing/catalog.js'
import { approvedReference, isProfile, monitorIds } from './pricing/references.js'
import { isCohort } from './pricing/cohorts.js'

// Operational evidence coverage, NOT clinical eligibility or a probability.
// Checkpoints are binary. Repeating a source, file or hospital cannot raise a score.
export function readiness(
  input: ReportSubmissionInput,
  evidence: Evidence,
  listedPartner: boolean,
  now = Date.now(),
) {
  const p = input.basicInfo
  const fresh = (item: { checkedAt: string; digest: string }) => {
    const elapsed = now - Date.parse(item.checkedAt)
    return elapsed >= 0 && elapsed <= 7 * 86400000 && /^[a-f0-9]{64}$/i.test(item.digest)
  }
  const documents = (evidence.references ?? []).filter((r) => {
    const id = monitorIds.find((k) => k === r.id)
    return (
      id && approvedReference(id, r.url) && fresh(r) && !evidence.flags.includes('missing_reference:' + id)
    )
  })
  const rates = evidence.records.filter(
    (r) =>
      sourceIds.includes(r.id) &&
      r.url === sources[r.id].url &&
      fresh(r) &&
      (!r.validThrough || Date.parse(r.validThrough + 'T23:59:59Z') >= now) &&
      !evidence.missing.includes(r.id) &&
      r.items.some((x) => x.source === r.id && x.method !== 'visit' && x.amount > 0),
  )
  const studies = (evidence.studySamples ?? []).filter((s) =>
    documents.some((r) => isCohort(r.id) && r.url === s.url),
  )
  const hasSite = listedPartner || documents.some((r) => isProfile(r.id))
  const checks = {
    site: hasSite,
    domesticStudy: studies.some((s) => s.country === 'CN'),
    tariff: rates.length > 0,
    secondIssuer: new Set(rates.map((r) => new URL(r.url).hostname)).size >= 2,
    publication:
      studies.some((s) => s.country !== 'CN') || documents.some((r) => !isProfile(r.id) && !isCohort(r.id)),
    language: !!p.preferredLanguage?.trim(),
    timing: !!p.expectedTreatmentTime,
    request: !!p.chiefComplaint?.trim(),
    records: input.parsedFiles.some((f) => f.status === 'parsed' && f.text.trim().length > 0),
  }
  const factors = {
    access: Number(checks.site) * 20 + Number(checks.domesticStudy) * 15,
    pathway: Number(checks.tariff) * 15 + Number(checks.secondIssuer) * 5 + Number(checks.publication) * 10,
    logistics: Number(checks.language) * 10 + Number(checks.timing) * 10,
    readiness: Number(checks.request) * 5 + Number(checks.records) * 10,
  }
  return {
    factors,
    score: Object.values(factors).reduce((a, b) => a + b, 0),
    scoreBasis: { version: 1 as const, checks },
  }
}

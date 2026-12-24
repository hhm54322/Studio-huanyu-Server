import { readFileSync } from 'node:fs'
import { config } from '../config.js'
import {
  budgetReferenceSchema, comparisonCatalogSchema, optionAssessmentSchema,
  type BudgetReference, type ComparisonCatalog, type ComparisonOption, type OptionAssessment, type RadarComparison,
} from './comparisonEvidenceTypes.js'
import { sanitizeReportText } from './textSanitizer.js'
import type { GeneratedReport } from './types.js'

const emptyCatalog: ComparisonCatalog = { sources: [], options: [], teams: [] }

function optionSourceIds(option: ComparisonOption) {
  return [option.sourceId, option.quote?.sourceId, option.wait?.sourceId,
    option.technology?.sourceId, option.experience?.sourceId, option.outcome?.sourceId,
    option.outcome?.reviewedScore?.sourceId].filter((id): id is string => Boolean(id))
}

export function parseComparisonCatalog(value: unknown): ComparisonCatalog {
  const catalog = comparisonCatalogSchema.parse(value)
  const sourceIds = new Set(catalog.sources.map(source => source.id))
  const teamIds = new Set(catalog.teams.map(team => team.id))
  const optionIds = new Set(catalog.options.map(option => option.id))
  const quoteIds = catalog.options.flatMap(option => option.quote ? [option.quote.id] : [])
  if (sourceIds.size !== catalog.sources.length || teamIds.size !== catalog.teams.length ||
      optionIds.size !== catalog.options.length || new Set(quoteIds).size !== quoteIds.length) {
    throw new Error('Comparison catalog IDs must be unique')
  }
  if (catalog.options.some(option => option.hospitalId && !teamIds.has(option.hospitalId))) {
    throw new Error('Comparison option references an unknown hospital')
  }
  const references = [...catalog.options.flatMap(optionSourceIds), ...catalog.teams.flatMap(team => team.roles.map(role => role.sourceId))]
  if (references.some(id => !sourceIds.has(id))) throw new Error('Comparison catalog references an unknown source')
  return catalog
}

function loadCatalog(filename: string): ComparisonCatalog {
  if (!filename) return emptyCatalog
  try {
    return parseComparisonCatalog(JSON.parse(readFileSync(filename, 'utf8')))
  } catch (error) {
    console.warn(`Report comparison catalog could not be loaded: ${error instanceof Error ? error.message : String(error)}`)
    return emptyCatalog
  }
}

const configuredCatalog = loadCatalog(config.reportComparisonCatalogPath)

const countriesByRegion = new Map([
  ['north_america', ['usa', 'canada']],
  ['europe', ['uk', 'germany', 'france']],
  ['southeast_asia', ['singapore', 'thailand', 'malaysia']],
  ['middle_east', ['uae', 'saudi_arabia']],
  ['japan_korea', ['japan', 'south_korea']],
  ['australia_new_zealand', ['australia', 'new_zealand']],
])

export function selectComparisonEvidence(
  diseaseKey: string, selectedRegions: string[], catalog = configuredCatalog,
): ComparisonCatalog {
  const countries = selectedRegions.flatMap(region => countriesByRegion.get(region) ?? [])
  const regions = new Set(['china', ...selectedRegions, ...countries])
  const options = catalog.options.filter(option => (
    option.diseaseKey === diseaseKey && regions.has(option.regionKey)
  )).slice(0, 8)
  const teamIds = new Set(options.map(option => option.hospitalId))
  const teams = catalog.teams.filter(team => teamIds.has(team.id))
  const sourceIds = new Set([...options.flatMap(optionSourceIds), ...teams.flatMap(team => team.roles.map(role => role.sourceId))])
  return { options, teams, sources: catalog.sources.filter(source => sourceIds.has(source.id)) }
}

export function comparisonPromptData(evidence: ComparisonCatalog) {
  if (!evidence.options.length) return undefined
  return evidence.options.map(option => {
    const team = evidence.teams.find(entry => entry.id === option.hospitalId)
    return {
      optionId: option.id,
      region: option.region,
      treatment: option.treatment,
      population: option.population,
      sourceId: option.sourceId,
      hospital: team?.hospital || option.hospital,
      technologySummary: option.technologySummary,
      team: team?.roles.map(({ step, department, role }) => ({ step, department, role })),
      wait: option.wait,
      quote: option.quote && {
        id: option.quote.id, scope: option.quote.scope, currency: option.quote.currency,
        min: option.quote.min, max: option.quote.max, sourceId: option.quote.sourceId,
        eligibleForBudget: isBudgetQuote(option),
      },
    }
  })
}

export function readOptionAssessments(value: unknown, evidence: ComparisonCatalog): OptionAssessment[] {
  if (!Array.isArray(value)) return []
  const allowed = new Set(evidence.options.map(option => option.id))
  const parsed: OptionAssessment[] = []
  for (const item of value.slice(0, 24)) {
    const assessment = optionAssessmentSchema.safeParse(item)
    if (assessment.success && allowed.delete(assessment.data.optionId)) parsed.push(assessment.data)
  }
  return parsed
}

function isBudgetQuote(option: ComparisonOption) {
  return option.regionKey === 'china' && option.quote?.scopeId === 'itinerary' && Boolean(option.quote.items?.length)
}

export function readBudgetReference(value: unknown, evidence: ComparisonCatalog): BudgetReference | undefined {
  const reference = budgetReferenceSchema.safeParse(value)
  if (!reference.success) return undefined
  const option = evidence.options.find(candidate => candidate.id === reference.data.optionId)
  if (option && isBudgetQuote(option) && option.quote?.id === reference.data.quoteId) return reference.data
}

function applyReferenceBudget(
  plan: GeneratedReport['plan'], quote: NonNullable<ComparisonOption['quote']>,
): GeneratedReport['plan'] {
  if (!quote.items?.length) return plan
  const money = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })
  const range = (min: number, max: number) => min === max
    ? `${quote.currency} ${money.format(min)}`
    : `${quote.currency} ${money.format(min)} - ${quote.currency} ${money.format(max)}`
  return {
    ...plan,
    totalCost: range(quote.min, quote.max),
    breakdown: quote.items.map(item => ({ item: item.label, cost: range(item.min, item.max) })),
    costBreakdown: undefined,
  }
}

type RatedValue = { basis: string; value: number; sourceIds: string[] }
type AxisScore = { value: number | null; sourceIds: string[] }
type Axis = 'cost' | 'wait' | 'technology' | 'outcome' | 'experience'
type RadarScores = Record<Axis, AxisScore>
const roundScore = (value: number) => Math.round(value * 10) / 10
const midpoint = ({ min, max }: { min: number; max: number }) => (min + max) / 2
const checklistValue = (value?: ComparisonOption['technology']): RatedValue | undefined => {
  if (!value) return
  const keys = Object.keys(value.checks).sort()
  return {
    basis: JSON.stringify([value.criteriaId, keys]),
    value: roundScore(10 * keys.filter(key => value.checks[key]).length / keys.length),
    sourceIds: [value.sourceId],
  }
}

function comparableScores(
  options: ComparisonOption[],
  measure: (option: ComparisonOption) => RatedValue | undefined,
  relative = false,
): AxisScore[] {
  const values = options.map(measure)
  const first = values[0]
  if (options.length < 2 || !first || !values.every(value => value && value.basis === first.basis) ||
      !options.every(option => option.comparisonGroup === options[0].comparisonGroup)) {
    return options.map(() => ({ value: null, sourceIds: [] }))
  }
  const matched = values as RatedValue[]
  const best = Math.min(...matched.map(value => value.value))
  return matched.map(({ value, sourceIds }) => ({
    value: relative ? roundScore(value === best ? 10 : 10 * best / value) : value,
    sourceIds: [...new Set(relative ? matched.flatMap(item => item.sourceIds) : sourceIds)],
  }))
}

function calculateRadar(options: ComparisonOption[]): RadarComparison {
  if (!options.length) return undefined
  const scores = {
    cost: comparableScores(options, ({ quote }) => quote && ({
      basis: JSON.stringify([quote.scopeId, quote.currency]), value: midpoint(quote), sourceIds: [quote.sourceId],
    }), true),
    wait: comparableScores(options, ({ wait }) => wait && ({
      basis: JSON.stringify([wait.from, wait.to, wait.unit]), value: midpoint(wait), sourceIds: [wait.sourceId],
    }), true),
    technology: comparableScores(options, option => checklistValue(option.technology)),
    experience: comparableScores(options, option => checklistValue(option.experience)),
    outcome: comparableScores(options, ({ outcome }) => outcome?.reviewedScore && ({
      basis: JSON.stringify([outcome.metric, outcome.horizonMonths, outcome.reviewedScore.rubricId]),
      value: outcome.reviewedScore.value, sourceIds: [outcome.sourceId, outcome.reviewedScore.sourceId],
    })),
  }
  return {
    rubricVersion: 'comparison-v1',
    series: options.map((option, index) => ({
      optionId: option.id,
      scores: Object.fromEntries(Object.entries(scores).map(([key, values]) => [key, values[index]])) as RadarScores,
    })),
  }
}

function catalogHospitals(options: NonNullable<GeneratedReport['treatmentComparisons']>) {
  const hospitals = new Map<string, GeneratedReport['hospitals'][number]>()
  for (const { hospital, city, treatment, assessment } of options) {
    if (!hospital || hospitals.has(hospital)) continue
    hospitals.set(hospital, {
      name: hospital,
      city: city || '',
      reason: assessment?.reason || `可进一步向该机构核对${treatment}的适用条件。`,
    })
  }
  return [...hospitals.values()]
}

export function attachComparisonEvidence(
  report: GeneratedReport, evidence: ComparisonCatalog,
  assessments: OptionAssessment[] = [], budget?: BudgetReference,
): GeneratedReport {
  const options = evidence.options
  const byOption = new Map(assessments.map(({ optionId, ...assessment }) => [optionId, assessment]))
  const verifiedBudget = report.generatedBy === 'llm' ? readBudgetReference(budget, evidence) : undefined
  const quote = options.find(option => option.id === verifiedBudget?.optionId)?.quote
  const treatmentComparisons = options.map(({
    diseaseKey: _disease, regionKey: _region, comparisonGroup: _group, hospitalId,
    technology: _technology, experience: _experience, ...option
  }) => ({
    ...option,
    hospital: evidence.teams.find(team => team.id === hospitalId)?.hospital || option.hospital,
    assessment: report.generatedBy === 'llm' ? sanitizeReportText(byOption.get(option.id)) : undefined,
  }))
  const domesticIds = new Set(options.filter(option => option.regionKey === 'china').map(option => option.id))
  const hospitals = catalogHospitals(treatmentComparisons.filter(option => domesticIds.has(option.id)))

  return {
    ...report,
    plan: quote ? applyReferenceBudget(report.plan, quote) : report.plan,
    hospitals: hospitals.length ? hospitals : report.hospitals,
    treatmentComparisons,
    careTeams: evidence.teams.map(team => ({
      ...team,
      optionIds: options.filter(option => option.hospitalId === team.id).map(option => option.id),
      acceptanceStatus: 'pending',
    })),
    comparisonSources: evidence.sources,
    radarComparison: calculateRadar(options),
    verifiedBudget,
  }
}

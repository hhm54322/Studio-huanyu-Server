import { z } from 'zod'

const id = z.string().trim().min(1).max(80).regex(/^[A-Za-z0-9_.-]+$/)
const label = z.string().trim().min(1).max(160)
const explanation = z.string().trim().min(1).max(500)
const score = z.number().min(0).max(10)
const amount = z.number().int().min(0).max(1_000_000_000)

const sourceSchema = z.object({
  id,
  title: label,
  verifiedOn: z.string().date(),
  url: z.string().url().refine(value => value.startsWith('https://')).optional(),
})

const quoteSchema = z.object({
  id,
  scopeId: id,
  scope: label,
  currency: z.string().regex(/^[A-Z]{3}$/),
  min: amount,
  max: amount,
  sourceId: id,
  items: z.array(z.object({
    group: z.enum(['medical', 'support', 'living']),
    label,
    min: amount,
    max: amount,
  }).refine(item => item.min <= item.max, 'The lower bound must not exceed the upper bound')).min(1).max(30).optional(),
}).superRefine((quote, context) => {
  if (quote.min > quote.max || quote.max === 0) {
    context.addIssue({ code: 'custom', path: ['max'], message: 'Invalid quote range' })
  }
  if (!quote.items) return
  const min = quote.items.reduce((total, item) => total + item.min, 0)
  const max = quote.items.reduce((total, item) => total + item.max, 0)
  if (min !== quote.min || max !== quote.max) {
    context.addIssue({ code: 'custom', path: ['items'], message: 'Quote items must sum to both bounds of the quote' })
  }
})

const waitSchema = z.object({
  from: z.enum(['records_received', 'preassessment_approved']),
  to: z.enum(['first_consultation', 'treatment_start']),
  unit: z.enum(['business_days', 'calendar_days']),
  min: z.number().int().min(0).max(730),
  max: z.number().int().min(0).max(730),
  sourceId: id,
}).refine(wait => wait.min <= wait.max, 'Invalid waiting range')

const checklistSchema = z.object({
  criteriaId: id,
  checks: z.record(id, z.boolean()).refine(checks => Object.keys(checks).length > 0 && Object.keys(checks).length <= 20),
  sourceId: id,
})

const outcomeSchema = z.object({
  metric: label,
  horizonMonths: z.number().int().positive().max(600),
  value: label,
  sourceId: id,
  reviewedScore: z.object({ value: score, rubricId: id, sourceId: id }).optional(),
})

const optionSchema = z.object({
  id,
  diseaseKey: id,
  regionKey: id,
  region: label,
  treatment: label,
  comparisonGroup: id,
  population: label,
  sourceId: id,
  hospital: label.optional(),
  city: label.optional(),
  hospitalId: id.optional(),
  technologySummary: explanation.optional(),
  quote: quoteSchema.optional(),
  wait: waitSchema.optional(),
  outcome: outcomeSchema.optional(),
  technology: checklistSchema.optional(),
  experience: checklistSchema.optional(),
})

const teamSchema = z.object({
  id,
  hospital: label,
  roles: z.array(z.object({
    step: label,
    department: label,
    role: label,
    responsibility: explanation,
    clinician: label.optional(),
    sourceId: id,
  })).min(1).max(12),
})
const reportTeamSchema = teamSchema.extend({
  optionIds: z.array(id).min(1),
  acceptanceStatus: z.literal('pending'),
})

export const comparisonCatalogSchema = z.object({
  sources: z.array(sourceSchema),
  options: z.array(optionSchema),
  teams: z.array(teamSchema).default([]),
})

export const optionAssessmentSchema = z.object({
  optionId: id,
  reason: explanation,
  missingInformation: z.array(label).max(6).optional(),
})

export const budgetReferenceSchema = z.object({ optionId: id, quoteId: id })

const axisIds = ['cost', 'wait', 'technology', 'outcome', 'experience'] as const
export const reportComparisonFields = {
  treatmentComparisons: z.array(optionSchema.omit({
    diseaseKey: true, regionKey: true, comparisonGroup: true, hospitalId: true, technology: true, experience: true,
  }).extend({ assessment: optionAssessmentSchema.omit({ optionId: true }).optional() })).optional(),
  careTeams: z.array(reportTeamSchema).optional(),
  comparisonSources: z.array(sourceSchema).optional(),
  radarComparison: z.object({
    rubricVersion: z.literal('comparison-v1'),
    series: z.array(z.object({
      optionId: id,
      scores: z.record(z.enum(axisIds), z.object({ value: score.nullable(), sourceIds: z.array(id) })),
    })),
  }).optional(),
  verifiedBudget: budgetReferenceSchema.optional(),
}

export type ComparisonCatalog = z.infer<typeof comparisonCatalogSchema>
export type ComparisonOption = ComparisonCatalog['options'][number]
export type OptionAssessment = z.infer<typeof optionAssessmentSchema>
export type BudgetReference = z.infer<typeof budgetReferenceSchema>
export type RadarComparison = z.infer<typeof reportComparisonFields.radarComparison>

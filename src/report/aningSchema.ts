import { evidence } from './pricing/catalog.js'
import { z } from 'zod'
const text = z
  .string()
  .trim()
  .min(1)
  .max(1200)
  .transform((v) =>
    v
      .replace(/无合理估计处为null[，,]?/gi, '')
      .replace(/\bnull\b/gi, '—')
      .replace(/你用于/g, '用于')
      .replace(/口罩排期/g, '确切排期')
      .replace(
        /(?:已有|若已有)?(?:近期|\d+\s*天内)[^。；;·]{0,24}(?:可部分免重做|可免重复|可免重做|可免)/g,
        '外院资料能否免于重做，需由接诊医院确认',
      ),
  )
// Some providers return action and material checklists as arrays.
export const checklist = z.preprocess(
  (value) =>
    Array.isArray(value) &&
    value.every((v) => typeof v === 'string' || material.safeParse(v).success)
      ? value
          .map((v) => (typeof v === 'string' ? v : [v.title, v.description].join(' — ')))
          .join(' · ')
      : value,
  text,
)
const price = z.preprocess(
  (value) => {
    if (!Array.isArray(value)) return value
    if (value.length !== 2 || value.some((x) => x == null || x === '')) return null
    // A null estimate and an all-zero placeholder are both unpriced.
    // Never represent an unsupported zero range as free care.
    if (
      value.every(
        (x) =>
          (typeof x === 'number' || typeof x === 'string') && /^0(?:\.0+)?$/.test(String(x).trim()),
      )
    )
      return null
    return value.map((x) =>
      typeof x === 'string' && /^\d+(?:,\d{3})*(?:\.\d+)?$/.test(x)
        ? Number(x.replace(/,/g, ''))
        : x,
    )
  },
  z
    .tuple([z.number().nonnegative().finite().max(1e10), z.number().positive().finite().max(1e10)])
    .refine(([lo, hi]) => lo <= hi)
    .nullable(),
)
const line = z.object({ item: text, chartLabel: text.optional(), cny: price, note: text })
const step = z.object({ title: text, description: text, time: text })
const material = z.object({ title: text, description: text })
const doctor = z.object({ role: text, department: text, duty: text, why: text })
const optionalText = z.preprocess(
  (v) =>
    v == null
      ? ''
      : typeof v === 'number'
        ? String(v)
        : Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === 'number')
          ? ''
          : v,
  z.string().max(1200),
)
const hospital = z.object({
  name: text,
  city: text,
  level: text,
  volume: optionalText,
  wait: optionalText,
  fee: optionalText,
  volumeLabel: text.optional(),
  feeLabel: text.optional(),
  serviceLabel: text.optional(),
  highlight: text.optional(),
  choiceSummary: text.optional(),
  contacts: z.array(text).max(5).optional(),
  profile: text,
  tech: text,
  mdt: text,
  international: text,
  fit: text,
  reason: text,
  doctors: z.array(doctor).min(1).max(5),
})
const score = z.number().min(0).max(10).nullable()
const scores = z.preprocess((v) => {
  if (v == null) return Array(5).fill(null)
  if (!v || typeof v !== 'object' || Array.isArray(v)) return v
  const fields = v as Record<string, unknown>
  return [
    ['费用划算', 'cost', 'affordability'],
    ['技术实力', 'tech', 'technology'],
    ['看病速度', 'speed', 'wait'],
    ['疗效数据', 'outcome', 'efficacy'],
    ['就医体验', 'experience', 'service'],
  ].map((names) => {
    const key = names.find((n) => n in fields)
    return key ? fields[key] : null
  })
}, z.array(score).length(5))
const route = z.object({
  country: text,
  method: text,
  currency: z
    .string()
    .regex(/^(?:[A-Z]{3})?$/)
    .nullish()
    .transform((x) => x || ''),
  local: price,
  usd: price,
  tech: text,
  wait: text,
  days: price,
  outcome: text,
  experience: text,
  scores,
})
export const factors = z.object({
  access: z.number().int().min(0).max(35),
  pathway: z.number().int().min(0).max(30),
  logistics: z.number().int().min(0).max(20),
  readiness: z.number().int().min(0).max(15),
})
export const budget = z.object({
  imrtSessions: z.number().int().min(1).max(365).nullish(),
  disease: text,
  score: z.number().min(0).max(100).int(),
  message: text,
  next: checklist,
  uncertainty: text,
  stay: text,
  firstVisit: text,
  course: text,
  standard: text,
  planComparison: text.optional(),
  standardDescription: text.optional(),
  alternativeDescription: text.optional(),
  standardNote: text,
  alternative: text,
  alternativeNote: text,
  alternativeCny: price,
  medical: z.array(line).min(1).max(12),
  living: z.array(line).min(1).max(8),
  costAdvice: text,
  extras: z.array(line).max(4).optional(),
  factors: factors.optional(),
  scoreBasis: z.object({
    version: z.literal(1),
    checks:z.object({site:z.boolean(),domesticStudy:z.boolean(),tariff:z.boolean(),secondIssuer:z.boolean(),
      publication:z.boolean(),language:z.boolean(),timing:z.boolean(),request:z.boolean(),records:z.boolean()}),
  }).optional(),
  patientReminders: z.array(text).length(3).optional(),
  reminders: z.array(text).min(3).max(64),
})
export const world = z.object({
  routes: z.array(route).min(2).max(16),
  waitSummary: text.optional(),
  warning: text,
  interpretation: z.array(text).length(3),
})
export const team = z.object({
  hospitals: z.array(hospital).min(1).max(3),
  selection: text,
  roles: z.array(material).length(5),
  support: z.array(doctor).min(1).max(4),
  timeline: z.array(step).length(4),
  duration: text,
  preparation: z.array(material).length(5),
  optional: z.preprocess(
    (v) => (v == null || (Array.isArray(v) && !v.length) ? '' : v),
    z.union([checklist, z.literal('')]),
  ),
  background: checklist,
  teamCaption: text.optional(),
  rolesHeading: text.optional(),
  coordination: text.optional(),
  requiredRecords: checklist.optional(),
  requiredTests: checklist.optional(),
  teamOverview: text.optional(),
  upgradeIntro: text.optional(),
  costFactors: text.optional(),
  quoteNote: text.optional(),
  upgrade: text,
  advancedQuestion: text,
  advancedAnswer: text,
  family: text,
})
export const aningSchema = z.object({
  alert: text.optional(),
  pricing: evidence.optional(),
  budget,
  world,
  team,
  rate: z.number().positive(),
})

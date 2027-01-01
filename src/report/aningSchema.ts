import { guide, schedule } from './patientGuide.js'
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
// An incomplete comparison is unpriced. A nonempty damaged charge in the
// medical ledger is different: request that charge, never lose its bounds
// by interpreting a malformed array as an explicit null.
const cny = z.preprocess(value=>{
  if(Array.isArray(value)&&value.some(x=>x!==null&&x!==undefined&&x!=='')&&
    (value.length!==2||value.some(x=>x===null||x===undefined||x==='')))return undefined
  return value
},price).refine(
  (r) => !r || r.every((v) => v === Math.round(v * 100) / 100),
  '按人民币元填写，最多保留两位小数。',
)
// Optional on archived reports. Never infer a zero cost from a billing label.
const line = z.object({
  item: text, chartLabel: text.optional(), cny, note: text,
  billing: z.enum(['separate', 'included', 'conditional', 'bundlable', 'historical', 'upgrade', 'replacement']).optional(),
})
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
export const institutionName=text.refine(name=>! /^(?:(?:医院|中心|机构|门诊|示例医院|某医院|专科医院|第)\s*[-#]?(?:[A-Z0-9]+|甲|乙|丙|示例|样例|待定|某某)|(?:[甲乙丙]|某某?|示例|样例|占位)医院|(?:(?:specialty|sample|test|example|placeholder)\s+)?(?:hospital|clinic|center|centre|facility)\s*[-#]?[a-z0-9]?[\d]*|(?:example|test|sample)\s+(?:hospital|clinic)|--?|—|TBD|N\/A)$/i.test(name),
  '填写有实际接诊依据的机构全称，不要使用编号或示例名称。')
const hospital = z.object({
  name: institutionName,
  city: text,
  level: text,
  levelLabel: text.optional(),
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
  priceComparable: z.boolean().optional(),
  accessExample: z.object({site:text, arrangement:text, preparation:text}).optional(),
  // Rebuilt only from checked sources on the detached patient view.
  visitQuote: z.object({
    facility: text,
    scope: z.enum(['consultation','surgicalPlan','initialAssessment']),
    from: z.boolean().optional(),
  }).optional(),
})
export const resourceFactors = z.object({
  access: z.number().int().min(0).max(30),
  technology: z.number().int().min(0).max(30),
  pathway: z.number().int().min(0).max(20),
  cost: z.number().int().min(0).max(15),
  timing: z.number().int().min(0).max(10),
  support: z.number().int().min(0).max(5),
})
export const factors = resourceFactors.or(z.object({
  access: z.number().int().min(0).max(35),
  pathway: z.number().int().min(0).max(30),
  logistics: z.number().int().min(0).max(20),
  readiness: z.number().int().min(0).max(15),
}))
export const budget = z.object({
  imrtSessions: z.number().int().min(1).max(365).nullish(),
  disease: text,
  enquiryOnly: z.boolean().optional(),
  score: z.number().min(0).max(100).int().nullable(),
  message: text,
  next: checklist,
  uncertainty: text,
  schedule: schedule.optional(),
  guide: guide.optional(),
  stay: text,
  firstVisit: text,
  course: text,
  standard: text,
  planComparison: text.optional(),
  standardDescription: text.optional(),
  alternativeDescription: text.optional(),
  standardNote: text,
  alternative: text,
  singlePlan: z.boolean().optional(),
  followingStage: z.boolean().optional(),
  firstMonthIncluded: z.boolean().optional(),
  screeningOffers: z.array(z.object({ label: text, cny:z.number().positive() })).length(2).optional(),
  alternativeNote: text,
  alternativeCny: cny,
  alternativeBasis: z.enum(['independent', 'basePlus', 'variable']).optional(),
  medical: z.array(line).min(1).max(12),
  living: z.array(line).min(1).max(8),
  costAdvice: text,
  // A validated draft may move conditional items out of the main ledger.
  // The intake is capped at 16 options. A normalized archive can also
  // contain every condition moved out of the original medical rows.
  extras: z.array(line).max(32).optional(),
  factors: factors.optional(),
  scoreBasis: z.object({
    version: z.literal(1),
    checks:z.object({site:z.boolean(),domesticStudy:z.boolean(),tariff:z.boolean(),secondIssuer:z.boolean(),
      publication:z.boolean(),language:z.boolean(),timing:z.boolean(),request:z.boolean(),records:z.boolean()}),
  }).or(z.object({
    version:z.union([z.literal(2),z.literal(3),z.literal(4),z.literal(5)]),
    audit:z.object({
      scope: z.enum(['consultation','treatment']).optional(),
      earned: z.number().int().min(0).max(100).optional(),
      available: z.number().int().positive().max(100).optional(),
      excluded: z.array(z.enum(['cost','timing'])).optional(),
      gaps:z.array(z.string()).default([]),price:z.string(),states:z.record(z.string(),z.string()),sourceIds:z.array(z.string()),partnerEstimate:z.string().optional()}).optional(),
    spans:z.array(z.object({id:z.string(),digest:z.string(),kind:z.enum(['phase','course','cadence']),quote:z.string()})).optional(),
    detail:z.record(z.string(),z.record(z.string(),z.number().int().min(0).max(15))).optional(),
    status:z.enum(['urgent','mismatch','insufficient','limited','scored']),
    focus:z.enum(['consultation','treatment','resources','hold']).optional(),
    checks:z.object({
      site:z.boolean(), technology:z.boolean(), pathway:z.boolean(), tariff:z.boolean(),
      secondIssuer:z.boolean(), timing:z.boolean(), international:z.boolean(),
    }),
  })).optional(),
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
  // Preserved for the stored report format. New previews need no roster.
  support: z.array(doctor).max(4).default([]),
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
  requiredTests: z.preprocess(v=>typeof v==='string' && !v.trim()?undefined:v, checklist.optional()),
  teamOverview: text.optional(),
  upgradeIntro: text.optional(),
  costFactors: text.optional(),
  quoteNote: text.optional(),
  upgrade: text,
  advancedQuestion: text,
  advancedAnswer: text,
  family: z.preprocess(value => {
    // The pathway uses one legacy string. The later guide has its own
    // three mandatory cards, which must still pass their full validation.
    if (typeof value === 'string') return value
    const card = z.union([
      text, material.strict().transform(v => v.title + ' — ' + v.description),
      z.tuple([text, text]).transform(pair => pair.join(' — ')),
      z.object({advice:text}).strict().transform(v => v.advice),
    ])
    const cards = z.array(card).min(1).max(5).safeParse(Array.isArray(value) ? value : [value])
    return cards.success ? cards.data.join(' · ') : value
  }, text),
})
export const aningSchema = z.object({
  alert: text.optional(),
  pricing: evidence.optional(),
  budget,
  world,
  team,
  rate: z.number().positive(),
  rateDate: z.string().date().optional(),
})

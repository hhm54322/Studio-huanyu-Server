import type { z } from 'zod'
import type { CourseSpan } from './courseEvidence.js'
import type { estimate } from './aningBudget.js'
import type { Schedule } from './patientGuide.js'
export { describeItinerary } from './visitCalendar.js'
import { timeScope } from './pricing/references.js'

type Period = NonNullable<Schedule['reference']>

// Only a complete, procedure-matched interval can determine a public period.
// Do not confuse a study's follow-up, billing window or preliminary step with a course.
function matchingPeriods(spans: CourseSpan[], disease: string, standard: string) {
  const candidates: { period: Period; span: CourseSpan }[] = []
  for (const s of spans) {
    const scope = timeScope(s.id, disease, standard)
    if (scope && !scope.some((k) => k === s.kind)) continue
    // Unclassified sources are already checked by courseEvidence against the exact
    // quote, treatment and clinical interval. Only a named healing interval may
    // be shown separately as a phase. Never promote it to the whole treatment.
    if (s.kind !== 'course' && !(s.kind === 'phase' && /愈合|healing/i.test(s.quote))) continue
    if (
      /计价|随访窗口|理赔|观察期|账单|billing|claim window|length of stay|住院天数/i.test(s.quote)
    )
      continue
    const ranges = [
      ...s.quote.matchAll(
        /(\d+)\s*(?:至|到|[-~–—]|to)\s*(\d+)\s*(个月|周|天|weeks?|months?|days?)/gi,
      ),
    ]
    if (ranges.length !== 1) continue
    const [, lo, hi, u] = ranges[0]
    const unit = /周|week/i.test(u) ? 'week' : /个月|month/i.test(u) ? 'month' : 'day'
    if (+lo <= 0 || +lo > +hi || +hi * (unit === 'week' ? 7 : unit === 'month' ? 30 : 1) > 3650)
      continue
    const staged = /间隔|愈合|两阶段|恢复期|healing|provisional.+final|interval/i.test(s.quote)
    const series =
      !staged &&
      spans.some(
        (row) =>
          row.kind === 'cadence' &&
          row.digest === s.digest &&
          /工作日|每周|每天|weekday|per week|daily/i.test(row.quote),
      )
    candidates.push({
      span: s,
      period: {
        range: [+lo, +hi],
        unit,
        series,
        staged,
        healing: s.kind === 'phase',
        study: /研究(?!中心|所|院|会|机构)|\bstudy\b|\bcohort\b/i.test(s.quote),
      },
    })
  }
  return candidates
}
function samePeriod(a: Period, b: Period) {
  return (
    a.range[0] === b.range[0] &&
    a.range[1] === b.range[1] &&
    a.unit === b.unit &&
    a.series === b.series &&
    a.staged === b.staged &&
    !!a.healing === !!b.healing &&
    a.study === b.study
  )
}

export function referencePeriod(
  spans: CourseSpan[],
  disease: string,
  standard: string,
): Period | undefined {
  const candidates = matchingPeriods(spans, disease, standard)
  const first = candidates[0]?.period
  if (first && candidates.every((row) => samePeriod(row.period, first))) return first
}

// Give the writer only the evidence behind the displayed interval. A recall
// from another study can be valid evidence, but cannot name this card.
export function cardTimingEvidence(
  spans: CourseSpan[],
  disease: string,
  standard: string,
  period?: Period,
) {
  if (!period) return []
  const sources = matchingPeriods(spans, disease, standard)
    .filter((row) => samePeriod(row.period, period))
    .map((row) => row.span)
  const quotes = new Set(sources.map((s) => s.quote))
  if (period.series)
    for (const s of spans) {
      if (s.kind === 'cadence' && sources.some((source) => s.digest === source.digest))
        quotes.add(s.quote)
    }
  return [...quotes]
}

// No appointment is chosen on the intake form. No date inferred by a model
// is an appointment. Leave per-day expenses as rates until actual dates exist.
export function applyVisitBasis(
  raw: z.infer<typeof estimate>,
  spans: CourseSpan[],
  disease: string,
  locale: string,
) {
  const plan = raw.schedule
  if (!plan) return
  const zh = locale === 'zh'
  plan.arrival = null
  raw.firstVisit = zh ? '出发前确认门诊日期' : 'Confirm an appointment before travel'
  delete plan.reference
  plan.dailyLiving = true
  const period = referencePeriod(spans, disease, raw.standard)
  if (period) {
    plan.reference = period
    const factor = period.unit === 'week' ? 7 : period.unit === 'month' ? 30 : 1
    const [lo, hi] = period.range
    plan.treatmentDays = period.healing || period.staged ? null : [lo * factor, hi * factor]
    const unit = zh
      ? { week: '周', day: '天', month: '个月' }[period.unit]
      : ' ' + period.unit + 's'
    const title = period.healing
      ? zh
        ? '愈合阶段参考'
        : 'Healing interval'
      : zh
        ? period.study
          ? '研究中的治疗间隔'
          : '治疗阶段参考'
        : period.study
          ? 'Study interval'
          : 'Course reference'
    raw.course = title + ' ' + lo + '–' + hi + unit
  } else {
    // A duration proposed without a matching source cannot be advertised as
    // the individual's treatment period, even if it is arithmetically plausible.
    plan.treatmentDays = null
    raw.course = zh
      ? '初诊后由医生明确阶段与间隔'
      : 'Confirm stages and intervals at the first consultation'
  }
  plan.trips = []
  plan.continuous = false
  raw.stay = zh
    ? '按实际到院安排计算，境外等待不计入在华时间'
    : 'Count only the days spent in China'
}

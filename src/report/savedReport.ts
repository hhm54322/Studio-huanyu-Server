import type { GeneratedReport } from './types.js'
import type { Evidence } from './pricing/catalog.js'
import { approvedReference } from './pricing/references.js'
import { total } from './aningBudget.js'
import { contradictoryRoute, consultationBudget } from './comparisonScope.js'
import { excludesPricedItem, lowerArchOnly } from './serviceScope.js'
import { reportTerms } from './reportTerms.js'
import { archiveTerm } from './archiveTerms.js'

type Data = GeneratedReport['aning']
type Sources = NonNullable<Evidence['references']>
type Details = Data['budget']
type Range = [number, number]
const copy = {
  zh: ['天', '此项与列明的服务范围不符，已从合计中剔除。请医院核对明细。', '该行的技术描述与项目不符，费用和治疗细节需向医院核实。', '以行前已确认预约为前提，具体日期以医院确认为准。'],
  en: [' days', 'This charge falls outside the stated scope and is excluded from the total. Confirm the breakdown with the hospital.', 'The procedure and description disagree. Confirm the service and price with the hospital.', 'Assumes an advance booking. The hospital confirms the date.'],
  id: [' hari', 'Biaya di luar cakupan tidak dijumlahkan. Konfirmasikan rinciannya dengan rumah sakit.', 'Prosedur dan uraian berbeda. Konfirmasikan layanan dan biaya dengan rumah sakit.', 'Dengan janji sebelumnya. Rumah sakit mengonfirmasi tanggalnya.'],
  ms: [' hari', 'Caj di luar skop tidak dimasukkan dalam jumlah. Sahkan butiran dengan hospital.', 'Prosedur dan penerangan tidak sepadan. Sahkan perkhidmatan dan caj dengan hospital.', 'Dengan janji temu awal. Hospital mengesahkan tarikhnya.'],
  pt: [' dias', 'A cobrança fora do âmbito indicado foi excluída do total. Confirme os itens com o hospital.', 'O procedimento e a descrição divergem. Confirme o serviço e o preço com o hospital.', 'Com marcação prévia. O hospital confirma a data.'],
}
const range = (days: Range, unit: string) => [...new Set(days)].join('–') + unit
const usable = (days?: Range): days is Range => !!days && days.length === 2 &&
  days.every(n => Number.isSafeInteger(n) && n > 0) && days[0] <= days[1]
const isArrival = (s: Sources[number]) => s.id === 'consultationArrival' || s.id === 'oncologyArrival'
const applicable = (s: Sources[number]) =>
  (s.id === 'consultationStay' || s.id === 'consultationArrival' || s.id === 'oncologyArrival') &&
  approvedReference(s.id, s.url) && !!s.checkedAt && usable(s.planningDays)
const triage = (b: Details) => b.scoreBasis && 'status' in b.scoreBasis &&
  ['urgent','mismatch'].includes(b.scoreBasis.status)

export function needsVisitReferences(raw: unknown) {
  const a = (raw as GeneratedReport | undefined)?.aning
  return !!a?.budget?.standard && !triage(a.budget) && !a.budget.schedule?.arrival &&
    !a.pricing?.references?.some(s => isArrival(s) && applicable(s))
}

function planVisit(a: Data, extra: Sources, unit: string, caption: string) {
  const b = a.budget
  if (triage(b)) return
  const review = consultationBudget(b)
  const refs = a.pricing?.references ?? []
  const visit = refs.find(r => isArrival(r) && applicable(r)) ?? extra.find(r => r.id === 'consultationArrival' && applicable(r))
  const stay = [...refs, ...extra].find(r => r.id === 'consultationStay' && applicable(r))
  const schedule = b.schedule ??= { trips: [], arrival: null, treatmentDays: null, continuous: false }
  if (review) {
    schedule.reviewOnly = true
    delete b.imrtSessions
  } else delete schedule.reviewOnly
  if (schedule.arrival) {
    if (schedule.arrival[0] === 0) {
      schedule.arrival = [1, Math.max(1, schedule.arrival[1])]
      b.firstVisit = range(schedule.arrival, unit)
    }
    return
  }
  if (!visit?.planningDays) return
  // Keep reviewed ranges out of booked dates, treatment days and score inputs.
  const pricing: Evidence = a.pricing ??= {status: 'no_match', records: [], missing: [], flags: []}
  pricing.references ??= []
  for (const value of [visit, review ? stay : null]) {
    if (value && !pricing.references.some(r => r.id === value.id && applicable(r))) {
      pricing.references.push(value)
    }
  }
  if (visit.id === 'consultationArrival') {
    b.firstVisit = range(visit.planningDays, unit)
    const landing = a.team.timeline?.[1]
    if (landing && /^(?:落地|抵达|到院|抵华|到达|arrival|first visit|chegada|ketibaan|kedatangan)/i.test(landing.title)) {
      landing.time = b.firstVisit + ' · ' + caption
    }
    if (review && a.world.routes[0]) a.world.routes[0].wait = b.firstVisit + ' · ' + caption
  }
  if (review && !schedule.trips.length && stay?.planningDays) {
    b.stay = range(stay.planningDays, unit)
    a.team.duration = b.stay
  }
}

function reconcileCharges(a: Data, excluded: string, inconsistent: string) {
  const {budget: b, world: w} = a
  const original = b.standard
  const assessment = /仅评估不含治疗|(?:仅含|仅限|只含|只做).{0,18}(?:评估|检查|会诊)|不含手术|assessment only|consultation only/i.test(b.standardNote)
  const secondary = /术中|术后|住院|重症监护|植体植入|固定修复体|牙冠|inpatient|postoperative|intensive care/i
  const workupOnly = !/治疗情景含/.test(b.standardNote) && /仅评估不含治疗|仅含评估与筛查|仅含.{0,8}评估与检查|assessment only/i.test(b.standardNote)
  const outsideScope = (row: Details['medical'][number]) => excludesPricedItem(b.standardNote, [row]) ||
    (workupOnly && /回输|细胞产品|制备|清除化疗|输注后|植骨|植体植入|固定修复体|早期复查与疗效评估|桥接或控制病情治疗|并发症监测与支持治疗|复查与随访评估|药品覆盖范围核对/.test(row.item))
  const conflict = b.medical.some(outsideScope)
  if (conflict) {
    const outside = b.medical.filter(row => outsideScope(row) ||
      (assessment && secondary.test(row.item)))
    // The archived original remains intact. Disputed items must not be
    // sold as optional extras or presented as zero-cost services.
    const kept = b.medical.filter(row => !outside.includes(row))
    if (kept.length) {
      b.medical = kept
      if (assessment && workupOnly && /治疗$/.test(b.standard)) b.standard = b.standard.replace(/与治疗$/, '')
    } else b.medical = b.medical.map(row => ({...row, cny: null, note: excluded}))
    const stale = /合计|总计|总预算|医疗及生活|医疗与生活|total cost/i
    b.reminders = b.reminders.filter(t => !stale.test(t))
    b.patientReminders = [excluded, ...(b.patientReminders ?? []).filter(t => !stale.test(t) && t !== excluded)].slice(0, 3)
    b.costAdvice = excluded
  }
  // A misleading assessment suffix on an itemised treatment is distinct
  // from an assessment without a billed intervention.
  if (/评估$/.test(b.standard) && b.medical.some(r => r.cny &&
      /植体植入|固定修复体|IMRT全?疗程|调强放疗全疗程/.test(r.item))) {
    b.standard = b.standard.slice(0, -2)
  }
  if (b.medical.some(r => r.cny && /基台与固定修复/.test(r.item))) {
    b.standardNote = b.standardNote.replace(/仅评估不含治疗，(?=治疗情景含)/, '')
  }
  const lower = lowerArchOnly(b.standard) && !/双颌|上下颌|上颌种植/.test(b.disease)
  if (lower) {
    const wrong = /上颌窦|窦底提升|sinus (?:lift|augmentation)/i
    b.extras = b.extras?.filter(r => !wrong.test(r.item))
    b.reminders = b.reminders.filter(t => !wrong.test(t))
    b.patientReminders = b.patientReminders?.filter(t => !wrong.test(t))
    b.uncertainty = b.uncertainty.replace(/\/?上颌窦相关处理/g, '')
  }
  const review = consultationBudget(b)
  const planningOnly = /仅评估与计划|planning only/i.test(b.standardNote) && /不含治疗实施|excludes treatment/i.test(b.standardNote)
  // A changed domestic scope cannot validate old international treatment
  // prices, even when the same short label appears in another country.
  const rescope = (conflict && review) || planningOnly
  if (rescope) {
    w.interpretation = []
    w.waitSummary = ''
  }
  const key = (s: string) => s.normalize('NFKC').replace(/\s+/g, '').replace(/^调强放疗\(IMRT\)$/i, 'IMRT').toLowerCase()
  for (const [i, r] of w.routes.entries()) {
    const domestic = i < 2 && /^(?:中国|china|tiongkok|cina|🇨🇳)/i.test(r.country)
    const same = domestic && !!r.method && key(r.method) === key(i ? b.alternative : original)
    if ((domestic && !same) || contradictoryRoute(r.method, r.tech)) {
      r.tech = r.wait = r.outcome = r.experience = inconsistent
      // A bundled alternative has no independent breakdown to support it.
      // Preserve the primary itemised estimate if only the comparison is wrong.
      if (same && i === 1) b.alternativeCny = null
      r.days = r.usd = r.local = null
      r.scores = [null, null, null, null, null]
      w.interpretation = []
      continue
    }
    if (rescope && !domestic) {
      r.days = r.usd = r.local = null
      r.scores = [null, null, null, null, null]
      r.tech = r.wait = r.outcome = r.experience = inconsistent
      continue
    }
    if (same && (review || planningOnly)) {
      const note = i ? b.alternativeNote : b.standardNote
      // Use the actual scope instead of imported text about surgery.
      if (note && (rescope || /手术|切除|微创|显微镜|机器人|术后|开胸|lobectomy|surgical|resection|postoperative/i.test(r.tech)))
        r.tech = note
    }
    if (same && a.rate > 0) {
      r.method = i ? b.alternative : b.standard
      r.local = i ? b.alternativeCny : total(b.medical)
      r.currency = 'CNY'
      r.usd = r.local && [Math.round(r.local[0] / a.rate), Math.round(r.local[1] / a.rate)]
    } else if (r.currency === 'USD' && r.usd) r.local = r.usd
  }
}

// Only the detached public copy is updated. An archived score is never
// invented, recalculated from another case, or written back to storage.
export function normalizeSavedReport(report: GeneratedReport, locale: string, extra: Sources) {
  const a = report.aning
  if (!a?.budget?.standard || !Array.isArray(a.budget.medical) || !a.world?.routes?.length ||
      !Array.isArray(a.team?.hospitals) || !a.team.timeline) return
  if (!Object.hasOwn(copy, locale)) return
  const [unit, excluded, inconsistent, caption] = copy[locale as keyof typeof copy]
  const b = a.budget
  if ('score' in b) report.score = b.score
  reconcileCharges(a, excluded, inconsistent)
  a.team.hospitals = a.team.hospitals.filter((h,i,all) =>
    all.findIndex(row => row.name.trim() === h.name.trim() && row.city === h.city) === i)
  for (const h of a.team.hospitals) {
    if (/^(待核实|待确认|待定)$/.test(h.name) && h.city && !h.city.includes('待')) h.name = h.city + ' · ' + h.name
  }
  planVisit(a, extra, unit, caption)
  if (['pt','ms','id'].includes(locale)) {
    const translated = reportTerms(a, locale)
    report.aning = JSON.parse(JSON.stringify(translated, (_, v) =>
      typeof v === 'string' ? archiveTerm(v, locale) : v))
  }
}

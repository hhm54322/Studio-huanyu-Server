import type { GeneratedReport } from './types.js'

// Import only the line items of a pre-structured archive. No stored
// subtotal, comparison fee or cached conversion is an input to pricing.
// A malformed structured report must never be mistaken for this format.
export function importArchiveItems(r: GeneratedReport) {
  if (Object.hasOwn(r, 'aning') || !Array.isArray(r.plan?.breakdown) ||
      !Array.isArray(r.countries) || !r.countries.length || !Array.isArray(r.hospitals) ||
      !Array.isArray(r.concerns) || typeof r.plan.direction !== 'string') return
  const c = r.plan.costBreakdown
  const items = (rows: { item: string; cost: string; note?: string }[]) =>
    rows.map(line => ({item: line.item, cny: archivedCny(line.cost), note: line.note || line.item}))
  const medical = items(c?.coreMedical?.items ?? r.plan.breakdown)
  if (!medical.length) return
  const standard = r.plan.direction || r.disease
  r.aning = {
    rate: 7.2,
    budget: {
      disease:r.disease, message:r.treatment, score:r.score, next:r.plan.direction,
      uncertainty:r.disclaimer, stay:r.plan.duration, firstVisit:'', course:'',
      standard, standardNote:c?.coreMedical?.tip || '', alternative:'', alternativeNote:'',
      alternativeCny:null, medical, extras:[], living:items(c?.living?.items ?? []),
      costAdvice:c?.currencyNote || '', reminders:r.concerns.slice(0,3).map(x=>x.solution),
    },
    world: {
      routes:r.countries.map(row=>({
        country:row.name, method:/^(?:中国|China|Tiongkok|Cina)$/i.test(row.name) ? standard : '',
        currency:'', local:null, usd:null, tech:row.tech, wait:row.wait, days:null,
        outcome:row.prognosis || '', experience:row.service, scores:Array(5).fill(null),
      })),
      warning:'', interpretation:[],
    },
    team: {
      hospitals:r.hospitals.map(h=>({
        name:h.name, city:h.city, level:'', volume:'', wait:h.waitTime || '', fee:'',
        profile:h.reason, tech:h.department || '', mdt:'', international:h.internationalPatients || '',
        fit:'', reason:h.reason, doctors:h.department?[{role:'',department:h.department,duty:'',why:''}]:[],
      })),
      selection:'', roles:[], support:[], duration:r.plan.duration,
      timeline:(r.plan.timeline ?? []).map(x=>({...x,time:x.time || ''})),
      preparation:(r.plan.preparation ?? []).map(x=>({...x,description:x.description || ''})),
      optional:'', background:'', upgrade:'', advancedQuestion:'', advancedAnswer:'', family:'',
    },
  }
  delete r.plan.costBreakdown
  for (const country of r.countries) country.fee = '—'
}

function archivedCny(value: string): [number, number] | null {
  if (typeof value !== 'string') return null
  const match = /^(?:CNY|￥|¥)\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\s*[-–]\s*(?:CNY|￥|¥)?\s*(\d{1,3}(?:,\d{3})+|\d+))?(?:（约\$[\d,$ –-]+）)?$/i.exec(value.trim())
  if (!match) return null
  const lo = Number(match[1]!.replace(/,/g, ''))
  const hi = Number((match[2] || match[1]!).replace(/,/g, ''))
  return lo > 0 && hi >= lo && hi <= 1e10 ? [lo, hi] : null
}

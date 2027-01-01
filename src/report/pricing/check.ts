import { clinicalResource } from './clinicalResources.js'
import { clinicalService } from './serviceEvidence.js'
import {serviceInquiry} from '../briefCatalogue.js'
import { outsideGeneralClinic } from './selfPay.js'
import { consultationTopic } from '../consultationTopics.js'
import { scoringService } from '../comparisonScope.js'
import { isConsultationDepartment, isVisitListing } from './internationalVisits.js'
import { serviceMethods, eligible } from './departmentFees.js'
import { departmental, dentalDirectory } from './departmentProfiles.js'
import { ensureCellProduct } from './stageBudget.js'
import { courseSource, hasCourseReceipt } from './internationalCart.js'
import { applies, methods } from './projects.js'
import { isProfile, isScheduleExample, matchesReference } from './references.js'
import type { Evidence, Tariff } from './catalog.js'
import type { aningSchema } from '../aningSchema.js'
import type { z } from 'zod'
type Report = z.infer<typeof aningSchema>
type PriceRow = Report['budget']['medical'][number]
const imrt = /\bIMRT\b|IMRT|调强放射治疗|调强放疗/i
const proton = /质子|proton|протон/i
const carbon = /重离子|carbon[ -]?ion|heavy[ -]?ion|ion berat|íons pesados/i
export function charge(t: Tariff, count: number) {
  if (!Number.isSafeInteger(count) || count < 1 || count > 365) throw Error('Invalid billing count')
  const units = Math.min(count, t.maxUnits ?? count)
  if (t.unit !== 'session' && count !== 1 && t.unit !== 'course')
    throw Error('Not a session tariff')
  return t.unit === 'course'
    ? t.amount
    : Math.min(t.cap ?? Infinity, t.amount + (units - 1) * (t.next ?? t.amount))
}
// No pooling different payers or regions. Compare the model's isolated beam line
// against each independent schedule; never compare a full invoice to a unit tariff.
export function checkLine(row: PriceRow, count: number | undefined, e: Evidence) {
  if (
    !imrt.test(row.item) ||
    /计划|定位|化疗|套餐|含加收|图像引导|planning|simulation|chemo|bundle|IGRT/i.test(row.item) ||
    !row.cny
  )
    return []
  const amount = row.cny
  const results = e.records
    .flatMap((r) =>
      r.items
        .filter((i) => i.method === 'imrt')
        .map((i) => {
          if (!count && !i.maxUnits) return null
          const value = charge(i, count ?? i.maxUnits!)
          return {
            id: r.id,
            value,
            above: amount[0] > value,
            below: !!count && amount[1] < value,
          }
        }),
    )
    .filter((r) => r !== null)
  return results
}
// Evidence and data-quality flags stay structured. Never append a second
// set of instructions, URLs or historical tariffs to the patient's reminders.
export function attachEvidence(report: Report, raw: Evidence, request = '', disease = '') {
  const b = report.budget
  const scoring=scoringService(b)
  const china = [b.standard, b.alternative, ...b.medical.map((r) => r.item)].join(' ')
  // Never infer an implant plan by joining e.g. a full-mouth cleaning
  // and a hypothetical alternative mentioning implant assessment.
  const oral = [b.standard, ...b.medical.map((r) => r.item), request]
    .filter((v) => !/不做种植|不考虑种植|without implants|no implants/i.test(v))
    .join(' ')
  const implant = /植体|种植|implant|all[ -]?on[ -]?[46]/i.test(oral)
  const placement =
    implant &&
    /全牙弓|全弓|单颌|半口|全口(?!洁治|牙周|检查|洗牙|清洁)|全颌|无牙颌|牙列缺失|all[ -]?on[ -]?[46]|full[ -]?arch|edentulous/i.test(
      oral,
    )
  const reconstruction = placement && /固定|咬合重建|全牙弓|all[ -]?on[ -]?[46]|fixed/i.test(oral)
  const japan = report.world.routes
    .filter((r) => r.country === '日本')
    .map((r) => r.method)
    .join(' ')
  // Include requested modalities as clearly separated public benchmarks only.
  const beams = china + ' ' + request
  const comparison =
    /比较|费用|价格|预算|compare|pricing|cost|biaya|kos\b|custo|quanto custa/i.test(request) &&
    !/不考虑|排除|不做|不要|拒绝|无需|declined|exclude|do not|tanpa|tidak|não|sem\b/i.test(request)
      ? beams
      : china
  const services = china + ' ' + (b.disease ?? '')
  // The Beijing public outpatient tariff is not an international consultation quote.
  const records = raw.records
    .filter((r) => r.id !== 'bjVisit' || !scoring.assessment)
    .map((r) => ({
      ...r,
      items: r.items.filter((i) =>
        Object.hasOwn(serviceMethods, i.method)
          ? eligible(i.method as keyof typeof serviceMethods, request) ||
            eligible(i.method as keyof typeof serviceMethods, services)
          : i.method in methods
            ? applies(
                i.method as keyof typeof methods,
                ['fixedArch', 'singleImplant', 'implantSystem'].includes(i.method)
                  ? oral
                  : comparison,
              )
            : i.method === 'archPlacement'
              ? placement
              : i.method === 'fixedReconstruction'
                ? reconstruction
                : i.method === 'carbon'
                  ? carbon.test(i.currency === 'JPY' ? japan : comparison)
                  : i.method === 'imrt'
                    ? imrt.test(comparison)
                    : proton.test(comparison),
      ),
    }))
    .filter((r) => r.items.length)
  // The final evidence filter must use the same intake identity as lookup and scoring.
  // Keep the original request for procedure selection and negation checks above.
  const intake = [disease || b.disease, scoring.assessment ? serviceInquiry(consultationTopic(request)) : request].join(' ')
  const e: Evidence = {
    ...raw,
    records,
    flags: [...raw.flags],
    references: raw.references?.filter((r) => {
      if(r.id===courseSource)return hasCourseReceipt(b,raw)
      // Use the intake category for travel references. A localized diagnosis
      // can express uncertainty without repeating the original disease label.
      if (isScheduleExample(r.id)) return matchesReference(r.id, intake)
      // Keep studies attached to the primary procedure. A second option
      // with a different technique can neither qualify nor disqualify it.
      const study=clinicalResource(r.id)
      if(study)return study.match(intake+' '+scoring.standard)
      const service=clinicalService(r.id)
      if(service)return service.indication(intake) && service.procedure(scoring.standard)
      if (isVisitListing(r.id) || isConsultationDepartment(r.id) || r.id === 'lungMdtCN')
        return scoring.assessment && matchesReference(r.id, intake)
      if (
        [
          'dentalSupply',
          'dentalTime',
          'xmuDental',
          'sgImplant',
          'usArch',
          'sgArch',
          'jlFixedSix',
        ].includes(r.id)
      )
        return implant && matchesReference(r.id, oral)
      return (
        (isProfile(r.id) && matchesReference(r.id, intake)) ||
        Object.hasOwn(departmental, r.id) ||
        Object.hasOwn(dentalDirectory, r.id) ||
        matchesReference(r.id, comparison + ' ' + b.disease)
      )
    }),
    status:
      !records.length && ['matched', 'partial'].includes(raw.status)
        ? raw.missing.length
          ? 'unavailable'
          : 'no_match'
        : raw.status,
  }
  report.pricing = e
  for (const row of b.medical) {
    const refs = checkLine(row, b.imrtSessions ?? undefined, e)
    if (!refs.length) continue
    const diff = refs.filter((x) => x.above || x.below)
    if (diff.length || (!b.imrtSessions && row.cny && refs.some((x) => row.cny![1] > x.value)))
      e.flags.push('imrt_difference:' + (diff.length ? diff : refs).map((x) => x.id).join(','))
  }
  const drugRecords = records.filter((r) =>
    r.items.some((i) => i.method === 'axi' || i.method === 'relma'),
  )
  for (const r of drugRecords) e.flags.push('historical_drug_only:' + r.id)
  return report
}

function sameService(t:Tariff, scope:string, item:string) {
  if (!Object.hasOwn(serviceMethods,t.method)) return true
  const active=scope.replace(/(?:排除|不含|不包括|excludes?|excluding|não inclui|tidak termasuk)[^。；;.]*|非(?:常规)?(?:特需|国际部)/gi,'')
  if (outsideGeneralClinic(active, item)) return false
  if (/[+＋、]|联合|含其他|连同|组合|套餐|多学科|方案讨论|病理|第二意见|(?:\band\b|\bor\b|\bou\b|\bdan\b|\batau\b|\bcom\b)|combined|multidisciplin|second opinion|pendapat kedua|opini kedua|segunda opinião/i.test(item)) return false
  switch (t.source) {
    case 'bjVisit':
      return /北京|Beijing/i.test(active) &&
        /普通门诊|普通部|general outpatient|ordinary department|consulta geral|rawat jalan umum|pesakit luar biasa/i.test(active) &&
        !/专家|主任|知名|specialist|especialista|pakar/i.test(item)
    case 'linshu': return /临沭县人民医院|Linshu County People/i.test(active)
    case 'nkOps': return /在昌省直|南昌省直|Nanchang.{0,30}provincial/i.test(active)
    default: return false
  }
}

// A package estimate can exceed a component. Compare only detached service
// lines and label the scope difference, never substitute the public amount.
export function auditComponents(
  b: Pick<Report['budget'], 'medical' | 'standard'> & Partial<Pick<Report['budget'],'standardNote'>>,
  e: Evidence,
  locale: string,
) {
  const zh = locale === 'zh'
  const charges = e.records.flatMap((r) => r.items.filter((i) => i.currency === 'CNY'))
  for (const row of b.medical) {
    // Planning, workup and consultations cannot be checked against a treatment tariff.
    if (
      /初诊|评估|检查|复核|筛查|定位|计划|验证|咨询|会诊|随访|复查|术前|术后|initial visit|assessment|evaluation|eligibility|consultation|planning|simulation|screening|follow[- ]?up|work[- ]?up/i.test(
        row.item,
      )
    )
      continue
    const basis = [b.standard,b.standardNote,row.item,row.note].join(' ')
    if (
      b.medical.length === 1 &&
      row.cny &&
      charges.some((i) => {
        if (!sameService(i,basis,row.item) || (i.method==='visit' && eligible('visit',row.item))) return false
        const matches =
          i.method in methods
            ? applies(i.method as keyof typeof methods, b.standard + ' ' + row.item)
            : i.method === 'proton'
              ? proton.test(b.standard)
              : i.method === 'carbon'
                ? carbon.test(b.standard)
                : false
        return matches && row.cny!.every((n) => n === i.amount || n === i.cap)
      })
    ) {
      e.flags.push('single_service_as_total:CN')
      row.cny = null
      row.note = zh
        ? '仅有分项或有限套餐参考，无法确认完整总额。'
        : 'A single component or limited package cannot establish the full cost.'
    }
    if (
      !row.cny ||
      /住院|打包|套餐|含麻醉|综合|全程|材料|耗材|implant|package|bundle|admission/i.test(row.item)
    )
      continue
    const line = row.item
    const beam = proton.test(line) || carbon.test(line)
    const refs = charges.filter((i) => {
      if (beam)
        return (
          !/含.{0,18}(定位|计划|复查|住院)|includes?.{0,35}(planning|admission|follow-up)/i.test(row.note) &&
          i.cap &&
          (i.method === 'proton' ? proton.test(line) : i.method === 'carbon' && carbon.test(line))
        )
      if (i.method === 'fusion' || i.method === 'decompression') {
        if (!/在昌省直|南昌省直|Nanchang.{0,30}provincial/i.test(basis) ||
            !/手术费|手术$|surgery|operation/i.test(line)) return false
        if (i.method === 'decompression' && /融合|fusion/i.test(line)) return false
        return applies(i.method, b.standard + ' ' + line) && methods[i.method][2].test(line)
      }
      if (i.method === 'axi' || i.method === 'relma') {
        if (
          !/药品|产品费|制剂|药费|阿基仑赛|瑞基奥仑赛|drug|product|axicabtagene|relmacabtagene/i.test(
            line,
          )
        )
          return false
        return applies(i.method, line + ' ' + b.standard)
      }
      if (i.method === 'archPlacement' || i.method === 'fixedReconstruction') {
        if (!/公立|public hospital|hospital público|hospital awam|rumah sakit umum/i.test(basis)) return false
        if (!/半口|全颌|全牙弓|单颌|全弓|all[ -]?on|full[ -]arch/i.test(b.standard + ' ' + line))
          return false
        return i.method === 'archPlacement'
          ? /植入手术费|种植手术费|placement fee/i.test(line)
          : /固定咬合重建费|fixed reconstruction fee/i.test(line)
      }
      if (Object.hasOwn(serviceMethods, i.method))
        return (
          eligible(i.method as keyof typeof serviceMethods, line) &&
          sameService(i,basis,line)
        )
      if (i.method === 'largeJoint')
        return /在昌省直|南昌省直|Nanchang.{0,30}provincial/i.test(basis) && /手术费|surgery fee/i.test(line) && applies('largeJoint', line)
      return false
    })
    if (refs.length)
      e.flags.push(
        'public_component_compared:' +
          b.medical.indexOf(row) +
          ':' +
          refs.map((i) => i.source + '.' + i.code).join(','),
      )
    const outside = refs.filter(
      (i) => row.cny![0] > (i.cap ?? i.amount) || (!i.cap && row.cny![1] < i.amount),
    )
    if (!outside.length) continue
    e.flags.push('component_difference:' + outside.map((i) => i.source + '.' + i.code).join(','))
    // A comparison flag is for internal review. It cannot establish
    // either a patient-specific surcharge or a replacement quote.
  }
  if (!hasCourseReceipt(b,e,locale) && ensureCellProduct(b,locale) && !e.flags.includes('drug_cost_unconfirmed'))
    e.flags.push('drug_cost_unconfirmed')
}

// Block promotion of public single-service prices to entire course totals.
// Runs before reconciliation, so all derived USD amounts and dependent scores agree.
export function guardTotals(b: Report['budget'], w: Report['world'], e: Evidence, locale: string) {
  const rows = e.records.flatMap((r) => r.items)
  const caps = rows.filter((r) => r.method === 'proton' && r.cap).map((r) => r.cap!)
  const yen = rows.filter((r) => r.method === 'carbon' && r.currency === 'JPY').map((r) => r.amount)
  const zh = locale === 'zh'
  const pending = zh
    ? '公开收费仅覆盖照射项目，请另行确认完整治疗费用。'
    : 'Published price covers irradiation only. Confirm total cost with the hospital.'
  if (
    proton.test(b.alternative) &&
    b.alternativeCny &&
    b.alternativeCny.every((n) => caps.includes(n))
  ) {
    b.alternativeCny = null
    b.alternativeNote = pending
    e.flags.push('single_service_as_total:CN')
  }
  for (const r of w.routes.slice(2)) {
    if (
      r.country === '日本' &&
      r.currency === 'JPY' &&
      carbon.test(r.method) &&
      r.local &&
      r.local.every((n) => yen.includes(n))
    ) {
      r.local = r.usd = null
      r.scores[0] = null
      e.flags.push('single_service_as_total:JP')
    }
  }
  const components = rows.filter(
    (r) => r.method in methods || (r.method === 'carbon' && r.currency === 'CNY'),
  )
  const matches = (item: Tariff, plan: string) =>
    item.method === 'carbon'
      ? carbon.test(plan)
      : applies(item.method as keyof typeof methods, plan)
  const promoted = (range: number[], currency: string, plan: string) => {
    const amounts = components
      .filter((i) => i.currency === currency && matches(i, plan) && i.method!=='visit' && sameService(i,plan,plan))
      .flatMap((i) => [i.amount, i.cap])
    return range.every((v) => amounts.includes(v))
  }
  if (b.alternativeCny && promoted(b.alternativeCny, 'CNY', b.alternative)) {
    b.alternativeCny = null
    b.alternativeNote = zh
      ? '分项或有限套餐不能作为全程报价。'
      : 'A component or limited package cannot establish the total.'
    e.flags.push('single_service_as_total:CN')
  }
  for (const r of w.routes.slice(2)) {
    if (!r.local || !promoted(r.local, r.currency, r.method)) continue
    r.local = r.usd = null
    r.scores[0] = null
    e.flags.push('single_service_as_total:' + r.currency)
  }
  const hasPrice =
    /(?:\d[\d,.]*\s*(?:万|元|美元|日元|人民币|USD|CNY|JPY|SGD)|(?:USD|CNY|JPY|SGD|[$¥￥])\s*\d)/i
  w.interpretation = w.interpretation.map((s) =>
    hasPrice.test(s)
      ? zh
        ? '请按表中同一方案比较费用，先确认是否含定位、检查、住院及其他加收。'
        : 'Compare like treatment scopes in the table and confirm all exclusions.'
      : s,
  )
}

import { assessment, planning } from '../billingNotes.js'
import { consultationTopic } from '../consultationTopics.js'
import { evaluationOnly } from '../comparisonScope.js'
import { isConsultationDepartment, isVisitListing } from './internationalVisits.js'
import { serviceMethods, eligible } from './departmentFees.js'
import { departmental, dentalDirectory } from './departmentProfiles.js'
import { applies, methods, cart } from './projects.js'
import { isProfile, isScheduleExample, matchesReference } from './references.js'
import { sources, type Evidence, type Tariff } from './catalog.js'
import type { aningSchema } from '../aningSchema.js'
import type { z } from 'zod'
type Report = z.infer<typeof aningSchema>
type PriceRow = Report['budget']['medical'][number]
const imrt = /\bIMRT\b|IMRT|调强放射治疗|调强放疗/i
const proton = /质子|proton|протон/i
const carbon = /重离子|carbon[ -]?ion|heavy[ -]?ion|ion berat|íons pesados/i
const number = (v: number) => v.toLocaleString('en-US')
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
export function references(e: Evidence) {
  // Supply only the primitive for which we can independently verify calculations.
  return e.records
    .map((r) => ({
      issuer: r.issuer,
      scope: r.scope,
      date: r.date,
      items: r.items.filter((i) => i.method === 'imrt'),
    }))
    .filter((r) => r.items.length)
}
export const guidance =
  'publicTariffs仅用于核对单项费用。各地各算，公立普通部指导价不代表国际患者实付，不能外推到全国、其他国家或未核实的医院。session为单次，amount为首次，后续用next或amount，maxUnits为计费上限，cap为单项疗程上限。北京调强仅限常规分割。质子和重离子不可互换。禁止以单项代替总价或按报价反推治疗次数。若已有明确常规IMRT预算次数，imrtSessions用整数注明照射预算计价假设，未知、非常规或无此项填null，不能据此建议治疗次数。IMRT基础照射单独一行，不含定位计划或任何加收，其他加收单列，note解释预算依据。没有匹配来源时明确为模型估算。禁止声称检索过其他来源，不输出网址。IMRT基础照射note仅写服务内容、除外项和差异原因，不自行写单价、计费次数与封顶价，由程序分地区计算。不能把北京计费上限用于其他地区。质子与重离子只有单项价，不能当作备选全疗程费用，缺乏独立全疗程依据则总价填null。'
export function reviewTariffs(rows: PriceRow[], count: number | undefined, e: Evidence) {
  const problems: string[] = []
  for (const row of rows) {
    const refs = checkLine(row, count, e)
    if (refs.some((r) => r.above || r.below))
      problems.push(
        '基础照射与地方公示价有差异，请核对计费次数、封顶和加收是否混入，说明差异，不能编造或强行贴价。' +
          JSON.stringify(refs),
      )
  }
  return problems
}
function describe(i: Tariff, zh: boolean) {
  if (i.method in methods) {
    const title = methods[i.method as keyof typeof methods][zh ? 0 : 1]
    return title + ' (' + i.code + ') ' + i.currency + ' ' + number(i.amount)
  }
  if (i.method === 'archPlacement' || i.method === 'fixedReconstruction') {
    const surgery = i.method === 'archPlacement'
    const title = surgery
      ? zh
        ? '全牙弓植入'
        : 'Full arch placement'
      : zh
        ? '固定咬合重建'
        : 'Fixed reconstruction'
    return (
      title +
      ' (' +
      i.code +
      ') CNY ' +
      number(i.amount) +
      (surgery ? (zh ? '/例' : '/case') : zh ? '/件' : '/piece')
    )
  }
  const label =
    i.method === 'imrt'
      ? 'IMRT'
      : i.method === 'proton'
        ? zh
          ? '质子'
          : 'Proton'
        : zh
          ? '重离子'
          : 'Carbon ion'
  const terms = [
    label +
      ' ' +
      i.currency +
      ' ' +
      number(i.amount) +
      (i.unit === 'course'
        ? zh
          ? '/疗程'
          : '/course'
        : i.next
          ? zh
            ? ' 首次'
            : ' first'
          : zh
            ? '/次'
            : '/session'),
  ]
  if (i.next) terms.push((zh ? '此后每次 ' : 'subsequent ') + number(i.next))
  if (i.maxUnits)
    terms.push(
      (zh ? '最高计费 ' : 'max billed ') +
        i.maxUnits +
        (zh ? ' 次，基本项上限 ' : ' sessions, base cap ') +
        number(charge(i, i.maxUnits)),
    )
  if (i.cap)
    terms.push((zh ? '同一适应症每疗程上限 ' : 'cap per indication per course ') + number(i.cap))
  return terms.join(zh ? '，' : ', ')
}
export function attachEvidence(report: Report, raw: Evidence, locale: string, request = '', disease = '') {
  const b = report.budget
  const zh = locale === 'zh'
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
    .filter((r) => r.id !== 'bjVisit' || !evaluationOnly(b.standard))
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
  const intake = [disease || b.disease, evaluationOnly(b.standard) ? consultationTopic(request) : request].join(' ')
  const e: Evidence = {
    ...raw,
    records,
    flags: [...raw.flags],
    references: raw.references?.filter((r) => {
      // Use the intake category for travel references. A localized diagnosis
      // can express uncertainty without repeating the original disease label.
      if (isScheduleExample(r.id)) return matchesReference(r.id, disease || b.disease || '')
      if (isVisitListing(r.id) || isConsultationDepartment(r.id) || r.id === 'lungMdtCN')
        return evaluationOnly(b.standard) && matchesReference(r.id, intake)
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
  const notes: string[] = []
  const visitRates = e.references?.flatMap(r => isVisitListing(r.id) ? r.visitRates ?? [] : []) ?? []
  if (visitRates.length) {
    const fees = [...new Set(visitRates.map(v => v.cny))].sort((a, b) => a - b).join(' / ')
    notes.push(zh
      ? '北京协和医院国际门诊公示诊查费样本（元/次）' + fees + '。不含检查或治疗，实际费用请向接诊医院核实。'
      : 'PUMCH international consultation fee samples (CNY per visit) ' + fees + '. Tests and treatment excluded. Confirm the fee with the hospital.')
  }
  if (!records.length && !visitRates.length) {
    notes.push(
      zh
        ? '未取得适用的公开价格，金额为情景估算，请向接诊医院索取分项自费报价。'
        : 'No applicable public tariff verified. Ask the hospital for an itemised self-pay quote.',
    )
  } else if (records.length) {
    notes.push(
      zh
        ? '费用核对 · 以下按咨询项目及预算方案列示单项、套餐或历史账单参考，各地区、机构及支付口径分别列示，请勿直接相加。报告总额为模型估算，国际患者实际收费需另行确认。'
        : 'References for requested or planned services, limited packages or historical bills. Do not combine sources. Totals are model estimates. Verify international self-pay eligibility and pricing.',
    )
    for (const r of records) {
      const s = sources[r.id]
      notes.push(
        [
          (zh ? s.name : s.en) + ' · ' + (zh ? s.scope : s.scopeEn),
          r.items.map((i) => describe(i, zh)).join(' / '),
          ...(r.validThrough ? [(zh ? '有效至 ' : 'Valid through ') + r.validThrough] : []),
          (s.date ? (zh ? '适用或资料日期 ' : 'Source date ') + s.date + ' · ' : '') +
            (zh ? '核对 ' : 'Checked ') +
            r.checkedAt.slice(0, 10),
          r.url,
        ].join(' · '),
      )
    }
    if (records.some((r) => r.id === 'sz' || r.id === 'sh')) {
      notes.push(
        zh
          ? '公立分项仅作历史参照，不能按植体枚数乘算全牙弓服务，不替代民营机构报价。植体、基台、修复材料、临时牙和额外治疗需分项核对。未将这些价格叠加到预算。'
          : 'Historical public service charges only. Do not multiply arch fees by implant count. Verify materials, temporaries and additional treatment separately. These charges are not added to the budget.',
      )
    }
    if (e.missing.length)
      notes.push(
        zh
          ? '部分来源未能核对，以上只列出核对成功的项目。'
          : 'Some sources unavailable. Only checked items shown.',
      )
  }
  for (const row of b.medical) {
    const refs = checkLine(row, b.imrtSessions ?? undefined, e)
    if (!refs.length) continue
    if (
      zh &&
      !e.flags.some((x) => x.startsWith('illustration:')) &&
      /(?:每次|计费|上限|元|单价|封顶)/.test(row.note)
    )
      row.note =
        '基础照射预算单列。请医院确认实际次数、计费上限，以及定位、计划和影像引导是否另收。'
    if (e.flags.some((x) => x.startsWith('illustration:'))) continue
    const diff = refs.filter((x) => x.above || x.below)
    if (diff.length || (!b.imrtSessions && row.cny && refs.some((x) => row.cny![1] > x.value)))
      e.flags.push('imrt_difference:' + (diff.length ? diff : refs).map((x) => x.id).join(','))
    const flagged = e.flags.some((s) => s.startsWith('imrt_difference'))
    const text = zh
      ? (b.imrtSessions
          ? '按预算假设 ' + b.imrtSessions + ' 次核算基本项，非治疗建议。'
          : '仅核对基本项收费上限。') +
        refs
          .map((x) => sources[x.id].name.replace('医保局', '') + ' ¥' + number(x.value))
          .join('、') +
        (flagged ? '。与部分公示标准有差异，请核实分割方式、加收及接诊渠道。' : '。')
      : (b.imrtSessions
          ? 'Illustrative billing only, ' + b.imrtSessions + ' sessions. '
          : 'Base cap only. ') +
        refs.map((x) => sources[x.id].en + ' CNY ' + number(x.value)).join(', ') +
        (flagged ? '. Difference: verify add-ons, fractionation and payer.' : '')
    row.note = row.note.slice(0, 900) + ' ' + text
  }
  const drugRecords = records.filter((r) =>
    r.items.some((i) => i.method === 'axi' || i.method === 'relma'),
  )
  if (drugRecords.length) {
    for (const r of drugRecords) e.flags.push('historical_drug_only:' + r.id)
    notes.push(
      zh
        ? '药品公示为历史参考。请先确认产品、现价及预算是否包含药品本身，不能将采集、制备或住院费用当作药品价。'
        : 'Historical listing only. Confirm the product, current price and whether the budget includes the drug itself. Processing and admission charges are separate.',
    )
  }
  for (const ref of e.references ?? []) {
    notes.push(
      [
        zh ? '公开资料，接诊另核' : 'Public reference, confirm availability',
        zh ? ref.summary : ref.summaryEn,
        ref.checkedAt.slice(0, 10),
        ref.url,
      ].join(' · '),
    )
  }
  if (e.flags.some((f) => f.startsWith('missing_reference:')))
    notes.push(
      zh ? '部分机构或目录资料未能核对。' : 'Some public references could not be verified.',
    )
  b.reminders.push(...notes)
  return report
}

export function uncertainProduct(b: Pick<Report['budget'], 'medical' | 'standard'>) {
  if (!cart.test(b.standard) || /仅评估|仅咨询|assessment only|consultation only/i.test(b.standard))
    return false
  const named = b.medical.filter(
    (r) => cart.test(r.item) || /细胞|制备|制剂|cell|manufactur/i.test(r.item),
  )
  const explicit = named.some(
    (r) =>
      !/不含|另计|另核|未含|制剂.{0,8}(?:不明|待核)|excluding|not included|coverage unclear/i.test(
        r.note,
      ) &&
      (/药品|制剂|产品费|购药|药费|drug|product|阿基仑赛|瑞基奥仑赛/i.test(r.item) ||
        /(?:含|包括).{0,8}(?:药品|制剂|细胞产品|购药|药费)|includes? (?:the )?(?:drug|product)/i.test(
          r.note,
        )),
  )

  return !explicit && b.medical.some((r) => /制备|回输|输注|infusion|manufactur/i.test(r.item))
}

// A package estimate can exceed a component. Compare only detached service
// lines and label the scope difference, never substitute the public amount.
export function auditComponents(
  b: Pick<Report['budget'], 'medical' | 'standard'>,
  e: Evidence,
  locale: string,
) {
  const zh = locale === 'zh'
  const charges = e.records.flatMap((r) => r.items.filter((i) => i.currency === 'CNY'))
  if (uncertainProduct(b)) {
    if (!b.medical.some((r) => r.item === '药品覆盖范围核对' || r.item === 'Drug coverage check')) {
      e.flags.push('drug_cost_unconfirmed')
      const therapyLine = b.medical.find((r) => /制备|回输|输注|infusion|manufactur/i.test(r.item))
      if (therapyLine && b.medical.length >= 12) {
        therapyLine.cny = null
        therapyLine.note = zh
          ? '制剂是否已包含尚不明确，暂停合计，避免漏算或重复计费。'
          : 'Product coverage unclear. Total withheld to prevent omission or double charging.'
      } else if (therapyLine) {
        // Do not silently add a historical drug price to a possible bundle.
        b.medical.push({
          item: zh ? '药品覆盖范围核对' : 'Drug coverage check',
          cny: null,
          note: zh
            ? '须确认制剂费用是否已含在现有项目内。暂停合计，不重复计费。'
            : 'Verify whether the product is already bundled before calculating a total.',
        })
      }
    }
  }
  for (const row of b.medical) {
    // Planning, workup and consultations cannot be checked against a treatment tariff.
    if (
      /初诊|评估|检查|复核|筛查|定位|计划|验证|咨询|会诊|随访|复查|术前|术后|initial visit|assessment|evaluation|eligibility|consultation|planning|simulation|screening|follow[- ]?up|work[- ]?up/i.test(
        row.item,
      )
    )
      continue
    if (
      b.medical.length === 1 &&
      row.cny &&
      charges.some((i) => {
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
          i.cap &&
          (i.method === 'proton' ? proton.test(line) : i.method === 'carbon' && carbon.test(line))
        )
      if (i.method === 'fusion' || i.method === 'decompression') {
        if (!/手术费|手术$|surgery|operation/i.test(line)) return false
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
        if (!/半口|全颌|全牙弓|单颌|全弓|all[ -]?on|full[ -]arch/i.test(b.standard + ' ' + line))
          return false
        return i.method === 'archPlacement'
          ? /植入手术费|种植手术费|placement fee/i.test(line)
          : /固定咬合重建费|fixed reconstruction fee/i.test(line)
      }
      if (Object.hasOwn(serviceMethods, i.method))
        return (
          eligible(i.method as keyof typeof serviceMethods, line) &&
          !/[+＋、]|联合|含其他|连同|combined/i.test(line)
        )
      if (i.method === 'largeJoint')
        return /手术费|surgery fee/i.test(line) && applies('largeJoint', line)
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
    if (
      outside.length === refs.length &&
      refs.every((i) => i.method === 'axi' || i.method === 'relma')
    ) {
      e.flags.push('unverified_drug_range')
      row.cny = null
      row.note = zh
        ? '制剂估价与已查药品资料不符。待确认产品和国际患者自费价格，暂停合计。'
        : 'Product estimate conflicts with the available listings. Total withheld pending product and international price confirmation.'
      continue
    }
    row.note =
      (zh
        ? '与公示单项口径或金额有差异，须核对加收与接诊渠道。'
        : 'Differs from public service rates. Confirm inclusions and payer. ') +
      row.note.slice(0, 980)
  }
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
      .filter((i) => i.currency === currency && matches(i, plan))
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
  // Show a single named component where a full quote is unavailable. Never
  // fold a unit price into a total, an FX conversion, or a comparison score.
  if (!b.alternativeCny && b.alternative && !assessment.test(b.alternative) && !planning.test(b.alternative)) {
    const matched = e.records.flatMap(record => record.items
      .filter(item => item.currency === 'CNY' && item.cap && item.unit === 'session' &&
        (item.method === 'proton' ? proton.test(b.alternative)
          : item.method === 'imrt' ? imrt.test(b.alternative) : components.includes(item) && matches(item,b.alternative)))
      .map(item=>({record,item})))
    if (matched.length && new Set(matched.map(x=>x.item.method)).size === 1) {
      const {record,item}=matched[0]
      const label=zh ? record.issuer : sources[record.id].en
      const detail=zh ? label+'（'+record.date+'）公示的单项疗程上限为 ¥'+number(item.cap!)+'，不含其他项目，不是全程报价。'
        : label+' ('+record.date+'): component cap CNY '+number(item.cap!)+', excluding other services. Not a total quote.'
      const note = [b.alternativeNote, detail].filter(Boolean).join(' ')
      if (note.length <= 1000) b.alternativeNote=note
    }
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

// Use a clearly labelled scenario for missing base fees or the NPC comparison.
// Never infer that a hospital has agreed to charge a public price to the patient.
export function applyLocalExample(
  b: Pick<Report['budget'], 'medical' | 'imrtSessions' | 'standard' | 'standardNote'> &
    Partial<Pick<Report['budget'], 'course' | 'disease'>>,
  team: Pick<Report['team'], 'hospitals'>,
  e: Evidence,
  locale: string,
) {
  const zh = locale === 'zh'
  for (const h of team.hospitals) {
    if (/[0-9０-９￥$¥]/.test(h.fee))
      h.fee = zh ? '请向医院索取分项自费报价' : 'Ask the hospital for an itemised quote'
  }
  // A single explicit count may be present only in the scope description.
  // Do not extract either bound of a range, or use a conflicting count.
  const assumptions = Array.from(
    b.standardNote.matchAll(/(?:含|[、，,]|按|包括|^)\s*(\d{1,3})\s*次\s*(?:IMRT|调强放疗)/gi),
    (m) => Number(m[1]),
  )
  for (const m of (b.course ?? '').matchAll(
    /(?:本预算按|预算假设|本次按|预算按)\s*(\d{1,3})\s*次(?:照射|IMRT|建模|估算|[，、；。])/gi,
  ))
    assumptions.push(Number(m[1]))
  const distinct = new Set([...assumptions, ...(b.imrtSessions ? [b.imrtSessions] : [])])
  const npc = /鼻咽癌/.test(b.disease ?? '')
  const capOnly = npc && distinct.size === 0
  const count = distinct.size === 1 ? [...distinct][0] : null
  if (
    (!capOnly && (!count || count > 365)) ||
    !zh ||
    !/IMRT|调强放疗/i.test(b.standard) ||
    /大分割|非常规分割|立体定向|超分割|SBRT/i.test(b.standard + ' ' + b.standardNote)
  )
    return
  // A method label alone is not a billable component. Some providers name
  // the component in the note instead. Only accept that when planning is
  // a separate row, the note expressly isolates the charge and there is no
  // suggestion that a combined package is being priced.
  const planningSeparate = b.medical.some(r=>/放疗(?:定位|计划)|定位.{0,4}计划|模拟定位/.test(r.item))
  const beams = b.medical.filter(({item,note}) =>
    imrt.test(item) &&
    (/照射|基础费/.test(item) ||
      (planningSeparate && /(?:仅(?:含|计|算)|单列|只含|只计)(?:常规|基础|基本)?照射|(?:基础|基本)照射(?:预算|费用|费)?单列/.test(note))) &&
    !/定位|计划|引导|加收|大分割|套餐|联合|验证|化疗|打包|同步|粒子|质子|全包/.test(item) &&
    !/(?<!不|未)(?:含|包括|覆盖|涵盖)[^。；，]{0,14}(?:定位|计划|引导|化疗|加收)|打包价|套餐价/.test(note)
  )
  if (beams.length !== 1) return
  if (beams[0].cny && !npc) return
  const city: Record<string, string> = {
    北京: 'bj',
    常德: 'cd',
    益阳: 'yy',
    六安: 'la',
  }
  for (const hospital of team.hospitals) {
    const label = hospital.city.replace(/市$/, '')
    const id = city[label]
    const t = e.records.find((x) => x.id === id)?.items.find((i) => i.method === 'imrt')
    if (!t) continue
    const units = count ?? t.maxUnits
    if (!units) continue
    if (count) b.imrtSessions = count
    const price = charge(t, units)
    const scope = sources[t.source].scope
    // A named public example is reproducible; keep the model estimate in the audit trail.
    if (beams[0].cny) e.flags.push('unverified_beam_range:' + beams[0].cny.join('-'))
    beams[0].cny = [price, price]
    beams[0].note =
      label +
      '（' +
      scope +
      '）常规分割计价示例。' +
      (count
        ? '按预算假设 ' + count + ' 次，计费 '
        : '尚未确定治疗次数，仅演示达到计费上限时的费用，非治疗次数建议。计费 ') +
      Math.min(units, t.maxUnits ?? units) +
      ' 次 × ¥' +
      number(t.amount) +
      '。未包含加收，不代表实际账单。'
    b.standard = '含' + label + (capOnly ? '照射封顶示例 · ' : '照射计价示例 · ') + b.standard
    b.standardNote =
      '仅基础照射按' +
      label +
      '公示标准示例计算，其他项目为估算；不代表医院报价或治疗建议。' +
      b.standardNote
    e.flags.push('illustration:' + id)
    break
  }
}

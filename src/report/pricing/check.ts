import { primary } from './clinicalResources.js'
import { sources as benchmarks } from './benchmarks.js'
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
  if (!records.length && !visitRates.length && !e.scenarios?.length) {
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

// Retrieval is deliberately broader than comparability. A department
// keyword can retrieve a reference, but cannot establish its payer or unit.
function sameService(t:Tariff, scope:string, item:string) {
  if (!Object.hasOwn(serviceMethods,t.method)) return true
  const active=scope.replace(/(?:排除|不含|不包括|excludes?|excluding|não inclui|tidak termasuk)[^。；;.]*|非(?:常规)?(?:特需|国际部)/gi,'')
  if (/特需|国际部|国际门诊|私立|国际医疗|\bVIP\b|international (?:clinic|channel|department|service)|private (?:clinic|hospital)|internacional|internasional|antarabangsa/i.test(active)) return false
  if (/[+＋、]|联合|含其他|连同|组合|套餐|多学科|方案讨论|病理|第二意见|(?:\band\b|\bor\b|\bou\b|\bdan\b|\batau\b|\bcom\b)|combined|multidisciplin|second opinion|pendapat kedua|opini kedua|segunda opinião/i.test(item)) return false
  switch (t.source) {
    case 'bjVisit':
      return /北京|Beijing/i.test(active) &&
        /普通门诊|普通部|general outpatient|ordinary department|consulta geral|rawat jalan umum|pesakit luar biasa/i.test(active) &&
        !/专家|主任|知名|specialist|especialista|pakar/i.test(item)
    case 'linshu': return /临沭县人民医院|Linshu County People/i.test(active)
    case 'hustExam': return /华中科技大学医院|HUST Hospital/i.test(active)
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
  const coverage = ({
    zh:['CAR-T制剂（如另计）','核对制备费是否已含制剂。'],
    en:['CAR-T cell product (if separate)','Check whether manufacturing includes the product.'],
    ms:['Produk sel CAR-T (jika berasingan)','Semak sama ada caj pengeluaran merangkumi produk.'],
    id:['Produk sel CAR-T (jika terpisah)','Periksa apakah biaya produksi mencakup produk.'],
    pt:['Produto celular CAR-T (se cobrado à parte)','Confira se o custo de produção inclui o produto.'],
  } as Record<string,string[]>)[locale]
  const zh = locale === 'zh'
  const charges = e.records.flatMap((r) => r.items.filter((i) => i.currency === 'CNY'))
  if (uncertainProduct(b)) {
    if (!b.medical.some((r) => r.item === '药品覆盖范围核对' || r.item === 'Drug coverage check' || r.item === coverage?.[0])) {
      e.flags.push('drug_cost_unconfirmed')
      const therapyLine = b.medical.find((r) => /制备|回输|输注|infusion|manufactur/i.test(r.item))
      if (therapyLine && b.medical.length >= 12) {
        therapyLine.cny = null
        therapyLine.note = coverage?.[1] ?? 'Check product coverage.'
      } else if (therapyLine) {
        b.medical.push({
          item: coverage?.[0] ?? 'Drug coverage check',
          cny:null,
          note: coverage?.[1] ?? 'Check product coverage.',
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
    // A comparison flag is for internal review. It cannot establish
    // either a patient-specific surcharge or a replacement quote.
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
  // Show a single named component where a full quote is unavailable. Never
  // fold a unit price into a total, an FX conversion, or a comparison score.
  if (!b.alternativeCny && b.alternative && !assessment.test(b.alternative) && !planning.test(b.alternative)) {
    const matched = e.records.flatMap(record => record.items
      .filter(item => item.currency === 'CNY' && item.cap && item.unit === 'session' &&
        (item.method === 'proton' ? proton.test(b.alternative)
          : item.method === 'imrt' ? imrt.test(b.alternative) : components.includes(item) && matches(item,b.alternative)))
      .map(item=>({record,item})))
    if (matched.length===1) {
      const {record,item}=matched[0]
      const label=zh ? record.issuer : sources[record.id].en
      const cap = {
        zh:'单项疗程上限',en:'Component cap per course',id:'Batas per komponen per rangkaian',
        ms:'Had bagi komponen setiap kursus',pt:'Limite do item por ciclo',
      }[locale] ?? 'Component cap per course'
      const detail=[label,record.date,cap+' CNY '+number(item.cap!)].filter(Boolean).join(' · ')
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

// Use a clearly labelled scenario for missing base fees.
// Never infer that a hospital has agreed to charge a public price to the patient.
export function applyLocalExample(
  b: Pick<Report['budget'], 'medical' | 'imrtSessions' | 'standard' | 'standardNote'> &
    Partial<Pick<Report['budget'], 'course' | 'disease'>>,
  team: Pick<Report['team'], 'hospitals'>,
  e: Evidence,
  locale: string,
) {
  const request:Record<string,string> = {
    zh:'请向医院索取分项自费报价',en:'Ask the hospital for an itemised quote',
    id:'Minta rincian biaya dari rumah sakit',ms:'Minta pecahan kos daripada hospital',
    pt:'Peça um orçamento detalhado ao hospital',
  }
  for (const h of team.hospitals) {
    if (/[0-9０-９￥$¥]/.test(h.fee)) h.fee = request[locale] ?? request.en
  }
  applyBeamExample(b,team,e,locale)
}

const cityNames = {bj:['北京','Beijing'],cd:['常德','Changde'],yy:['益阳','Yiyang']}
const captions:Record<string,string[]> = {
  zh:['含{city}照射计价示例','{city}普通部 · 按 {n} 次，计费 {b} 次 × CNY {p}，不含加收。','{city}普通部 · 首次 CNY {p}，后续每次 CNY {next}，同一适应症每疗程上限 CNY {cap}。','{city}普通部 · CNY {p}/次，最多计费 {b} 次。'],
  en:['{city} irradiation example','{city} public rate · {n} sessions, {b} billed × CNY {p}, excluding add-ons.','{city} public rate · CNY {p} first session, CNY {next} thereafter, cap CNY {cap} per course for the same indication.','{city} public rate · CNY {p}/session, up to {b} billed.'],
  id:['Contoh biaya penyinaran di {city}','Tarif publik {city} · {n} sesi, ditagih {b} × CNY {p}, tanpa biaya tambahan.','Tarif publik {city} · CNY {p} sesi pertama, CNY {next} per sesi berikutnya, maksimal CNY {cap} per rangkaian untuk indikasi yang sama.','Tarif publik {city} · CNY {p}/sesi, paling banyak {b} sesi berbayar.'],
  ms:['Contoh caj penyinaran di {city}','Tarif awam {city} · {n} sesi, caj {b} × CNY {p}, tidak termasuk caj tambahan.','Tarif awam {city} · CNY {p} sesi pertama, CNY {next} setiap sesi berikutnya, had CNY {cap} setiap kursus bagi indikasi yang sama.','Tarif awam {city} · CNY {p}/sesi, maksimum {b} sesi dicaj.'],
  pt:['Exemplo de irradiação em {city}','Tarifa pública de {city} · {n} sessões, cobrança de {b} × CNY {p}, sem adicionais.','Tarifa pública de {city} · CNY {p} na primeira sessão e CNY {next} nas demais, limite de CNY {cap} por ciclo para a mesma indicação.','Tarifa pública de {city} · CNY {p}/sessão, no máximo {b} sessões cobradas.'],
}
export function applyBeamExample(
  b:Parameters<typeof applyLocalExample>[0],team:Parameters<typeof applyLocalExample>[1],e:Evidence,locale:string,
) {
  const copy=captions[locale]
  if (!copy || !Array.isArray(e.records)) return
  const mixed = '费用描述涉及不同收费渠道，未取得同一渠道报价，请分别向普通部和国际门诊询价。'
  if (b.standardNote.startsWith(mixed) && /普通部、国际患者全额自费/.test(b.standardNote))
    b.standardNote = b.standardNote.slice(mixed.length)
  const scope = [b.standard,b.standardNote].join(' ').replace(/(?:不含|排除|不包括|除外|excluding|excludes?|tidak termasuk|não inclui)[^。.;；]*/gi,'')
    .replace(/非(?:常规)?(?:特需|国际部)/g,'')
  if (/特需|国际部|国际门诊|国际医疗|私立|\bVIP\b|private (?:clinic|hospital)|international (?:department|clinic|wing)|internacional|internasional|antarabangsa|大分割|非常规分割|立体定向|超分割|SBRT|stereotactic|hypofract|hipofra/i.test(scope)) return
  const method = proton.test(b.standard) ? 'proton' : imrt.test(b.standard) ? 'imrt' : null
  if (!method || (proton.test(b.standard) && imrt.test(b.standard))) return
  const city = (s:string) => s.trim().toLowerCase().replace(/市$| city$|['’]/g,'')
  const options = Object.entries(cityNames).filter(([id,names]) =>
    team.hospitals.some(h=>names.some(x=>city(x)===city(h.city))) &&
    e.records.some(r=>r.id===id && r.items.some(i=>i.method===method)))
  if (method==='proton') {
    const places: (Tariff & {city:string})[] = options.flatMap(([id,names])=>{
      const prices=e.records.filter(r=>r.id===id).flatMap(r=>r.items).filter(i=>i.source===id &&
        i.method==='proton' && i.unit==='session' && i.currency==='CNY' && i.amount>0 && i.next && i.cap)
      return prices.length===1 ? [{city:names[locale==='zh'?0:1],...prices[0]}] : []
    })
    const sh=benchmarks.shanghaiProton
    if (team.hospitals.some(h=>['上海','shanghai'].includes(city(h.city))) &&
        new Date().toISOString().slice(0,10)>=sh.date) {
      places.push({source:'sh',code:'013401030050000',currency:'CNY',unit:'session',method:'proton',city:locale==='zh'?'上海':'Shanghai',amount:sh.amount,next:sh.next,cap:sh.cap})
    }
    if (!places.length) return
    const planning=b.medical.some(r=>/放疗定位|定位与计划|计划与定位|定位、|计划设计|planning|planejamento|perencanaan|perancangan/i.test(r.item))
    const rows=b.medical.filter(({item,note})=>proton.test(item) &&
      /照射|治疗实施|按分割次数计|irradiation|beam delivery|irradiação|penyinaran/i.test(item) &&
      !/评估|咨询|计划|定位|引导|验证|化疗|住院|联合|重离子|多疗程|加收|planning|consult|assessment|chemotherapy|admission|perencanaan|perancangan|planejamento|avaliação/i.test(item) &&
      !/(?<!不|未|不包|未包|是否)(?:含|包括|覆盖)[^。；]{0,15}(?:定位|计划|复查|验证|住院|加收)|(?:includes?|with|inclui|termasuk).{0,24}(?:planning|admission|tests|perancangan|perencanaan|planejamento)/i.test(note))
    if (rows.length!==1) return
    const row=rows[0]
    if (row.cny) {
      // Only invalidate a public one-course beam estimate that exceeds
      // every applicable ceiling. Do not clip its high end to a cap.
      const ordinary=/普通部|ordinary department|general outpatient|public (?:rate|tariff)|tarifa pública|tarif awam|tarif publik/i.test(scope)
      if (!ordinary || !planning || !places.every(t=>row.cny![1]>t.cap!) ||
          /多(?:个)?疗程|二次照射|再照射|multiple courses|re-?irradiation/i.test(scope+' '+row.note)) return
      row.cny=null
      e.flags ??= []
      if (!e.flags.includes('beam_above_public_cap')) e.flags.push('beam_above_public_cap')
    }
    // A named single-course example only. Every eligible tariff must yield
    // the same amount across the whole published schedule, including at
    // the shortest duration. Never use a calendar stay to infer fractions.
    const context = [scope, b.course, row.note].join(' ')
    const full = /完整|全程|根治|评估.{0,5}治疗|(?:complete|full|one) course|curso completo|rangkaian (?:penuh|lengkap)|kursus penuh/i
    const different = /多(?:个)?疗程|二次照射|再照射|短程|短疗程|大分割|立体定向|加速分割|multiple courses|re-?irradiation|short course|SBRT|hypofract|hipofra|estereotá|fraksinasi pendek|(?:^|[^0-9])(?:[1-9]|1[0-9])\s*(?:次(?:照射|质子|放疗|治|分割)|分次|fractions?|sessions?|sessões|sesi)/i
    const ordinary = /普通部|ordinary department|general department|public (?:rate|tariff)|tarifa pública|tarif awam|tarif publik/i
    const standardSchedule = e.references?.some(r=>r.id==='protonTime') || /[4-8]\s*(?:[至到–—~-]\s*[4-8])?\s*(周|weeks?|semanas?|minggu)/i.test(b.course ?? '')
    if (planning && ordinary.test(scope) && !different.test(context) && (standardSchedule || full.test(scope)) &&
        (b.course || e.references?.some(r=>r.id==='protonTime')) &&
        places.every(t => ['bj','sh'].includes(t.source) && charge(t,25)===charge(t,35) && charge(t,25)===charge(places[0],25))) {
      const n=charge(places[0],25)
      const label = {
        zh:'普通部单疗程照射示例（同一适应症，达到计费上限）',
        en:'Public rate for one course at the irradiation cap for one indication',
        ms:'Contoh tarif awam bagi satu kursus sinaran sehingga had untuk satu indikasi',
        id:'Contoh tarif publik satu rangkaian penyinaran hingga batas untuk satu indikasi',
        pt:'Exemplo pela tarifa pública no teto de um ciclo de irradiação para uma indicação',
      }[locale]
      if (label) {
        row.cny=[n,n]
        const local=places[0]
        const issuer=local.source==='sh' ? benchmarks.shanghaiProton : sources[local.source]
        e.scenarios ??= []
        e.scenarios=e.scenarios.filter(entry=>entry.item!==row.item)
        e.scenarios.push({item:row.item,source:local.source==='sh'?'shanghaiProton':local.source,
          date:issuer.date,url:issuer.url,unit:'proton-capped-course',quantity:1,cny:row.cny})
        row.note=places.map(t=>t.city).join(' / ')+' · '+label
        return
      }
    }
    row.note=places.map(t=>copy[2].replace('{city}',t.city).replace('{p}',number(t.amount))
      .replace('{next}',number(t.next!)).replace('{cap}',number(t.cap!))).join(' ')
    return
  }
  if (options.length !== 1) return
  const [id,names]=options[0]
  const tariffs=e.records.filter(r=>r.id===id).flatMap(r=>r.items).filter(i=>i.source===id &&
    i.method===method && i.unit==='session' && i.currency==='CNY' && i.amount>0)
  if (tariffs.length!==1) return
  const t=tariffs[0]
  const planningSeparate = b.medical.some(r=>/放疗(?:定位|计划)|定位.{0,4}计划|模拟定位|planning|planejamento|perencanaan|perancangan/i.test(r.item))
  const beams=b.medical.filter(({item,note})=>
    imrt.test(item) &&
    (/照射|基础费|irradiation|beam delivery|irradiação|penyinaran/i.test(item) ||
      (planningSeparate && /(?:仅(?:含|计|算)|单列|只含|只计)(?:常规|基础|基本)?照射|(?:基础|基本)照射(?:预算|费用|费)?单列/.test(note))) &&
    !/定位|计划|引导|加收|分割加价|套餐|联合|验证|化疗|打包|同步|全包|评估|咨询|planning|package|bundle|simulation|chemotherapy|IGRT|assessment|evaluation|pacote|paket|pakej|planejamento|perencanaan|perancangan/i.test(item) &&
    !/(?<!不|未|不包|未包)(?:含|包括|覆盖|涵盖)[^。；，]{0,14}(?:定位|计划|引导|化疗|加收)|打包价|套餐价|(?:includes?|with|inclui|termasuk).{0,24}(?:planning|simulation|chemo|IGRT|planejamento|perencanaan|perancangan)/i.test(note))
  if (beams.length!==1) return
  const row=beams[0]
  const priorCap=/^含.+照射封顶示例 · /.test(b.standard) && /尚未确定治疗次数，仅演示/.test(row.note)
  if (row.cny && !priorCap) return
  const template = (index:number,n=0,units=String(n)) => copy[index].replace('{city}',names[locale==='zh'?0:1])
    .replace('{n}',units).replace('{b}',String(Math.min(n || Infinity,t.maxUnits ?? n)))
    .replace('{p}',number(t.amount))
  // A single explicit count may be present only in the scope description.
  // Do not extract either bound of a range, or use a conflicting count.
  const assumptions = Array.from(
    b.standardNote.matchAll(/(?:含|[、，,]|按|包括|^)\s*约?(\d{1,3})\s*次\s*(?:IMRT|调强放疗|照射)/gi),
    (m) => Number(m[1]),
  )
  for (const m of (b.course ?? '').matchAll(
    /(?:本预算按|预算假设|本次按|预算按)\s*(\d{1,3})\s*次(?:照射|IMRT|建模|估算|[，、；。])/gi,
  ))
    assumptions.push(Number(m[1]))
  for (const m of (b.standardNote+' '+(b.course ?? '')).matchAll(
    /(?:^|[\s,])(\d{1,3})\s+(?:fractions?|sessions?|sessões|sesi)\s+(?:(?:of|de)\s+)?IMRT\b/gi,
  )) {
    if (!/[-–—~]\s*$/.test(m.input.slice(0,m.index))) assumptions.push(Number(m[1]))
  }
  const distinct = new Set([...assumptions, ...(b.imrtSessions ? [b.imrtSessions] : [])])
  if (priorCap) {
    row.cny=null
    b.standard=b.standard.replace(/^含.+照射封顶示例 · /,'')
    b.standardNote=b.standardNote.replace(/^仅基础照射按[^。]+。/,'')
  }
  // A range is usable only when every possible count has the same
  // charge. Never use a ceiling as the assumed number of treatments.
  const count = distinct.size===1 ? [...distinct][0] : null
  const course = b.course ?? ''
  const explicit = [...course.matchAll(/(?:IMRT|调强放疗|放疗|照射|预算按|情景按|IMRT[^。；]{0,18}共)(?:常规|假设|约|按|\s)*(\d{1,3})(?:[–—~至到-](\d{1,3}))?次/gi)]
  const estimate = explicit.map(m=>[Number(m[1]),Number(m[2]??m[1])])
  const full = /根治|完整|全程|全疗程|疗程照射|full course|definitive|ciclo completo|rangkaian lengkap|kursus penuh/i.test([scope,row.item].join(' '))
  const conventional = primary((b.disease ?? '')+' '+b.standard) &&
    !/儿童|小儿|术后|补量|短程|部分疗程|加量|pediatric|paediatric|postoperative|partial course|boost|salvage|recidiv|kambuh|paliati|berulang|kanak|criança/i.test(scope+' '+b.disease+' '+row.item)
  if (!distinct.size && !estimate.length && conventional && full &&
      !/\d+\s*(?:次|fractions?|sessions?|sessões|sesi)/i.test(course+' '+b.standardNote+' '+b.standard) &&
      /普通部|公立|public (?:hospital|rate)|tarifa pública|tarif awam|tarif publik|不含[^。]+特需/i.test(b.standardNote+' '+b.standard)) {
    // Only the irradiation phase of a conventional course is comparable.
    // Exclude time spent on assessment, travel or an inpatient stay.
    const ref=benchmarks.externalBeam
    const weeks = course.split(/[；;。]|，(?=若为|如为|若选)/).filter(s=>
      !/若含同步放化疗|如需同步化疗|if combined with/i.test(s) &&
      /放疗|照射|IMRT|治疗阶段参考|治疗情景|radiotherapy|radioterapia|radioterapi|irradiation/i.test(s) &&
      !/在华|等候|排期|旅行|住院|travel|wait|admission|hospital stay/i.test(s))
      .flatMap(s=>[...s.matchAll(/(\d{1,2})\s*[-至到–—]\s*(\d{1,2})\s*(?:周|weeks?|semanas?|minggu)/gi)])
    if (weeks.length===1) {
      const lo=Math.max(Number(weeks[0][1]),ref.weeks[0])
      const hi=Math.min(Number(weeks[0][2]),ref.weeks[1])
      if (lo<=hi) estimate.push([lo*ref.perWeek,hi*ref.perWeek])
    }
  }
  if (t.cap || t.next || distinct.size>1) return
  const [lo,hi]=count ? [count,count] : estimate[0] ?? []
  if (!Number.isSafeInteger(lo) || lo<1 || hi<lo || hi>365 ||
      estimate.some(([x,y])=>count ? count<x || count>y : x!==lo || y!==hi) ||
      charge(t,lo)!==charge(t,hi)) {
    if (t.maxUnits) row.note=template(3)
    return
  }
  if (count) b.imrtSessions=count
  const price=charge(t,lo)
  row.cny=[price,price]
  row.note=template(1,lo,lo===hi?String(lo):lo+'–'+hi)
  if (!b.standard.startsWith(template(0))) b.standard=template(0)+' · '+b.standard
  e.flags ??= []
  if (!e.flags.includes('illustration:'+id)) e.flags.push('illustration:'+id)
}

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
  if (!Number.isSafeInteger(count) || count < 1 || count > 365)
    throw Error('Invalid billing count')
  const units = Math.min(count, t.maxUnits ?? count)
  return t.unit === 'course'
    ? t.amount
    : Math.min(t.cap ?? Infinity, t.amount + (units - 1) * (t.next ?? t.amount))
}
// No pooling different payers or regions. Compare the model's isolated beam line
// against each independent schedule; never compare a full invoice to a unit tariff.
export function checkLine(
  row: PriceRow,
  count: number | undefined,
  e: Evidence,
) {
  if (
    !imrt.test(row.item) ||
    /计划|定位|化疗|套餐|含加收|图像引导|planning|simulation|chemo|bundle|IGRT/i.test(
      row.item,
    ) ||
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
export function reviewTariffs(
  rows: PriceRow[],
  count: number | undefined,
  e: Evidence,
) {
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
    terms.push(
      (zh ? '同一适应症每疗程上限 ' : 'cap per indication per course ') +
        number(i.cap),
    )
  return terms.join(zh ? '，' : ', ')
}
export function attachEvidence(report: Report, raw: Evidence, locale: string) {
  const b = report.budget
  const zh = locale === 'zh'
  const china = [
    b.standard,
    b.alternative,
    ...b.medical.map((r) => r.item),
  ].join(' ')
  const japan = report.world.routes
    .filter((r) => r.country === '日本')
    .map((r) => r.method)
    .join(' ')
  const records = raw.records
    .map((r) => ({
      ...r,
      items: r.items.filter((i) =>
        i.method === 'carbon'
          ? carbon.test(japan)
          : i.method === 'imrt'
            ? imrt.test(china)
            : proton.test(china),
      ),
    }))
    .filter((r) => r.items.length)
  const e: Evidence = {
    ...raw,
    records,
    flags: [...raw.flags],
    status:
      !records.length && ['matched', 'partial'].includes(raw.status)
        ? 'no_match'
        : raw.status,
  }
  report.pricing = e
  const notes: string[] = []
  if (!records.length) {
    notes.push(
      zh
        ? '未取得适用的公开价格，金额为情景估算，请向接诊医院索取分项自费报价。'
        : 'No applicable public tariff verified. Ask the hospital for an itemised self-pay quote.',
    )
  } else {
    notes.push(
      zh
        ? '费用核对 · 以下为公开单项价格，不含未列出的加收和其他项目。不同地区及机构分别计价。报告总额为模型估算，国际患者实际收费需另行确认。'
        : 'Public line items only. Add-ons and other services excluded. Totals are model estimates. Verify international self-pay eligibility and pricing.',
    )
    for (const r of records) {
      const s = sources[r.id]
      notes.push(
        [
          (zh ? s.name : s.en) + ' · ' + (zh ? s.scope : s.scopeEn),
          r.items.map((i) => describe(i, zh)).join(' / '),
          (zh ? '适用或资料日期 ' : 'Source date ') +
            s.date +
            (zh ? ' · 核对 ' : ' · Checked ') +
            r.checkedAt.slice(0, 10),
          r.url,
        ].join(' · '),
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
    if (
      diff.length ||
      (!b.imrtSessions && row.cny && refs.some((x) => row.cny![1] > x.value))
    )
      e.flags.push(
        'imrt_difference:' +
          (diff.length ? diff : refs).map((x) => x.id).join(','),
      )
    const flagged = e.flags.some((s) => s.startsWith('imrt_difference'))
    const text = zh
      ? (b.imrtSessions
          ? '按预算假设 ' + b.imrtSessions + ' 次核算基本项，非治疗建议。'
          : '仅核对基本项收费上限。') +
        refs
          .map(
            (x) =>
              sources[x.id].name.replace('医保局', '') + ' ¥' + number(x.value),
          )
          .join('、') +
        (flagged
          ? '。与部分公示标准有差异，请核实分割方式、加收及接诊渠道。'
          : '。')
      : (b.imrtSessions
          ? 'Illustrative billing only, ' + b.imrtSessions + ' sessions. '
          : 'Base cap only. ') +
        refs
          .map((x) => sources[x.id].en + ' CNY ' + number(x.value))
          .join(', ') +
        (flagged
          ? '. Difference: verify add-ons, fractionation and payer.'
          : '')
    row.note = row.note.slice(0, 900) + ' ' + text
  }
  b.reminders.push(...notes)
  return report
}

// Block promotion of public single-service prices to entire course totals.
// Runs before reconciliation, so all derived USD amounts and dependent scores agree.
export function guardTotals(
  b: Report['budget'],
  w: Report['world'],
  e: Evidence,
  locale: string,
) {
  const rows = e.records.flatMap((r) => r.items)
  const caps = rows
    .filter((r) => r.method === 'proton' && r.cap)
    .map((r) => r.cap!)
  const yen = rows.filter((r) => r.method === 'carbon').map((r) => r.amount)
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
  b: Pick<
    Report['budget'],
    'medical' | 'imrtSessions' | 'standard' | 'standardNote'
  > &
    Partial<Pick<Report['budget'], 'course' | 'disease'>>,
  team: Pick<Report['team'], 'hospitals'>,
  e: Evidence,
  locale: string,
) {
  const zh = locale === 'zh'
  for (const h of team.hospitals) {
    if (/[0-9０-９￥$¥]/.test(h.fee))
      h.fee = zh
        ? '请向医院索取分项自费报价'
        : 'Ask the hospital for an itemised quote'
  }
  // A single explicit count may be present only in the scope description.
  // Do not extract either bound of a range, or use a conflicting count.
  const assumptions = Array.from(
    b.standardNote.matchAll(
      /(?:含|[、，,]|按|包括|^)\s*(\d{1,3})\s*次\s*(?:IMRT|调强放疗)/gi,
    ),
    (m) => Number(m[1]),
  )
  for (const m of (b.course ?? '').matchAll(
    /(?:本预算按|预算假设|本次按|预算按)\s*(\d{1,3})\s*次(?:照射|IMRT|建模|估算|[，、；。])/gi,
  ))
    assumptions.push(Number(m[1]))
  const distinct = new Set([
    ...assumptions,
    ...(b.imrtSessions ? [b.imrtSessions] : []),
  ])
  const npc = /鼻咽癌/.test(b.disease ?? '')
  const capOnly = npc && distinct.size === 0
  const count = distinct.size === 1 ? [...distinct][0] : null
  if (
    (!capOnly && (!count || count > 365)) ||
    !zh ||
    !/IMRT|调强放疗/i.test(b.standard) ||
    /大分割|非常规分割|立体定向|超分割|SBRT/i.test(
      b.standard + ' ' + b.standardNote,
    )
  )
    return
  const beams = b.medical.filter(
    (row) =>
      imrt.test(row.item) &&
      /照射|基础费/.test(row.item) &&
      !/定位|计划|引导|加收|大分割|套餐|联合|验证|化疗|打包/.test(row.item),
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
    const t = e.records
      .find((x) => x.id === id)
      ?.items.find((i) => i.method === 'imrt')
    if (!t) continue
    const units = count ?? t.maxUnits
    if (!units) continue
    if (count) b.imrtSessions = count
    const price = charge(t, units)
    const scope = sources[t.source].scope
    // A named public example is reproducible; keep the model estimate in the audit trail.
    if (beams[0].cny)
      e.flags.push('unverified_beam_range:' + beams[0].cny.join('-'))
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
    b.standard =
      '含' +
      label +
      (capOnly ? '照射封顶示例 · ' : '照射计价示例 · ') +
      b.standard
    b.standardNote =
      '仅基础照射按' +
      label +
      '公示标准示例计算，其他项目为估算；不代表医院报价或治疗建议。' +
      b.standardNote
    e.flags.push('illustration:' + id)
    break
  }
}

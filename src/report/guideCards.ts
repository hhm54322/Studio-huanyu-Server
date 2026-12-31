// Use named fields on the wire so missing or shuffled cards cannot change the
// meaning of the fixed display order. The public report contract stays intact.
export const cardFields = {
  timingLabels: ['stay', 'firstVisit', 'course'],
  captions: ['budget', 'stay', 'firstVisit', 'course'],
  family: ['atVisit', 'daily', 'rest'],
  serviceIntro: ['writtenOpinion', 'videoConsultation', 'multidisciplinaryReview'],
} as const

type Card = keyof typeof cardFields

export function unstatedDestination(text: string, complaint: string) {
  // “回国还需要哪些后续安排” contains no place name. Do not capture
  // the intervening words up to 后续 as a destination.
  const pattern =
    /(?:返回|回到|回(?!到))(?!国|家)([\p{Script=Han}]{2,7}?)(?:以后|之后|后)(?!续|勤|期|台)/gu
  return Array.from(text.matchAll(pattern)).some(
    ([, destination]) =>
      !/^(?:当地|自己国家|居住地|本国|原居地|原住地|门诊|医院|所在国)$/.test(destination) &&
      !complaint.includes(destination),
  )
}

export function cardShape(key: Card) {
  return Object.fromEntries(
    cardFields[key].map((field) => [field, key === 'family' ? { title: '…', advice: '…' } : '…']),
  )
}

export function readCards(key: Card, value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value
  const row = value as Record<string, unknown>
  const fields = cardFields[key]
  if (Object.keys(row).length !== fields.length || fields.some((k) => !Object.hasOwn(row, k)))
    return value
  return fields.map((field) => {
    const part = row[field]
    if (key !== 'family' || !part || typeof part !== 'object' || Array.isArray(part)) return part
    const item = part as Record<string, unknown>
    return [item.title, item.advice]
  })
}

// Reject invented time spans even when written in words instead of digits.
const durationPattern =
  /(?:几|数|若干|半|[一二三四五六七八九十百两]+(?:[至到][一二三四五六七八九十百两]+)?)个?(?:天|日|周(?!期)|月|年|星期)|\b(?:few|several|one|two|three|four|some|a couple of)\s+(?:days?|weeks?|months?)\b/iu
export function durationPhrase(text: string) {
  return text.match(durationPattern)?.[0]
}
export function inferredDuration(text: string) {
  return durationPattern.test(text)
}

export function overlappingAdvice(draft: Record<string, unknown>, locale: string) {
  const pure = (v: unknown) => String(v ?? '').replace(/[\s\p{P}]/gu, '')
  const priority = pure(draft.priority)
  const uncertainty = pure(draft.uncertainty)
  const limit = locale === 'zh' ? 12 : 60
  for (let i = 0; i <= priority.length - limit; i++) {
    const fragment = priority.slice(i, i + limit)
    if (uncertainty.includes(fragment)) return fragment
  }
  return ''
}

export function timingLabelIssue(index: number, text: string, locale: string, hasPeriod: boolean) {
  if (inferredDuration(text))
    return '没有个人日期依据，不推测几天、几周或几个月。只说安排的确认条件。'
  // When a verified duration is unavailable, the value still needs to
  // answer the question above it. A second heading supplies no information.
  const label = text
    .toLowerCase()
    .replace(/[\p{P}\s]+/gu, ' ')
    .trim()
  if (
    /^(?:(?:length of |time in |in )?(?:china )?stay(?: in china)?|time in china|(?:first |initial )?(?:visit|appointment|consultation)|(?:care|treatment|therapy|visit)(?: plan| schedule| timing| pathway| course| duration| cycle)?|在华停留(?:时间)?|初诊时间|见医生时间|治疗节奏|治疗周期|疗程安排|tempo de permanência|primeira consulta|duração do tratamento|tempoh penginapan|lama tinggal|kunjungan pertama|rawatan|jadwal perawatan)$/.test(
      label,
    )
  )
    return [
      'State when the time in China can be decided. Give an answer, not a title.',
      'Explain how the first visit is scheduled. Do not repeat the heading.',
      'Say what determines the next step or the pace of care. Do not repeat the heading.',
    ][index]
  if (/^(?:(?:停留|初诊|周期|治疗|费用|日期|时间|排期|安排|时长|疗程)*待(?:定|确认|核实|安排)|(?:to be |not yet )?(?:determined|confirmed)|tbc|tbd|pending|unknown|pending confirmation)$/i.test(label))
    return locale === 'zh' ? '说明由谁或根据什么安排，不使用空缺标记。' : 'Give the deciding factor or who confirms it.'
  if (locale !== 'zh') return ''
  const limit = index === 2 && hasPeriod ? 10 : 7
  const length = Array.from(text).length
  const topic = ['停留', '初诊预约', '治疗节奏'][index]
  if (length > limit)
    return (
      '当前' +
      length +
      '字，过长。用不超过' + limit + '字直接回答' +
      topic +
      '由什么决定。保留必要条件。'
    )
  if (/如何|怎么|多久|几时|[？?]/.test(text))
    return '只回答' + topic + '的安排，写简短的答案。'
  if (index === 0 && /(?:分|多|一|两|单|数)次(?:来华|入境|赴华|往返)|多趟|往返/.test(text))
    return '来华次数未定。只写何时能确定停留安排，不猜入境次数。'
  if (index === 0 && /看诊|见医生|到院就诊|预约初诊|按约到院|门诊时间|挂号|每日照射/.test(text))
    return '这里只说明停留安排如何确定，不写初诊时间。'
  if (
    index === 0 &&
    !/停留|按|分段|阶段|就诊|后定|取决于|根据|预留|确认|决定|视|确定|再定|而定|依|安排|(?:医生|医院|院方|团队|医师)(?:来|再)?定$/.test(
      text,
    )
  )
    return '说明何时或根据什么确定在华停留安排。'
  if (
    index === 1 &&
    (!/预约|按约|号源|挂号|约诊|约定|门诊排期|初诊排期|(?:医院|院方|接诊方)(?:确认|通知|安排)/.test(text) ||
      /治疗|停留|照射|疗程|复诊|方案|初诊后|再约|每周|到初诊/.test(text))
  )
    return '说明初诊如何预约或由谁确认日期，避免写成复诊或治疗安排。'
  return ''
}

// An examination may precede treatment decisions, not access to a first visit.
export function impliesPrerequisite(text: string) {
  const instructions = text
    .split(/[。；，！？\n]/)
    .filter(
      (s) =>
        !/(?:无须|不必|无需|未必|不用|不要求|不需要|不一定要|不一定需|不一定得|可以不|不要|没必要).{0,22}(?:带齐|备齐|补齐|准备齐全|完成|做完|拍完)/.test(
          s,
        ),
    )
  if (
    instructions.some((s) =>
      /(?:把|将|先|须|第一步|首要|出发前|来华前).{0,64}(?:带齐|备齐|补齐|准备齐全)/.test(s),
    )
  )
    return true
  if(/(?:先|须|要)(?:把|将)?(?:在当地)?.{0,12}(?:影像|检查|切片|病理|化验|资料).{0,6}(?:做完|完成|补全|拍完|备齐|交齐|上传).{0,8}(?:再|才|方可).{0,6}(?:咨询|来华|挂号|初诊|预约|联系)/.test(instructions.join('，')))return true
  return /先(?:按清单)?(?:在当地)?(?:备齐|补齐|完成).{0,16}(?:影像|检查|切片|分期|病理).{0,8}(?:再|后)/.test(
    instructions.join('，'),
  )
}

export function includesInternalKey(text: string) {
  return /requiredJSON|timingEvidence|largestEstimate|timeEndpoints|cardShape|courseTitle|timingLabels|chartLabel|confirmedStay|intervalQuotes|travelRule|firstVisit|coreScope|mainUnknown|scenarioContinuous|uploadStatus|(?:^|[^a-z])(?:cadence|priority|series|staged|stay|course|captions|schedule)(?=[\p{Script=Han}：:=])/iu.test(
    text,
  )
}

export function costLabel(row?: { item: string; chartLabel?: string }) {
  return [row?.chartLabel, row?.item].find((s) => s && s.length <= 15 && !/\d/.test(s))
}

export function studyEndpoints(quotes: string[]) {
  for (const quote of quotes) {
    const hit = quote.match(
      /从([^，。、；]{1,12}?)(?:至|到)([^，。、；]{1,12}?)(?:间隔|平均|(?:需|约)?\d)/,
    )
    if (hit) return { from: hit[1], to: hit[2] }
  }
  return undefined
}

// Select the cadence clause from the already matched evidence, without the
// separate treatment duration. Never infer frequency from length of treatment.
export function cadenceClauses(quotes: string[]) {
  return [
    ...new Set(
      quotes
        .flatMap((q) => q.split(/[。；，,;.!]/u))
        .map((s) => s.trim())
        .filter(
          (s) =>
            /工作日|每周|每天|每日|weekday|per week|daily/i.test(s) &&
            !inferredDuration(s) &&
            !/\d+\s*(?:周|个月|天|weeks?|months?|days?\b(?!\s+per))/i.test(s),
        ),
    ),
  ]
}

// Shared by the first pass and the post-edit check. The date can be
// conditional on the hospital's confirmation without a literal keyword.
export function visitConfirmedByProvider(text: string) {
  return /预约|先约|约好|约诊|约定|号源|门诊|排期|挂号|预审|就诊日期|(?:医院|院方|接诊方|医生|医师).{0,5}(?:确认|确定|敲定|安排|为准|通知|决定|定$)|(?:医院|院方|接诊方)(?:回复|答复)/.test(
    text,
  )
}

// Remove only a repeated card heading, never a calendar unit, a condition,
// a treatment name or a stage. Keep the original if the shorter reply fails.
export function conciseTimingLabel(index: number, text: string) {
  if (text.length <= 7 || inferredDuration(text)) return text
  const short =
    index === 0
      ? text.replace(/(?:在华)?停留(?:时间|时长|安排)?$/, '')
      : index === 2
        ? text.replace(/(?:治疗)?节奏$/, '')
        : text
  return short.length >= 4 &&
    !timingLabelIssue(index, short, 'zh', false) &&
    !/[的与和及由按、需看在是]$/.test(short)
    ? short
    : text
}

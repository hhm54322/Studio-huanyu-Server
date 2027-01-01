import type { GeneratedReport } from './types.js'
import { approvedReference } from './pricing/references.js'
import { currentReference } from './pricing/providerSheet.js'
import { primary } from './pricing/clinicalResources.js'
import { stageOneNpc, lung } from './clinicalIntent.js'
import { consultationOption, operationService, groupConsultation, procedureAndVisit } from './serviceScope.js'

type Data = GeneratedReport['aning']
type Budget = Data['budget']
type Language = 'zh' | 'en'
const chemotherapy = /化疗|化学治疗|放化(?:联合)?疗|chemotherapy|chemoradiation|chemoradiotherapy/i
const radiation = /调强|放疗|照射|放射治疗|\b(?:IMRT|radiotherapy|radiation)\b/i
const particles = /质子(?!泵)|重离子|碳离子|\b(?:proton(?! pump)|carbon[- ]ion|heavy[- ]ion)\b/i

export function beyondInitialStage(b: Budget, subject: string) {
  // A scenario conditional on upstaging does not belong beside this stage's
  // quoted course. Do not transform, remove or reprice a primary drug row.
  return (
    !!b.alternative &&
    stageOneNpc(subject) &&
    primary(subject) &&
    radiation.test(b.standard) &&
    !chemotherapy.test(b.standard) &&
    !b.medical.some((r) => chemotherapy.test(r.item)) &&
    chemotherapy.test(b.alternative) &&
    !/不含.{0,8}化疗|无化疗|without chemotherapy|excludes? chemotherapy/i.test(b.alternative)
  )
}

export function changeOfStage(lang: Language) {
  return lang === 'zh'
    ? '如果复核后分期改变，再请放疗科和肿瘤科讨论是否需要联合治疗，并重新估算费用和停留时间。'
    : 'If the stage changes after review, ask the radiation and medical oncology teams whether combined treatment is appropriate and how it would affect your budget and stay.'
}

// Only the patient view omits optional entries for a different stage.
// Their original pricing records remain available to internal reviewers.
export function belongsToAnotherStage(b: Budget, subject: string, item: string) {
  return (
    !!subject &&
    chemotherapy.test(item) &&
    stageOneNpc(subject) &&
    primary(subject) &&
    radiation.test(b.standard) &&
    !chemotherapy.test(b.standard) &&
    !b.medical.some((r) => chemotherapy.test(r.item))
  )
}

// Keep the clinical and internal cost records unchanged. The initial stage
// and the conditions that would warrant a different plan remain explicit.
export function restrictStageAdditions(b: Budget, lang: Language, subject: string) {
  if (
    !primary(subject) ||
    !radiation.test(b.standard) ||
    chemotherapy.test(b.standard) ||
    b.medical.some((r) => chemotherapy.test(r.item))
  )
    return
  const added = (s: string) =>
    chemotherapy.test(s) &&
    !/分期(?:有变|变化|改变|上调)|不含|未计入|不作为|不常规|不包括|不建议|不需要|不适用|不作为常规|不属于|not routine|if (?:the )?stage changes|excludes?|without chemotherapy|not included/i.test(
      s,
    )
  const zh = lang === 'zh'
  const advice = zh
    ? '照射次数、治疗范围以及是否需要补做检查或住院会影响费用。'
    : 'The session count, treatment area and any additional tests or admission can change the cost.'
  // Only remove a stand-alone optional item in a list. An answer about
  // contraindications, a different stage or an explicit exclusion stays intact.
  const feeList = (text: string) => text.replace(/[^。！？.!?\n]+[。.!?]?/gu, (s) => {
    if (!added(s) || !/费用|开支|另计|另收|另付|加项|收费|额外|cost|charge|extra|separately/i.test(s))
      return s
    const core = s
      .replace(/(?:同步|联合|同期|辅助)?(?:或(?:同步|联合|同期|辅助))?化疗、|、(?:同步|联合|同期|辅助)?(?:或(?:同步|联合|同期|辅助))?化疗(?=可能|另|需|等)/gu, '')
      .replace(/(?:concurrent |adjuvant )?(?:or adjuvant )?chemotherapy,\s*|,\s*(?:or |and )?(?:concurrent |adjuvant )?(?:or adjuvant )?chemotherapy\b/gi, '')
    if (core !== s && !chemotherapy.test(core) &&
        /病理|PET|CT|MRI|药|住院|检查|复查|检验|影像|patholog|admission|hospital|scan|test|medication/i.test(core))
      return core
    return changeOfStage(lang)
  })
  if (b.costAdvice && added(b.costAdvice)) b.costAdvice = advice
  for (const pair of b.guide?.faq || []) {
    if (typeof pair?.[1] === 'string' && added(pair[1])) pair[1] = feeList(pair[1])
  }
  for (const key of ['patientReminders', 'reminders'] as const) {
    const notes = b[key]
    if (!notes) continue
    for (let i = 0; i < Math.min(notes.length, 3); i++) if (added(notes[i])) notes[i] = changeOfStage(lang)
  }
  if (b.standardDescription && added(b.standardDescription)) {
    const parts = b.standardDescription.split(/(?<=[。！？]|[.!?](?=\s|$))/u).filter((s) => !added(s))
    b.standardDescription =
      parts.join('').trim() ||
      (zh
        ? '请放疗科先复核病理和分期，再确认本次照射计划。'
        : 'Ask the radiation oncologist to review the pathology and stage before confirming a treatment plan.')
  }
  for (const row of b.medical) {
    if (!row.note) continue
    // Older saved descriptions may already have lost the optional item.
    row.note = row.note.replace(/(?:以及|及|或|和|与)(?=会(?:影响|改变|增加)(?:费用|价格|预算|开支))/gu, '')
    if (!added(row.note)) continue
    row.note = row.note
      .replace(
        /(?:、|，|以及|或|和|及|与)?是否(?:加做|联合|增加|需要)?(?:同期|同步|联合)?化疗(?=、|，|或|和|以及|及|与|会|等|影响|改变)/g,
        '',
      )
      .replace(
        /(?:,\s*)?whether (?:to add |to have )?(?:concurrent )?chemotherapy(?: is (?:added|required))?(?=,| or | and )/gi,
        '',
      )
    if (!row.note.trim() || /(?:及|或|和|与)(?:会|影响|改变)|(?:^|[；。])(?:会|影响|改变)/u.test(row.note))
      row.note = advice
  }
}

// An estimate may have an explicit fraction count, while a published patient
// guide gives a broader interval. Use the count only when the priced service,
// duration, source and weekday cadence refer to the same primary course.
export function alignFractionTiming(a: Data, lang: Language, request: string) {
  const b = a.budget,
    p = b.schedule?.reference,
    n = b.imrtSessions
  if (
    !p ||
    !p.series ||
    p.staged ||
    p.study ||
    p.healing ||
    p.unit !== 'week' ||
    !n ||
    !Number.isInteger(n) ||
    n < 25 ||
    n > 35 ||
    b.schedule?.reviewOnly ||
    b.schedule?.planningOnly ||
    !primary(b.disease + ' ' + request) ||
    !/调强|\bIMRT\b/i.test(b.standard) ||
    /加速|大分割|每天两次|一天两次|再照射|hypofraction|twice (?:a |per )?day|twice daily|accelerated|re.?irradiation/i.test(
      b.standard + ' ' + request,
    )
  )
    return
  const source = a.pricing?.references?.filter((r) => r.id === 'npcExternalTime')
  if (
    source?.length !== 1 ||
    !approvedReference('npcExternalTime', source[0].url) ||
    !currentReference(source[0], source[0].url)
  )
    return
  const lines = b.medical.filter(
    (r) =>
      r.cny &&
      radiation.test(r.item) &&
      /照射|全疗程|完整疗程|根治|full course|radiation delivery|fractions?/i.test(r.item) &&
      !/仅定位|单次照射|照射前|定位费|计划费|planning only|per fraction/i.test(r.item),
  )
  if (!lines.length) return
  const description = lines.map((m) => m.item + ' ' + m.note).join('。')
  const fee = description.replace(
    /(?:计费|收费|按单价|封顶|(?:charges?|billed) (?:for|at))\s*(?:上限|最多|按)?\s*\d+\s*(?:次|fractions?|sessions?)/gi,
    '',
  )
  const counts = [...fee.matchAll(/(\d+)\s*(?:次(?!数)|(?:fractions?|sessions?)\b)/gi)].map((m) => Number(m[1]))
  // A full-course price can carry its fraction count only in the
  // structured budget. A cap, per-session price or conflicting quantity
  // does not establish the number of treatment visits.
  if (
    !counts.length &&
    (fee !== description ||
      !/完整疗程|全程照射|全疗程|full course|entire course|all fractions/i.test(description) ||
      /上限|按次|按分次|单次|封顶|不限次数|疗程未定|\bcap\b|per (?:visit|fraction|session)|up to|unknown count/i.test(
        description,
      ))
  )
    return
  const requested = [
    ...request
      .normalize('NFKC')
      .matchAll(/(\d+)\s*(?:次(?:照射|放疗|分割)|(?:radiation |IMRT )?(?:fractions?|sessions?)\b)/gi),
  ]
  if (
    requested.some((m) => Number(m[1]) !== n) ||
    counts.some((x) => x !== n) ||
    /\d\s*(?:至|到|[-–~]|to)\s*\d+\s*(?:次|fractions?|sessions?)/i.test(fee)
  )
    return
  const weeks = Math.ceil(n / 5)
  if (weeks < p.range[0] || weeks > p.range[1]) return
  const zh = lang === 'zh'
  p.range = [weeks, weeks]
  b.schedule!.treatmentDays = [weeks * 7, weeks * 7]
  b.course = zh
    ? '按每周5次、共' + n + '次估算，照射阶段约' + weeks + '周。'
    : 'At five visits per week, ' + n + ' radiation sessions take about ' + weeks + ' weeks.'
  if (b.guide?.captions)
    b.guide.captions[3] = zh ? '按每周5次、共' + n + '次估算' : 'Estimate for ' + n + ' sessions, five per week'
  // Preserve all clinical prerequisites, but avoid a second incompatible
  // duration in the plan description.
  if (
    b.standardDescription &&
    /(?:疗程|治疗|照射)[^。]{0,15}\d+\s*(?:至|到|[-–~])\s*\d+\s*周|(?:course|radiation)[^.]{0,24}\d+\s*(?:to|[-–~])\s*\d+\s*weeks/i.test(
      b.standardDescription,
    )
  ) {
    b.standardDescription = b.standardDescription
      .replace(
        /(?:疗程|治疗|照射)(?:通常|一般)?(?:约|为|需要|需)?\s*\d+\s*(?:至|到|[-–~])\s*\d+\s*周/g,
        '照射阶段按约' + weeks + '周估算',
      )
      .replace(/\d+\s*(?:to|[-–~])\s*\d+\s*weeks/gi, 'about ' + weeks + ' weeks')
  }
}

// A checklist describes what each result is for, without inferring a drug
// indication. Source: NCI Non-Small Cell Lung Cancer Treatment PDQ.
export function alignTestPurpose(a: Data, lang: Language, request: string) {
  if (!lung.test(a.budget.disease) || !a.team.preparation?.length) return
  if (/(?<!非)小细胞肺癌|(?<!non[- ])\bsmall cell lung/i.test(request)) return
  for (const row of a.team.preparation) {
    if (!/PD[- ]?L1/i.test(row.title) || !/靶向|免疫|targeted|immunotherap/i.test(row.description)) continue
    const molecular = /EGFR|ALK|基因|分子|geno(?:mic|typing)|genetic|mutation|molecular/i.test(row.title)
    const zh = lang === 'zh'
    row.description = molecular
      ? zh
        ? '基因结果帮助医生评估靶向用药。PD-L1 可作为评估部分免疫治疗的依据之一。'
        : 'Genetic results help assess targeted therapies. PD-L1 is one factor in assessing some immunotherapy options.'
      : zh
        ? '供医生结合分期等信息评估部分免疫治疗是否适用。'
        : 'One factor the team can consider alongside stage when assessing certain immunotherapies.'
  }
}

export function alignEpisodeAdvice(report: GeneratedReport, lang: Language, request: string) {
  const a = report.aning,
    b = a.budget,
    w = a.world
  const zh = lang === 'zh'
  alignTestPurpose(a, lang, request)
  // Candidate guides may be based on an older price scenario. Never let
  // comparisons name an unrelated option just because the diagnosis agrees.
  const surgery = operationService.test(b.standard) && consultationOption(b.alternative || '')
  const independentReview =
    surgery && !groupConsultation.test(b.alternative) && !groupConsultation.test(b.standard)
  if (independentReview && !b.singlePlan &&
      !/初诊|问诊|门诊|面诊|咨询|会诊|专科评估|\b(?:visit|consultation|appointment|second opinion)\b/i.test(b.planComparison || '') &&
      !b.schedule?.reviewOnly && !b.schedule?.planningOnly) {
    b.planComparison = procedureAndVisit(b.standard, b.alternative, lang) || b.planComparison
  }
  const method = [b.standard, b.alternative, request, ...b.medical.map((r) => r.item)].join(' ')
  const radiotherapy = radiation.test(b.standard) && !particles.test(method)
  if (!independentReview && !radiotherapy) return
  const outdated = (s: string) =>
    (radiotherapy && particles.test(s)) ||
    (independentReview &&
      groupConsultation.test(s) &&
      /选初诊还是|初诊和多学科会诊怎么选|(?:first|initial) (?:consultation|visit) (?:or|versus|vs\.?) (?:an? )?(?:MDT|multidisciplinary)/i.test(
        s,
      ))
  const point = zh
    ? radiotherapy
      ? '在中国做放疗前，可先请放疗科查看已有影像，确认需要补做哪些检查、何时能开始定位和照射。'
      : '可以先请中国的手术团队复核现有资料，确认是否适合手术、要补哪些检查，再决定是否安排住院。'
    : radiotherapy
      ? 'Before travelling, ask the radiation team in China to review your scans and confirm any additional tests and dates for planning and treatment.'
      : 'Before planning an admission, ask the surgical team in China to review your records and advise on suitability and any extra tests.'
  const question = zh
    ? radiotherapy
      ? '放疗计划怎样兼顾治疗效果和周围组织的保护？'
      : '现有检查是否足以判断手术条件？'
    : radiotherapy
      ? 'How can the radiation plan cover the target while protecting nearby tissue?'
      : 'Do my test results provide enough information to assess surgery?'
  const answer = zh
    ? radiotherapy
      ? '可以请放疗医生在计划图上指出治疗范围、需要保护的部位，以及治疗期间出现哪些不适要及时联系医生。'
      : '请手术团队先看现有影像和检查报告，说明还缺哪些资料、哪些结果会改变手术安排。'
    : radiotherapy
      ? 'Ask your radiation oncologist to show you the target and nearby structures on the plan and explain which symptoms to report promptly.'
      : 'Ask the surgical team which records are missing and what findings might change the surgical plan.'
  const steps = [point, zh ? '可直接问医生，' + question : 'Ask your doctor, “' + question + '”', answer]
  let i = 0
  const replace = (s: string) => (outdated(s) ? steps[Math.min(i++, steps.length - 1)] : s)
  if (w.interpretation) w.interpretation = [...new Set(w.interpretation.map(replace))]
  if (report.highlights) {
    i = 0
    report.highlights = report.highlights.map(replace)
  }
  for (const pair of b.guide?.faq ?? [])
    if (outdated(pair.join(' '))) {
      pair[0] = question
      pair[1] = answer
    }
  for (const pair of report.concerns ?? [])
    if (outdated(pair.concern + ' ' + pair.solution)) {
      pair.concern = question
      pair.solution = answer
    }
}

import { statedAges, paediatricRequest } from './pricing/serviceTopics.js'
import { caseFacts } from './caseFacts.js'
import { stageOneNpc, prognosisQuestion } from './clinicalIntent.js'
import {
  phaseStudies,
  outcomeStudies,
  breastConservationRT,
  conservationAdmission,
  imrt,
} from './pricing/clinicalResources.js'
import type { Evidence } from './pricing/catalog.js'
import type { GeneratedReport } from './types.js'

type Sources = NonNullable<Evidence['references']>
type VerifiedStudy = { zh: string; en: string; doi: string }
function validStudy(refs: Sources, id: string, source: VerifiedStudy) {
  const now = Date.now()
  return refs.some(
    (x) =>
      x.id === id &&
      x.summary === source.zh &&
      x.summaryEn === source.en &&
      x.url === 'https://doi.org/' + source.doi &&
      /^[0-9a-f]{64}$/i.test(x.digest) &&
      now >= Date.parse(x.checkedAt),
  )
}

function patientAge(intake: string, dob?: string | null) {
  if (paediatricRequest(dob, intake)) return 0
  if (dob && Number.isFinite(Date.parse(dob))) {
    const now = new Date(new Date().getTime() + 8 * 3600000).toISOString().slice(0, 10)
    return Number(now.slice(0, 4)) - Number(dob.slice(0, 4)) - Number(now.slice(5) < dob.slice(5))
  }
  const stated = statedAges(intake)
  return stated.length === 1 ? stated[0] : Number.NaN
}

// A course can include simulation and planning as well as irradiation.
// Match delivery affirmatively in that case. A plan to consider irradiation,
// an excluded service and a single fraction do not establish a course.
function radiationCourse(item: string) {
  // A conditional decision about proceeding does not turn a course into a
  // planning visit. Keep all exclusion, phase and per-session checks below.
  item = item.replace(
    /(?:最终)?是否(?:实施|接受治疗|开展)(?:及(?:照射|治疗)范围)?由(?:接诊|专科|主治)?医生评估(?:确定|决定)?(?=[。）)]|$)/gu,
    '',
  )
  // In a full course, "each fraction" and reviews during treatment are
  // included services. They do not describe a per-fraction price or a
  // separate follow-up visit. Keep exclusion and component-only tests.
  if (/(?:完整|全)疗程|\b(?:full|entire|complete) (?:\w+ )?course\b/i.test(item) &&
      /(?:含|包括|覆盖|includes?|including|covers?)\s*[^。；;]{0,110}(?:每(?:次|分次)照射|each (?:treatment )?fraction)/i.test(item)) {
    item = item
      .replace(/每(?:次|分次)照射/gu,'分次照射')
      .replace(/疗程(?:中|内)(?:常规)?(?:复查|评估|随访)/gu,'')
      .replace(/\beach (?:treatment )?fraction\b/gi,'all treatment fractions')
      .replace(/\bon[- ]treatment (?:reviews?|assessments?)\b/gi,'')
  }
  if (/照射(?:费用?)?(?:单独收费|另计|另收)|(?:delivery|fractions?) (?:are |is )?(?:billed|charged) separately/i.test(item)) return false
  if (!/放疗|照射|放射治疗|\bIMRT\b|radiation|radio(?:therapy|therapeutic)|irradiation/i.test(item)) return false
  if (
    /评估|复核|咨询|适用性|会诊|复查|随访|单次|按次|每次|每分次|照射前|照射后|计划费|仅(?:含|做|限)?(?:定位|计划|模拟)|(?:不含|未含|不包括|不涉及|另计|排除)[^。；;]{0,40}(?:照射|治疗|放疗|疗程|IMRT)|评审|assessment|consultation|evaluation|eligibility|follow[- ]?up|review|single fraction|per (?:session|fraction)|planning only|(?:excluding|excludes?|without|not includ\w*)[^.;]{0,48}(?:radiation|irradiation|delivery|treatment|fractions?|IMRT)/iu.test(
      item,
    )
  )
    return false
  if (!/定位|模拟|计划|planning|simulation/i.test(item)) return true
  // A billed series can name its anatomical target between the count
  // and the delivery unit. A plan *for* this many fractions is not delivery.
  const series = /(?:^|[、，,：:]|及|和|与|含|包括|共|实施|全疗程|分次)\s*(?:[2-9]|[1-9]\d)\s*次\s*[\p{Script=Han}A-Za-z -]*照射(?=$|[\s，,。；;）)及和与、])|(?:^|\b(?:including|includes?|and|with|plus)|,)\s+(?:[2-9]|[1-9]\d)\s+(?:[\p{L}-]+ )*fractions?\b/iu
  if (series.test(item) && !/仅(?:做|含|计)|照射(?:计划|设计|方案|准备|另|未含)|\b(?:for|of|planned|excluding|only)\s+(?:\d+\s+)?(?:[\p{L}-]+ )*fractions?\b|fractions?\s+(?:(?:are|is)\s+)?(?:billed|charged)\s+separately/iu.test(item)) return true
  return /(?:全疗程|分次|实施|及|和|与|含|、)(?:调强)?照射(?!计划|前|后|评估|费用另计)|照射全疗程|(?:and|including|includes?|plus|with|,) (?:all |fractionated |radiation |beam |treatment |IMRT )*(?:[1-9]\d )?(?:irradiation|delivery|fractions?)\b/i.test(
    item,
  )
}

// An overall-survival figure is never a cure rate, a personal probability,
// a hospital ranking, a fee, or an input to a feasibility score.
export function showStudyOutcome(
  report: GeneratedReport,
  lang: string,
  refs: Sources,
  intake: string,
  dob?: string | null,
) {
  const b = report.aning.budget
  const faq = b.guide?.faq
  if (!faq || (lang !== 'zh' && lang !== 'en')) return
  const source = outcomeStudies.npcEarlyImrt
  const cited = faq.filter(([, answer]) => answer === source.zh || answer === source.en)
  const existing = cited[0] ?? faq.find(([q]) => prognosisQuestion.test(q))
  for (const entry of cited) {
    // Require the same supporting source when reopening a saved result.
    entry[1] =
      lang === 'zh'
        ? '要判断个人预后，医生需要复核病理、影像分期和治疗后的反应。'
        : 'Your team can assess your outlook by reviewing pathology, imaging, stage and response to treatment.'
  }
  if (
    !prognosisQuestion.test(intake) ||
    !validStudy(refs, 'npcEarlyImrt', source) ||
    !stageOneNpc(intake) ||
    !imrt.test(b.standard) ||
    !radiationCourse(b.standard) ||
    b.schedule?.reviewOnly ||
    b.schedule?.planningOnly ||
    /化疗|质子|重离子|再程|手术|proton|carbon ion|chemotherap|re[- ]?irradiat|surgery/i.test(b.standard) ||
    !b.medical.some(
      (m) =>
        m.cny &&
        imrt.test(m.item) &&
        radiationCourse(m.item) &&
        !/化疗|质子|重离子|再程|手术|proton|carbon ion|chemotherap|re[- ]?irradiat|surgery/i.test(m.item),
    )
  )
    return
  const age = patientAge(intake, dob)
  const facts = caseFacts(intake)
  if (
    !Number.isFinite(age) ||
    age < 19 ||
    age > 75 ||
    facts.conflictingHistory ||
    facts.prior.length ||
    facts.reported.length !== 1 ||
    facts.reported[0] !== 'nasopharyngeal_cancer' ||
    !facts.tnm.some((t) => /^C?T1N0M0$/.test(t)) ||
    !facts.untreated
  )
    return
  const row = existing ?? faq.find(([q]) => /语言|翻译|interpreter|language/i.test(q))
  if (!row) return
  row[0] =
    lang === 'zh'
      ? 'Ⅰ期鼻咽癌接受调强放疗后，预后如何？'
      : 'What is the outlook for stage I nasopharyngeal cancer treated with IMRT?'
  row[1] = source[lang]
}

type Phase = keyof typeof phaseStudies
type Window = { title: string; period: string; caption: string; summary: string }
const ids = Object.keys(phaseStudies) as Phase[]
const namedPhase = (id: Phase, plan: string, zh: boolean): Window => {
  const source = phaseStudies[id]
  const stay = zh
    ? '还要安排术前评估和出院后复查，返程日期由手术团队结合恢复情况判断。'
    : 'Allow time for assessment before surgery and review after discharge. Ask the surgeon when it is safe to travel.'
  const title = zh ? '术后住院参考' : 'Hospital stay after surgery'
  switch (id) {
    case 'cnLungStay':
      return {
        title,
        period: zh ? '约 6 或 7 天' : 'About 6 or 7 days',
        caption: zh ? '仅供胸腔镜肺叶或肺段切除参考。' : 'Thoracoscopic lobectomy or segmentectomy only.',
        summary: (zh ? source.zh : source.en) + ' ' + stay,
      }
    case 'cnPancreasStay': {
      const open = /(?:开腹|\bopen\b)/i.test(plan),
        robot = /机器人|robot/i.test(plan)
      const period =
        open === robot
          ? zh
            ? '11 或 13.5 天'
            : '11 or 13.5 days'
          : open
            ? zh
              ? '13.5 天'
              : '13.5 days'
            : zh
              ? '11 天'
              : '11 days'
      const caption =
        open === robot
          ? zh
            ? '机器人组与开腹组的中位数'
            : 'Medians for robotic and open surgery, respectively'
          : open
            ? zh
              ? '开腹手术研究中位数'
              : 'Study median for open surgery'
            : zh
              ? '机器人手术研究中位数'
              : 'Study median for robotic surgery'
      return { title, period, caption, summary: (zh ? source.zh : source.en) + ' ' + stay }
    }
    case 'cnBreastRadiation':
      return {
        title: zh ? '保乳术后放疗参考' : 'Radiation after breast surgery',
        period: zh ? '3.5 或 6 周' : '3.5 or 6 weeks',
        caption: zh ? '两种研究方案均含瘤床加量。' : 'Both study schedules included a tumour bed boost.',
        summary:
          (zh ? source.zh : source.en) +
          (zh
            ? '手术住院、伤口恢复及放疗准备还需另外安排。术后可询问能否回当地完成放疗。'
            : ' Allow separately for surgery, wound healing and radiation planning. Ask whether radiation can be completed closer to home.'),
      }
  }
}

// Identify the billed service before inspecting the components of a bundle.
// A reference to an operation in the name of a supply/assessment fee does not
// establish a surgical admission. The same distinction applies to every study.
const operation = /手术|保乳|保留乳房|切除|breast[- ]conserv|surgery|operation|resection|ectomy\b|whipple/i
const nodeBiopsy = /前哨(?:淋巴结|淋巴)?活检|sentinel (?:lymph )?node biopsy|\bSLNB\b/i
function billedProcedure(item: string, procedure = operation) {
  // An assessment of surgery is not surgery. Once the operation is
  // explicit, a separate nodal assessment does not change that service.
  item = item.replace(/(?:及|和|与|联合|加)(?:区域|纵隔|腋窝)?淋巴结(?:评估|检查)|\b(?:with|and) (?:regional |mediastinal )?(?:nodal|lymph node) assessment\b/gi, '')
  const accessory = /术前|评估|检查|会诊|咨询|术后(?:复|护理)|随访|麻醉费|手术室费|器械费|耗材|病理费|pathology fee|assessment|consultation|pre[- ]?op|post[- ]?op|follow[- ]?up|supplies|consumables|ana?esthesia fee|theat(?:re|er) fee/i
  if (!procedure.test(item)) return false
  if (!accessory.test(item)) return true
  const split = /(?:[、，,；;（(：:＋+]\s*|\s+(?=(?:含|已含|包括|包含|incl(?:ud|\.)|with |bundled )))/i.exec(item)
  if (!split) return false
  const head = item.slice(0,split.index)
  const rest = item.slice(split.index+split[0].length)
  if (!procedure.test(head) || accessory.test(head) ||
      /仅(?:计|收|含)?(?:手术)?(?:麻醉|耗材|器械|评估|检查)|\b(?:only (?:ana?esthesia|supplies|consumables)|(?:fee|supplies|consumables) only)\b/i.test(rest)) return false
  return /[+＋]/.test(split[0]) ||
    /^(?:已?(?:含|包括|包含)|incl(?:uding|udes?|\.)(?:\s|$)|with )|合并计费|一并(?:计入|计费)|打包|套餐|bundled|billed together|package/i.test(rest)
}

// Keep a study's actual endpoints. Never add them to arrival or billable
// units, infer a return date, quote a duration for a different operation,
// or apply an adult cohort to a child.
export function studyWindow(report: GeneratedReport, lang: string, refs: Sources, intake: string, age?: number) {
  const { budget: b } = report.aning
  if (
    !['zh', 'en'].includes(lang) ||
    !b.medical?.length ||
    b.schedule?.reviewOnly ||
    b.schedule?.planningOnly ||
    b.schedule?.reference ||
    b.schedule?.treatmentDays ||
    (age != null && age < 18) ||
    /儿童|患儿|小儿|孩子|婴儿|幼儿|青少年|\b(?:child|paediatric|pediatric|infant|minor|baby|adolescent)\b/i.test(
      intake,
    )
  )
    return
  const paid = b.medical
    .filter((m) => m.cny)
    .map((m) => m.item)
    .join(' ')
  const plan = b.standard + ' ' + paid
  const matching = ids.filter(
    (id) =>
      phaseStudies[id].match(plan) &&
      phaseStudies[id].match(b.standard) &&
      !/^(?:曾行|既往|术后复查|复核既往|history of|follow[- ]?up after|postoperative follow)/i.test(b.standard),
  )
  if (matching.length !== 1) return
  const id = matching[0],
    source = phaseStudies[id]
  if (id === 'cnBreastRadiation' && !b.medical.some((m) => m.cny && radiationCourse(m.item))) return
  if (
    id !== 'cnBreastRadiation' &&
    !b.medical.some((row) => row.cny && billedProcedure(row.item))
  )
    return
  if (!validStudy(refs, id, source)) return
  return namedPhase(id, plan, lang === 'zh')
}

// Independent evidence for the admission and the course of radiotherapy.
// Do not add a cohort mean to a different institution's radiation schedule.
function conservationWindow(
  report: GeneratedReport,
  lang: string,
  refs: Sources,
  intake: string,
  age: number,
  gender?: string | null,
): Window | undefined {
  const b = report.aning.budget
  if (
    (lang !== 'zh' && lang !== 'en') ||
    !Number.isFinite(age) ||
    age < 36 ||
    age > 74 ||
    b.schedule?.reviewOnly ||
    b.schedule?.planningOnly ||
    b.schedule?.reference ||
    b.schedule?.treatmentDays ||
    !validStudy(refs, 'cnBreastStay', conservationAdmission)
  )
    return
  const female = /女性|(?:岁|患者为?)女|\b(?:female|woman)\b/i.test(intake)
  if (
    (gender !== 'female' && !female) ||
    gender === 'male' ||
    /男性|(?:岁|患者为?)男|\b(?:male|man)\b/i.test(intake)
  )
    return
  const facts = caseFacts(intake)
  if (
    facts.conflictingHistory ||
    facts.reported.length !== 1 ||
    facts.reported[0] !== 'breast_cancer' ||
    facts.prior.length ||
    !facts.tnm.some((x) => /^C?T1[ABC]?N0M0$/.test(x)) ||
    facts.stage.some((x) => !/^I[AB]?$/.test(x)) ||
    /复发|前哨(?:淋巴结)?(?:活检)?(?:结果)?(?:为)?阳性|recurrent|positive sentinel|sentinel (?:lymph )?nodes? (?:were |are )?positive/i.test(
      intake,
    )
  )
    return
  const billed = b.medical
    .filter((row) => row.cny && (billedProcedure(row.item) || billedProcedure(row.item, nodeBiopsy)))
    .map((row) => row.item)
    .join(' ')
  if (
    !conservationAdmission.match(billed) ||
    !/保乳|保留乳房|breast[- ]conserv|lumpectomy/i.test(b.standard) ||
    /全切|乳房切除|改良根治术|腋窝清扫|重建|术后复查|mastectomy|axillary (?:lymph node )?dissection|reconstruction|after lumpectomy/i.test(
      b.standard + ' ' + billed,
    )
  )
    return
  const zh = lang === 'zh'
  return {
    title: zh ? '术后住院参考' : 'Hospital stay after surgery',
    period: zh ? '约 10 天' : 'About 10 days',
    caption: zh ? '保乳和前哨淋巴结活检的研究均值' : 'Study mean after lumpectomy and sentinel node biopsy',
    summary: conservationAdmission[lang],
  }
}

// An inpatient allowance used to price the admission is a planning input,
// not the mean or median reported by a surgical cohort. Only read explicit
// stays from the current charged line, never from a price, dose or follow-up.
function admissionAllowance(b: GeneratedReport['aning']['budget'], lang: string) {
  const examples = new Set<string>()
  for (const m of b.medical ?? []) {
    if (!m.cny || !/住院|围手术期|\b(?:ward|inpatient|hospital stay|admission)\b/i.test(m.item)) continue
    const text = (m.item + ' ' + (m.note || '')).normalize('NFKC')
    if (
      /不含住院|不计住院|复查住院|出院后|最长|最多|上限|事先缴纳|up to|at most|following discharge|excluding admission|deposit|maximum/i.test(
        text,
      )
    )
      continue
    for (const match of text.matchAll(
      /(?:按(?:术后)?住院(?:时间|时长)?(?:约|共|为)?|(?:assum(?:e[sd]?|ing)|based on|allowing for|budgeted for)\s+(?:an? )?(?:postoperative )?(?:hospital stay of )?)\s*(\d{1,2})(?:\s*(?:至|到|[-–—~]|to)\s*(\d{1,2}))?[\s-]*(天|days?\b)/gi,
    )) {
      if (
        /^day/i.test(match[3]) &&
        !/(?:stay of|postoperative)/i.test(match[0]) &&
        !/^\s*(?:hospital stay|admission|in hospital|inpatient stay)\b/i.test(
          text.slice(match.index! + match[0].length),
        )
      )
        continue
      const lo = Number(match[1]),
        hi = Number(match[2] || match[1])
      if (lo <= 0 || hi < lo || hi > 90) continue
      examples.add([...new Set([lo, hi])].join('–') + (lang === 'zh' ? '天' : hi === 1 ? ' day' : ' days'))
    }
  }
  if (examples.size === 1) return [...examples][0]
}

export function showStudyPhase(
  report: GeneratedReport,
  lang: string,
  refs: Sources,
  intake: string,
  dob?: string | null,
  gender?: string | null,
) {
  const age = patientAge(intake, dob)
  const { team: t, budget: b } = report.aning
  const phase = studyWindow(report, lang, refs, intake, age)
  const admission = conservationWindow(report, lang, refs, intake, age, gender)
  const window = phase || admission
  if (!window) {
    // Reopening with withdrawn evidence must not repeat a prior estimate.
    const old = (text?: string) =>
      !!text &&
      [conservationAdmission, ...Object.values(phaseStudies)].some(
        (s) => text.includes(s.zh) || text.includes(s.en),
      )
    const priorStudy = old(t.duration) || old(report.plan?.duration) || b.guide?.faq?.some((pair) => old(pair[1]))
    const next =
      lang === 'zh'
        ? '请接诊团队结合这次的安排，估计就诊、治疗和复查分别要预留多久。'
        : 'Ask the care team how much time to allow for visits, any treatment and follow-up.'
    if (old(t.duration)) t.duration = next
    if (report.plan && old(report.plan.duration)) report.plan.duration = next
    for (const pair of b.guide?.faq ?? []) if (old(pair[1])) pair[1] = next
    if (
      b.guide &&
      (priorStudy ||
        /保乳和前哨淋巴结活检的研究均值|Study mean after lumpectomy|研究中位数|两种研究方案|研究均值|研究组|组的中位数|仅供胸腔镜|Study median|Thoracoscopic lobectomy or segmentectomy only|Medians for robotic|Two study schedules/i.test(
          b.guide.captions?.[3] || '',
        ))
    ) {
      b.guide.courseTitle = lang === 'zh' ? '复查安排' : 'Follow-up'
      b.course = lang === 'zh' ? '就诊时商定' : 'Discuss at your visit'
      b.guide.captions[3] =
        lang === 'zh' ? '和医生确认复查时间和地点。' : 'Ask when and where to return for review.'
    }
    return
  }
  if (admission) {
    if (phase && breastConservationRT(b.standard)) {
      window.summary =
        lang === 'zh'
          ? admission.summary +
            phaseStudies.cnBreastRadiation.zh +
            '是否分两次来华，可在术后根据伤口恢复和放疗排期决定。'
          : admission.summary +
            ' ' +
            phaseStudies.cnBreastRadiation.en +
            ' Ask when to return for radiation as the wound heals.'
    } else if (!phase)
      window.summary +=
        lang === 'zh'
          ? '出院前请医生根据恢复情况安排首次复查，确认何时适合返程。'
          : ' Before discharge, ask about the first follow-up and when it is safe to travel.'
  }
  const days = admissionAllowance(b, lang)
  if (days && /术后住院|Hospital stay after surgery/i.test(window.title)) {
    window.summary =
      (lang === 'zh'
        ? '本次住院费按' + days + '估算，实际住院时间取决于恢复情况。'
        : 'The admission cost is budgeted for ' + days + '. Your actual stay depends on recovery. ') +
      window.summary
    window.caption =
      lang === 'zh'
        ? '研究中的住院时间。住院费按' + days + '估算。'
        : 'Study results. The admission budget assumes ' + days + '.'
  }
  t.duration = window.summary
  if (report.plan) report.plan.duration = window.summary
  if (!b.guide) return
  b.course = window.period
  b.guide.courseTitle = window.title
  b.guide.captions[3] = window.caption
  const answer = b.guide.faq.find(([q]) =>
    /预留多久|住院多久|停留多久|在华多长时间|how long.{0,32}(?:stay|in china|allow|hospital)/i.test(q),
  )
  if (answer) answer[1] = window.summary
}

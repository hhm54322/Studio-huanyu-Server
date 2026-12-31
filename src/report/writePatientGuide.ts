import { faqTask, unsupportedFaqNumber } from './patientQuestions.js'
import { definiteLargest } from './patientCostText.js'
import { patientQuestions, upgradeCoversCost } from './patientQuestions.js'
import { knowledgeUnit, type ReusablePart } from './reportKnowledge.js'
import { generalQuestionRule, knowledgeScope, unsupportedCaseClaim } from './knowledgeScope.js'
import { cardTimingEvidence } from './visitPlanning.js'
import {
  cadenceClauses,
  cardShape,
  conciseTimingLabel,
  costLabel,
  impliesPrerequisite,
  visitConfirmedByProvider,
  includesInternalKey,
  inferredDuration,
  overlappingAdvice,
  readCards,
  studyEndpoints,
  timingLabelIssue,
  unstatedDestination,
} from './guideCards.js'
import { auditGuide } from './auditGuide.js'
import { z } from 'zod'
import { guide, briefVoice, briefSafety, nextStepTask, stayRange, type Schedule } from './patientGuide.js'
import { protectNarrative } from './clinicalReferences.js'
import { requestMedicalChatCompletion } from './medicalLlmProvider.js'
import { outputLanguage } from './reportLocale.js'
import type { GeneratedReport } from './types.js'
import type { ReportSubmissionInput } from '../validators/reportSubmission.js'

const line = z.string().trim().min(1).max(450)
const copy = guide.extend({
  timingLabels: z.array(z.string().trim().min(1).max(52)).length(3),
  opening: line,
  priority: line,
  next: line,
  uncertainty: line,
  interpretation: z.array(line).length(3),
  timeline: z.array(z.object({ time: line, title: line, description: line })).length(4),
  duration: line,
})
type Key = keyof typeof copy.shape
const keys = Object.keys(copy.shape) as Key[]
// Stable topic keys avoid asking the model to count repeated nested pairs.
// Missing topics cannot shift the next answer into the wrong card.
const comparisonKeys = ['compare', 'tradeoff', 'question'] as const
const comparisonShape = Object.fromEntries(comparisonKeys.map((key) => [key, '…']))

// Preserve the display order even if the model changes the order of JSON keys.
// The original array contract remains valid. Never invent or truncate a line.
export function readInterpretation(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value
  const rows = value as Record<string, unknown>
  if (Object.keys(rows).length !== comparisonKeys.length) return value
  return comparisonKeys.map((key) => rows[key])
}

const faqTopics = [
  'language',
  'estimate',
  'extras',
  'matching',
  'technology',
  'followUp',
  'itinerary',
]
const faqShape = Object.fromEntries(
  faqTopics.map((topic) => [topic, { question: '…', answer: '…' }]),
)
export function readFaq(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value
  const rows = value as Record<string, unknown>
  if (Object.keys(rows).length !== faqTopics.length) return value
  return faqTopics.map((topic) => {
    const row = rows[topic]
    // Some providers compact the two explicitly labelled fields into one line.
    // Unlabelled or ambiguous answers still go through schema rejection.
    if (typeof row === 'string') {
      const pair = row.match(
        /^(?:问|question|Q)[:：]\s*(.+?[?？])\s*(?:答|answer|A)[:：]\s*(.+)$/iu,
      )
      if (pair && !/(?:问|答|question|answer|[QA])[:：]/iu.test(pair[2])) return pair.slice(1)
    }
    const pair = row as { question?: unknown; answer?: unknown } | undefined
    return [pair?.question, pair?.answer]
  })
}
// Only normalize grammar around a model-written title. Forward the full
// semantics to reviewCopy. Never truncate an endpoint, duration or caveat.
export function formatPeriodTitle(value: string, staged = false, evidence: string[] = []) {
  let title = value.trim()
  if (staged)
    title = title.replace(/^从(?=.+[至到])/, '').replace(/(?:的?间隔|以周期计)(?:周期)?$/, '周期')
  title = title.replace(/疗程$/, '周期')
  // A missing label suffix is a formatting issue, not a new medical decision.
  // Require the full phrase, or each Chinese/Latin part of a mixed name,
  // in the existing plan and matched timing evidence. Never strip numbers.
  if (
    evidence.length &&
    !title.includes('周期') &&
    /^[\p{Script=Han}A-Za-z]{2,10}$/u.test(title) &&
    !inferredDuration(title)
  ) {
    const pieces = title.match(/\p{Script=Han}+|[A-Za-z]+/gu) ?? []
    const supported = pieces.every(
      (part) => part.length >= 2 && evidence.some((source) => source.includes(part)),
    )
    if (supported) return title + '周期'
  }
  return title
}
// Match writer instructions, never the clinical evidence. Normalize harmless
// punctuation and case changes, so echoing a brief cannot pass as final copy.
export function repeatsBrief(value: unknown, brief: string) {
  const normalize = (text: string) => text.toLowerCase().replace(/[\s\p{P}]/gu, '')
  const terms = brief
    .split(/[。；！？]/u)
    .map(normalize)
    .filter((t) => t.length >= 6)
  const matches = (part: unknown): boolean => {
    if (typeof part === 'string') {
      const text = normalize(part)
      return terms.some((t) => text === t || (t.length >= 10 && text.includes(t)))
    }
    return !!part && typeof part === 'object' && Object.values(part).some(matches)
  }
  return matches(value)
}
export function reviewCopy(
  draft: Record<string, unknown>,
  score: number | null,
  locale: string,
  complaint: string,
  terms: string[] = [],
  urgent = false,
  plan?: Schedule,
  mismatch = false,
  intervalQuotes: string[] = [],
) {
  const split =
    plan &&
    !plan.dailyLiving &&
    (plan.trips.length > 1 || (plan.treatmentDays && plan.treatmentDays[0] > stayRange(plan)[1]))
  const invalid = new Set<Key>()
  const seen = new Map<string, Key>()
  for (const key of keys) {
    const parsed = copy.shape[key].safeParse(draft[key])
    if (!parsed.success) {
      invalid.add(key)
      continue
    }
    if (key === 'captions' && Array.isArray(parsed.data)) {
      const [, stay, visit, course] = parsed.data
      if (
        [stay, visit, course].some((v) =>
          /费用|总价|报价|费未定|价格|占大头|costs?|price|preço|custo|biaya|kos rawatan/i.test(
            String(v),
          ),
        )
      )
        invalid.add(key)
    }
    if (
      key === 'courseTitle' &&
      locale === 'zh' &&
      plan?.reference?.healing &&
      !/愈合/.test(String(parsed.data))
    )
      invalid.add(key)
    if (key === 'courseTitle' && locale === 'zh' && intervalQuotes.length) {
      const title = String(parsed.data)
      const source = intervalQuotes.join(' ')
      // A phase, a visit, and a combination treatment all have different clocks.
      if (
        ['根治性', '姑息性', '辅助性'].some(
          (term) => title.includes(term) && !source.includes(term),
        ) ||
        (/临时.+(?:最终|终末|正式)/.test(source) &&
          (!/临时/.test(title) || !/最终|终末|正式/.test(title))) ||
        (/随访|复诊|观察期/.test(title) && !/随访|复诊|观察期/.test(source)) ||
        (/放化疗|化放疗/.test(title) && !/放化疗|化放疗|化疗/.test(source))
      )
        invalid.add(key)
    }
    if (
      key === 'timingLabels' &&
      Array.isArray(parsed.data) &&
      parsed.data.some((x, i) => timingLabelIssue(i, String(x), locale, !!plan?.reference))
    )
      invalid.add(key)
    if (
      key === 'next' &&
      !urgent &&
      !mismatch &&
      locale === 'zh' &&
      (!/付费|收费/.test(String(parsed.data)) ||
        !/专业(?:版|报告|评估|意见)|专家(?:评估|咨询|会诊|复核)/.test(String(parsed.data)))
    )
      invalid.add('next')
    if (
      key === 'family' &&
      locale === 'zh' &&
      Array.isArray(parsed.data) &&
      !/休息|分担|轮换|轮流|换手|照顾好自己|喘口气|歇/.test(String(parsed.data[2]))
    )
      invalid.add('family')
    if (
      key === 'timeline' &&
      Array.isArray(parsed.data) &&
      parsed.data.some(
        (x) => typeof x === 'object' && 'time' in x && x.time.trim() === x.title.trim(),
      )
    )
      invalid.add('timeline')
    if (
      key === 'captions' &&
      locale === 'zh' &&
      Array.isArray(parsed.data) &&
      !visitConfirmedByProvider(String(parsed.data[2]))
    )
      invalid.add(key)
    const strings = (v: unknown): void => {
      if (typeof v === 'string') {
        if (locale === 'zh' && includesInternalKey(v)) invalid.add(key)
        if (
          /不写(?:确定|具体)?(?:天数|时长|日期|停留)|requiredJSON|timingEvidence|largestEstimate|(?:预约时|今天|中文|建议|问句|用.{1,6})(?:开头|结尾)|不要问句|限.{1,4}个汉字|口语问句|针对本人诉求|说一项取舍|不复述金额|一个具体行动|帮患者记一个问题|明确让家属|再说明升级|哪个专科的专家|核对哪项具体费用|限[一二三四五六七八九十]+字|抄写作要求/.test(
            v,
          )
        )
          invalid.add(key)
        // Digits in a confirmed procedure identifier aren't new clinical figures.
        const withoutTerms = v.replace(/[a-z][a-z-]*-?\d+[a-z]*/gi, (word) =>
          terms.some((term) => term.toLowerCase().includes(word.toLowerCase())) ? '' : word,
        )
        if (
          split &&
          /一次(?:性|连续|来华|入境|在华|完成|做完)|全程在华|一次就|one (?:continuous )?(?:trip|visit|stay)|single (?:trip|visit|stay)|uma (?:única )?(?:viagem|visita)|satu (?:perjalanan|kunjungan|lawatan)/i.test(
            v,
          )
        )
          invalid.add(key)
        const digits = withoutTerms.match(/\d+/g) ?? []
        if (
          (key === 'opening' && /(?:可以|就能|可)按一次.{0,12}完成/.test(v)) ||
          /(?:通常|一般|肯定|只需|就能|无需|不必|可以直接).{0,6}(?:分次来|一次来华|一次完成|订机票)|通常不必分次|only one trip is needed|book your flight now/i.test(
            v,
          ) ||
          (key === 'courseTitle' &&
            /在华停留|在院时间|住院时间|\bstay\b|\btime in china\b/i.test(v)) ||
          (key === 'courseTitle' &&
            /评估周期|evaluation cycle/i.test(v) &&
            /评估(?:与|加|和|及)治疗|治疗(?:与|加|和|及)评估|evaluation and treatment/i.test(
              terms[0] || '',
            )) ||
          (locale === 'zh' &&
            !mismatch &&
            ((key === 'faq' && unstatedDestination(v, complaint)) ||
              (key === 'next' && /解答你的疑问|解决你的问题/.test(v)) ||
              (key === 'opening' &&
                /你(?:现在)?最关心|条件成熟|按门诊流程推进|来得及|不着急治疗|不急着治疗|不会耽误/.test(
                  v,
                )) ||
              (key === 'priority' && (v.split('、').length > 3 || v.length > 124)) ||
              (key === 'next' && !/医院|医生|专家|专科/.test(v)) ||
              (!urgent && key === 'next' && !upgradeCoversCost(v)) ||
              (key === 'uncertainty' && v.length > 108) ||
              (key === 'courseTitle' &&
                plan?.reference?.staged &&
                plan.reference.study &&
                !/至|到|间隔/.test(v)) ||
              (key === 'captions' && /间隔数周|当日接诊|可留在当地完成|可回国|能回国/.test(v)) ||
              impliesPrerequisite(v))) ||
          (key === 'opening' && /准备程度|准备度|就医准备|readiness|preparedness/i.test(v)) ||
          (!mismatch &&
            key === 'priority' &&
            /(?:若出现|如出现|若有).{0,36}(?:急诊|急救|就医)|if you develop.{0,70}emergency/i.test(
              v,
            )) ||
          /^(?:…+|\.+|—)$/.test(v) ||
          /^(?:阿宁[：:]|As Aning)|调强化疗|硬性要求|为了转化|免费解锁|保证接诊|确保预约|保证预约/.test(
            v,
          ) ||
          (!mismatch &&
            /先(?:做完|完成|备齐|补齐).{0,26}(?:才能|再来华|方可|再考虑来华)/.test(v)) ||
          (key === 'opening'
            ? score == null
              ? digits.length > 0 ||
                /null|NaN|undefined|[零一二三四五六七八九十百]+(?:颗?星|分)|[★☆⭐]|评分|星级|打分|\b(?:stars?|feasibility score|rating)\b/i.test(
                  v,
                )
              : ![String(score), score + ',100'].includes(digits.join(','))
            : key==='faq' ? unsupportedFaqNumber(v,[complaint,...terms].join(' ')) : digits.length > 0) ||
          /(?:技术|疗效|生存率|治愈率).{0,12}(?:领先|标杆|第一|最高|最好|优于|高于)|(?:best|superior|highest|leading).{0,15}(?:outcomes?|efficacy|technology)|https?:|[%％]|保证治愈|包治|(?<!不|能|法)保证疗效|guaranteed cure|mandatoryRows|^报告看完之后|^唯一还不确定/i.test(
            v,
          ) ||
          (locale !== 'zh' && /\p{Script=Han}/u.test(v)) ||
          (locale === 'zh' && protectNarrative(v, complaint) !== v) ||
          (inferredDuration(v) &&
            [
              'timeline',
              'duration',
              'faq',
              'captions',
              'timingLabels',
              'priority',
              'next',
              'opening',
              'uncertainty',
            ].includes(key)) ||
          (locale === 'zh' &&
            ((key === 'opening' &&
              score != null &&
              (!v.includes('可行性') ||
                !new RegExp(score + '\\s*(?:分|/\\s*100)').test(v) ||
                v.length > 75)) ||
              (key === 'next' && (v.length > 110 || v.split('、').length > 4)) ||
              (key === 'courseTitle' && !v.endsWith('周期')))) ||
          (key === 'captions' && v.length > (locale === 'zh' ? 33 : 97)) ||
          (key === 'courseTitle' &&
            (v.length > (locale === 'zh' ? 12 : 48) ||
              /主要治疗|完整主要疗程|[一二三四五六七八九十百两数]+个?(?:天|日|周(?!期)|月|年)/.test(
                v,
              )))
        )
          invalid.add(key)
        const normalized = v.toLowerCase().replace(/[\s\p{P}]/gu, '')
        if (normalized.length >= (key === 'captions' ? 6 : 24)) {
          if (seen.has(normalized)) invalid.add(key)
          seen.set(normalized, key)
        }
      } else if (v && typeof v === 'object') Object.values(v).forEach(strings)
    }
    strings(parsed.data)
  }
  // Short repeated clauses can make two distinct paragraphs read like the same advice.
  if (overlappingAdvice(draft, locale)) invalid.add('uncertainty')
  return [...invalid]
}
export async function writePatientGuide(
  report: GeneratedReport,
  input: ReportSubmissionInput,
  context: {
    urgent: boolean
    mismatch: boolean
    stageTitle?: string
    medicalEvidence?: string[]
    uploadStatus?: string
  },
  chat = requestMedicalChatCompletion,
) {
  const { budget: b, team: t, world: w } = report.aning
  const complaint = input.basicInfo.chiefComplaint
  const largest = definiteLargest(b.medical)
  const shortLabel = costLabel(largest)
  // Keep raw amounts and draft timing prose out of the writing pass. The
  // cards already carry their validated ranges. Only reveal which facts exist.
  const topic=context.mismatch || context.urgent ? undefined : knowledgeScope(input)
  const facts = {
    generalQuestion:topic ? generalQuestionRule : undefined,
    firstVisitChannels:report.aning.pricing?.consultationPair ?
      '同一医院同一科室的两种预约方式，二选一。清单只按专科门诊的一次问诊，国际医疗门诊单独比较。任何段落不得声称已含新增检查、切片复阅、会诊、治疗、翻译、后续复诊、住院或手术。只说它们在什么条件下另行安排。按患者病情解释初诊能帮助他做什么决定。' : undefined,
    locale: input.locale,
    complaint,
    questions:
      context.mismatch
        ? []
        : patientQuestions(complaint, input.basicInfo.careNeedOther),
    medicalEvidence: context.medicalEvidence,
    uploadStatus: context.uploadStatus,
    urgent: context.urgent,
    mismatch: context.mismatch,
    score: b.score,
    resources:
      b.scoreBasis?.version === 4
        ? {
            status: b.scoreBasis.status,
            checks: b.scoreBasis.checks,
            platformServices:
              'Translation, appointment assistance and accompaniment only. No hospital confirmation.',
          }
        : undefined,
    disease: b.disease,
    standard: b.standard,
    firstVisit: b.firstVisit,
    timingEvidence:
      b.scoreBasis?.version === 4
        ? b.scoreBasis.spans?.map(({ kind, quote }) => ({ kind, quote }))
        : [],
    desiredCare: [input.basicInfo.careNeed === 'other' ? '' : input.basicInfo.careNeed, input.basicInfo.careNeedOther].filter(Boolean).join(' '),
    providers: t.hospitals.map(({ name, city, profile, fit }) => ({ name, city, profile, fit })),
    teamRoles: t.roles,
    extras: b.extras?.map((r) => r.item),
    medical: b.medical.map((m) => m.item),
    unpriced: b.medical.filter((m) => !m.cny).map(({ item, note }) => ({ item, note })),
    largestEstimate: b.medical.length > 1 ? largest?.item : undefined,
    schedule: b.schedule?.dailyLiving
      ? { reference: b.schedule.reference, appointment: null, confirmedStay: null }
      : b.schedule,
    stageTitle: context.stageTitle,
    course: b.schedule?.dailyLiving && !b.schedule.reference ? undefined : b.course,
    stayScope: b.schedule?.continuous ? b.stay : undefined,
    travelRule:
      b.schedule?.reference?.staged ||
      (b.schedule && !b.schedule.dailyLiving && !b.schedule.continuous)
        ? '严禁声称一次入境或一次在华完成全部治疗。duration必须明确在华停留只计算就诊阶段，疗程还含离院后的等待。家庭、问答和时间线同步说明后续安排需确认。'
        : undefined,
    coreScope: b.standardNote,
    scenarioTripCount: b.schedule?.dailyLiving ? undefined : b.schedule?.trips.length,
    scenarioContinuous: b.schedule?.dailyLiving ? undefined : b.schedule?.continuous,
    arrivalKnown: !!b.schedule?.arrival,
    message: context.mismatch ? b.message : undefined,
    mainUnknown: b.uncertainty,
    preparation: t.preparation.map((m) => m.title),
    timeline: t.timeline.map(({ title }) => title),
    comparison: w.routes.map(({ country, method, usd, days, priceComparable, tech, outcome, experience }) => ({
      country, method, tech, outcome, experience,
      priceKnown: !!usd && priceComparable !== false,
      waitKnown: !!days,
    })),
  }
  let draft: Record<string, unknown> = {}
  // The timeline and its summary must agree with the cards. Generate them
  // together while the longer FAQ and comparison run independently.
  const intro: Key[] = [
    'opening',
    'priority',
    'next',
    'uncertainty',
    'courseTitle',
    'timingLabels',
    'captions',
    'duration',
    'timeline',
  ]
  const body = keys.filter((k) => !intro.includes(k))
  const safety = context.mismatch
  const reference = b.schedule?.reference
  const intervalQuotes = cardTimingEvidence(
    b.scoreBasis?.version === 4 ? (b.scoreBasis.spans ?? []) : [],
    b.disease,
    b.standard,
    reference,
  )
  const endpoints =
    reference?.staged && reference.study ? studyEndpoints(intervalQuotes) : undefined
  const cadence = reference?.series ? cadenceClauses(intervalQuotes) : []
  const hasOtherCountry = new Set(facts.comparison.map(r => r.country)).size > 1
  const instructions: Record<Key, string> = {
    opening:
      (safety
        ? '说明为什么要先匹配合适专科，告诉患者现在就可咨询。'
        : '用你和我们对话。请读原问题里真正想做的决定。费用表的试算方案不等于病人已选择该疗法，不能反过来决定首段主题。首句先答来中国能先弄清具体哪件事及原因，不评价医院优劣或声称更顺利，说明什么条件会影响这个判断。避免将来华可行性等同于某项手术是否适合你。不要复述问题、列材料或用‘你关心’开头。不要在开场谈上传、旧片或有无资料。') +
      (b.score == null
        ? '无评分。不要谈打分、评级、星级、可行性等级或数字。'
        : input.locale === 'zh'
          ? '保留“来华就医可行性评分' + b.score + '分”，全段五十字内。'
          : 'Include the feasibility score ' + b.score + ' exactly once.'),
    priority: safety
      ? '根据分诊给出优先的安全行动。'
      : [
          '先回应患者最想解决的问题，再说明现在可以采取的一步和理由。',
          ...facts.questions.slice(0, 2).map(q=>q.asks+'。'),
          '仅选择病种时，从能提供的帮助讲起。有资料可以带，没有也可咨询。不限定到场时段或保证可以离境。避免重复开场，八十字内。',
        ].join(''),
    next: nextStepTask(input.locale,context.urgent,safety),
    uncertainty:
      '选一个会改变决定的具体条件，说明谁能判断，以及它怎样影响选择、费用或安排。不预设一定增加费用或延长停留。用一两句话，避免和上文重复。',
    courseTitle:
      (reference?.healing
        ? '明确是愈合周期。'
        : reference?.staged && reference.study
          ? '写清研究计时范围，保留原始起点和终点。若有timeEndpoints，用from和to两个名称，以至连接，不用术式替代起点。'
          : reference
            ? '用timingEvidence中有时长依据的项目。标题不增加治疗目的、适应证或其他阶段。'
            : '按本次服务概括就诊或治疗阶段。仅询问评估时不指定治疗。') +
      '以周期结尾，全长四至十字。不写病名、缩写或数字。',
    timingLabels:
      '三条依次回答何时或根据什么确定停留、怎样约初诊、什么决定后续节奏。每项不超过七字，不猜时间、入境或就诊次数。',
    captions: [
      facts.unpriced.length
        ? '写明小计涵盖什么，或点出影响预算的具体条件。不得把小计当全程费用'
        : shortLabel
          ? b.medical.length === 1
            ? '点出该笔费用包含的具体服务，不作排名'
            : '点名largestEstimate简称，指出它是主要支出，勿杜撰占比'
          : '说明一种影响费用的因素，不作排名，不写缺价或价格未定',
      reference?.series
        ? '说明治疗频率怎样影响需要留在中国的时间，不暗示可以中断'
        : reference?.staged
          ? '说明两阶段之间的等待不能全算作在华停留，不承诺返程'
          : '说清初诊后检查或治疗安排决定停留，不复述大字',
      '说明由谁确认初诊日期',
      reference?.study
        ? '告诉患者复查决定下一步时间，明确研究数据只作参考，写完整句意'
        : cadence.length
          ? '最后一条把资料中的治疗频率说清楚，有工作日限定必须保留工作日，不写疗程长短或英文变量'
          : '只说医生结合什么决定复诊或治疗节奏，禁写费用',
    ].join('。') + '。每条用一句短话，十七字内。不重复标题，不写日期、时长或返程许可。',
    timeline:
      '按出发前、到院初诊、初诊后、返程与后续复查写四项。补查在方案确定之前，只在医生认为有必要时安排。time是阶段，title是动作，description说拿到什么结果、下一步据此怎么做。第一步聚焦预约，有现成资料可带，不要求寄送病理原件或上传。仅咨询者只写初诊与检查。',
    duration:
      '直接解释哪几个环节决定行程。确有分段才说离院等待，不假定复查、出院或入境次数。中文三十字内，不写时长。',
    interpretation: (hasOtherCountry
      ? 'compare点名表中中国与另一个可比较地点，在同一服务下说明对你有用的实际差别。若没有同范围价格，只讲有依据的就诊差别。'
      : 'compare说明国内两种服务分别能解决什么。只用表内选择，不添加国家。') +
      'tradeoff解释在中国选哪种服务取决于什么条件。question给出一个可直接问医生的问题。每键一句，不复述金额，不猜排名或排期。',
    faq: '每项按question和answer返回，一到两句直接答复。' + faqTask(input.locale),
    family:
      '按atVisit、daily、rest三个键，每项含title和advice，直接对陪伴者说。分别是陪同问诊时可记下的具体问题、日常如何帮忙、家属如何轮换休息。不预设已手术、伤口、器具或用药。',
    serviceIntro:
      '三个键分别一句话，告诉这个患者何时适合书面评估、视频沟通、复杂问题多科讨论。不猜服务内容和价格。',
  }
  const shapes: Partial<Record<Key, unknown>> = {
    faq: faqShape,
    timeline: Array(4).fill({ time: '…', title: '…', description: '…' }),
    family: cardShape('family'),
    captions: cardShape('captions'),
    timingLabels: cardShape('timingLabels'),
    serviceIntro: cardShape('serviceIntro'),
    interpretation: comparisonShape,
  }
  function checkDraft() {
    const invalid = new Set(
      reviewCopy(
        draft,
        b.score,
        input.locale,
        complaint,
        [b.standard, b.disease, ...facts.medical],
        context.urgent,
        b.schedule,
        context.mismatch,
        intervalQuotes,
      ),
    )
    for (const k of keys) {
      if (repeatsBrief(draft[k], instructions[k]) || (topic && unsupportedCaseClaim(topic,draft[k]))) invalid.add(k)
    }
    return [...invalid]
  }
  function writingRequest(fields: Key[], round: number) {
    const needs = (...group: Key[]) => group.some((k) => fields.includes(k))
    const timing = needs(
      'priority',
      'captions',
      'timingLabels',
      'courseTitle',
      'duration',
      'timeline',
      'faq',
      'uncertainty',
      'interpretation',
    )
    const costs = needs('priority', 'next', 'uncertainty', 'captions', 'faq', 'interpretation')
    const zh = input.locale === 'zh'
    const system = [
      briefVoice(input.locale),
      briefSafety(input.locale, context.urgent),
      outputLanguage(input.locale),
      ...(zh ? [
        '只按requiredJSON给定的键、结构和条数返回一个完整对象。将省略号替换成短句。数字仅保留给定的医学名称和opening的指定评分，不自行添加数值、价格、日期、时长、百分比或链接，不给出行或返程许可。',
        safety
          ? '匹配合适的专科，说明如何咨询，不推销。'
          : '没有现成检查也可先咨询，已有资料可自愿携带。复核已有结果不代表重做检查。医疗翻译和联系预约属于可咨询的协助，不保证由院方提供。',
        timing && '区分初诊、治疗、阶段间隔与在华停留。只用给定的时间依据。规律治疗不能假定可中断或离境，阶段间隔不等于连续停留，研究不能当作个人日程。',
        ...fields.map(k => k + ' ' + instructions[k]),
        round && '只修复本次请求的字段，不返回其他段落。',
      ] : [
        'Return one JSON object following requiredJSON exactly. Use each requested key and array size. Write a short string for each scalar. Keep clinical identifiers exactly as supplied and the supplied score in opening. Do not add figures, durations, dates, percentages or links. Do not give travel clearance.',
        safety
          ? 'Explain how to find the appropriate specialty for the complaint. No promotion.'
          : 'An initial enquiry does not require records or tests. An assessment of existing records excludes repeat tests unless listed. Describe interpreter and booking support as help to request, never a hospital guarantee.',
        needs('opening') && ('Answer what the visit could clarify and why. ' + (b.score == null
          ? 'Omit scores, ratings and grades.' : 'Include the supplied feasibility score exactly once.')),
        needs('priority') && 'Address the particular concern. Give one practical next step and why it matters.',
        needs('next') && instructions.next,
        needs('uncertainty') && 'Explain one unresolved condition and how it changes the visit or costs.',
        timing && 'Separate the first appointment, actual stay, active care and time between stages. Use timingEvidence only. Never infer dates, flights or permission to interrupt treatment.',
        needs('courseTitle') && 'Name the assessment or care period in at most 40 characters. Preserve any timeEndpoints.',
        needs('timingLabels') && 'Give three short answers under 24 characters each. Say when the stay is determined, how to schedule a visit and what sets the pace of care. Avoid headings or repeated captions.',
        needs('captions') && 'Give a reason for each value in under 48 characters. ' +
          (shortLabel && b.medical.length > 1 ? 'Name the confirmed main expense. ' : 'Describe the service covered or what can change the cost, without ranking charges. ') +
          'Cover what sets the stay, who confirms the first visit and the schedule. Preserve weekdays where specified.',
        needs('duration') && 'Explain which stages require attendance.',
        needs('timeline') && 'Use four stages for preparation, first visit, deciding on care and follow-up. Give a stage for time, an action for title and how it informs the next decision for description. No step numbers or dates.',
        needs('faq') && faqTask(input.locale),
        needs('family') && 'Address the companion. Give practical tips at the visit, day to day and for their own rest without assuming a procedure, wound, device or medication.',
        needs('serviceIntro') && 'Give a use case for each consultation option in under 80 characters.',
        needs('interpretation') && (hasOtherCountry
          ? 'In compare, contrast China with a listed destination for the same service based on actual differences in care or access. '
          : 'In compare, distinguish the two services in China only. ') +
          'In tradeoff explain what makes an option in China useful for this reader. In question ask the clinician one specific question. One sentence per key. No amounts, rankings or unsupported comparisons.',
        round && 'Return the requested corrections only.',
      ]),
    ].filter(Boolean).join('\n')
    return {
      system,
      payload: {
        facts: {
          locale: input.locale,
          generalQuestion: facts.generalQuestion,
          firstVisitChannels: facts.firstVisitChannels,
          complaint,
          desiredCare: facts.desiredCare,
          questions: input.locale === 'zh' ? facts.questions : facts.questions.map((x) => x.name),
          urgent: context.urgent,
          mismatch: context.mismatch,
          medicalEvidence:
            safety || context.uploadStatus === 'parsed' ? context.medicalEvidence : undefined,
          uploadStatus: context.uploadStatus,
          message: facts.message,
          disease: b.disease,
          standard: b.standard,
          scope: b.standardNote,
          alternative: b.alternative,
          alternativeScope: b.alternativeNote,
          packageContents: b.screeningOffers ? {
            standard:b.standardDescription,alternative:b.alternativeDescription,
            instructions:'Independent screening packages. Distinguish included tests from add-ons. Use the stated goal to explain when the extra tests would be relevant. Do not imply that they are necessary or that a diagnosis has been made.',
          }:undefined,
          score: needs('opening') ? b.score : undefined,
          resources: needs('opening', 'faq', 'serviceIntro') ? facts.resources : undefined,
          ...(timing
            ? {
                schedule: {
                  reference: reference && {
                    series: reference.series,
                    staged: reference.staged,
                    study: reference.study,
                    healing: reference.healing,
                  },
                  continuous: facts.scenarioContinuous,
                  arrivalKnown: facts.arrivalKnown,
                },
                timingEvidence:
                  needs('courseTitle') || (needs('captions') && !cadence.length)
                    ? intervalQuotes
                    : undefined,
                cadence: needs('captions') && cadence.length ? cadence : undefined,
                timeEndpoints: needs('courseTitle') ? endpoints : undefined,
                stageTitle: facts.stageTitle,
              }
            : {}),
          travelRule: facts.travelRule,
          ...(costs
            ? {
                topics: facts.medical,
                largestEstimate: facts.largestEstimate ? shortLabel : undefined,
                unpriced: facts.unpriced,
                extras: facts.extras,
              }
            : {}),
          mainUnknown: needs('priority', 'next', 'uncertainty', 'faq')
            ? facts.mainUnknown
            : undefined,
          providers: needs('faq')
            ? facts.providers.map(({ name, city }) => ({ name, city }))
            : undefined,
          comparison: needs('interpretation') ? facts.comparison : undefined,
          reviewTopics: needs('interpretation') ? [w.warning, w.waitSummary] : undefined,
          ...(needs('timeline', 'faq')
            ? { preparation: facts.preparation, timeline: facts.timeline }
            : {}),
        },
        fields,
        round,
        requiredJSON: Object.fromEntries(fields.map((k) => [k, shapes[k] ?? '…'])),
      },
    }
  }

  // A semantic issue belongs in the mandatory Flash review, not in a loop
  // regenerating the same group of paragraphs. Only missing structure needs
  // another writing pass before there are text slots to review.
  if (context.stageTitle) draft.courseTitle = context.stageTitle
  const pieces:{fields:Key[];unit:ReusablePart}[]=[]
  async function writeGroup(fields: Key[], round: number) {
    if (!fields.length) return
    const { system, payload } = writingRequest(fields, round)
    if(round===0){
      const unit=await knowledgeUnit('guide',{system,payload})
      if(unit){
        pieces.push({fields,unit})
        if(unit.prior && typeof unit.prior==='object'){
          for(const key of fields){
            const checked=copy.shape[key].safeParse((unit.prior as Record<string,unknown>)[key])
            if(checked.success)draft[key]=checked.data
          }
          return
        }
      }
    }
    const result = await chat({
      // Switch writers only for a final, isolated structural repair.
      purpose: safety || round === 2 ? undefined : 'patient-copy',
      expertKnowledgeModules: [],
      temperature: 0.15,
      maxTokens: round ? Math.min(3600, 650 + 500 * fields.length) : 3200,
      timeoutMs: 55000,
      stream: false,
      responseFormat: 'json_object',
      maxAttempts: 2,
      requireComplete: true,
      disableFallbackVariants: true,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: JSON.stringify(payload) },
      ],
    }).catch((error) => {
      if (round < 2 && error instanceof Error && /Incomplete medical response/.test(error.message))
        return null
      throw error
    })
    if (!result) return
    let patch
    try {
      patch = JSON.parse(result.trim().replace(/^```(?:json)?\s*|\s*```$/gi, ''))
    } catch {
      return
    }
    for (const key of fields) {
      let value = patch?.[key]
      if (key === 'faq') value = readFaq(value)
      if (key === 'interpretation') value = readInterpretation(value)
      if (
        key === 'family' ||
        key === 'timingLabels' ||
        key === 'captions' ||
        key === 'serviceIntro'
      )
        value = readCards(key, value)
      if (key === 'timingLabels' && Array.isArray(value) && input.locale === 'zh')
        value = value.map((v, i) => (typeof v === 'string' ? conciseTimingLabel(i, v) : v))
      if (key === 'courseTitle' && typeof value === 'string' && input.locale === 'zh')
        value = formatPeriodTitle(
          value,
          reference?.staged,
          intervalQuotes.length ? [b.standard, ...intervalQuotes] : [],
        )
      const parsed = copy.shape[key].safeParse(value)
      if (parsed.success) draft[key] = parsed.data
    }
  }
  const missing = () => keys.filter((k) => !copy.shape[k].safeParse(draft[k]).success)
  await Promise.all([
    writeGroup(
      intro.filter((k) => !(k === 'courseTitle' && context.stageTitle)),
      0,
    ),
    writeGroup(body, 0),
  ])
  const incomplete = missing()
  if (incomplete.length) {
    await writeGroup(incomplete, 1)
    const unresolved = missing()
    if (unresolved.length === 1) {
      // A missing field cannot be repaired by the semantic reviewer, which
      // only edits existing slots. Retry that slot once before full review.
      await writeGroup(unresolved, 2)
    }
    if (missing().length) throw Error('REPORT_COPY_STRUCTURE: ' + unresolved.join(','))
  }
  // Concurrent groups can finish in either order. Number reviewed lines
  // from the schema, not the network's arrival order. A repair to one
  // section must never move a reviewed edit to another line.
  draft=Object.fromEntries([...intro,...body].map(k=>[k,draft[k]]))
  const pick = <T extends object, K extends keyof T>(obj: T, keys: K[]) =>
    Object.fromEntries(keys.map((k) => [k, obj[k]]))
  const budgetCopy = pick(b, [
    'planComparison',
    'standardDescription',
    'alternativeDescription',
    'costAdvice',
    'patientReminders',
  ])
  const teamCopy = pick(t, [
    'selection',
    'roles',
    'preparation',
    'coordination',
    'teamOverview',
    'upgradeIntro',
    'costFactors',
    'quoteNote',
    'requiredRecords',
    'requiredTests',
    'optional',
    'background',
    'teamCaption',
    'advancedQuestion',
    'advancedAnswer',
    'upgrade',
  ])
  const hospitals = t.hospitals.map((h) =>
    pick(h, ['choiceSummary', 'highlight', 'fit', 'reason', 'tech', 'international', 'mdt']),
  )
  const routes = w.routes.map((r) => pick(r, ['tech', 'experience', 'outcome', 'wait']))
  const worldCopy = pick(w, ['waitSummary'])
  await auditGuide(
    { draft, budgetCopy, teamCopy, hospitals, routes, worldCopy },
    {
      ...facts,
      // The same records are already present in items, routes, hospitals and reviewLines.
      comparison: undefined,
      medical: undefined,
      teamRoles: undefined,
      providers: undefined,
      intervalQuotes,
      cadence,
      courseTitle: draft.courseTitle,
      timeEndpoints: endpoints,
      warning: w.warning,
      alternativeNote: b.alternativeNote,
      alternative: b.alternative,
      alternativeCny: b.alternativeCny,
      items: b.medical,
      living: b.living,
      extras: b.extras,
      routes: w.routes.map((r) =>
        pick(r, ['country', 'method', 'days', 'currency', 'local', 'usd']),
      ),
      hospitals: t.hospitals.map((h) =>
        pick(h, ['name', 'city', 'profile', 'fee', 'wait', 'volume']),
      ),
    },
    input.locale,
    checkDraft,
    chat,
    checkDraft(),
  )
  // Retain the approved wording only. If review changed a line, its new
  // text must have its own exact verdict before any future review can be skipped.
  for(const {fields,unit} of pieces)
    unit.accept(Object.fromEntries(fields.map(k=>[k,draft[k]])))
  if (context.stageTitle) draft.courseTitle = context.stageTitle
  Object.assign(b, budgetCopy)
  Object.assign(w, worldCopy)
  Object.assign(t, teamCopy)
  hospitals.forEach((edits, i) => {
    const h = Object.assign(t.hospitals[i], edits)
    Object.assign(report.hospitals[i], { reason: h.reason, internationalPatients: h.international })
  })
  routes.forEach((edits, i) => {
    const r = Object.assign(w.routes[i], edits)
    Object.assign(report.countries[i], {
      tech: r.tech,
      wait: r.wait,
      service: r.experience,
      prognosis: r.outcome,
    })
  })
  report.plan.preparation = t.preparation
  report.concerns = [{ concern: t.advancedQuestion, solution: t.advancedAnswer }]
  const { opening, priority, next, uncertainty, interpretation, timeline, duration, ...detail } =
    copy.parse(draft)
  b.guide = detail
  const address = (text: string) => (input.locale === 'zh' ? text.replace(/您/g, '你') : text)
  report.treatment = b.message = address(opening + '\n' + priority)
  report.subtitle = report.plan.direction = b.next = address(next)
  report.disclaimer = b.uncertainty = address(uncertainty)
  report.highlights = w.interpretation = interpretation.map(address)
  for (const pair of [...detail.faq, ...detail.family]) pair[1] = address(pair[1])
  detail.serviceIntro = detail.serviceIntro.map(address)
  report.plan.timeline = t.timeline = timeline
  t.duration = duration
  if (b.schedule?.dailyLiving || (b.schedule && !b.schedule.continuous))
    report.plan.duration = b.stay = duration
  for (const country of report.countries) country.follow = timeline[3].description
}

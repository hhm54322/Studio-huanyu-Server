import { mentionsVisitScore } from './visitScore.js'
import { sectionFields } from './sectionRecovery.js'
import { alignPriceAvailability } from './decisionIntegrity.js'
import { alignGuideQuestions, companionCards, decisionCard, planAnswer, questionsFromPlan, serviceCards } from './guideReview.js'
import { applicableVisitItems, clarifyCombinedVisit } from './visitRecords.js'
import { surgicalConsultation, operationDecision } from './clinicalIntent.js'
import { assembleOpening, budgetPriority, distinctEnding, openingFromPlan } from './briefOpening.js'
import { nextReview } from './consultationFollowUp.js'
import { alignContactGuidance } from './providerGuidance.js'
import { alignExpenseAdvice } from './billingNotes.js'
import {visitSteps} from './visitCalendar.js'
import {alignCostCaption,expenseRanking,removeUnfoundedRanking} from './patientCostText.js'
import {phaseCopy,visitStage} from './patientContext.js'
import {caseFacts,withoutStatedResult,type CaseFacts} from './caseFacts.js'
import { recordRepair } from './medicalLlmProvider.js'
import { extraOverview, faqTask, repeatedEstimateQuestion, unsupportedNarrativeNumber } from './patientQuestions.js'
import { definiteLargest } from './patientCostText.js'
import { patientQuestions, upgradeCoversCost } from './patientQuestions.js'
import { knowledgeUnit, type ReusablePart } from './reportKnowledge.js'
import { generalQuestionRule, knowledgeScope, unsupportedCaseClaim } from './knowledgeScope.js'
import { cardTimingEvidence } from './visitPlanning.js'
import {
  cadenceClauses,
  cardShape,
  costLabel,
  impliesPrerequisite,
  visitConfirmedByProvider,
  alignContactStep,
  includesInternalKey,
  inferredDuration,
  readCards,
  studyEndpoints,
  withoutBilledQuantity,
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
  return comparisonKeys.map((key) => {
    const value = rows[key]
    if (!value || Array.isArray(value) || typeof value !== 'object') return value
    const parts = value as Record<string,unknown>
    const fields = Object.keys(parts)
    // A labelled point and its explanation carry the same information as
    // one string. Keep their order without treating unrelated fields as copy.
    const detail = key === 'compare' ? 'difference' : key === 'tradeoff' ? 'condition' : undefined
    if (detail && fields.length === 2 && typeof parts.point === 'string' &&
        typeof parts[detail] === 'string' && parts.point.trim() && parts[detail].trim()) {
      const label = parts.point.trim(), body = parts[detail].trim()
      return body.startsWith(label) ? body : label + (/\p{Script=Han}/u.test(label + body) ? '，' : ' — ') + body
    }
    if (key!=='question' && fields.length===2 && typeof parts.question==='string' &&
        typeof parts.answer==='string' && parts.question.trim() && parts.answer.trim())
      return [parts.question.trim(),parts.answer.trim()].join(' ')
    const allowed = key === 'compare' ? ['compare', 'difference'] :
      key === 'question' ? ['question', 'answer'] : ['tradeoff']
    if (!Object.hasOwn(parts,key) || fields.some(k => !allowed.includes(k) ||
      typeof parts[k] !== 'string' || !String(parts[k]).trim())) return value
    return allowed.filter(k=>Object.hasOwn(parts,k)).map(k=>String(parts[k]).trim()).join(' ')
  })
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
// A complete labelled pair can use short keys or the two-element tuple
// understood by the report. Do not shift positions to fill an unknown gap.
function faqPair(value: unknown) {
  if (Array.isArray(value) && value.length===2 && value.every(s=>typeof s==='string' && s.trim()))
    return {question:value[0],answer:value[1]}
  if (!value || typeof value!=='object' || Object.keys(value).length!==2)return
  const x=value as Record<string,unknown>
  const question=x.question??x.q??x.Q
  const answer=x.answer??x.a??x.A
  if(typeof question==='string' && question.trim() && typeof answer==='string' && answer.trim())
    return {question,answer}
}
export function readFaq(value: unknown, trip?:[string,string]) {
  if (trip && value && typeof value==='object') {
    if (!Array.isArray(value) && !Object.hasOwn(value,'itinerary'))
      value={...value,itinerary:trip}
    else if(Array.isArray(value) && value.length===faqTopics.length-1 &&
        value.every(row=>faqPair(row)) && !value.some(row=>/停留多久|行程几天|how long.*(?:stay|china)/i.test(faqPair(row)!.question)))
      value=[...value.map(row=>faqPair(row)!),faqPair(trip)!]
  }
  if (Array.isArray(value)) {
    // Labelled rows can be rendered in the authored order just like the
    // tuple form. Reject incomplete or mixed structures without shifting slots.
    if ((value.length !== faqTopics.length && value.length !== faqTopics.length + 1) ||
        !value.every(row =>
          row && typeof row==='object' && !Array.isArray(row) &&
          Object.keys(row).length===2 && Object.hasOwn(row,'question') && Object.hasOwn(row,'answer') &&
          typeof row.question==='string' && typeof row.answer==='string' &&
          row.question.trim() && row.answer.trim())) return value
    if (value.length > faqTopics.length) {
      const names = value.map(row=>row.question)
      const extra = extraOverview(names)
      if (extra >= 0) return value.filter((_,i)=>i!==extra).map(row=>[row.question,row.answer])
      if (!repeatedEstimateQuestion(names)) return value
    }
    return value.slice(0,faqTopics.length).map(row=>[row.question,row.answer])
  }
  if (!value || typeof value !== 'object') return value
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
    const pair = faqPair(row)
    return [pair?.question, pair?.answer]
  })
}
// Preserve valid labelled rows when a question is absent or exceeds its
// field length. Do not guess where a missing row in a positional list goes.
export function assembleFaq(value:unknown,trip:[string,string],supply:(index:number)=>[string,string]|undefined) {
  const complete=readFaq(value,trip)
  if(guide.shape.faq.safeParse(complete).success)return complete
  if(!value||typeof value!=='object')return complete
  const rows=new Map<string,unknown>()
  if(Array.isArray(value)){
    if(value.length!==faqTopics.length && value.length!==faqTopics.length-1)return complete
    for(const [i,row] of value.entries()){
      const pair=faqPair(row)
      if(!pair)return complete
      rows.set(faqTopics[i],pair)
    }
    if(value.length===faqTopics.length-1 && (!Array.isArray(complete)||complete.length!==faqTopics.length))return complete
  }else{
    for(const [key,row] of Object.entries(value)){
      const name=faqTopics.find(k=>k.toLowerCase()===key.replace(/[-_ ]/g,'').toLowerCase())
      if(!name||rows.has(name))return complete
      rows.set(name,row)
    }
    if(!rows.size)return complete
  }
  const normalized=readFaq(Object.fromEntries(faqTopics.map(k=>[k,rows.get(k)])))
  if(!Array.isArray(normalized))return complete
  return normalized.map((row,i)=>{
    if(guide.shape.faq.element.safeParse(row).success)return row
    return i===faqTopics.length-1 ? trip : supply(i)??row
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
  locale: string,
  complaint: string,
  terms: string[] = [],
  urgent = false,
  plan?: Schedule,
  mismatch = false,
  intervalQuotes: string[] = [],
  billedItems: string[] = [],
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
        const timingText = ['priority','interpretation','captions','faq'].includes(key)
          ? withoutBilledQuantity(v,billedItems) : v
        if (
          split &&
          /一次(?:性|连续|来华|入境|在华|完成|做完)|全程在华|一次就|one (?:continuous )?(?:trip|visit|stay)|single (?:trip|visit|stay)|uma (?:única )?(?:viagem|visita)|satu (?:perjalanan|kunjungan|lawatan)/i.test(
            v,
          )
        )
          invalid.add(key)
        const numericClaim=withoutStatedResult(v,complaint)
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
              (key === 'next' && !/医院|医生|专家|专科/.test(v)) ||
              (!urgent && key === 'next' && !upgradeCoversCost(v)) ||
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
          (key === 'opening' && (/null|NaN|undefined/i.test(v) || mentionsVisitScore(v))) ||
          unsupportedNarrativeNumber(timingText,[complaint,...terms].join(' '),complaint) ||
          /(?:技术|疗效|生存率|治愈率).{0,12}(?:领先|标杆|第一|最高|最好|优于|高于)|(?:best|superior|highest|leading).{0,15}(?:outcomes?|efficacy|technology)|https?:|[%％]|保证治愈|包治|(?<!不|能|法)保证疗效|guaranteed cure|mandatoryRows|^报告看完之后|^唯一还不确定/i.test(
            numericClaim,
          ) ||
          (locale !== 'zh' && /\p{Script=Han}/u.test(v)) ||
          (locale === 'zh' && protectNarrative(v, complaint) !== v) ||
          (inferredDuration(timingText) &&
            [
              'timeline',
              'duration',
              'faq',
              'captions',
              'priority',
              'next',
              'opening',
              'uncertainty',
            ].includes(key)) ||
          (locale === 'zh' &&
            ((key === 'next' && (v.length > 110 || v.split('、').length > 4)) ||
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
  return [...invalid]
}
export async function writePatientGuide(
  report: GeneratedReport,
  input: ReportSubmissionInput,
  context: {
    urgent: boolean
    mismatch: boolean
    history?:CaseFacts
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
  const history=context.history ?? caseFacts([complaint,input.basicInfo.careNeedOther].filter(Boolean).join(' '))
  if(!context.mismatch&&!context.urgent&&(input.locale==='zh'||input.locale==='en')){
    clarifyCombinedVisit(b,input.locale)
    if(b.extras)b.extras=applicableVisitItems(b,history,input.locale)
  }
  const facts = {
    caseFacts:history,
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
    resources:
      b.scoreBasis?.version === 5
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
      b.scoreBasis?.version === 5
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
  // together while the family guidance and comparison run independently.
  const intro: Key[] = [
    'opening',
    'priority',
    'next',
    'uncertainty',
    'courseTitle',
    'captions',
    'duration',
    'timeline',
  ]
  const body = keys.filter((k) => !intro.includes(k))
  const safety = context.mismatch
  const reference = b.schedule?.reference
  const intervalQuotes = cardTimingEvidence(
    b.scoreBasis?.version === 5 ? (b.scoreBasis.spans ?? []) : [],
    b.disease,
    b.standard,
    reference,
  )
  const endpoints =
    reference?.staged && reference.study ? studyEndpoints(intervalQuotes) : undefined
  const cadence = reference?.series ? cadenceClauses(intervalQuotes) : []
  const zh=input.locale==='zh'
  const direct=!!b.schedule?.dailyLiving && !context.mismatch && (zh||input.locale==='en')
  // The rendered itinerary comes from the verified schedule. Don't request
  // or regenerate a seventh answer that is always replaced on read.
  const itinerary:[string,string]|undefined=direct&&!context.urgent
    ? [zh?'来华需要预留多久？':'How long should I allow in China?',
       phaseCopy(visitStage(b),zh?'zh':'en').decision] : undefined
  if(itinerary){
    const questions=questionsFromPlan(report.aning,zh?'zh':'en',complaint,itinerary)
    if(questions)draft.faq=questions
  }
  // A consultation package describes a platform service. It has no
  // patient-specific indication or staging and is shared with saved reports.
  if (zh || input.locale === 'en') draft.serviceIntro = serviceCards(zh ? 'zh' : 'en')
  // The evidence has already been matched to this service and period.
  // Its heading describes the measured interval, not intent or prognosis.
  if (direct && reference?.series && !reference.staged && !reference.healing &&
      !context.stageTitle && intervalQuotes.length) {
    const radiation = /(?:外照射|放射治疗|放疗|radiotherapy|radiation therapy|external beam)/i
    if (radiation.test(intervalQuotes.join(' ')) && (radiation.test(b.standard) || /\bIMRT\b|调强照射/i.test(b.standard)))
      draft.courseTitle = zh ? '放疗周期' : 'Radiotherapy course'
  }
  // Calendar labels and fees belong to the same rows as their amounts. An
  // editor does not need to invent three conditions for already known cards.
  if(direct){
    const stage=visitStage(b)
    if(context.urgent)draft.priority=zh
      ? '请先及时就医，不要等候报告或回复。病情稳定、医生确认适合出行后，可请国内专科核对诊疗费用和复查安排，再决定需要停留多久。'
      : 'Seek urgent care now. Once stable and cleared for travel by your doctor, ask a team in China to review likely costs and follow-up needs before deciding how long to stay.'
    if(!context.urgent) {
      const lang=zh?'zh':'en'
      const lead=surgicalConsultation(complaint,facts.caseFacts,lang)
      if(lead)draft.opening=lead
      if (stage!=='consultation' && stage!=='planning') {
        const decision=operationDecision(complaint,b.standard,facts.caseFacts,lang)
        if(decision)draft.uncertainty=decision
      }
      const visit = budgetPriority(b,lang,[complaint,input.basicInfo.careNeedOther].filter(Boolean).join(' '))
      if (visit) draft.priority = visit
      draft.next=nextReview(b,lang)
    }
    const selfPay=report.aning.pricing?.budgetBasis
    if(!context.urgent && selfPay?.kind==='self-pay' && /^(?:ordinary-pancreaticoduodenectomy|initial-npc-workup-imrt|npc-pathology-mri-ebv)-v1$/.test(selfPay.source||'') &&
        typeof b.next==='string' && /付费专业评估|optional paid review/i.test(b.next))draft.next=b.next
    if(!reference?.healing && !reference?.staged)
      draft.duration=stage==='consultation' || stage==='planning'
        ? zh?'初诊日期和取结果的时间会影响行程。':'Allow for the appointment and the time needed for results.'
        : zh?'在华时间取决于初诊、治疗安排和返程前复查。':'Allow for assessment, planned care and review before travel home.'
    if(!reference && !context.stageTitle)draft.courseTitle=zh?'专科就诊周期':'Specialist visit schedule'
    const labels=visitSteps(zh?'zh':'en',context.urgent,zh?'初诊时':'At the first consultation')
    const path=t.timeline.map((r,i)=>({...r,time:labels[i]}))
    // The care-path section already supplies a patient-specific timeline.
    // Ask the writer only when that section cannot answer on its own.
    if(copy.shape.timeline.safeParse(path).success &&
       path.every(r=>r.title!==r.description && r.description.trim().length>=(zh?10:24)) &&
       new Set(path.map(r=>r.description)).size===4 &&
       !reviewCopy({timeline:path},input.locale,complaint,[b.standard,b.disease,...facts.medical],context.urgent,b.schedule).includes('timeline')){
      draft.timeline=path
    }
    if(!reference?.staged && !reference?.healing && (!reference?.series || !cadence.length ||
       cadence.every(s=>/工作日|周一[到至]周五|weekday|monday (?:through|to) friday/i.test(s)))){
      const price=b.medical.some(r=>!r.cny)
        ? zh?'小计只含已列金额的项目':'Subtotal for the priced services only'
        : largest && shortLabel && b.medical.length>1 && shortLabel.length<=12
          ? zh?'主要开支是'+shortLabel:'The largest expense is '+shortLabel
          : zh?'医疗费用，食宿交通另计':'Medical care only. Travel and lodging are separate.'
      const pace=reference?.series ? cadence.length
        ? zh?'按工作日安排治疗':'Sessions are scheduled on weekdays'
        : zh?'治疗频率由医生确认':'Confirm session frequency with your doctor'
        : reference ? zh?'治疗之外还需留出初诊时间':'Allow extra time for assessment'
          : zh?'根据初诊结果安排后续就诊':'Plan follow-up after the first visit'
      const captions=[price,zh?'初诊与治疗分开安排':'Plan the visit and treatment separately',
        zh?'出发前向门诊确认预约':'Confirm the appointment with the clinic',pace]
      if(!reviewCopy({captions},input.locale,complaint,[b.standard,b.disease,...facts.medical],context.urgent,b.schedule).includes('captions'))
        draft.captions=captions
    }
  }
  const hasOtherCountry = new Set(facts.comparison.map(r => r.country)).size > 1
  const instructions: Record<Key, string> = {
    opening:
      (safety
        ? '说明为什么要先匹配合适专科，告诉患者现在就可咨询。'
        : '用你和我们对话。请读原问题里真正想做的决定。费用表的试算方案不等于病人已选择该疗法，不能反过来决定首段主题。首句先答来中国能先弄清具体哪件事及原因，不评价医院优劣或声称更顺利，只说明和这个判断直接相关的条件。涉及多种治疗时，分开说明各自的决定依据。避免将来华可行性等同于某项手术是否适合你。不要复述问题、列材料或用‘你关心’开头。不要在开场谈上传、旧片或有无资料。') +
      '用一两句简短的话回答就医问题，不写评分或星级。只有会影响当前决定时才提患者已有的检测结果，不复述病史清单。',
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
      'tradeoff只比较表内实际方案，只有一个方案就说明何时适用。未列为方案的治疗、单项和加项不能写成备选。question给出一个可直接问医生的问题。每个值只用一句纯文本，不拆成子项，不复述金额，不猜排名或排期。',
    faq: '每项按question和answer返回，一到两句直接答复。不要引入患者没问且预算中没有的疗法。' + faqTask(input.locale,!!itinerary),
    family:
      '按atVisit、daily、rest三个键，每项含title和advice，直接对陪伴者说。分别是陪同问诊时可记下的具体问题、日常如何帮忙、家属如何轮换休息。不预设已手术、伤口、器具或用药。如涉及手术用药，给家属一个可做的动作，例如带上日常用药清单，请手术和麻醉团队逐项确认安排。',
    serviceIntro:
      '三个键分别一句话，告诉这个患者何时适合书面评估、视频沟通、复杂问题多科讨论。不猜服务内容和价格。',
  }
  const shapes: Partial<Record<Key, unknown>> = {
    faq: itinerary ? Object.fromEntries(Object.entries(faqShape).filter(([k])=>k!=='itinerary')) : faqShape,
    timeline: Array(4).fill({ time: '…', title: '…', description: '…' }),
    family: cardShape('family'),
    captions: cardShape('captions'),
    serviceIntro: cardShape('serviceIntro'),
    interpretation: comparisonShape,
  }
  function checkDraft() {
    distinctEnding(draft)
    const invalid = new Set(
      reviewCopy(
        draft,
        input.locale,
        complaint,
        [b.standard, b.disease, ...facts.medical],
        context.urgent,
        b.schedule,
        context.mismatch,
        intervalQuotes,
        b.medical.filter(m=>m.cny).map(m=>m.item),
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
        'caseFacts 仅为患者自述，区分分期与病理分级、已做与拟做、否认和家族史。遇到矛盾不新增结论。',
        history.noSpecimen && '未取得组织，切片复阅或病理会诊不适用于当前就诊。只讨论当前可用资料或以后取材的条件。',
        '只按requiredJSON给定的键、结构和条数返回一个完整对象。将省略号替换成短句。只保留医学名称中的数字，不自行添加数值、价格、日期、时长、百分比或链接，不给出行或返程许可。',
        safety
          ? '匹配合适的专科，说明如何咨询，不推销。'
          : '可以直接咨询。病历、影像和既往检查仅在已有时提供，不能暗示收齐、带齐或上传后才能联系。复核已有结果不代表重做检查。医疗翻译和联系预约属于可咨询的协助，不保证由院方提供。',
        timing && '区分初诊、治疗、阶段间隔与在华停留。只用给定的时间依据。规律治疗不能假定可中断或离境，阶段间隔不等于连续停留，研究不能当作个人日程。',
        ...fields.map(k => k + ' ' + instructions[k]),
        round && '只修复本次请求的字段，不返回其他段落。',
      ] : [
        'Respect the reported stage, prior and proposed care, comorbidities and explicit negatives in caseFacts. Explain each clinical decision using its own criteria. Do not resolve contradictions by guessing.',
        'Return one JSON object following requiredJSON exactly. Use each requested key and array size. Write a short string for each scalar. Keep clinical identifiers exactly as supplied. Do not add figures, durations, dates, percentages or links. Do not give travel clearance.',
        safety
          ? 'Explain how to find the appropriate specialty for the complaint. No promotion.'
          : 'An initial enquiry does not require records or tests. An assessment of existing records excludes repeat tests unless listed. Describe interpreter and booking support as help to request, never a hospital guarantee.',
        needs('opening') && 'Write opening as one short string under 300 characters. Answer the main decision in one or two sentences, using only the relevant findings. Put timing or budget details in priority. Omit ratings and scores.',
        needs('priority') && 'Address the particular concern. Give one practical next step and why it matters.',
        needs('next') && instructions.next,
        needs('uncertainty') && 'Explain one unresolved condition and how it changes the visit or costs.',
        timing && 'Separate the first appointment, actual stay, active care and time between stages. Use timingEvidence only. Never infer dates, flights or permission to interrupt treatment.',
        needs('courseTitle') && 'Name the assessment or care period in at most 40 characters. Preserve any timeEndpoints.',
        needs('captions') && 'Give a reason for each value in under 48 characters. ' +
          (shortLabel && b.medical.length > 1 ? 'Name the confirmed main expense. ' : 'Describe the service covered or what can change the cost, without ranking charges. ') +
          'Cover what sets the stay, who confirms the first visit and the schedule. Preserve weekdays where specified.',
        needs('duration') && 'Explain which stages require attendance.',
        needs('timeline') && 'Use four stages for preparation, first visit, deciding on care and follow-up. Give a stage for time, an action for title and how it informs the next decision for description. No step numbers or dates.',
        needs('faq') && faqTask(input.locale,!!itinerary),
        needs('family') && 'Use atVisit, daily and rest. Each has a short title and one practical sentence of advice under 220 characters for the companion. Relate it to the current decision. Do not assume a procedure, wound, device or medication.',
        needs('serviceIntro') && 'Give a use case for each consultation option in under 80 characters.',
        needs('interpretation') && (hasOtherCountry
          ? 'In compare, contrast China with a listed destination for the same service based on actual differences in care or access. '
          : 'In compare, distinguish the two services in China only. ') +
          'In tradeoff explain what makes an option in China useful for this reader. In question ask the clinician one specific question. Use one plain string per key with no nested fields. No amounts, rankings or unsupported comparisons.',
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
          caseFacts:facts.caseFacts,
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
  // The provider batches prose for efficiency. That batch is not the unit
  // of reuse. A new itinerary should not also invalidate a supported opening.
  // Derive each key from the same prompt and facts used to write that field.
  const pieces = new Map<Key, ReusablePart>()
  async function writeGroup(requested: Key[], round: number) {
    if (!requested.length) return
    if (round > 0) recordRepair('guide',requested)
    let fields = requested
    if (round === 0) {
      const hits = new Set<Key>()
      await Promise.all(requested.map(async key => {
        const { system, payload } = writingRequest([key], 0)
        const unit = await knowledgeUnit('guide', { system, payload })
        if (!unit) return
        pieces.set(key, unit)
        const saved = unit.prior
        if (!saved || typeof saved !== 'object' || !Object.hasOwn(saved, key)) return
        const checked = copy.shape[key].safeParse((saved as Record<string, unknown>)[key])
        if (!checked.success) return
        draft[key] = checked.data
        hits.add(key)
      }))
      fields = requested.filter(key => !hits.has(key))
      if (!fields.length) return
    }
    const { system, payload } = writingRequest(fields, round)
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
    patch = sectionFields(patch, payload.requiredJSON, ['requiredJSON','guide','data','result'])
    for (const key of fields) {
      let value = patch?.[key]
      if(key==='opening' && itinerary && !copy.shape.opening.safeParse(value).success)
        value=openingFromPlan(value,b,zh?'zh':'en',t.teamOverview)
      if (key === 'faq') value = itinerary
        ? assembleFaq(value,itinerary,i=>planAnswer(report.aning,zh?'zh':'en',i,complaint))
        : readFaq(value)
      if (key === 'interpretation') value = readInterpretation(value)
      if (
        key === 'family' ||
        key === 'captions' ||
        key === 'serviceIntro'
      )
        value = readCards(key, value)
      if(key==='family'&&itinerary)value=companionCards(value,report.aning,zh?'zh':'en')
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
      intro.filter((k) => !Object.hasOwn(draft,k)),
      0,
    ),
    writeGroup(body.filter(k => !Object.hasOwn(draft,k)), 0),
  ])
  if(direct && !context.urgent) {
    const lang=zh?'zh':'en'
    if(!draft.opening)draft.opening=openingFromPlan(undefined,b,lang,t.teamOverview)
    if((!largest || b.medical.length===1) && typeof draft.priority==='string')
      draft.priority=removeUnfoundedRanking(draft.priority,lang)
    assembleOpening(draft,b,lang,[complaint,input.basicInfo.careNeedOther].filter(Boolean).join(' '))
  }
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
  if(direct){
    const lang=zh?'zh':'en'
    for(const site of t.hospitals)alignContactGuidance(site,lang)
    if (b.medical.some(row=>row.cny))alignPriceAvailability(t,lang)
    if(zh)for(const item of t.preparation){
      if(item.description.length>20)item.description=item.description
        .replace(/^(如有|若有)[，,](?:请|可)?(?:提供|带上|带好|携带)(?=[^，。]{2,18}[，,](?:有助于|便于|方便|可供))/,'$1')
    }
    if(largest)alignExpenseAdvice(b,lang)
    // The itinerary projection supplies all dates. Review narrative steps
    // separately and never copy a raw date out of an archived draft.
    const timeline=copy.shape.timeline.parse(draft.timeline)
    if(!context.urgent && timeline[0])alignContactStep(timeline[0],lang)
    const labels=visitSteps(lang,context.urgent,zh?'初诊时':'At the first consultation')
    draft.timeline=timeline.map((r,i)=>({...r,time:labels[i]}))
    const reviewedCards=guide.parse(draft)
    if (!context.urgent) {
      alignGuideQuestions(report.aning,reviewedCards.faq,lang,complaint)
      draft.faq=reviewedCards.faq
    }
    alignCostCaption({...b,guide:reviewedCards},lang)
    if(!largest || b.medical.length===1){
      for(const pair of reviewedCards.faq) pair[1]=removeUnfoundedRanking(pair[1],lang)
      draft.faq=reviewedCards.faq
    }
    draft.captions=reviewedCards.captions
    const visitAnswer=reviewedCards.faq[6]
    if(visitAnswer && (inferredDuration(visitAnswer[1]) || /\d\s*(?:天|日|周|个月|days?|weeks?|months?)/i.test(visitAnswer[1]))){
      visitAnswer[1]=phaseCopy(visitStage(b),lang).decision
      draft.faq=reviewedCards.faq
    }
    if(!largest && expenseRanking.test(b.costAdvice)){
      const extra=b.extras?.find(line=>line.item.length<=(zh?30:75) && line.billing==='conditional')
      b.costAdvice=extra ? (zh?'如果医生建议'+extra.item+'，可以先请门诊单列这笔费用。':
        'If the team recommends '+extra.item+', ask for a separate estimate before deciding.') :
        (zh?'可先请门诊确认已有检查能否沿用，再询问需要补做哪些项目及各项费用。':
          'Ask which test results can be reused and what any additional tests would cost.')
    }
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
  const draftIssues = checkDraft()
  const fixedServices = (zh || input.locale === 'en') && !draftIssues.includes('serviceIntro')
  const fixedNext = direct && !context.urgent && !draftIssues.includes('next') &&
    draft.next === nextReview(b, zh ? 'zh' : 'en') ? draft.next : undefined
  await auditGuide(
    { draft, budgetCopy, teamCopy, hospitals, routes, worldCopy },
    {
      ...facts,
      fixedNext,
      fixedServices,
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
    draftIssues,
    direct && !context.urgent ? ()=>decisionCard({...report.aning,
      budget:{...b,...budgetCopy},team:{...t,...teamCopy}},zh?'zh':'en',complaint) : undefined,
  )
  // Retain the approved wording only. If review changed a line, its new
  // text must have its own exact verdict before any future review can be skipped.
  for (const [key, unit] of pieces) unit.accept({ [key]: draft[key] })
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

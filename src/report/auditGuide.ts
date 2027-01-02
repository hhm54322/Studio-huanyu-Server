import { mentionsVisitScore } from './visitScore.js'
import { editText, ReviewPass, ReviewRetry, verdict, type ReviewTask } from './reviewProtocol.js'
import { caseFacts } from './caseFacts.js'
import { conflictingClaim } from './caseConsistency.js'
import { recordRepair, recordReviewRecovery } from './medicalLlmProvider.js'
import { briefVoice, briefSafety, nextStepTask } from './patientGuide.js'
import { pendingService } from './patientContext.js'
import { bookkeepingInstruction, expenseRanking } from './patientCostText.js'
import { answerIssue, assumesPriorTests, englishFaqIssue, faqIssue, unsupportedNarrativeNumber } from './patientQuestions.js'
import { knowledgeUnit, learnReviewedCopy } from './reportKnowledge.js'
import { z } from 'zod'
import { isPermanentMedicalLlmError, requestMedicalChatCompletion } from './medicalLlmProvider.js'
import { excludesPricedItem } from './serviceScope.js'
import {
  cardFields,
  unstatedDestination,
  costLabel,
  impliesPrerequisite,
  recordInvitation,
  visitConfirmedByProvider,
  directsRecordTransfer,
  includesInternalKey,
  unfinishedSentence,
  inferredDuration,
  durationPhrase,
  withoutBilledQuantity,
} from './guideCards.js'
import { outputLanguage } from './reportLocale.js'
import type { ReportSubmissionInput } from '../validators/reportSubmission.js'

const arrivalCities: Record<string, string> = {
  京: '北京', 沪: '上海', 穗: '广州', 深: '深圳', 津: '天津', 渝: '重庆', 蓉: '成都', 杭: '杭州',
}

function promisesAppointment(text: string) {
  const claims = text.replace(/(?:无法|不能|不)(?:保证|确保)(?:当天|当日|立即)?(?:接诊|预约|开治|挂号)|\bno guaranteed appointments?\b|no waiting (?:time|list) (?:estimate|data|information|has been (?:provided|confirmed)|is (?:available|confirmed|known|guaranteed))/gi, '')
  return /(?:无需|不用|不必|无须|没有)(?:额外|另行)?(?:等待|排队)|随到随(?:看|治)|(?:保证|确保|肯定)(?:当天|当日|立即)?(?:接诊|预约|开治|挂号)|no waiting (?:time|list)|guaranteed appointment|consulta garantida|sem (?:fila|espera)|tanpa (?:antrean|menunggu)|janji temu dijamin/i.test(claims)
}

function unsupportedWait(label: string, text: string) {
  return /\.(wait|waitSummary)$/.test(label) &&
    /\d+\s*(?:天|日|周|小时|个月|days?|weeks?|months?|hours?|dias?|semanas?|meses|horas?|hari|minggu|bulan|jam)/iu.test(text)
}

const bookingQuestion = {
  ru: 'Спросите в клинике, нужны ли медицинские документы до записи на приём.',
  mn: 'Цаг авахаас өмнө эмнэлгийн бичиг баримтаа илгээх шаардлагатай эсэхийг эмнэлгээс асуугаарай.',
  zh: '向接诊科室询问预约前是否需先提交病历。',
  en: 'Ask the clinic whether it needs your records before offering an appointment.',
  pt: 'Pergunte se a clínica precisa dos seus exames antes de agendar a consulta.',
  ms: 'Tanya klinik sama ada rekod perubatan diperlukan sebelum membuat janji temu.',
  id: 'Tanyakan apakah klinik perlu menerima rekam medis sebelum menjadwalkan kunjungan.',
}

export type DraftProblem={path:string;reason:'content'|'duplicate'|'shape';other?:string}

// Index only explicitly selected patient-facing strings. Never accept model-supplied paths.
export async function auditGuide(
  sections: Record<string, unknown>,
  facts: unknown,
  locale: ReportSubmissionInput['locale'],
  validate: () => string[],
  chat = requestMedicalChatCompletion,
  draftErrors: string[] = [],
  recover?:{
    question:(index:number)=>[string,string]|undefined
    opening?:()=>string|undefined
    problems?:()=>readonly DraftProblem[]
    fromPlan?:(path:string)=>string|undefined
  },
) {
  // The paid-review invitation is derived from the checked bill, not a
  // medical recommendation. Do not invite a second author to change its scope.
  const fixedNext = z.object({ fixedNext: z.string().min(1) }).safeParse(facts)
  const fixedServices = z.object({ fixedServices: z.literal(true) }).safeParse(facts).success
  const slots: { label: string; parent: Record<string, unknown>; key: string }[] = []
  function walk(node: unknown, label: string) {
    if (!node || typeof node !== 'object') return
    for (const [key, v] of Object.entries(node)) {
      // This label was generated under the duration contract, not free prose.
      if (label === 'report.draft' && key === 'serviceIntro' && fixedServices && !draftErrors.includes(key))
        continue
      if (label === 'report.draft' && key === 'next' && !draftErrors.includes(key) &&
          fixedNext.success && fixedNext.data.fixedNext === v) continue
      if (label === 'report.draft' && key === 'courseTitle' && !draftErrors.includes(key)) continue
      if (typeof v === 'string' && v.trim())
        slots.push({ label: label + '.' + key, parent: node as Record<string, unknown>, key })
      else walk(v, label + '.' + key)
    }
  }
  walk(sections, 'report')
  const received=slots.map(({parent,key})=>String(parent[key]))
  // The appointment field has no live slot feed. Remove unsupported times
  // before review so the same correction also undergoes full validation.
  for (const { label, parent, key } of slots) {
    const value = recordInvitation(String(parent[key]), locale)
    parent[key] = value
    if (/\.(wait|waitSummary)$/.test(label) &&
        (promisesAppointment(value) || unsupportedWait(label, value)))
      parent[key] = bookingQuestion[locale]
  }
  const reviewLines = slots.map(
    ({ label, parent, key }, id) =>
      [
        id,
        label
          .replace(/^report\./, '')
          .replace(/^draft\./, '')
          .replace(/^(team|budget|world)Copy\./, '$1.')
          .replace(
            /^(captions)\.(\d+)$/,
            (_, block: keyof typeof cardFields, i: string) =>
              block + '.' + cardFields[block][Number(i)],
          ),
        parent[key],
      ] as const,
  )
  // Providers sometimes echo the position from [id, position, text]. Treat it
  // as metadata only if it belongs to that exact ID. The remaining text goes
  // through the same clinical and numerical checks as an unlabelled edit.
  const positions = new Set(reviewLines.flatMap(([id, position]) => [position, slots[id].label]))
  function replacement(id: number, value: string) {
    const prefix = /^([a-z][\w.]*)\s*[:：]\s*/i.exec(value)
    if (!prefix || !positions.has(prefix[1])) return value
    if (prefix[1] !== reviewLines[id][1] && prefix[1] !== slots[id].label) return ''
    const copy = value.slice(prefix[0].length).trim()
    const nested = /^([a-z][\w.]*)\s*[:：]/i.exec(copy)
    return nested && positions.has(nested[1]) ? '' : copy
  }
  const faqReview = locale === 'zh'
    ? '用患者口吻提问，每次只问一件事，答复要切题。已含服务不能再列为加项。保留有依据的医学名称和编号。'
    : 'Keep questions in the patient’s voice. Check that each answer directly addresses one concern. Do not count covered care as extra. Keep supported clinical identifiers.'
  // The spending chart is a breakdown of the standard plan. Its largest line
  // comes from the same amounts that are graphed, not from the alternative.
  const budgetFacts = z
    .object({
      largestEstimate: z.string(),
      items: z.array(
        z.object({
          item: z.string(),
          chartLabel: z.string().optional(),
          cny: z.unknown().optional(),
        }),
      ),
    })
    .safeParse(facts)
  const lines=z.object({items:z.array(z.object({item:z.string(),cny:z.unknown().optional()}))}).safeParse(facts)
  const billedItems=lines.success ? lines.data.items.filter(x=>Array.isArray(x.cny)&&x.cny.length===2&&x.cny.every(n=>typeof n==='number' && n>0)).map(x=>x.item):[]
  const largest = budgetFacts.success
    ? budgetFacts.data.items.find((row) => row.item === budgetFacts.data.largestEstimate)
    : undefined
  const shortLabel = costLabel(largest)
  const normalizeItem = (v: string) => v.toLowerCase().replace(/[与及和、，\s]/gu, '')
  const labels = [largest?.item, largest?.chartLabel].flatMap((name) => {
    if (!name || name.length > 15 || /\d/.test(name)) return []
    const key = normalizeItem(name)
    return key.length >= 2 ? [key] : []
  })
  const partial = z.object({ unpriced: z.array(z.unknown()).min(1) }).safeParse(facts).success
  const series = z
    .object({ schedule: z.object({ reference: z.object({ series: z.literal(true) }) }) })
    .safeParse(facts).success
  const cadence = z.object({ cadence: z.array(z.string()) }).safeParse(facts)
  const weekdays =
    /工作日|周一[到至]周五|星期一[到至]星期五|weekdays?|monday (?:through|to) friday/i
  const weekdaysOnly = cadence.success && cadence.data.cadence.some((s) => weekdays.test(s))
  const needsTriage = z
    .object({ urgent: z.boolean().optional(), mismatch: z.boolean().optional() })
    .safeParse(facts)
  const triage = needsTriage.success && needsTriage.data.mismatch
  const urgent = !!(needsTriage.success && needsTriage.data.urgent)
  const nextTask = nextStepTask(locale,urgent,triage)
  const noUpload = z.object({ uploadStatus: z.literal('none') }).safeParse(facts).success
  const hasPeriod = z
    .object({ schedule: z.object({ reference: z.object({}) }) })
    .safeParse(facts).success
  const focusData = z
    .object({ complaint: z.string(), desiredCare: z.string().optional() })
    .safeParse(facts)
  const cities = z.object({ hospitals: z.array(z.object({ city: z.string() })) })
    .safeParse(facts).data?.hospitals.map(h => h.city)
  const requested = [focusData.data?.complaint, focusData.data?.desiredCare].join(' ')
  const history=caseFacts(requested)
  const clinical=z.object({disease:z.string().optional(),standard:z.string().optional()}).safeParse(facts).data
  const faqScope=[requested,clinical?.disease,clinical?.standard,...(budgetFacts.data?.items.map(i=>i.item)??[])].join(' ')
  const reviewIssues = (invalid: string[]) =>
    slots.flatMap(({ label, parent, key }, id) => {
      const text = String(parent[key])
      if(unfinishedSentence(text,locale))return ['ID '+id+' 句子中途结束。根据该字段原意和已知资料补全谓语或宾语，不增加事实。']
      const conflicting=conflictingClaim(text,history)
      if(conflicting)return ['ID '+id+' '+conflicting+'与患者原始病史冲突，只校正本句。未确诊的不做断言。']
      if (locale === 'zh' && cities?.length && label.startsWith('report.draft.timeline.')) {
        // A transit or arrival city supplied by the patient may differ from the hospital.
        const arrivals = text.matchAll(/(?:抵达?|到达|落地)(北京|上海|广州|深圳|天津|重庆|成都|杭州|[京沪穗深津渝蓉杭](?=后|时|当天|次日|第|[，。、\s]|$))/gu)
        for (const [phrase, place] of arrivals) {
          const city = arrivalCities[place] ?? place
          if (!cities.some(c => c.includes(city)) && !requested.includes(city) && !requested.includes(phrase))
            return ['ID ' + id + ' 行程城市与候选医院及患者提供的信息不符。保留就诊步骤，使用到院或抵达中国，不猜落地城市和天数。']
        }
      }
      if (label.startsWith('report.draft.') && mentionsVisitScore(text))
        return ['ID ' + id + ' 正文不重复页首分数，回答能帮患者弄清什么。']
      if (
        !triage &&
        /(不(?:一定|必|用|需)|无须|无需)(?:要)?(?:一直|全程|持续|连续)?(?:住在|待在|留在|常驻|停留在|在)(?:华|中国|国内)|(?:可以|可先|能先|允许)(?:离境|先回国|回国等候)|(?:can|may) (?:fly home|leave China|travel home)/i.test(
          text,
        )
      )
        return [
          'ID ' +
            id +
            ' 不判断能否离开中国或中断治疗。明确在华时间取决于到院安排，返程请接诊医生确认。',
        ]
      if (locale === 'en' && !triage) {
        const faqLine = /^report\.draft\.faq\.(\d+)\.[01]$/.exec(label)
        if (faqLine) {
          const problem = englishFaqIssue(Number(faqLine[1]), String(parent[0]), String(parent[1]), faqScope,requested)
          if (problem) return ['ID ' + id + ' ' + problem]
        }
      }
      if ((locale==='zh'||locale==='en') && !triage && focusData.success &&
          /^report\.draft\.(?:opening|priority|timeline\.0\.|faq\.)/.test(label) &&
          assumesPriorTests(text,requested))
        return ['ID '+id+(locale==='zh'?' 患者未做过检查。说明初诊能解决的问题，不要求提供以往检查。'
          :' The patient reports no previous tests. Explain what the first consultation can address without earlier results.')]
      if (locale === 'zh' && !triage && focusData.success) {
        if (/^report\.draft\.timeline\.0\./.test(label) && directsRecordTransfer(text))
          return [
            'ID ' +
              id +
              ' 出发前先联系初诊确认要带什么，不指示寄送或强制上传病历。保持该栏原有短标题或描述形式。',
          ]
        if (
          label === 'report.teamCopy.selection' &&
          /补齐|带齐|备齐|做齐/.test(text) &&
          !/不用|无需|不必|无须/.test(text)
        )
          return ['ID ' + id + ' 只说不同医院各适合什么需求、如何选择，不能让患者先做完检查。']
        if (
          label.startsWith('report.draft.interpretation') &&
          /不推导|比较前提|价格不能推导|仅作比较|计价口径|不做排名/.test(text)
        )
          return [
            'ID ' +
              id +
              ' 不复述内部规则。结合表格中的地点和方法，提醒患者比较哪一项实际开支。不要价格和优劣结论。',
          ]
        if (
          /你(?:所)?(?:询问|指定|选择|要求)的.{0,10}(?:[a-z]+[ -]?on[ -]?\d+|[a-z]{2,}[-\d])/i.test(
            text,
          )
        )
          return ['ID ' + id + ' 用预算示例表述，不能称是患者指定的方式。']
        if (
          label === 'report.draft.priority' &&
          /费用卡|金额见|预算卡|后文有|预算模型|已知金额/.test(text)
        )
          return [
            'ID ' +
              id +
              ' 不要写费用卡或内部词。回应患者的具体问题，费用只点出一个因素。八十字内。',
          ]

        if (
          /^(?:report\.draft\.(?:priority|duration|timeline\.|faq\.)|report\.routes\.)/.test(
            label,
          ) &&
          /(?:只需|仅需|只用|只要).{0,24}(?:到场|在场|来一趟|到院一次)|(?:检查到修复|从检查到治疗).{0,9}一次完成/.test(
            text,
          )
        )
          return [
            'ID ' +
              id +
              ' 不限定患者只在某个阶段到院，不承诺次数，用医生如何根据初诊结果确认停留安排说明，不要求传资料。',
          ]
        if (
          label === 'report.draft.captions.3' &&
          /收费|预算|花费|加收|费用|另计|价格|报价|报销|支出|付费|生活费/.test(text)
        )
          return [
            'ID ' +
              id +
              ' 只说治疗频率或复查安排由谁、根据什么确认。不可写费用。若有cadence则照其频率，十四字内。',
          ]
        if (
          label === 'report.draft.captions.1' &&
          /按约确认|按预约|挂号|费用|翻译|排队|^(?:在华)?停留(?:时间|安排|时长)?待确认$/.test(text)
        )
          return [
            'ID ' + id + ' 说明初诊后哪一步决定要留多久，必须含检查或方案等实际因素，十四字内。',
          ]
        if (
          series &&
          /^report\.draft\.(?:duration|captions\.1|faq\.6\.1)$/.test(label) &&
          /离院等待|治疗间隔回国|需多次往返|需要多次往返|分次回国/.test(text)
        )
          return [
            'ID ' +
              id +
              ' 规律治疗不代表分次入境。只说初诊后按实际安排规划行程，不预设离开、往返。',
          ]
        if (label === 'report.draft.duration' && /停留与初诊分开|停留与治疗分开/.test(text))
          return ['ID ' + id + ' 初诊也是停留的一部分。说明初诊后哪一安排影响在华行程，不猜时长。']
        if (
          label === 'report.draft.next' &&
          (text.split('、').length > 3 || /带好|备齐|清单如下|先带上|先咨询来华初诊/.test(text))
        )
          return [
            'ID ' +
              id +
              ' ' + nextTask,
          ]
        if (label === 'report.draft.priority' && typeof parent.opening === 'string') {
          const problem = answerIssue(parent.opening, text, focusData.data)
          if (problem)
            return ['ID ' + id + ' ' + problem + ' 禁止添加行前上传、材料清单或前置检查。']
        }
        const pair = /^report\.draft\.faq\.(\d+)\.1$/.exec(label)
        if (pair) {
          const problem = faqIssue(Number(pair[1]), String(parent[0]), text,faqScope)
          if (problem) return ['ID ' + id + ' ' + problem + ' 原问题为 ' + String(parent[0])]
          if (
            pair[1] === '1' &&
            /按.{0,3}卡核对|费用卡已列|参见费用|详见.{0,6}预算|预算模型/.test(text)
          )
            return [
              'ID ' +
                id +
                ' 回答预算包含哪些项目；若为未列明细的套餐，直接写是哪个套餐的参考价，提示核对含项。不引导去看卡片，不谈额外开支。',
            ]
        }
        if (
          label === 'report.draft.captions.2' &&
          /语言|翻译|签证|航班|告知|说明需求|何时|[?？]/.test(text)
        )
          return ['ID ' + id + ' 小字回答谁能确认初诊日期，用预约或号源说明时间依据，十四字内。']
        if (
          label === 'report.draft.uncertainty' &&
          /^(?:最大未知|最大变量|关键未知|不确定性|未知因素)/.test(text)
        )
          return [
            'ID ' +
              id +
              ' 不重复栏目标题，用患者听得懂的短句说哪件事还不确定以及会改变哪笔花费或哪段行程。',
          ]
      }
      if (
        locale === 'zh' &&
        !triage &&
        label.startsWith('report.draft.faq.') &&
        unstatedDestination(
          text,
          z.object({ complaint: z.string() }).safeParse(facts).data?.complaint ?? '',
        )
      )
        return ['ID ' + id + ' 将未提供的目的地改为患者的居住地，不猜所在国。']
      if (!triage && (locale === 'zh' || locale === 'en') && impliesPrerequisite(text))
        return [
          'ID ' +
            id +
            (locale === 'zh'
              ? (/带齐|收齐|备齐|资料|病历|上传/.test(text)
                ? ' 删去要求患者先收集、带齐或上传资料的短语。可以直接询问，有资料时再提供。到院后是否补查由医生判断。保留其余医疗条件和费用信息。'
                : ' 不把检查作为来华前提。首次咨询可用已有资料，不要求备齐或上传。是否补查由医生到院后判断。')
              : ' Do not require records or tests for the initial enquiry. Let the patient ask now and share existing reports if available. Preserve treatment prerequisites.'),
        ]
      if (
        locale === 'zh' &&
        (includesInternalKey(text) || /保留条件项|限定语|facts\.|点名费用/.test(text))
      )
        return ['ID ' + id + ' 去掉内部指令，改为患者能理解的简短说明。']
      if (
        /^report\.draft\.(?:captions\.1|duration)$/.test(label) &&
        /住院|hospital (?:stay|admission)|inpatient/i.test(text)
      )
        return [
          'ID ' +
            id +
            ' 这里只写在华停留安排如何确认，初诊与治疗分开计划，不写住院。',
        ]
      if (
        label.startsWith('report.draft.') &&
        !triage &&
        /(?:通常|一般|常|往往)(?:还)?需(?:要)?(?:多次|分次)(?:往返|来华)/.test(text)
      )
        return [
          'ID ' + id + ' 未确认来华次数。说明是否需要分次由医生结合方案确认，不推断跨境往返。',
        ]
      // Repeated medical terms are expected across headings. Request an
      // edit only if the whole answer duplicates a previous paragraph.
      if (label === 'report.draft.uncertainty' &&
          [parent.priority, parent.opening].some(v => typeof v === 'string' && v.trim() === text.trim()))
        return ['ID ' + id + (locale === 'zh'
          ? ' 这整段与前文相同。只说哪个条件会影响预算或行程、由谁确认。'
          : ' This paragraph is repeated. Explain which unresolved decision affects the budget or the visit.')]
      if (
        locale === 'zh' &&
        label.startsWith('report.draft.') &&
        /不预设治疗|仅咨询者|点名(?:费用|开支|专家)|我们(?:暂)?不假定|不写确定|避免重复priority/.test(
          text,
        )
      )
        return ['ID ' + id + ' 删除写作指令、内部用语和残句，直接对患者说明能协助的具体事项。']
      if (
        (invalid.includes('captions') || (focusData.success && !triage)) &&
        locale === 'zh' &&
        label === 'report.draft.captions.2' &&
        !visitConfirmedByProvider(text)
      )
        return ['ID ' + id + ' 说明预约的初诊日期由接诊方确认，限十四字，不要问句。']
      if (
        series &&
        label === 'report.draft.captions.3' &&
        weekdaysOnly &&
        (locale === 'zh' || locale === 'en') &&
        !weekdays.test(text)
      )
        return [
          'ID ' +
            id +
            ' 仅表达cadence中核实的频率，必须保留工作日限定，英文用weekdays。不写总时长。',
        ]
      if (series && locale === 'zh' && label === 'report.draft.captions.3') {
        const frequency = /工作日|平日|每周|每天|每日|周末|间歇|休息/.test(text)
        if (cadence.success && !cadence.data.cadence.length) {
          if (frequency || !/确认|待定|医生|医嘱|方案|安排|复查/.test(text))
            return ['ID ' + id + ' 只有疗程依据，治疗频率需由医生确认。不要推断频次或日期。']
        } else if (inferredDuration(text) || !frequency)
          return [
            'ID ' +
              id +
              ' 只保留cadence或原文中明确的治疗频率，十四字内。不写总时长，禁用周数、天数和住院推测。',
          ]
      }
      const feeLabel=/^report\.draft\.(?:interpretation\.\d+|captions\.0)$/.test(label)
      const duration = label.startsWith('report.draft.') && durationPhrase(feeLabel ? withoutBilledQuantity(text,billedItems):text)
      if (duration)
        return [
          'ID ' +
            id +
            ' 删除“' +
            duration +
            '”及所在的时间限制。不得增加固定时长。用医生如何确认下一步来说明。',
        ]
      if (
        budgetFacts.success &&
        /^report\.budgetCopy\.(?:costAdvice|standardDescription|patientReminders)(?:\.|$)/.test(
          label,
        ) &&
        excludesPricedItem(text, budgetFacts.data.items)
      )
        return [
          'ID ' +
            id +
            ' 本次费用说明不得排除明细中已计费的项目。逐项核对 facts.items，保留真实除外项。',
        ]
      // The desktop design reserves 210 px at 12 px per full-width character.
      // Ask the reviewer to condense, never truncate user-facing clinical text.
      if (
        locale === 'zh' &&
        label.startsWith('report.draft.captions.') &&
        Array.from(text).reduce((width, c) => width + (/[\u0020-\u007e]/.test(c) ? 0.55 : 1), 0) >
          17.5
      )
        return [
          'ID ' +
            id +
            ' 超出卡片宽度。保留一个重点和适用条件，压缩为十七字内的完整短句。' +
            (label.endsWith('captions.2') ? '说明谁能确认初诊日期。' : ''),
        ]
      if ((locale==='zh' || locale==='en') && bookkeepingInstruction(text))
        return ['ID ' + id + ' ' + (locale==='zh'
          ? ' 直接说这笔钱包含哪些服务、什么情况下另收费。保留范围、适用条件和安全提醒。'
          : ' Explain what this price covers and when extra charges apply. Keep eligibility and safety conditions.')]
      if (/^report\.(?:hospitals|routes)\.\d+\.(?:international|mdt|wait|experience)$/.test(label) && pendingService(text))
        return ['ID ' + id + ' ' + (locale==='zh'
          ? ' 写出发前能先办什么，或针对这项服务问一个具体问题。不承诺接诊或排期。'
          : ' Give a practical step before travel or a specific question about this service. Do not promise an appointment.')]
      const priceAdvice = label === 'report.budgetCopy.costAdvice' || label === 'report.draft.captions.0'
      if ((priceAdvice || partial || /^report\.draft\.faq\.\d+\.1$/.test(label)) && expenseRanking.test(text.replace(/\b(?:main|major) cost (?:drivers?|factors?)\b/gi,'cost factors'))) {
        if (partial || !largest) {
          return ['ID ' + id + ' ' + (locale === 'zh'
            ? (partial ? ' 仍有项目未定价。' : '') + '现有金额不足以排序。写本次包含的服务或会改变费用的具体条件。'
            : ' The figures do not establish a ranking. Describe the service covered or what changes the cost.')]
        }
        const exactName=largest.item && normalizeItem(text).includes(normalizeItem(largest.item))
        if (priceAdvice && labels.length && !exactName && !labels.some(term=>normalizeItem(text).includes(term))) {
          return ['ID ' + id + ' ' + (locale === 'zh'
            ? ' 写清主要支出，用“' + shortLabel + (label.endsWith('captions.0')
              ? '”这一简称，仅写主要费用，十七字内。'
              : '”这一简称，解释一项影响收费的因素。不要列检查清单、出行前提或数字，限两句。')
            : ' Use the correct label for the main expense (' + shortLabel + ') or explain what the visit covers.')]
        }
      }
      if (
        noUpload &&
        /(?:根据|依据|按|结合|我们看到|你|您)(?:你|您)?(?:已经|已)(?:上传|传来|传)(?:的)?(?:资料|病历|影像|报告|片子|文件)/.test(
          text,
        )
      )
        return ['ID ' + id + ' 患者未上传文件，不能假定手上已有病历或检查结果。']
      if (
        noUpload &&
        !triage &&
        /(?:先把|先将|整理好|带上|准备好|请带|整理|携带|先备).{0,6}(?:旧片|现有影像|原始影像|检查报告|病理报告|既往记录)/.test(
          text,
        ) &&
        !/如有|若有|如果|已有|如果有|有就|可以不|没有也|若已|有的|有的话|有则/.test(text) &&
        /^(?:report\.draft\.(?:opening|priority|timeline|next|faq))/.test(label)
      )
        return [
          'ID ' +
            id +
            ' 没收到检查文件。先说可咨询来华初诊，已有资料加上“如有”，没做检查可到院后安排。',
        ]
      if (
        noUpload &&
        !triage &&
        /(?:今天|目前|现在)(?:可以|可|需要|要|必须)?先(?:在当地)?做(?:个|好)?(?:影像|检查|分期)|(?:你已有的?|带上你的?|带好)(?:旧片|影像资料)|旧片带上即可|(?<!如有|若有|如果有|有的话|已有|如已)先带旧片|(?:把|将)(?:病理|检查|病历|影像|资料)[^。；]{0,18}带齐|(?:按|核对|根据)你已有的(?:病理|影像|检查)/.test(
          text,
        )
      )
        return [
          'ID ' +
            id +
            ' 不假定有旧片，不要求先做检查；说明可以先咨询，若有资料可带，其他检查来华后由医生判断。',
        ]
      const promise = promisesAppointment(text)
      const estimate = unsupportedWait(label, text)
      if (
        locale === 'zh' &&
        label === 'report.draft.captions.3' &&
        /(?:按|依据|遵循|跟着|照着)(?:该|这项)?研究|研究(?:随访|方案)要求/.test(text)
      )
        return [
          'ID ' +
            id +
            ' 不能让患者按研究安排复查。短注只说明这是研究参考，个人间隔需医生复查后判断。二十字内，不写数字。',
        ]
      if (
        locale === 'zh' &&
        /(?:teamCopy\.selection|hospitals\.\d+\.choiceSummary)$/.test(label) &&
        /(?:先做|先查|先完成|先进行)[^。；]{1,32}再(?:定|决定|考虑|看)[^。；]{0,8}来华/.test(
          text,
        ) &&
        !/(?:到院后|来华后|来华初诊|抵达后)/.test(text)
      )
        return [
          'ID ' +
            id +
            ' 可先联系安排来华初诊，检查可以到院后做。结合病例说明机构如何选择，不要求先做检查再决定能否来华，避免暗示已确定治疗。',
        ]
      if (
        locale === 'zh' &&
        /(?<!不必|无需|不用|不需要|可以不|不要|无须)(?:(?:第一步|首要任务)(?:是|就是|要)?(?:带齐|备齐|补齐)|先带齐|先备齐|先把[^。；]{1,27}带齐到|都需先完成|必须先在当地|依据你提供的.{0,20}(?:价|收费)|先做完.{0,8}再来华)/.test(
          text,
        )
      )
        return [
          'ID ' +
            id +
            ' 保留已知事实。可以先来华初诊，已有资料可以带来，其余到院后再判断。删除带齐清单和必须先完成检查的暗示。不能称价格来自患者。',
        ]
      return promise || estimate
        ? ['ID ' + id + ' ' + (locale === 'zh'
          ? ' 没有实时号源。用一项可向接诊方确认的预约条件代替无依据的等候时间或保证。'
          : ' Replace the unsupported wait or guarantee with a specific question about booking. No estimated wait, no numbers or promises. Use the patient language.')]
        : []
    })
  const original = slots.map(({ parent, key }) => String(parent[key]))
  const slotByPath=new Map(slots.map((s,i)=>[s.label,i]))
  const pinpointed=new Set<number>()
  // A review is mandatory. Narrow the next request only after a complete,
  // well-formed verdict, and only for issues that can be mapped to known IDs.
  // Stage the other edits off-document between calls. Every attempt still has
  // to pass the same whole-document checks. Each ID has at most one replacement.
  // Include local violations in the *first* independent review. Keep the
  // precise slot if known. Unrelated rows need no second paid review.
  function problems(invalid: string[]) {
    const issues = reviewIssues(invalid)
    pinpointed.clear()
    const fields = new Set(
      issues.flatMap((issue) => {
        const id = issue.match(/^ID (\d+) /)?.[1]
        return id ? [slots[Number(id)].label.split('.')[2]] : []
      }),
    )
    const hints: Record<string, string> = {
      duration: locale === 'zh'
        ? '只写影响行程的环节，不写时长、数字或出行次数。'
        : 'Rewrite as one unique short sentence on which care steps determine travel. No digits, dates, time estimates, trip counts or repeated captions. Use the patient language.',
      next: nextTask,
      courseTitle:
        locale !== 'zh'
          ? 'Name the procedure or assessment in at most 40 characters. No stay, admission, trip, or numbers.'
          : '有intervalQuotes时保留原文所指阶段，否则按本次实际服务命名。有timeEndpoints才保留两个端点。中文以周期结尾，含周期两字共四至十字，不能超过十个字符。',
      priority: locale === 'zh'
        ? '保留现在可以做的一件事与专科如何判断，不列检查清单。'
        : 'Give one practical action and explain how the clinician will decide. Do not list tests.',
      faq: faqReview,
      opening: locale !== 'zh' ? 'Answer the care question briefly. Keep only clinical identifiers from the intake. Omit ratings, lists and unsupported figures.'
        : '简要回答来华能解决什么，医学编号只能沿用患者提供的原文。不重复评分，不列材料清单，不添加数字。',
      family: locale === 'zh' ? '最后一项给陪伴者一条休息建议。' : 'Address rest for the companion in the last item.',
    }
    // Keep the precise cause even when the schema exposes only a group.
    // If an edit duplicates a later unchanged sentence, the changed line
    // is the one to repair, not the untouched one that happened to be last.
    for(const {path,reason,other} of recover?.problems?.()??[]){
      const field=path.split('.')[0]
      const current=slotByPath.get('report.draft.'+path)
      const earlier=other===undefined?undefined:slotByPath.get('report.draft.'+other)
      const changed=(i:number)=>original[i]!==slots[i].parent[slots[i].key]
      const id=earlier!==undefined&&changed(earlier)&&(current===undefined||!changed(current))?earlier:current
      if(id===undefined)continue
      if(!invalid.includes(field)&&(reason!=='duplicate'||!changed(id)))continue
      fields.add(field)
      pinpointed.add(id)
      if(issues.some(s=>s.startsWith('ID '+id+' ')))continue
      const duplicate=reason==='duplicate'
      const hint=locale==='zh'
        ? duplicate?'这句话与另一处重复。只写这一步的具体用途或行动，保留原有事实。':'只修正本句，保持原意，不引入额外的数字、时长、费用或承诺。'
        : duplicate?'This repeats another entry. Give this step its own purpose or action. Keep the facts unchanged.':
          'Correct this entry only. Preserve its purpose without adding figures, durations, prices or promises.'
      issues.push('ID '+id+' '+hint)
    }
    for (const field of invalid) {
      if (fields.has(field)) continue
      const prefix = 'report.draft.' + field
      const ids = slots.flatMap(({ label }, i) =>
        label === prefix || label.startsWith(prefix + '.') ? [i] : [],
      )
      if ((field === 'faq' || (locale !== 'zh' && field === 'timeline')) && ids.length) {
        // A group name alone cannot be patched by a reviewer restricted to slot IDs.
        for (const id of ids) {
          const slot = slots[id]
          const value = String(slot.parent[slot.key])
          const duplicateTitle = field === 'timeline' && slot.key === 'title' && value.trim() === slot.parent.time
          const numeric=unsupportedNarrativeNumber(value,faqScope,requested)
          if (duplicateTitle || numeric || inferredDuration(value))
            issues.push('ID ' + id + (field==='faq' ? (locale==='zh'
              ? ' 只改本句。保留患者原文中明确的医学编号，去除无依据的数字或时长，金额、日期和时间以表格为准。'
              : ' Rewrite only this FAQ entry. Preserve clinical identifiers. Leave figures to the bill and itinerary.') :
              ' Rewrite only this timeline entry. No digits, dates, or durations. Give the stage and action distinct wording.'))
        }
        if (issues.some(issue => ids.some(id => issue.startsWith('ID ' + id + ' ')))) continue
      }
      issues.push(
        (ids.length === 1 ? 'ID ' + ids[0] + ' ' : '') +
          field +
          ' 未通过。' +
          (hints[field] || '检查长度、数字、语种、含义和重复，按原意简短重写。'),
      )
    }
    return issues
  }
  const initialIssues = problems(draftErrors)
  let errors = initialIssues
  // A narrow edit can otherwise oscillate between satisfying a safety rule
  // and restoring the correct amount/label. Retain applicable constraints for
  // these IDs only; the original text and numeric checks stay authoritative.
  const priorIssues = new Set<string>()
  let focus: Set<number> | undefined
  const staged = new Map<number, string>()
  let previous: [number, string][] = []
  const captionFacts =
    facts && typeof facts === 'object'
      ? Object.fromEntries(
          Object.entries(facts).filter(([k]) =>
            [
              'locale',
              'complaint',
              'caseFacts',
              'uploadStatus',
              'urgent',
              'mismatch',
              'standard',
              'largestEstimate',
              'unpriced',
              'coreScope',
              'schedule',
              'intervalQuotes',
              'cadence',
              'courseTitle',
              'travelRule',
            ].includes(k),
          ),
        )
      : facts
  // A past verdict belongs to these exact lines, positions and clinical
  // facts. A changed scope, date, currency, price or clinic needs a new
  // verdict. Even an unchanged verdict goes through all validators.
  const zh = locale === 'zh'
  function reviewPrompt(kind: 'full' | 'title' | 'captions' | 'correction', task:ReviewTask='review') {
    const rules = zh
      ? {
          full:'逐行核对题文是否相符、前后是否一致、答复能否帮助患者做决定。首段直接回答主诉，priority说明原因，uncertainty说哪种条件会影响费用或行程。选院说明要有该院科室或服务依据。保留有意义的差异，不根据价格推断疗效。只改有错的行，不批量改写。',
          correction:'只改列出的行。previous是上次改稿，保留其中必要的事实修正，已正确的原文可保留。',
          title:'只改周期标题，含周期共四至十字。用intervalQuotes中有时长的治疗或评估名称，若有timeEndpoints则写明两端。',
          captions:'仅改有问题的短注。每句十七字内，写一个重点。费用可用已确认的项目简称。研究仅作参考，频率须有资料支持。初诊短注回答谁能确认日期。',
        }
      : {
          full:'Review each line for accuracy, consistency and relevance. Make sure the opening answers the concern, each answer matches its question and each hospital recommendation is grounded in its services. Preserve genuine differences without ranking outcomes by price. Edit only real errors.',
          correction:'Edit only the indicated lines. Preserve factual corrections from previous. Leave an accurate original unchanged.',
          title:'Name the specific care or assessment period in at most 40 characters. Use both timeEndpoints if supplied.',
          captions:'Correct the indicated captions only, each under 48 characters. Keep the service, decision or supported frequency specific.',
        }
    const full = kind === 'full' || kind === 'correction'
    return [
      briefVoice(locale), briefSafety(locale, urgent), outputLanguage(locale),
      full && (zh
        ? '当前可能只是报告的一组内容。同一编号组的标题与正文、问题与回答一起看。标题和项目名可以是短语，不能因其他章节未展示就补写或改判。'
        : 'You may see just part of the report. Read each heading with its description and each question with its answer. Labels may be phrases. Do not infer an omission from sections outside this batch.'),
      task==='replace' ? (zh
        ? '上次审查提出疑问。对照本次患者资料逐条复核，仅对确实有误的行给出完整更正。逐条明确答复。'
        : 'Reassess each disputed line using the supplied facts. Correct any actual errors. Give an explicit decision on every supplied ID.') : rules[kind],
      zh ? '对照facts检查reviewLines里的编号、位置和原文，解决errors并遵守keep。保留原有适用条件和风险提示，不增加金额、日期、百分比或时长。仅在给定largestEstimate时可指明最大开支。'
        : 'Check reviewLines [id, position, text] against facts. Apply errors and retain keep. Preserve safety and uncertainty. Do not introduce amounts, dates, percentages or durations. Rank costs only if largestEstimate is supplied.',
      full && (zh
        ? '正文不写分数。可用现有资料咨询，如有病历可补充，咨询前没有检查或材料要求。按清单说明已有估算和已含项目，套餐范围不明要点明哪个服务会影响预算。区分初诊、治疗、阶段间隔和在华停留，保留时间依据的起止点。不给出行许可。家属末条提醒轮换休息。'
        : 'Omit scores from the narrative. No tests or complete set of records required for the initial enquiry. Explain what the estimate covers and which service could change it. Distinguish appointments, active care, intervals and stay in China. Preserve timing endpoints. Never give travel clearance. The last family tip addresses rest.'),
      full && faqReview,
      full && !fixedNext.success && 'next ' + nextTask,
      full && fixedNext.success && (zh
        ? 'fixedNext是本次已核定的付费服务说明，无需改写。不要把转诊、付费或准备材料写成开始咨询的条件。'
        : 'fixedNext describes an optional paid service. Do not rewrite it or make payment, tests or records a condition for an enquiry.'),
      zh ? '保留本来正确的说法。疾病史以患者陈述为准，不推断事件先后，不引入试验、出行次数或另一方案。只处理本组的原始编号。'
        : 'Keep accurate wording. Do not add inferred history, trial enrolment, trip counts or another option. Use only original IDs present in this batch.',
      (zh
        ? '账单和行程表负责金额和时长。不要把表中数值写入其他段落。各条答复、图注和步骤各有用途，不要用同一句替换多项。'
        : 'Keep amounts and durations in the bill and itinerary. Do not copy figures into prose or reuse one sentence for different answers, captions or steps.'),
      task==='retry' ? (zh
        ? '只定位错误，不改写。逐行核对后只返回 {"flagged":[需要更正的原始整数编号]}。每个问题编号只列一次。全部正确时返回 {"flagged":[]}。不得返回说明、正文或其他键。'
        : 'Identify errors only. Do not rewrite. After checking every line return a single JSON object with only the key "flagged". Its value must be an array of original integer IDs that need correction. If every line is correct return {"flagged":[]}. No prose, reasons or extra keys.') :
      task==='screen' ? (zh
        ? '逐行明确表决。仅返回 {"confirmed":[准确的原始整数编号],"flagged":[需更正的原始整数编号]}。每个原始编号必须出现且只能出现一次。不改写，不输出原因。'
        : 'Check each ID explicitly. Return only {"confirmed":[IDs accurate as written],"flagged":[IDs requiring changes]}. Include every original integer ID exactly once across the two arrays. No prose or edits.') :
      task==='replace' ? (zh
          ? '只返回 {"edits":[{"id":整数,"text":"更正后正文"}],"confirmed":[复查后确认原文准确的整数编号]}。每个待复核编号必须且只能出现在一个数组中一次。不得省略，不写原因，不抄原句。'
          : 'Return only {"edits":[{"id":integer,"text":"corrected sentence"}],"confirmed":[integer IDs verified accurate as written]}. Include every required ID exactly once, in one array only. No missing IDs, echoes, explanations or prefixes.')
        : zh ? '只返回JSON对象{"edits":[]}。有错时数组中每项为{"id":整数,"text":"替换后该行全文"}，每个编号一次，限1至450字符，text只写患者看到的这句话，不抄位置或编号。省略原因和未改动行。'
        : 'Return only JSON {"edits":[]}. For errors use one {"id":integer,"text":"full replacement"} per corrected line, 1 to 450 characters. Use patient text only, without position or ID prefixes. Omit reasons and unchanged lines.',
    ].filter(Boolean).join('\n')
  }
  const policy = reviewPrompt('full')
  const reviewUnit=await knowledgeUnit('review',{policy,locale,sections,facts,draftErrors})
  const priorReview=reviewUnit?.prior ? verdict.safeParse(reviewUnit.prior) : undefined
  const splitReview = reviewLines.length > 96 && JSON.stringify(reviewLines).length > 12500
  let work:ReviewPass|undefined
  let failure: string|undefined
  let finalRepair = false
  const reviewStarted = Date.now()
  for (let turn = 0; turn < (finalRepair ? 5 : 4); turn++) {
    if(turn>0)recordRepair('review')
    let accepted = false
    try {
      const keep = Array.from(priorIssues).filter((issue) => {
        const id = issue.match(/^ID (\d+) /)?.[1]
        return id !== undefined && (!focus || focus.has(Number(id))) && !errors.includes(issue)
      })
      for (const issue of errors) if (/^ID \d+ /.test(issue)) priorIssues.add(issue)
      const lines = focus ? reviewLines.filter(([id]) => focus!.has(id)) : reviewLines
      const captionsOnly =
        focus && lines.every(([id]) => slots[id].label.startsWith('report.draft.captions.'))
      const titleOnly =
        focus && lines.every(([id]) => slots[id].label === 'report.draft.courseTitle')
      const kind=!focus?'full':titleOnly?'title':captionsOnly?'captions':'correction'
      async function review(batch:typeof lines,task:ReviewTask) {
        const system=kind==='full'&&task==='review'?policy:reviewPrompt(kind,task)
        const relevant=(issue:string)=>{
          const id=/^ID (\d+) /.exec(issue)?.[1]
          return id===undefined||batch.some(([key])=>key===Number(id))
        }
        const answer = await chat({
          expertKnowledgeModules: [],
          stream: false,
          temperature: task!=='review'?0:turn ? 0.2 : 0,
          maxTokens: 5000,
          timeoutMs: 55000,
          requireComplete: true,
          disableFallbackVariants: true,
          maxAttempts: 2,
          responseFormat: 'json_object',
          messages: [
            { role: 'system', content: system },
            {
              role: 'user',
              content: JSON.stringify({
                // No patient history or prices are needed to shorten a label.
                facts:
                  titleOnly && facts && typeof facts === 'object'
                    ? Object.fromEntries(
                        Object.entries(facts).filter(
                          ([key]) =>
                            ['locale', 'intervalQuotes', 'timeEndpoints'].includes(key) ||
                            (key === 'standard' && !hasPeriod),
                        ),
                      )
                      : captionsOnly
                        ? {
                            ...(captionFacts as object),
                            ...(series &&
                            z.object({ cadence: z.array(z.string()).min(1) }).safeParse(facts).success
                              ? { intervalQuotes: undefined, schedule: undefined }
                              : {}),
                            chartLabel: largest?.chartLabel,
                          }
                        : facts,
                reviewLines: batch,
                requiredDecisionIds:task==='replace'||task==='screen'?batch.map(([id])=>id):undefined,
                previous: previous.length ? previous.filter(([i])=>batch.some(([id])=>id===i)) : undefined,
                keep: keep.length ? keep.filter(relevant) : undefined,
                errors:errors.filter(relevant),
              }),
            },
          ],
        })
        return answer
      }
      let edits: z.infer<typeof verdict>['edits']
      if(turn===0&&priorReview?.success)edits=priorReview.data.edits
      else {
        work??=new ReviewPass(lines,splitReview&&!focus)
        edits=await work.collect(review)
        work=undefined
      }
      const seen = new Set<number>()
      const proposed = new Map(staged)
      // A prohibited change never reaches the report. Re-review that original
      // line, retaining the other edits pending whole-report validation.
      const blocked = new Map<number, string>()
      for (const { id, text: raw } of edits) {
        if (!slots[id] || seen.has(id) || (focus && !focus.has(id)))
          throw Error('invalid edit ' + id + ' 编号无效或重复')
        seen.add(id)
        const text = replacement(id, raw)
        if (!text) {
          blocked.set(id, 'ID ' + id + (zh ? ' 仅写这一行的正文，不附字段名。' : ' Provide only the text of this line without field names.'))
          continue
        }
        if (text === original[id]) continue
        // The reviewer may rephrase a percentage already in the patient's
        // history or insert a study duration into the visit overview. Keep
        // the checked original instead of asking for the same edit again.
        // A flagged original still needs repair, and the final copy is
        // always checked with the other accepted changes below.
        const label = slots[id].label
        const unflagged = !initialIssues.some(issue => issue.startsWith('ID '+id+' '))
        if (unflagged && label==='report.teamCopy.background' && /[%％]/.test(text) &&
            /[%％]/.test(original[id])) continue
        const schedule = label==='report.draft.duration' ? 'duration'
          : label.startsWith('report.draft.timeline.') ? 'timeline' : undefined
        if (unflagged && schedule && !draftErrors.includes(schedule) &&
            !/\d/.test(original[id]) && (/\d/.test(text) || durationPhrase(text))) continue
        // The reviewer may introduce a mailing or upload instruction that
        // neither the intake nor the original contact step called for. Drop
        // that edit, then validate the unchanged step with the rest of the
        // proposed report. A defective original still needs a correction.
        if (slots[id].label.startsWith('report.draft.timeline.0.') &&
            directsRecordTransfer(text) && !directsRecordTransfer(original[id]) &&
            !initialIssues.some(issue=>issue.startsWith('ID '+id+' ')) &&
            !draftErrors.includes('timeline')) continue
        if (
          /^report\.draft\.(?:faq|timeline|duration|captions)(?:\.|$)/.test(slots[id].label) &&
          /[一二三四五六七八九十百两]+个?(天|日|周|月|年|星期)/.test(text)
        ) {
          blocked.set(
            id,
            'ID ' +
              id +
              ' invalid edit ' +
              id +
              ' 禁止新增中文时长。重新核对原文，若原文正确请省略该项。',
          )
          continue
        }
        const numbers = new Set(original[id].match(/\d+(?:[.,]\d+)*/g) ?? [])
        if (
          /https?:|[%％]|保证治愈|guaranteed cure/i.test(text) ||
          (locale !== 'zh' && /\p{Script=Han}/u.test(text)) ||
          (text.match(/\d+(?:[.,]\d+)*/g) ?? []).some((n) => !numbers.has(n))
        ) {
          const alias = shortLabel && /costAdvice|captions\.0$/.test(slots[id].label)
          blocked.set(
            id,
            'ID ' +
              id +
              ' 重新写简短说明，严禁增加数字、比例或链接。' +
              (alias ? '使用简称“' + shortLabel + '”，不要写数量。' : ''),
          )
          continue
        }
        proposed.set(id, recordInvitation(text, locale))
      }
      for (const [id, text] of proposed) slots[id].parent[slots[id].key] = text
      let invalid = validate()
      let issues = [...blocked.values(), ...problems(invalid)]
      // Only after a complete independent verdict. Recover the affected
      // sentences from this same plan. Other edits and their constraints
      // stay staged. Recheck every line, including the replacements.
      if(recover && issues.length){
        const affected=new Set(issues.flatMap(s=>{
          const match=/^ID (\d+) /.exec(s)
          return match?[Number(match[1])]:[]
        }))
        const questions=new Set<number>()
        let changed=false
        const replace=(id:number,text:string)=>{
          const {parent,key}=slots[id]
          parent[key]=text
          proposed.set(id,text)
          blocked.delete(id)
          changed=true
        }
        for(const id of affected){
          const label=slots[id]?.label
          if(!label)continue
          // Recompute only this display value from the existing plan, not a
          // different case or an uncontrolled draft. A prohibited edit must
          // never replace facts, and all checks run again after recovery.
          if(pinpointed.has(id)&&label.startsWith('report.draft.')){
            const planned=recover.fromPlan?.(label.slice('report.draft.'.length))
            if(planned && planned!==slots[id].parent[slots[id].key]&&
              editText.safeParse(planned).success){
              replace(id,planned)
              continue
            }
          }
          const faq=/^report\.draft\.faq\.(\d+)\.[01]$/.exec(label)
          if(faq)questions.add(Number(faq[1]))
          if(label==='report.draft.opening' && recover.opening){
            const lead=recover.opening()
            if(lead && editText.safeParse(lead).success)replace(id,lead)
          }
        }
        for(const index of questions){
          const ids=[0,1].map(i=>slots.findIndex(s=>s.label==='report.draft.faq.'+index+'.'+i))
          const pair=recover.question(index)
          if(pair && ids.every(id=>id>=0) && pair.every(s=>editText.safeParse(s).success))
            ids.forEach((id,i)=>replace(id,pair[i]))
        }
        if(changed){
          invalid=validate()
          issues=[...blocked.values(),...problems(invalid)]
        }
      }
      errors = issues
      if (!errors.length) {
        accepted = true
        const changes=slots.flatMap(({label,parent,key},i)=>received[i]===parent[key] ? [] :
          [{label,from:received[i],to:String(parent[key])}])
        if(changes.length)learnReviewedCopy(changes,{policy,locale,sections,facts,draftErrors:invalid})
        else reviewUnit?.accept({edits:[]})
        if (process.env.ANING_QA === '1')
          console.log(
            'reviewed',
            slots.length,
            'edits',
            [...proposed.keys()].map((i) => slots[i].label),
          )
        return
      }
      const ids = new Set<number>()
      let known = true
      for (const issue of issues) {
        const match = issue.match(/^ID (\d+) /)
        if (match) ids.add(Number(match[1]))
        else if (!invalid.some((field) => issue.startsWith(field + ' '))) known = false
      }
      for (const field of invalid) {
        const path = 'report.draft.' + field
        if ([...ids].some((id) => slots[id].label.startsWith(path + '.'))) continue
        const matches = slots.flatMap(({ label }, i) =>
          label === path || label.startsWith(path + '.') ? [i] : [],
        )
        if (!matches.length) known = false
        for (const id of matches) ids.add(id)
      }
      // Repeating a rejected patch with the exact same request cannot add evidence.
      const prior = previous
      const focused = focus
      focus = known && ids.size > 0 && ids.size < slots.length / 2 ? ids : undefined
      staged.clear()
      previous = []
      if (focus)
        for (const [id, text] of proposed) {
          if (focus.has(id)) previous.push([id, text])
          else staged.set(id, text)
        }
      if (
        focused &&
        focus &&
        focused.size === focus.size &&
        [...focused].every((id) => focus!.has(id)) &&
        JSON.stringify(prior) === JSON.stringify(previous)
      )
        break
      // One final small correction is allowed only after a complete verdict
      // narrowed to known lines. No extra calls for broken JSON or repeated
      // refusals. All edits still go through the same full validation.
      if (turn === 3 && focus && focus.size <= 6 && Date.now() - reviewStarted < 45000)
        finalRepair = true
    } catch (error) {
      if (isPermanentMedicalLlmError(error)) throw error
      if(error instanceof ReviewRetry){
        // Continue the unfinished subset. No partially read approval or
        // unchecked replacement enters the report, even on the final turn.
        failure=error.reason
        recordReviewRecovery(error.reason,error.lines,error.groupsDone)
        if(turn===3 && (error.reason==='identified'||error.resolved>0) &&
           error.lines<=6 && Date.now()-reviewStarted<45000)
          finalRepair=true
        continue
      }
      work=undefined
      failure=error instanceof Error && error.message.startsWith('invalid edit')?'invalid-id':'provider'
      recordReviewRecovery(failure==='invalid-id'?'invalid-id':'provider',focus?.size??reviewLines.length,0)
      // Invalid envelopes, unknown IDs or unsafe patches need a fresh review.
      focus = undefined
      previous = []
      staged.clear()
      errors = [
        error instanceof Error && error.message.startsWith('invalid edit')
          ? error.message
          : 'Return complete valid JSON edits only',
        ...initialIssues,
      ]
    } finally {
      if (!accepted)
        slots.forEach(({ parent, key }, id) => {
          parent[key] = original[id]
        })
    }
    if (process.env.ANING_QA === '1') console.log('review retry', errors)
  }
  // Log only structural field positions, never a patient's free text or
  // rejected edits. Keep the public failure code independent of diagnostics.
  const rejected = new Set(errors.flatMap(issue => {
    const id = issue.match(/^ID (\d+) /)?.[1]
    const label = id === undefined ? undefined : slots[Number(id)]?.label
    return label && /^report(?:\.[A-Za-z0-9_]+){1,9}$/.test(label) ? [label] : []
  }))
  // Group diagnostics contain schema keys only. No intake, returned
  // sentences, recommendations or identifiers go to application logs.
  for(const issue of errors){
    const field=/^([A-Za-z]+) 未通过/u.exec(issue)?.[1]
    if(field&&slots.some(s=>s.label.startsWith('report.draft.'+field+'.')))rejected.add('report.draft.'+field)
  }
  console.warn('Report review failed', { locale, fields: [...rejected].slice(0, 20), splitReview, failure:failure??'validation' })
  throw Error('REPORT_SEMANTIC_REVIEW_FAILED')
}

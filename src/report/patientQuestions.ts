import { withoutReportedPairs, withoutReportedTNM, withoutStatedResult } from './caseFacts.js'

// The cost question and the clinical intake should recognise the same
// self-pay wording even when "price" or "cost" is absent.
export const selfPayQuestion=/\bwhat (?:would|will|might|should|do|does|could|can) (?:i|we|he|she|they|my family) (?:(?:expect|need|have) to |typically |roughly )?(?:pay|be charged)\b|(?:多少|大概|准备|一共)(?:钱|治疗费|手术费|医药费|住院费)/i

// The brief and the charge scope must agree on whether money was asked
// about, regardless of which of the two free-text controls contains it.
export const priceTerms = /费用|预算|成本|开销|自费多少|大约要花|大概要花|得准备多少钱|花销|价[钱格]|报价|多少钱|花费|费钱|收费|(?:花|付|准备)多少(?:钱)?|(?:手术|治疗|住院|放疗|化疗|药|咨询|评估|门诊|会诊|初诊)费|how much|\b(?:cost|price|quote|budget|estimate|fee|charge)s?\b|custa|custo|orçamento|estimativa|preço|biaya|kos|anggaran|harga/i

// Availability of a pre-travel review belongs to the receiving clinic.
// An existing scan, a request for a second opinion or a price question
// alone does not imply that a remote visit is available or desired.
export function asksForRemoteReview(request:string){
  return request.split(/[。！？!?;\n；.]|[,，]\s*(?:但(?:是)?|不过|but\b|instead\b)/iu).some(part=>{
    const remote=/远程|视频|线上|网上|在线|telemedicine|telehealth|remotely|\b(?:remote|online|virtual|video) (?:visit|opinion|review|consult)/i
    const before=/行前|出(?:国|发)前|(?:来华|去中国|赴华|过去|订票|动身|飞过去)(?:之)?前|before (?:i |we |my |our )?(?:travel|fly|book|the trip|coming|arriv)|in advance/i
    const review=/看.{0,6}(?:片|影像|资料|报告|病历|检查结果)|读片|阅片|复核|预审|会诊|评估|review|opinion|assess|consult/i
    const record=/片子|影像|核磁|资料|病历|报告|检查结果|切片|化验单|[a-z]片|\b(?:CT|MRI|DICOM|scans?|imaging|images?|records?|reports?|slides?|files?|test results?)\b/i
    const seek=/能否|可否|可以|能不能|能先|能.{0,28}吗|有没有|希望|想|先看|帮忙|是否|怎么|如何|行不行|方便吗|\b(?:can|could|would|possible|able to|available|offer|want|like|may i|how do i)\b/i
    const transmit=/发(?:给|送|去|过|到|来|一下|片子|影像|资料|病历|报告|照片|核磁|扫描|[a-z]片|MRI|CT)|上传|寄给|寄到|传给|传过|转交|\b(?:e[- ]?mail|send|forward|upload|share)\b/i
    const feedback=/意见|判断|先看|看看|解读|看一下|帮.{0,4}看|feedback|advise|advice|take a look|look at/i
    const decline=/(?:不想|不需要|不考虑|不打算|不接受|无需|不用|不必|别|不)(?:再|先|把.{1,12})?(?:发|传|寄|请|交|远程|线上|网上|视频|在线)|\b(?:no need (?:for|to)|(?:do not|don['’]t) (?:want|need|wish|plan|send|share|upload)|not interested in|rather not)\b/i
    if(!seek.test(part)||decline.test(part))return false
    if(remote.test(part)&&(review.test(part)||record.test(part)))return true
    if(before.test(part)&&review.test(part))return true
    // Patients also describe the exchange instead of naming the service.
    // Upload logistics alone do not imply a request for a medical opinion.
    return record.test(part)&&transmit.test(part)&&(review.test(part)||feedback.test(part))&&
      !/到院后|面诊时|当面|见面时|到门诊|(?:after|when) (?:i |we )?(?:arrive|land)|in person|during (?:the |my )?visit/i.test(part)
  })
}

export function reviewBeforeTravel(lang:'zh'|'en'){
  return lang==='zh'
    ? '出发前可以先联系我们。我们会向目标科室询问能否先看已有资料、是否收费，以及哪些判断需要面诊。'
    : 'Contact us before you travel. We can ask the clinic whether it can review your records in advance, what that costs and which decisions need an in-person visit.'
}

// These cues stay on the server. They describe what a paragraph must explain,
// not a diagnosis, suggested intervention, admission decision or ready-made copy.
const topics = [
  [
    'recheck',
    /重做|重新检查|重复检查|复查一遍|repeat (?:the |my )?(?:scans|tests)/i,
    '原来的检查能否沿用，谁来判断要不要重做',
  ],
  [
    'records',
    /准备什么|需要带|带哪些|带什么|该带|哪些资料|what (?:do I need to |should I )?bring/i,
    '手上有资料时带什么能帮医生，没做过检查也可以先咨询',
  ],
  [
    'visits',
    /几次来|来[华中](?:国)?几次|分次|往返|跑几趟|去几趟|再来一趟|一次.{0,7}(?:做完|完成|解决)|how many (?:trips|visits)|separate trips|multiple visits|(?:fly|come|travel|go) back (?:to china|again|to finish|a second time)|(?:a )?second trip|another trip|quantas viagens|berapa kali/i,
    '是否还要再来，由谁根据什么决定',
  ],
  [
    'stay',
    /停留|待多久|住多久|留几天|请假|[天周]假|假期|只能待|一直等|在(?:华|中国).{0,6}(?:多久|多长|几天)|多长时间|how long|length of stay|\boff work\b|\b(?:days?|weeks?) off\b|only stay|berapa lama|quanto tempo/i,
    '在华停留要预留哪些环节，哪一步后才能确定返程日期',
  ],
  [
    'cost',
    priceTerms,
    '说明本次预算包含的服务和影响花费的条件',
  ],
  [
    'access',
    /初诊|没.{0,6}检查|没有.{0,4}资料|没做过|未检查|直接来|先来|first (?:visit|consultation)|no (?:tests|records)|sem exames|belum diperiksa/i,
    '没做检查也能先来咨询吗，在初诊可以弄清什么',
  ],
  [
    'choice',
    /选择|哪种|对比|区别|哪家|哪个|怎么选|还是(?!没|不|很|挺|比较|疼|痛|觉得|无法|不能|有点|经常)|是否适合|compare|which|versus|choice|qual opção|pilih/i,
    '两种选择的关键区别靠什么判断',
  ],
  [
    'appointment',
    /排期|排队|预约|见到医生|多久能看|等多久|appointment|waiting time|temu janji|agendamento/i,
    '预约时要确认什么，何时才能安排出发',
  ],
] as const

export function patientQuestions(complaint: string, need = '') {
  const text = [complaint, need].join(' ')
  return topics.filter(([name, test]) => test.test(text) || (name==='cost' && selfPayQuestion.test(text)))
    .map(([name, , asks]) => ({ name, asks }))
}

const answers = {
  recheck: /重做|重新|原片|重复|沿用|能否用|原[有来]|原始|补[做查充]|既往资料|已有(?:的)?检查/,
  records: /带|准备|记下|整理|描述|记录|携|说清|告诉|回忆|列出|症状变化/,
  visits:
    /(?:分[次段期]|来几次|再来|再赴|再跑|往返|复诊|再次来|来(?:华|中国)?(?:几次|次数)|一趟|第二趟|两趟|同次|回国|几趟|分开来|多次来|再回|后续到院|再次到院|再次入境|就诊次数|分两步|回当地)/,
  stay: /本人到场|在场|留在中国|住在中国|本人到院|本人来|在国内|停留|在华|留[在多久]|住多久|在中国|留出|预留|行程|在院|返程|回国|逗留|待多久|留华/,
  cost: /费用|价[格钱]|预算|花费|另计|开支|报价|花钱|收费|开销|付费项目|花多少|自费|总价|估价/,
  access: /初诊|咨询|面诊|门诊|到院|来华|来中国|先约|就诊/,
  choice: /选择|决定|方案|判断|比较|评估|选择|确定|取决|适合|医院|科室/,
  appointment: /预约|排期|等候|号源|医院确认|院方确认|门诊/,
} as const

type Context = { complaint?: string; desiredCare?: string; urgent?: boolean; mismatch?: boolean }
export function answerIssue(opening: string, priority: string, data: Context) {
  if ((!data.complaint && !data.desiredCare) || data.mismatch) return
  const questions = patientQuestions(data.complaint || '', data.desiredCare)
  // An echo of the question cannot count as its answer.
  const content = (opening + '。' + priority)
    .split(/[。！？!?\n]/)
    .filter((s) => !/^(?:你|您)(?:最)?(?:关心|想知道|想了解|问的是|想问)/.test(s.trim()))
    .join(' ')
  const missing = questions.slice(0, 2).filter((q) => {
    if (!answers[q.name].test(content) && !(q.name==='cost' && mentionsCharge(content))) return true
    if (
      q.name === 'cost' &&
      /预算要算|主要花在|费用包括|费用包含|花在哪/.test(data.complaint || '')
    )
      return !/费项|项目|手术费|耗材|麻醉|药费|检查费|材料|住院费|假体|治疗费|化验费|设备|单价|床位|另计|另算|收费清单|(?:问诊|诊查|会诊|病理|复核|挂号|面诊|门诊|影像|翻译|护理|加收)费/.test(
        content,
      )
    return false
  })
  if (missing.length)
    return (
      '用简短条件句直接回答' +
      missing
        .map((q) => q.asks)
        .join('、') +
      '。结合主诉说明下一步，未知时说由谁在什么环节确认。'
    )
}

// Only reject a definite mismatch, not paraphrases or a legitimate unknown.
// A numbered or ungrounded quote must never be introduced to answer a question.
const topicsForFaq = [
  /沟通|语言|翻译|陪[诊同]|口译|译员|中[英文]|英文|外语|听不懂|说不清/,
  /费|价|钱|预算|开支|花多少|估算|清单|开销|账单/,
  /费|价|钱|加收|另[算付计]|额外|增加|改变|变化|追加|单列|预算|另行|另需|自付|多做|补做|加做/,
  /医院|机构|合作|专[科家]|匹配|医生|转诊|接诊|科室|院方/,
  /方案|技术|治疗|检查|选择|适合|评估|手术|判断|适用|诊疗|方法|医生|用药|方式|取舍/,
  /回国|复[诊查]|随访|返[程回]|当地|居住地|后续|回家|远程|复评|出院|复看/,
  /来华|行程|停留|安排|往返|预约|到院|回国|出发|机票|签证|离院|来中国|返程|留华|就诊|跨境|赴华|在华|分次|预留/,
]
const subjects = [
  '语言协助',
  '自费预算和包含项',
  '哪些情况另收费',
  '如何匹配医院',
  '如何选择方案',
  '回国后复查',
  '出发行程',
]
// A title can name the right topic while its answer addresses a different
// task. Judge the reply on its own. Accept concrete actions and the
// clinical terms of the current case, not just a literal topic label.
const answerActions=[
  /口译|传译|译文|双语|陪诊|translator|interpreter|bilingual|linguistic|preferred language/i,
  /含|包括|涵盖|计入|另计|核价|self[- ]pay|out of pocket|per (?:visit|session)|itemi[sz]|payment/i,
  /不含|未含|不包括|不在|变化|变更|按需|延长|超出|补查|新开|增做|可能需要|repeat|further|longer|needed|depend|vary|upgrade|new (?:imaging|tests?)/i,
  /擅长|经验|病例|专长|资质|院区|方向|病种|技术|团队|接收|experience|expertise|credentials|team|treats?|department|specialt|surgeon|services offered|how often/i,
  /疗效|适应|预期|症状|结合|权衡|病情|影像|骨量|评判|恢复|风险|benefit|risk|weigh|extent|findings|symptoms|exam|image|imaging|assess|recommend|response/i,
  /离院|离开前|下一次|追踪|联系谁|联系方|结果.{0,10}(?:给谁|谁来|发给|告知)|(?:带回|拿好|留好).{0,15}(?:小结|医嘱|结果|病历)|before (?:you )?leav|next (?:visit|review|appointment|check)|care plan|written (?:instructions|plan)|wh(?:o|om) to (?:contact|call)|contact details|warning signs|when to (?:call|seek|repeat)|results?.{0,24}(?:send|available|ready)|send.{0,22}results?/i,
  /检查结果|取结果|复诊|复查|愈合|医生确认|出院|results?|healing|clearance|when to (?:leave|fly)|review date/i,
]
export function replyMatchesTopic(index:number,answer:string,lang:'zh'|'en',scope='',question=''){
  if(!answer.trim())return false
  const topics=lang==='zh'?topicsForFaq:englishTopics
  const addresses=(i:number)=>topics[i]?.test(answer)||answerActions[i]?.test(answer)||
    i===4 && refersToService(answer,scope)
  if(addresses(index))return true
  // Older guides may put a question from the patient in a different
  // position. An answer to that actual question takes precedence.
  if(question && !topics[index]?.test(question) &&
    topics.some((pattern,i)=>i!==4 && pattern.test(question) && addresses(i)))return true
  if(index===3 && /国家|地区|海外|各地|境外|countr(?:y|ies)|regions?|international|abroad/i.test(question) &&
      (/比较|对比|差异|不同|compar|differ|options|available/i.test(answer)||refersToService(answer,scope)))return true
  if(index===5)return /交给|衔接|定期|康复|换药|伤口|主管医生|复核时间|转交|periodic reviews?|ongoing care|wound (?:care|checks?)|physiotherapy|rehabilitation|hand(?:over|off)|results? sent/i.test(answer)
  // A list of included services, reasons for a price change, or a direct
  // clinical explanation need not repeat a keyword from its title. Only
  // displace those replies when the answer actually addresses another task.
  if(index===1 && /总额|取决|差别|影响|变化|未定|按次|缺|包括|与|、|\b(?:one|routine|inpatient|outpatient|admission|includes?|plus|excludes?)\b/i.test(answer))return true
  if(index===2 && /可能|影响|调整|改用|变动|升级|分次|会因|if |additional|may require/i.test(answer))return true
  if(index===4 && /合适|取决|选择|风险|复核|身体|适用|效果|条件|比较|疗效|恢复|创伤|稳定性|证据|tolerance|symptom|trade.off|depends on/i.test(answer))return true
  return !topics.some((pattern,i)=>i!==index && i!==4 && pattern.test(answer))
}
// Shared by the writer, retries and the final review. The patient-facing
// figures come from the reconciled bill and itinerary, after editorial review.
export function faqTask(locale:string, itineraryProvided=false) {
  const last=itineraryProvided?'':'、哪些环节影响返程'
  return locale==='zh'
    ? 'faq 只返回 requiredJSON.faq 中列出的主题键，每个键仅含 question 和 answer 两个非空字符串。用患者口吻提问，每个问题只问一件事，直接回答，不向患者反问偏好。依次说明外文资料是否需要翻译、预算包括的具体服务、哪些变化可能另收费、如何按病情选院、方案的适用条件、回国复查'+last+'。technology只谈医生判断这项方案是否适合所依据的事实，不重复价格、假期或返程问题。覆盖范围和额外费用分开写，已含服务不能再列为加项。不预设合作、行程或接诊。保留有依据的医学名称和编号。金额、日期和时长由费用明细和行程提供。'
    : 'Use only the topic keys listed in requiredJSON.faq. Give each exactly two nonempty strings, question and answer. Use the patient’s voice and answer directly. Do not ask the reader to choose a topic. Cover language support, specific services in the estimate, potential extra charges, choosing a centre, suitability and follow-up back home'+(itineraryProvided?'':' and what affects the return date')+'. For technology, ask which clinical findings affect suitability and explain how. Leave the time off work and travel question to the itinerary. Do not count covered care as extra or assume a partnership, acceptance or travel plans. Keep supported clinical identifiers. Leave amounts, dates and durations to the bill and itinerary.'
}

export function asksForAmount(question:string) {
  return /多少(?:钱|费用|预算|元|人民币|医疗费|花费)|(?:钱|费[用]?|价格|预算|花费|开销|总价|花|准备).{0,10}多少(?!天|次|周|晚|项|家|人|种)|估个大概(?:费用|价格)|\bhow much\b|\bwhat (?:would|will|does|do|could|should)\b[^?]{0,90}(?<!-)\b(?:cost|pay|budget|spend)\b(?!\s+(?:include|cover|mean|represent|estimate|summary))|\bwhat(?: is| are|’s|'s) (?:the |my |an? )?(?:estimated |expected |total |medical |likely |approximate |self-pay )*(?:price|costs?|budget|fees?)\b(?! (?:of|for) (?:extras|additional))\b/i.test(question)
}

// A preference survey is not an answer. Questions about time belong with
// the actual itinerary. A clinical question such as "How long does this
// implant last?" is not about the length of a visit.
export function asksReader(question:string) {
  return /(?:您|你)(?:目前|现在)?(?:更|最)?(?:希望了解|想(?:了解|知道|确认|问)|关心|关注|在意|偏好|倾向于)|\b(?:(?:do|would|are) you (?:prefer|want|like|interested|more concerned)|which .{0,40} (?:would|do) you (?:choose|prefer))\b/i.test(question)
}
export function asksAboutStay(question:string) {
  return /(?:停留|逗留|在(?:华|国内|中国)(?:要|需要)?(?:待|住|留)?|住院|行程|预留).{0,7}(?:几天|多长|多久|多少天|几周)|how (?:many days|long).{0,30}(?:in china|stay|visit|hospital|travel)/i.test(question)
}
// A clinical choice can be expressed without saying "treatment" or
// "suitable". Match meaningful terms from the current service, never a
// currency, a bare number or a word such as "patient" or "China".
function refersToService(text:string,scope:string) {
  if(!scope)return false
  const words=(s:string)=>s.normalize('NFKC').toLowerCase().match(/\b[a-z]{5,}\b|[\p{Script=Han}]{2,}/gu)??[]
  const terms=new Set(words(scope).filter(t=>!/^(?:about|after|again|before|china|price|costs|including|without|please|would|could|should|patient|medical|international|hospital|first|visit|there|which|other|another|weeks|months|travel|single|total|stage|费用|价格|患者|中国|医院|病情|预算)$/.test(t)))
  return words(text).some(t=>terms.has(t))
}

export function faqIssue(index: number, question: string, answer: string,scope='') {
  if (!question || !answer || !topicsForFaq[index]) return
  const prompt =
    '问题与回答都围绕' +
    subjects[index] +
    '。先正面回答问题，再交代患者要确认的具体事项，不给未经确认的数值。'
  if (
    asksReader(question) || (index===4 && asksAboutStay(question)) ||
    (index===5 && !replyMatchesTopic(index,answer,'zh',scope,question)) ||
    (!topicsForFaq[index].test(question + answer) && !(index===4 && refersToService(question+' '+answer,scope))) ||
    /^[^。]{0,22}[?？]$/.test(answer) ||
    /^(?:待核实|待确认|视情况而定|请咨询医院|问医生|需进一步评估|需要确认)[。！]?$/.test(answer)
  )
    return prompt
  if (index === 1 && !topicsForFaq[1].test(answer) && !/含|包括|涵盖|计入|另计/.test(answer)) return prompt
  if (index === 0 && !topicsForFaq[0].test(answer)) return prompt
  if (index === 2 && !topicsForFaq[2].test(answer) && topicsForFaq[2].test(question)) return prompt
}

// Do not mistake the fee for the paid report for the cost being checked.
// A specific consultation or procedure fee need not also say “费用”.
function mentionsCharge(line: string) {
  return /费用|费项|预算|报价|总价|价格|开支|开销|花费|收费|花多少钱|价目|金额|[\p{Script=Han}A-Za-z]{2,}费/u.test(
    line.replace(/付费|收费(?:的)?(?:专业(?:版|报告|评估|意见)|专家(?:评估|咨询|会诊|复核))|自费|免费|缴费/g, ''),
  )
}
export const upgradeCoversCost=mentionsCharge

// The FAQ keys are stable across languages. Return the topic to the editor
// even if both lines of the pair have drifted to the same unrelated subject.
export const faqIntents = [
  'language support and interpreting during consultations',
  'what the cost estimate covers and its limits',
  'which changes could bring extra charges',
  'how to select a hospital for this patient’s needs',
  'how to judge suitability of a treatment or technology',
  'arranging follow-up once back home',
  'which appointments determine the time in China',
]
const englishTopics = [
  /language|translat|interpret|english|chinese|mandarin|communicat|speak/i,
  /cost|charg|estimat|includ|exclud|quot|fee|expens|price|budget|cover|bill|packag|pay/i,
  /chang|extra|cost|charg|includ|exclud|add|expens|price|pay|fee|budget|more|separat|bill/i,
  /hospital|clinic|partner|institution|centre|center|provider|facilit|referra|specialist|doctor|recommend/i,
  /treat|tech|procedur|surg|option|method|assess|decid|select|test|approach|choos|need|suit|eligib|candidat|qualif|appropriate|indicat|criteria|consider|care|evaluat|therapy|plan|right for|better|help/i,
  /follow[- ]?up|aftercare|home|local|discharg|return|remote|monitor|continu|check[- ]?up/i,
  /trip|stay|visit|travel|appoint|depart|itinerar|flight|abroad|china|return|journey|schedul/i,
]
// Some providers prepend a general enquiry already answered by the
// opening. Recognise it only if the other seven complete topics are present.
export function extraOverview(questions:string[]) {
  if (questions.length!==8) return -1
  const topics = /\p{Script=Han}/u.test(questions[0]) ? topicsForFaq : englishTopics
  const overview = /^(?:(?:这次|本次)?来华(?:就医)?(?:可以|能)(?:咨询|评估|了解)(?:和评估)?什么|what can (?:I|we) (?:ask about|discuss|assess) (?:on this visit|in China))[?？]$/iu
  return questions.findIndex((question,i)=>overview.test(question.trim()) &&
    topics.every((pattern,j)=>pattern.test(questions[j<i?j:j+1])))
}

// Accept an appended summary only when all seven original questions already
// cover their own topics. An eighth distinct concern must be re-authored.
export function repeatedEstimateQuestion(questions: string[]) {
  if (questions.length !== 8) return false
  const topics = /\p{Script=Han}/u.test(questions[0]) ? topicsForFaq : englishTopics
  if (!topics.every((pattern, i) => pattern.test(questions[i]))) return false
  const inclusions = /^(?:(?:本次|这次|我的|此次|医疗|就医|治疗|的|费用|估算|预估|预算|报价|总价|开销|价格|清单|具体|里|都){1,10}(?:包含|包括|涵盖)(?:什么|哪些)(?:具体)?(?:服务|项目|内容|费用)?|what (?:does (?:this |the |my )?(?:medical |cost )?(?:estimate|budget|price|quote) (?:include|cover)|(?:is |services are )?(?:included in|covered by) (?:this |the |my )?(?:medical |cost )?(?:estimate|budget|price|quote)))[?？]$/iu
  return [questions[1], questions[7]].every(q => q.length <= 80 && inclusions.test(q.trim()))
}

// All narrative fields share one check. A matching identifier such as a
// mutation name may accompany a question, family advice or comparison.
// A dose, price, length of stay or changed result still needs its own evidence.
export function unsupportedNarrativeNumber(text:string, scope:string, intake='') {
  const numeric=withoutReportedPairs(withoutReportedTNM(withoutStatedResult(text,intake),intake),intake||scope)
  // An exact clinical identifier is not a quantity. A bare number after
  // "cost" or a currency code cannot become an identifier through context.
  const identifier=/\b[a-z]{1,20}(?:-[a-z]{1,20})*[-]?\d{1,3}[a-z]?(?:-[a-z]?\d{1,3}[a-z]?)?\b/gi
  const names=new Set((scope.match(identifier)??[]).map(s=>s.toUpperCase()).filter(s=>
    !/^(?:CNY|USD|RMB|EUR|SGD|JPY|GBP|DAY|DAYS|COST|FEE|PRICE|WEEK|MONTH|YEAR|HOUR|DOSE|MG|ML)/.test(s)))
  return /\d/.test(numeric.replace(identifier, s=>names.has(s.toUpperCase()) ? '' : s))
}
export const unsupportedFaqNumber = unsupportedNarrativeNumber

// With no previous testing there is nothing to bring or re-read. Missing
// attachments alone do not establish this. A conditional invitation is fine.
export const noPriorTesting=(intake:string)=>/没(?:有)?做(?:过)?(?:任何)?检查|没有(?:做过)?检查|尚未检查|从未检查|未做过检查|\b(?:no (?:prior |previous |diagnostic )?tests?(?: yet)?|(?:haven't|have not|hasn't|has not|never) (?:yet )?(?:had|done|undergone) (?:any )?(?:tests|testing|scans))\b/i.test(intake)
export function assumesPriorTests(text:string,intake:string){
  if(!noPriorTesting(intake))return false
  return /带齐|备齐|检查资料|旧片|旧资料|既往(?:.{0,6})?(?:检查|报告|影像|资料)|病历|原片|已有影像|\b(?:your|existing|previous|prior) (?:test results?|tests|scans|imaging|images|reports|films)\b/i.test(text) &&
    !/不必|无需|如有|若有|不用|如果有|没有也|没有资料|没有检查资料|\b(?:if (?:you have|available)|without|any available|no need|not (?:required|necessary))\b/i.test(text)
}
export function englishFaqIssue(index: number, question: string, answer: string, scope = '', intake = '') {
  const subject = faqIntents[index]
  if (!subject || !question || !answer) return
  if (
    asksReader(question) || (index===4 && asksAboutStay(question)) ||
    (!englishTopics[index].test(question + ' ' + answer) && !(index===4 && refersToService(question+' '+answer,scope))) ||
    (index===5 && !replyMatchesTopic(index,answer,'en',scope,question)) ||
    (index === 0 && !englishTopics[index].test(answer)) ||
    unsupportedFaqNumber(answer,scope,intake) || /[?]$/.test(answer) || unsupportedFaqNumber(question,scope,intake)
  )
    return (
      'Rewrite the question and its answer about ' +
      subject +
      '. Use the patient’s perspective and give a short direct answer. Keep supported clinical identifiers. Leave amounts, dates and durations to the bill and itinerary. Do not assume services are included.'
    )
}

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
    /几次来|来[华中](?:国)?几次|分次|往返|跑几趟|去几趟|一次.{0,7}(?:做完|完成|解决)|how many (?:trips|visits)|separate trips|multiple visits|quantas viagens|berapa kali/i,
    '是否还要再来，由谁根据什么决定',
  ],
  [
    'stay',
    /停留|待多久|住多久|一直等|在(?:华|中国).{0,6}(?:多久|多长|几天)|多长时间|how long|length of stay|berapa lama|quanto tempo/i,
    '在华停留要预留哪些环节，哪一步后才能确定返程日期',
  ],
  [
    'cost',
    /费[用钱]|预算|报价|花费|价[钱格]|多少钱|费用|cost|price|budget|biaya|harga|quanto custa|orçamento/i,
    '点出一笔主要花费或可能的加项及原因，不重复数字',
  ],
  [
    'access',
    /初诊|没.{0,6}检查|没有.{0,4}资料|没做过|未检查|直接来|先来|first (?:visit|consultation)|no (?:tests|records)|sem exames|belum diperiksa/i,
    '没做检查也能先来咨询吗，在初诊可以弄清什么',
  ],
  [
    'choice',
    /选择|哪种|对比|区别|哪家|哪个|怎么选|还是|是否适合|compare|which|versus|choice|qual opção|pilih/i,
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
  return topics.filter(([, test]) => test.test(text)).map(([name, , asks]) => ({ name, asks }))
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
      questions
        .slice(0, 2)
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
export function faqIssue(index: number, question: string, answer: string) {
  if (!question || !answer || !topicsForFaq[index]) return
  const prompt =
    '问题与回答都围绕' +
    subjects[index] +
    '。先正面回答问题，再交代患者要确认的具体事项，不给未经确认的数值。'
  if (
    !topicsForFaq[index].test(question + answer) ||
    /^[^。]{0,22}[?？]$/.test(answer) ||
    /^(?:待核实|待确认|视情况而定|请咨询医院|问医生|需进一步评估|需要确认)[。！]?$/.test(answer)
  )
    return prompt
  if (index === 1 && !topicsForFaq[1].test(answer)) return prompt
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
  'how hospitals are selected and how partnerships affect recommendations',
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
export function englishFaqIssue(index: number, question: string, answer: string, scope = '') {
  // A confirmed identifier such as CD19 or C5-C6 is not a quantity.
  const tokens = (text:string) => text.match(/\b[A-Z]{1,6}[-]?\d{1,3}[A-Z]?\b/g) ?? []
  const names = new Set(tokens(scope).filter(token => !/^(?:CNY|USD|RMB|EUR|GBP|DAY|DAYS)/.test(token)))
  const numeric = (text:string) => /\d/.test(text.replace(/\b[A-Z]{1,6}[-]?\d{1,3}[A-Z]?\b/g, s=>names.has(s) ? '' : s))

  const subject = faqIntents[index]
  if (!subject || !question || !answer) return
  if (
    !englishTopics[index].test(question + ' ' + answer) ||
    (index === 0 && !englishTopics[index].test(answer)) ||
    numeric(answer) || /[?]$/.test(answer) || numeric(question)
  )
    return (
      'Rewrite the question and its answer about ' +
      subject +
      '. Give a short direct answer. Remove numbers, dates and time ranges. Do not assume services are included.'
    )
}

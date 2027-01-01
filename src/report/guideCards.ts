import { asksForRemoteReview } from './patientQuestions.js'

// Use named fields on the wire so missing or shuffled cards cannot change the
// meaning of the fixed display order. The public report contract stays intact.
export const cardFields = {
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

function familyCard(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value
  const item = value as Record<string, unknown>
  const title=item.title??item.heading
  const fields = Object.keys(item).filter(k => k !== 'title'&&k!=='heading')
  if (Object.keys(item).length!==2 || fields.length !== 1 || !['advice', 'description', 'answer', 'body', 'text'].includes(fields[0])) return value
  const body = item[fields[0]]
  if(typeof title!=='string')return value
  if(typeof body==='string')return [title,body]
  if(Array.isArray(body)&&body.length>0&&body.every(s=>typeof s==='string' && s.trim()))
    return [title,body.map(s=>s.trim()).join(/\p{Script=Han}/u.test(title)?'':' ')]
  return value
}

export function readCards(key: Card, value: unknown) {
  if (key === 'family' && Array.isArray(value)) return value.map(familyCard)
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value
  const row = value as Record<string, unknown>
  if(key==='family'){
    const names=new Map<string,unknown>()
    for(const [name,advice] of Object.entries(row)){
      const topic=cardFields.family.find(t=>t.toLowerCase()===name.replace(/[ _-]/g,'').toLowerCase())
      if(!topic||names.has(topic))return value
      names.set(topic,advice)
    }
    if(names.size===cardFields.family.length)return cardFields.family.map(k=>familyCard(names.get(k)))
    return value
  }
  const fields = cardFields[key]
  if (Object.keys(row).length !== fields.length || fields.some((k) => !Object.hasOwn(row, k)))
    return value
  return fields.map((field) => row[field])
}

// A quoted billable quantity belongs to its own priced service.
// It cannot justify a stay, a new quantity, or a recommended treatment time.
export function withoutBilledQuantity(text:string,names:readonly string[]) {
  if (!/费用|预算|开支|报价|支出|另计|估价|\b(?:costs?|budget|quote|fees?|expense|estimate)\b/i.test(text))return text
  // A count of priced radiation fractions is not a new dose, a
  // treatment recommendation or a promise about the length of the stay.
  // Remove it only from the validation copy of a fee statement.
  const fractions = /(?<![\d.,%])(\d+)\s*次(?:调强放疗|放疗|照射)|\b(\d+)[ -](?:(?:radiation|radiotherapy|IMRT) )?fractions?\b/giu
  const billed = new Set(names.filter(name=>!/最多|计费上限|不超过|up to|maximum|cap of/i.test(name))
    .flatMap(name=>Array.from(name.matchAll(fractions),m=>m[1]||m[2])))
  if (billed.size) text=text.replace(fractions,(phrase,cn,en,offset)=>{
    const before=text.slice(0,offset).split(/[。！？；.!?;\n]/).pop() || ''
    return billed.has(cn||en) &&
      /(?:费用|估算|预算|报价)(?:仅|只|已)?(?:包含|含|涵盖|计入|按|包括)|(?:fee|budget|quote|estimate|cost) (?:includes?|covers?|allows? for)/i.test(before) &&
      !/建议|推荐|医嘱|需要接受|必须|每天|每周|recommend|require|daily|weekly|should|must/i.test(before)
      ? ' ' : phrase
  })
  for(const name of names) {
    if(!/(?:药|用量|给药|免疫|靶向|化疗|注射|medication|tablets?|drug|therapy|infusion)/i.test(name) ||
       !/(?:个?月|months?)/i.test(name) || /(?:住院|停留|居住|在华|回国|stay|hospitali[sz]ation)/i.test(name))continue
    const parts=text.split(name)
    if(parts.length!==2)continue
    const [left,right]=parts
    if (/(?:[“「『"']|主要开支是|主要支出是|最大一项是|(?:expense|cost) is )$/i.test(left) &&
       (!right || /^[”」』"']|^(?:[。.]$)/.test(right)))return left+' '+right
  }
  return text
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

// An invitation to use available records must not turn into a requirement
// to complete a file. Only rewrite the optional invitation, never a clinical
// order, a requirement for surgery or a provider's documented booking rule.
export function recordInvitation(text: string, locale: string) {
  if (locale === 'zh')
    return text.replace(
      /(?<!不|才|方|只|仅|必|需|可)可以?(?:先)?(?:把|将)?(?:备齐|带齐|收齐|准备好)(?:全部|所有)?(?:病历资料|医疗资料|检查报告|资料|病历)(?:后|，)?(?:再)?(?=来?咨询|联系(?:医生|我们))/gu,
      '可先用已有资料',
    )
  if (locale === 'en')
    return text.replace(
      /\b(you (?:can|may)) (?:first )?(?:collect|gather|bring) all (?:of )?(?:your |the )?(?:medical )?(?:records|documents|reports) (?:to (?:make an (?:enquiry|inquiry)|ask us|contact us)|for (?:an |your )?initial (?:enquiry|inquiry))\b/giu,
      '$1 start an enquiry with the records you have',
    )
  return text
}

// An examination may precede treatment decisions, not access to a first visit.
export function impliesPrerequisite(text: string) {
  if (/\b(?:you must|you (?:will )?need to|you have to|please)\s+(?:first\s+)?(?:finish|complete|obtain|submit|upload|collect)\b[^.;!?\n]{0,55}\b(?:tests?|scans?|imaging|records?|documents?|reports?)\b[^.;!?\n]{0,20}\bbefore\b[^.;!?\n]{0,24}\b(?:contact(?:ing)? us|enquir(?:ing|y)|initial (?:consultation|enquiry)|first (?:visit|consultation)|ask(?:ing)? us)\b/i.test(text))
    return true
  const sentences = text.split(/[。；！？\n]/).map(line=>line.split('，')
    .filter(
      (s) =>
        !/(?:无须|不必|无需|未必|不用|不要求|不需要|不一定要|不一定需|不一定得|可以不|不要|没必要).{0,22}(?:带齐|备齐|补齐|准备齐全|完成|做完|拍完)/.test(
          s,
        ),
    ))
  const instructions=sentences.flat()
  if (
    instructions.some((s) =>
      /(?:把|将|先|须|第一步|首要|出发前|来华前).{0,64}(?:带齐|备齐|补齐|准备齐全)/.test(s),
    )
  )
    return true
  // Staging before a treatment decision need not be a prerequisite
  // for the first visit. Read the target of the requirement in its sentence.
  const beforeContact=/(?:再|后|才|方可).{0,16}(?:来华|赴华|去中国|出发|咨询|初诊|就诊|联系|挂号|预约|受理|申请)|才行/
  const testFirst=/(?:先|必须|须|需要|要)(?:按清单)?(?:在当地)?(?:备齐|补齐|完成|做完).{0,20}(?:影像|检查|切片|分期|病理)|(?:先|须|要)(?:把|将)?(?:在当地)?.{0,12}(?:影像|检查|切片|病理|化验|资料).{0,6}(?:做完|完成|补全|拍完|备齐|交齐|上传)/
  return sentences.some(parts=>{
    const line=parts.join('，')
    const condition=testFirst.exec(line)
    return !!condition && (beforeContact.test(line.slice(condition.index+condition[0].length)) ||
      /(?:来华前|出发前|联系前|预约前|初诊前)/.test(line.slice(0,condition.index)))
  })
}

export function includesInternalKey(text: string) {
  return /requiredJSON|timingEvidence|largestEstimate|timeEndpoints|cardShape|courseTitle|timingLabels|chartLabel|confirmedStay|intervalQuotes|travelRule|firstVisit|coreScope|mainUnknown|scenarioContinuous|uploadStatus|(?:^|[^a-z])(?:cadence|priority|series|staged|stay|course|captions|schedule)(?=[\p{Script=Han}：:=])/iu.test(
    text,
  )
}

// Check inside paragraphs as well as at the end of a slot. Labels, units,
// medical abbreviations and ordinary questions do not require punctuation.
export function unfinishedSentence(text:string,locale:string) {
  if(locale==='zh' && /(?:是否|能否|有没有|会不会|需不需要|可否)\s*(?:[。；！？]|\n|$)/u.test(text))return true
  if(locale==='en' && /\b(?:whether|ask if|check if|confirm if)\s*(?:[.;!?]|\n|$)/iu.test(text))return true
  if(locale==='zh')return /(?:只是常见|仅为常规|属于常见|(?:本次|此项|价格|金额|费用|收费|预算|报价|估算)(?:仅为|只含|仅包括|包括了|主要为|根据|因|按照|取决于)|应先确认是否|最终以|请根据|包括但不限于|取决于|由于|如果|需要根据|(?:以及|或是|同时还需|请先了解是否))\s*(?=[。；！？]|\n|$)/u.test(text)
  if(locale==='en')return /\b(?:depends? on|based on|such as|according to|ask whether|ask if|including|as well as|the estimated|and the|costs? (?:are|for)|the (?:cost|fee) of|whether the|only if|subject to)\s*(?=[.;!?]|\n|$)/iu.test(text)
  return false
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
// Asking the provider which documents it accepts is distinct from
// telling the patient to mail originals or upload sensitive records.
export function directsRecordTransfer(text:string){
  return text.split(/[。！？；.!?;]+/u).some(s=>
    /寄出|邮寄|寄送|快递|先送达|(?:先|并|再|请|要|需)寄(?:送)?(?:资料|材料|报告|影像|病历|切片|原件)|\b(?:mail|post|ship|courier) (?:the |your |any )?(?:medical |original )?(?:records|images|reports|slides|documents|originals)\b/i.test(s) &&
    !/不(?:用|必|需|要)|无需|避免|能否|是否|先问|如何|怎样|do not|don't|avoid|ask (?:if|whether|how)|no need/i.test(s))
}

// Keep the first contact useful without assuming eligibility to send
// records. The independent reviewer still receives the complete step.
export function promisesRecordReview(text:string){
  return text.split(/[。；.!?！？;]/).some(s=>
    !/(?:能否|是否).{0,16}(?:发给|接收|寄送|复核|接受|提供|先看|阅片)|可以吗|先问|不提供|不接受|无法|若|如果|需.{0,6}确认|ask (?:if|whether|how)|check (?:if|whether|with)|if (?:the|a|your) (?:clinic|hospital|team)|(?:cannot|does not|may not) (?:offer|review|provide)/i.test(s) &&
    /(?:把|将|请|先|可|发来|提交|上传).{0,22}(?:片子|原片|影像|报告|资料|检查结果|病历|病理).{0,18}(?:发给|传给|交给|上传|发来|预审|先看|提前看|医生看|远程评估)|(?:能|会|可以|安排|提供).{0,12}(?:行前|提前|线上|远程|视频)(?:看|复核|诊疗|评估|会诊|阅片)|\b(?:send|upload|forward|share) (?:the |your |my |any |existing )?(?:records|scans|images|reports|files|MRI)\b.{0,58}(?:doctor|hospital|clinic|review|opinion)|\b(?:will|can) (?:review|assess|check).{0,50}(?:remotely|in advance|before (?:you )?(?:come|travel|arrive))/i.test(s))
}
export function alignContactStep(step:{title:string;description:string},locale:string,request='') {
  if(locale!=='zh'&&locale!=='en')return false
  if(asksForRemoteReview(request) || promisesRecordReview(step.title+'。'+step.description)){
    const zh=locale==='zh'
    step.title=zh?'确认行前能否复核资料':'Check options for a review before travel'
    step.description=zh?'先问科室是否接受行前复核。如能受理，再确认资料格式、提交渠道和答复时间。如需到院，先约好门诊再安排出行。':
      'Ask whether the clinic accepts records for review before travel. If so, check the format, secure submission method and response time. If you need to attend, confirm the visit before booking travel.'
    return true
  }
  if(!directsRecordTransfer(step.title+'。'+step.description) &&
     !/预算假设|budget assumptions?/i.test(step.description))return false
  const zh=locale==='zh'
  step.title=zh?'联系门诊':'Contact the clinic'
  step.description=zh?'先说明就诊目的，确认预约方式、需要带的资料和初诊费用。':
    'Explain your reason for visiting and ask how to book, what to bring and what the first visit costs.'
  return true
}

export function visitConfirmedByProvider(text: string) {
  return /预约|先约|约好|约诊|约定|号源|门诊|排期|挂号|预审|就诊日期|(?:医院|院方|接诊方|医生|医师).{0,5}(?:确认|确定|敲定|安排|为准|通知|决定|定$)|(?:医院|院方|接诊方)(?:回复|答复)/.test(
    text,
  )
}

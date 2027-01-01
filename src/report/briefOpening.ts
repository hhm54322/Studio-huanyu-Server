import type { Budget } from './patientContext.js'
import { visitStage } from './patientContext.js'
import { definiteLargest } from './patientCostText.js'
import { asksForRemoteReview, patientQuestions, reviewBeforeTravel } from './patientQuestions.js'
import { implantReturnVisit } from './implantSite.js'
import { impliesPrerequisite, unfinishedSentence } from './guideCards.js'
import { recoverPurpose } from './clinicalPurpose.js'
import { quotedTime, unsuitableAdvice } from './guideReview.js'

type Intro = { opening?: string; priority?: string }

// A valid opening may have been returned as sentences instead of one
// scalar. Keep them together, including qualifications. When that is not
// possible, use only a self-contained purpose from the existing pathway.
export function openingFromPlan(raw:unknown,b:Budget,lang:'zh'|'en',overview?:string){
  const lines=Array.isArray(raw)&&raw.length&&raw.every(s=>typeof s==='string' && s.trim())
    ?raw.map(s=>s.trim()).join(lang==='zh'?'':' '):undefined
  if(lines && lines.length<=450)return lines
  const unsafe=(s:string)=>unsuitableAdvice(s)||quotedTime.test(s)||impliesPrerequisite(s)||unfinishedSentence(s,lang)||
    (lang==='en'?/\p{Script=Han}/u.test(s):!/\p{Script=Han}/u.test(s))
  for(const text of [b.message,overview]){
    if(!text || repeatsService(text,b.standard))continue
    const clinical=recoverPurpose({...b,message:text},lang,unsafe)
    if(clinical)return clinical
  }
}

// A billed service title is not an answer, even if it contains a verb
// such as "reviewing" or has had a full stop appended to it.
export function repeatsService(text:string,standard:string){
  const key=(s:string)=>s.trim().replace(/[。.!！]+$/,'').replace(/\s+/g,' ').toLowerCase()
  return !!standard && key(text.split('\n')[0])===key(standard)
}

// Remove only a complete repeated ending. Two different sentences can
// legitimately use the same long procedure name or test result.
export function distinctEnding(draft: Record<string,unknown>) {
  const {priority,uncertainty} = draft
  if (typeof priority !== 'string' || typeof uncertainty !== 'string') return
  const sentences = (s:string) => s.trim().split(/(?<=[。！？]|[.!?](?=\s|$))\s*/u)
  const a = sentences(priority), b = sentences(uncertainty)
  if (b.length > 1 && a.at(-1) === b.at(-1))
    draft.uncertainty = uncertainty.trim().slice(0,-b.at(-1)!.length).trimEnd()
}
const expense =
  /费用|花费|预算|另付|收费|药费|手术费|住院费|开支|\b(?:costs?|expenses?|budget|fee|charge|price)/i
const timing = /停留|返程|离院|回国|住多久|\b(?:stay|fly|return|go home)\b/i

// The price and visit data already answer many combined questions. Use the
// actual charge scope, retaining the difference between a bill and a subtotal.
export function budgetPriority(b: Budget, locale: 'zh'|'en', request: string) {
  const questions = patientQuestions(request).slice(0, 2).map(q => q.name)
  if (!questions.includes('cost') || questions.some(q=>q!=='cost' && q!=='stay' && q!=='visits') ||
      !b.medical?.some(row => row.cny) || !b.standard) return
  const {cost,time} = visitAdvice(b,locale)
  if(questions.includes('visits')){
    const zh=locale==='zh'
    const steps=visitStage(b)==='implant'
      ? implantReturnVisit(locale)
      : zh?'请医生列出必须到院的步骤和能在当地完成的复查，再判断是否需要再来中国。'
        :'Ask which steps require you to attend and which checks can be done locally before planning a return trip.'
    const fee=cost || (zh?'先按本次所列项目估算医疗费用。':'Use the listed medical services to plan your budget.')
    return [fee,steps].join(zh?'':' ')
  }
  if (!questions.includes('stay') && asksForRemoteReview(request)){
    const review=reviewBeforeTravel(locale)
    return [review,cost].filter(Boolean).join(locale==='zh'?'':' ')
  }
  if (!questions.includes('stay')) return cost
  if (cost) return cost + (locale === 'zh' ? '' : ' ') + time
}

export function visitAdvice(b: Budget, locale: 'zh'|'en') {
  const zh = locale === 'zh'
  const stage = visitStage(b)
  const review = stage === 'consultation' || stage === 'planning'
  const admission = !review && b.medical.some(row => row.cny &&
    /住院|床位|inpatient|hospital stay|admission/i.test(row.item))
  const scope = b.standard.trim().replace(/[（(](?:自费渠道|自费估算|按自费|self[- ]pay)[^（）()]*[）)]$/iu,'').trim()
  const label=scope.replace(/[，,]\s*(?:自费(?:门诊|住院)?(?:手术|治疗)?估算|self[- ]pay (?:surgery |inpatient )?estimate)$/iu,'')
    .replace(/(?<=\p{Script=Han})估算$/u,'').trim()
  const clear = label && scope.length <= (zh ? 42 : 100) &&
    !/[\d%:：。;；\n]|[¥￥$]|unknown|待定|另计|另付/i.test(scope)
  const partial = b.medical.some(row => !row.cny)
  const cost = !b.medical.some(row=>row.cny) ? undefined : partial
    ? zh ? '医疗费小计只包括已列价的项目，需另付多少要看医生最终建议的服务和次数。'
      : 'The medical subtotal covers the priced items. Other costs depend on which additional services you need and how often.'
    : !clear ? undefined : zh ? '可以先按“'+label+'”估算医疗费用，再向医院核对哪些项目会另收费。'
      : 'Use the estimate for “'+label+'” to plan your medical budget and ask which services cost extra.'
  const time = review
    ? zh ? '先确认初诊和出结果的日期，再看是否要留到复诊后返程。'
      : 'Check the appointment and result dates before deciding whether to stay for a follow-up.'
    : admission ? zh ? '停留时间还要算上入院前的评估和出院后的复查，何时适合返程要看恢复情况。'
      : 'Allow time for assessment before admission and review after discharge. Recovery will affect when you can return.'
    : zh ? '请医生结合治疗和复查安排估算在华停留时间，再根据恢复情况确认何时适合返程。'
      : 'Ask the team how long to stay for treatment and follow-up, and when your recovery allows travel.'
  return {cost,time}
}

// Use complete sentences and the validated ledger only. An automatic
// completion still goes through the same clinical and editorial review.
export function assembleOpening(draft: Intro, b: Budget, locale: 'zh' | 'en', request: string) {
  if (!draft.opening || !b.medical?.length) return
  const zh = locale === 'zh'
  const join = zh ? '' : ' '
  const questions = patientQuestions(request)
    .slice(0, 2)
    .map((q) => q.name)
  const current = () => draft.opening + join + (draft.priority || '')
  const add = (text: string) => {
    const value = [draft.priority, text].filter(Boolean).join(join)
    if (
      !text ||
      current().includes(text) ||
      unfinishedSentence(text, locale) ||
      impliesPrerequisite(text) ||
      value.length > (zh ? 124 : 380)
    )
      return false
    draft.priority = value
    return true
  }
  const stage = visitStage(b)
  const treatment = stage !== 'consultation' && stage !== 'planning'
  const priority = draft.priority?.trim()
  if (priority && ((zh && priority.length>124) ||
    (!zh && priority.length>380) || impliesPrerequisite(priority) ||
    (treatment && /(?:费用|预算|只含|仅含).{0,50}(?:不含|不包括|另计).{0,18}(?:手术|住院)|(?:consultation|assessment|first visit) only/i.test(priority)))) {
    // Use the same selected services as the estimate. Do not cut a paragraph
    // mid-sentence or retain a checklist that sounds compulsory.
    if (questions.includes('cost') || questions.includes('stay')) {
      const { cost, time } = visitAdvice(b,locale)
      const budget = cost || (zh
        ? '先和门诊核对本次费用涵盖的服务，问清哪些检查或治疗可能另收费。'
        : 'Check which services the estimate covers and which tests or treatment might cost extra.')
      draft.priority = [questions.includes('cost') && budget, questions.includes('stay') && time]
        .filter(Boolean).join(join)
    }
  }
  // Restore the distinction between the patient's clinical decision and
  // costs without cutting a sentence at a character limit.
  if (zh && draft.opening.length > 75) {
    const found = draft.opening.match(
      /^([^。！？]{13,73}[。！？])((?:费用|花费|预算|住院费|手术费)[^。！？]+[。！？])$/u,
    )
    if (found) {
      const old = draft.opening
      draft.opening = found[1]
      if (!draft.priority?.includes(found[2]) && !add(found[2])) draft.opening = old
    }
  }
  const gap = b.medical.find((r) => !r.cny)
  const priced = b.medical.filter((r) => r.cny)
  if (!priced.length && gap && !draft.priority && gap.item.length <= (zh ? 26 : 68)) {
    const item =
      b.medical.find((r) => /(?:给药|药物|用药|手术费|化疗药|medication|drugs?|surgery)/i.test(r.item))
        ?.item || gap.item
    if (item.length <= (zh ? 28 : 72))
      add(
        zh
          ? '要估算“' +
              item +
              '”的费用，先请接诊团队说明需要哪些项目和次数。可把目前的治疗建议发来，我们帮你逐项问清。'
          : 'Ask the team which services and how many visits to include in a budget for “' +
              item +
              '”. We can help you check these details against your current plan.',
      )
  }
  if (priced.length && (!draft.priority || (questions.includes('cost') && !expense.test(current())))) {
    const lead = definiteLargest(b.medical)
    const item = gap?.item || lead?.item || b.standard
    if (item && item.length <= (zh ? 30 : 74) && !/\d|费用未定|待核实|—|未知|\bunknown\b/i.test(item)) {
      if (gap)
        add(
          zh
            ? '这次的小计还不含“' + item + '”。请专科先说明这项费用如何确定，再决定要准备多少预算。'
            : 'The subtotal excludes “' +
                item +
                '”. Ask how this charge is determined before setting a budget.',
        )
      else if (lead && priced.length > 1)
        add(
          zh
            ? '主要开支是' + item + '，可请医院说明这笔费用包括哪些服务。'
            : 'The largest expense is ' + item + '. Ask the hospital which services that fee covers.',
        )
      else
        add(
          zh
            ? '可先按“' + item + '”准备预算，问清哪些检查可以沿用、哪些需要另付费。'
            : 'Use the estimate for “' +
                item +
                '” as a starting point. Ask which tests can be reused and which cost extra.',
        )
    }
  }
  if (questions.includes('stay') && !timing.test(current())) {
    if (treatment)
      add(
        zh
          ? '预留初诊、治疗和复查时间，返程要看恢复情况。'
          : 'Allow for assessment, treatment and review. Your recovery will affect when you can return.',
      )
    else
      add(
        zh
          ? '先确认初诊和出结果的日期，再看是否要留到复诊后返程。'
          : 'Check the dates for the visit and results before deciding whether to stay for a follow-up.',
      )
  }
}

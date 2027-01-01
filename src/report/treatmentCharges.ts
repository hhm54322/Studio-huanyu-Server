import { medicationMonths, visitUnit } from './clinicalIntent.js'
import { operationService, hospitalStay, consultationOption, groupConsultation } from './serviceScope.js'
import type { GeneratedReport } from './types.js'
import type { Budget } from './patientContext.js'

type Locale = 'zh' | 'en'
const conserving = /保乳|保留乳房|lumpectomy|breast[- ]conserv/i
const removal = /乳房(?:全)?切除|乳腺(?:全)?切除|乳房全切|改良根治术|\bmastectomy\b/i
const therapy = [
  {
    term: /内分泌(?:药物?|用药|治疗|疗法)|(?:endocrine|hormone|hormonal) (?:therapy|treatment|tablets?|medicin\w*|medication|drugs?)/i,
    zh: '内分泌药',
    en: 'endocrine medication',
  },
  {
    term: /靶向(?:药物?|治疗|用药|疗法)|targeted (?:therapy|treatment|medication|drugs?)/i,
    zh: '靶向药',
    en: 'targeted medication',
  },
  {
    term: /免疫(?:药物?|治疗|用药|疗法)|immunotherapy|immune (?:medication|therapy)/i,
    zh: '免疫治疗药物',
    en: 'immunotherapy medication',
  },
]
const systemicTherapy = [
  ...therapy,
  {
    term: /(?:放)?化疗|化学治疗|\b(?:chemotherapy|chemoradiation|chemoradiotherapy)\b/i,
    zh: '化疗药物',
    en: 'chemotherapy',
  },
  { term: /系统性?药物治疗|\bsystemic (?:therapy|treatment)\b/i, zh: '药物治疗', en: 'systemic treatment' },
]
const quantity =
  /首月|一疗程|(?:\d+|[一二两三四五六七八九十]+)(?:个)?(?:周|月|周期|疗程)|\b(?:\d+|first|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)[ -](?:weeks?|cycles?|months?|courses?)\b/i
const excludes =
  /不含|不包括|未含|未计入|另计|另收|另算|另付|excludes?|excluding|not included|not covered|charge[ds]? separately|costs? extra/i

type AlternativeBill = Pick<
  Budget,
  'alternative' | 'alternativeNote' | 'alternativeCny' | 'alternativeBasis'
> &
  Partial<Pick<Budget, 'standard' | 'alternativeDescription' | 'reminders' | 'patientReminders'>>

// An alternative has no itemised ledger of its own. A quote for a
// multi-stage intervention is usable only if each named drug phase has
// an explicit duration, or is clearly outside this bill. A quantity in
// the main scenario cannot supply the missing information.
function drugScope(text: string, term: RegExp) {
  const hit = text.match(term)
  if (!hit || hit.index === undefined) return false
  const before = text.slice(0, hit.index),
    after = text.slice(hit.index + hit[0].length)
  if (
    excludes.test(before) &&
    !/(?:住院|重建|术式|术后放疗|radiation|hospital|reconstruction).{0,12}(?:含|列入|包括|plus|includes?)\s*$/i.test(
      before,
    )
  )
    return true
  if (
    /^(?:的?(?:费用|药费))?(?:不含|不包括|未计入|另算|另计|另收|另付)|^\s*(?:costs? |is |are )?(?:extra|separate|excluded|not included)/i.test(
      after,
    )
  )
    return true
  const prior = before.match(
    new RegExp('(?:' + quantity.source + ')(?:的|用量|药量|\\s+(?:supply )?(?:of )?)?$', 'i'),
  )
  if (
    prior &&
    !/复查|随访|观察|住院|follow[- ]?up|admission|stay/i.test(before.slice(0, prior.index).slice(-20))
  )
    return true
  return new RegExp(
    '^(?:约|计|按|用药|药费|药量|费用|含|仅|为|的|[（(]|\\s|for |about |approximately )*(?:' +
      quantity.source +
      ')(?!复诊|复查|随访|观察|住院|[ -]+(?:follow[- ]?up|review|admission|stay))',
    'i',
  ).test(after)
}

// A cost reminder may explicitly bind a quantity to the separately
// estimated phase. A quantity for the primary, or a typical regimen
// mentioned in general educational material, is not such a binding.
function separateQuantity(b: AlternativeBill, term: RegExp) {
  if (term.test(b.standard ?? '')) return
  const values = new Set<string>()
  for (const note of [...(b.reminders ?? []), ...(b.patientReminders ?? [])]) {
    for (const part of note.split(/[，。；,.!;?]/)) {
      if (!term.test(part) || /通常|常见|例如|通常为|typically|example|usually|may need/i.test(part)) continue
      const explicit = part.match(
        /(?:按|以)(?:术后|术前)?(?:约)?(\d{1,2}|[一二三四五六七八九十两]+)个?周期(?:费用)?(?:另列|单列|单独估算|另行估算)|(?:separately (?:estimated|budgeted|priced) for) (\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve) cycles?\b/i,
      )
      if (explicit) values.add(explicit[1] ?? explicit[2])
    }
  }
  if (values.size === 1) return [...values][0]
}

// A medication mentioned as the subject of a consultation is not a drug
// supply. Require agreement with the fee note, and reject a bundled drug
// or procedure before considering an assessment-only interpretation.
function billsDiscussion(b: AlternativeBill) {
  const title = b.alternative || '', note = b.alternativeNote || ''
  if (!consultationOption(title) && !groupConsultation.test(title)) return false
  const includes = /(?:含|包括|包含|另加|加做|加用|加上|联合|\+|＋)\s*(?:实施|进行|术后|辅助|术前|口服|注射|静脉|靶向|内分泌|免疫){0,3}(?:手术|治疗|药费|药物|药品?|给药|用药|化疗|输注|放疗)(?!讨论|选择|建议|评估|方案|意见)|(?:includes?|including|plus|with)\s+(?:postoperative |adjuvant |targeted |endocrine )?(?:medicines?|medication|drug supply|infusion|chemotherapy|surgery|treatment)(?! (?:review|assessment|discussion))/i
  const positive = (s:string) => s.replace(/(?:不|未)(?:包含|包括|含)|not includ(?:ing|ed?)\b/gi,'')
  if (includes.test(positive(title)) || includes.test(positive(note))) return false
  return visitUnit.test(note) || /(?:会诊|诊查|初诊)费|(?:仅|只)(?:含|包括)(?:专科|门诊)?(?:讨论|咨询|问诊|复核)|consultation fee/i.test(note)
}

export function unboundedDrugPhase(b: AlternativeBill) {
  const title = b.alternative || ''
  if (
    !b.alternativeCny || billsDiscussion(b) ||
    b.alternativeBasis === 'basePlus' ||
    /用药评估|是否适合|能否用药|药物咨询|eligibility|assessment only|review only/i.test(title)
  )
    return
  const parts = [title, b.alternativeNote || '', b.alternativeDescription || '']
    .flatMap((t) => t.split(/[，。;；,.!?](?!\d)/))
    .filter((s) => !/通常|常见|例如|一般为|typically|example|usually|may need/i.test(s))
  return systemicTherapy.find(
    ({ term }) => term.test(title) && !parts.some((s) => drugScope(s, term)) && !separateQuantity(b, term),
  )
}

type DraftBill = AlternativeBill & Pick<Budget, 'standard' | 'alternativeDescription' | 'planComparison'>

// Keep the question about a later stage, but never present a price per
// cycle (or for an unspecified number of cycles) as a whole-course bill.
export function alignDrugEstimate(b: DraftBill, lang: string) {
  if ((lang !== 'zh' && lang !== 'en') || !b.alternativeCny || billsDiscussion(b)) return false
  const zh = lang === 'zh'
  const drug = unboundedDrugPhase(b)
  if (!drug) {
    for (const { term, zh: name } of systemicTherapy) {
      if (!term.test(b.alternative)) continue
      const cycles = separateQuantity(b, term)
      if (!cycles || quantity.test(b.alternative + ' ' + b.alternativeNote)) continue
      const basis = zh
        ? name + '按约' + cycles + '个周期估算。'
        : 'This estimate assumes about ' + cycles + ' cycles. '
      b.alternativeNote = basis + b.alternativeNote
      return true
    }
    return false
  }
  b.alternativeCny = null
  b.alternativeBasis = 'independent'
  const surgicalOption = operationService.test(b.alternative)
  if (surgicalOption && therapy.includes(drug)) {
    b.alternativeNote = zh
      ? '可请医院先列明一次手术和住院包含的服务。若术后需要使用' + drug.zh + '，再按药物种类和用量单独询价。'
      : 'Ask for a breakdown of the operation and hospital stay. If ' +
        drug.en +
        ' is needed afterwards, ask for a separate cost based on the medicine and quantity.'
    b.alternativeDescription = zh
      ? '可让手术团队说明改选这种术式的条件，以及哪些术后结果会影响后续治疗。'
      : 'Ask when this operation would be considered and which findings after surgery could change the next steps.'
  } else {
    b.alternativeNote = zh
      ? '费用取决于用药方案和疗程。可请肿瘤科分别列出每周期药费、给药和复查费用，再确认预计需要几个周期。'
      : 'Ask the oncology team about the planned number of cycles and the cost of medicines, administration and tests per cycle.'
    if (surgicalOption && /新辅助|术前化疗|neoadjuvant|preoperative chemotherapy/i.test(b.alternative)) {
      b.planComparison = zh
        ? '如果专科建议先做术前治疗，需分开考虑用药和复查费用。医生会根据治疗后的评估结果再判断能否手术。'
        : 'If treatment before surgery is advised, plan separately for medication and reassessment. The team will review whether surgery is possible afterwards.'
      b.alternativeDescription = zh
        ? '由专科结合分期和手术条件决定是否先用药，并安排复查。'
        : 'The team can assess whether drug treatment and reassessment before surgery would be appropriate.'
    } else if (
      b.alternativeDescription &&
      /(?:本次|这项)?(?:费用|估算|预算)(?:只)?(?:含|包括|包含)|this (?:later stage|estimate) covers/i.test(
        b.alternativeDescription,
      )
    ) {
      b.alternativeDescription = zh
        ? '治疗前可向专科确认用药的适用条件和下一次复查时间。'
        : 'Ask the specialist when treatment would be appropriate and when to return for review.'
    }
  }
  return true
}

function reconcileAlternative(report: GeneratedReport, lang: Locale) {
  const { budget: b, world: w } = report.aning
  // Some saved bills already lost the estimate after an older drug-supply
  // check. Restore the purpose of the visit from its own matching route.
  // Never reconstruct the fee from a named medicine or a different visit.
  if (!b.alternativeCny && consultationOption(b.alternative) &&
      /改选这种术式|when this operation would be considered|药物种类和用量单独询价|based on the medicine and quantity/i.test(
        [b.alternativeDescription,b.alternativeNote].join(' '))) {
    const local = w.routes.find((r,i)=>i>0 && r.country===w.routes[0]?.country && r.method===b.alternative)
    const source = local?.tech
    b.alternativeDescription = source && /会诊只|咨询时|会诊时|只给出意见|consultation only|review only|opinion only/i.test(source)
      ? source
      : lang==='zh' ? '先就已有检查和治疗选择听取专科意见，再决定下一步。'
      : 'Discuss the available findings and treatment options with the team before deciding what to do next.'
    b.alternativeNote = lang==='zh'
      ? '可询问一次会诊的费用，以及是否包括影像复核和书面意见。后续治疗另行估算。'
      : 'Ask about the consultation fee and whether it covers an image review and a written opinion. Any later treatment needs a separate estimate.'
    if(local) local.tech = b.alternativeDescription
    return
  }
  if (!alignDrugEstimate(b, lang) || b.alternativeCny) return
  for (const [i, r] of w.routes.entries()) {
    if (i === 0 || (r.method !== b.alternative && !(i === 1 && w.routes[0].country === r.country))) continue
    r.usd = null
    r.local = null
    r.priceComparable = false
    if (b.alternativeDescription) r.tech = b.alternativeDescription
    if (r.scores) r.scores[0] = null
    const country = report.countries?.[i]
    if (country && country.name === r.country) country.fee = '—'
  }
}

// A self-pay scenario is not a hospital tariff. An explicit admission
// cannot be described as priced by an outpatient visit. Keep the exclusions,
// and leave named offers, consultations and actual line prices untouched.
function admissionNote(title: string, note: string, lang: Locale) {
  if (!note || !hospitalStay.test(title) || consultationOption(title)) return note
  const wholeVisit = /术后|放疗|化疗|康复|post[- ]?op|radiotherapy|chemotherapy|rehab/i.test(title)
  const selfPay = wholeVisit ? '国际患者自费' : '国际患者自费住院'
  return lang === 'zh'
    ? note.replace(/按国际(?:医疗)?门诊(?:或同等)?自费(?:渠道)?(?=估算|预估|计[算费。；]|[、，])/gu, '按'+selfPay)
    : note.replace(/^(?:an? )?international outpatient self[- ]pay estimate(?=[ ,.:;]|$)/i,
      wholeVisit ? 'Self-pay estimate for an international patient' : 'Self-pay inpatient estimate for an international patient')
}

function addsService(b: Budget, line: string) {
  return /含(?!义|量)|包括|涵盖|覆盖|\b(?:include[sd]?|including|cover(?:ed|s)?|bundled)\b/i.test(
      line.replace(/(?:不|未)(?:包?含|包括|涵盖|覆盖)|\b(?:not|never|doesn't|don't|does not|do not) (?:include[sd]?|cover(?:ed|s)?)\b/gi,'')
    ) && ![b.standardNote,b.alternativeNote].some(s=>s?.includes(line.trim()))
}

// Inclusions belong to the priced services, not to a second author in
// the comparison. Keep the actual contrast if one was supplied separately.
function comparisonScope(report: GeneratedReport, lang: Locale) {
  const {budget:b,world:w}=report.aning
  const zh = lang === 'zh'
  const paid = b.medical.filter(m=>m.cny && hospitalStay.test(m.item) && !consultationOption(m.item))
  const service = [b.standard,...paid.map(m=>m.item)].join(' ')
  b.standardNote = admissionNote(service,b.standardNote,lang)
  b.alternativeNote = admissionNote(b.alternative,b.alternativeNote,lang)
  for (const key of ['reminders','patientReminders'] as const)
    if (b[key]) b[key] = b[key].map(s => admissionNote(service,s,lang))
  if (!b.alternative || b.singlePlan || b.alternativeBasis!=='independent' ||
      !b.alternativeCny || b.followingStage || !b.planComparison ||
      consultationOption(b.standard) || consultationOption(b.alternative) ||
      b.schedule?.reviewOnly || b.schedule?.planningOnly) return
  const original = b.planComparison
  const coverage = (line: string) => addsService(b, line)
  if (!coverage(original)) return
  const clauses = original.split(/(?<=[。！？；;]|[.!?](?=\s|$))\s*/u)
  const contrast = clauses.filter(s => !coverage(s) && /相比|而|不同|差别|相比之下|相比于|\b(?:whereas|unlike|compared with|differ\w*)\b/i.test(s))
  const clinical = w.interpretation?.[1]
  if (contrast.length) b.planComparison = contrast.join(zh?'':' ')
  else if (clinical && !coverage(clinical) && !/[?？]|[¥￥$]|\b(?:USD|CNY|RMB)\b/.test(clinical))
    b.planComparison = clinical
  else b.planComparison = zh
    ? '这两项分别估算。选方案时，请医生说明哪种更适合你的病情，以及两者在风险和恢复时间上有什么不同。'
    : 'The estimates are for separate options. Ask which suits your situation and how the risks and recovery times differ.'
}

// One operative choice can have a narrower indication than another.
// NCI Breast Cancer Treatment: Lumpectomy, Mastectomy and Hormone Therapy.
function compareSurgery(b: Budget, lang: Locale) {
  if (
    !b.planComparison ||
    !(
      (conserving.test(b.standard) && removal.test(b.alternative)) ||
      (removal.test(b.standard) && conserving.test(b.alternative))
    )
  )
    return
  if (lang==='zh') {
    for (const key of ['standardDescription','alternativeDescription','planComparison'] as const)
      if (b[key]) b[key] = b[key].replace(/保切(?!除)/gu,'保乳手术')
  }
  if (
    !/两种(?:术式|手术|方案|路径).{0,24}(?:要求|需|适合).{0,12}(?:单发|仅一处|单灶)|必须.{0,6}放疗|均须放疗|都需长期|both.{0,30}(?:need|require|only).{0,24}(?:single|one (?:lesion|tumou?r))|always require.{0,12}radiation|radiation is mandatory/i.test(
      b.planComparison,
    ) &&
    !unboundedDrugPhase(b) &&
    !addsService(b,b.planComparison)
  )
    return
  b.planComparison =
    lang === 'zh'
      ? '保乳手术会尽量保留乳房组织，医生会评估病灶范围、能否切净和术后放疗条件。若病灶分布较广或保乳难以切净病灶，可与乳腺外科讨论乳房切除。术后是否还需放疗或用药，要结合病理和受体结果判断。'
      : 'For breast conservation, the surgeon considers the extent of disease, the likelihood of clear margins and whether radiation is feasible. Mastectomy may be discussed for more extensive disease or when clear margins are difficult. Pathology and receptor results guide further treatment.'
}

// "After surgery" can still be during admission. Carry an explicit start
// at discharge from the underlying extra into its shorter display labels.
// Never move a priced line, infer an inclusion, or change a drug regimen.
export function alignDischargeCosts(b:Budget,lang:Locale){
  if(!b.extras?.length || !b.medical?.some(m=>m.cny))return
  const zh=lang==='zh'
  const during=zh?/住院(?:期(?:间)?|内|中)|院内/u:/\b(?:in[- ]?patient|in[- ]hospital|hospital stay|during (?:the |your )?admission|while (?:in hospital|hospitali[sz]ed))\b/iu
  const after=zh?/出院后|带回家|出院带药/u:/\b(?:after (?:leaving (?:the )?hospital|discharge)|post[- ]discharge|take[- ]home|on discharge)\b/iu
  const charge=zh?/药费|用药|药物|药品/u:/\b(?:medicines?|medications?|drugs?|prescriptions?)\b/iu
  const context=[b.standardNote,...b.medical.filter(m=>m.cny).map(m=>m.item+' '+m.note)]
  const split=/(?:[。；;]|\.\s+|(?=[未不](?:包)?含|\b(?:exclud\w*|without|does not include)\b))/iu
  if(!context.some(t=>t?.split(split).some(s=>during.test(s)&&charge.test(s)&&!excludes.test(s))))return
  const revise=(s:string)=>zh?s.replace(/(?:手术后|术后)(?=(?:的|常规)?(?:用药|药物|药品|药费))/gu,'出院后') :
    s.replace(/\bpost[- ]?(?:operative|op|surgical|surgery) ((?:routine )?(?:medicines?|medications?|drugs?|prescriptions?))\b/giu,'$1 after discharge')
  let changed=false
  for(const row of b.extras){
    if(row.cny||!charge.test(row.item)||!row.note?.split(/[。；;]|\.\s/u).some(s=>after.test(s)&&charge.test(s)&&!during.test(s)))continue
    if(revise(row.item)===row.item&&!after.test(row.item))continue
    row.item=revise(row.item)
    changed=true
  }
  if(!changed)return
  const narrow=(s:string)=>excludes.test(s)||/单独|加收|自费|追加|自行|extra|separately|additional/i.test(s) ? revise(s) : s
  if(b.patientReminders)b.patientReminders=b.patientReminders.map(narrow)
  if(b.reminders)b.reminders=b.reminders.map(narrow)
  for(const entry of b.guide?.faq?.slice(1,3)??[])entry[1]=narrow(entry[1])
}

// Keep the known drug quantity in the summary and the FAQ. Never convert
// an administration fee, a unit price or the follow-up interval to a supply.
export function alignMedicationWindow(b: Budget, lang: Locale) {
  alignDischargeCosts(b,lang)
  if (!b.medical?.length || !b.guide?.faq) return
  const items = b.medical.filter((m) => m.cny && therapy.some((t) => t.term.test(m.item)))
  if (items.length !== 1) return
  const item = items[0]
  const count = medicationMonths(item.item, item.note)
  const drug = therapy.filter((t) => t.term.test(item.item))
  if (!count || drug.length !== 1 || !operationService.test(b.standard)) return
  const zh = lang === 'zh'
  const name = drug[0]
  const amount = zh
    ? count + '个月的' + name.zh
    : count + (count === 1 ? ' month' : ' months') + ' of ' + name.en
  const text = zh
    ? '药费只计入' + amount + '，后续用药另计。'
    : 'The medication cost covers only ' + amount + '. Later refills are separate.'
  function add(s: string) {
    if (!s || s.includes(text)) return s || text
    if (name.term.test(s) && quantity.test(s) && medicationMonths(s) === count) return s
    return s.trim().replace(/([^.。！!?？])$/u, zh ? '$1。' : '$1.') + (zh ? '' : ' ') + text
  }
  b.standardNote = add(b.standardNote)
  const fee = b.guide.faq.find(([q]) =>
    /预算.{0,8}(?:包括|包含|覆盖)|估算.{0,8}(?:包括|包含|覆盖)|费用.{0,8}(?:包括|包含|覆盖)|what.{0,25}(?:include|cover)|what.{0,18}included/i.test(
      q,
    ),
  )
  if (fee) fee[1] = add(fee[1])
  if (count > 1 && b.guide.captions && !b.schedule?.reviewOnly && !b.schedule?.planningOnly)
    b.guide.captions[0] = zh
      ? '含' + amount + '，后续用药和生活费另计'
      : 'Includes ' + amount + '. Further medication and living costs are separate.'
}

// The physician's remit, the amount for the entire visit and the separate
// review service have different scopes. Name a separate charge as part
// of the total only when it matches an actual priced line in this bill.
export function alignBillNarrative(b: Budget, lang: Locale) {
  if (!b?.medical?.length || !b.standard || !b.standardNote) return
  const zh = lang === 'zh'
  const paid = b.medical.filter(r=>r.cny && r.billing!=='included' && r.billing!=='historical')
  if (paid.length<2 || paid.length!==b.medical.length || b.schedule?.reviewOnly || b.schedule?.planningOnly) return
  const operation = paid.filter(r=>operationService.test(r.item) &&
    !/^(?:术前|术后|手术前|手术后|pre[- ]?op|post[- ]?op)|(?:检查|评估|化验|检测|影像|会诊|consultation|screening|assessment|testing)(?:费|费用)?$/i.test(r.item.split(/[（(]/)[0].trim()))
  const evaluation = paid.filter(r=>!operation.includes(r) &&
    /术前|手术前|治疗前|入院前|初诊|专科评估|pre[- ]?(?:op|admission|surg|treatment)|initial (?:visit|assessment|consultation)/i.test(r.item))
  // "Billed separately" can describe a separate line in this total or
  // a service outside the budget. Resolve this using the service name,
  // retaining phase qualifiers, extras and conditions for repeat tests.
  const serviceKey = (s:string) => s.trim().toLowerCase()
    .replace(/常规|普通|费用$|费$|\b(?:routine|standard)\b|\s+/gu,'')
  const keys = new Set(paid.flatMap(row=>{
    const name=row.item.split(/[（(]/,1)[0]
    const first=name.split(/及|以及|、|与|\band\b|[+＋]/iu)[0]
    return [name, first].map(serviceKey).filter(k=>k.length>=2)
  }))
  const clarify = (text:string) => !text ? text : zh
    ? text.replace(/(^|[；，。：])([^；。！？，、：]{2,42}?)(?:另计|单独收费|单独计费|另行计费|另收)(?=[，；。]|$)/gu,
        (s, start:string, name:string)=>keys.has(serviceKey(name)) ? start+name+'已单独列入本次预算' : s)
    : text.replace(/(^|[;,.]\s+)([a-zA-Z][a-zA-Z -]{1,88}?) (?:is |are )?(?:charged|billed|priced) separately(?=[,;.]|$)/giu,
        (s,start:string,name:string)=>keys.has(serviceKey(name)) ? start+'The estimate includes a separate charge for '+name.trim().toLowerCase() : s)
  b.standardNote=clarify(b.standardNote)
  b.costAdvice=clarify(b.costAdvice)
  for (const notes of [b.reminders,b.patientReminders])
    if(notes)for(let i=0;i<notes.length;i++)notes[i]=clarify(notes[i])
  for(const [i,pair] of (b.guide?.faq || []).entries())
    if(i===1 || /(?:本次|这次)?(?:费用|预算|估算).{0,12}(?:含|包括|覆盖)|what.{0,30}(?:include|cover)/i.test(pair[0]))
      pair[1]=clarify(pair[1])
  if (!operation.length || !evaluation.length) return
  const cleanName = (name:string) => name.trim().replace(/[。.]$/u,'')
  const services = paid.map(r=>cleanName(r.item))
  const list = new Intl.ListFormat(zh?'zh':'en',{type:'conjunction'}).format(services)
  const summary = zh ? '本次医疗预算包括'+list+'。' : 'The medical estimate includes '+list+'.'
  const narrow = /(?:费用|预算|估算|报价|金额|开支)(?:范围)?(?:只|仅)(?:含|包[含括]|计|涵盖|覆盖|涉及|为)|(?:只|仅)(?:含|包[含括])(?:本次|住院|手术)|(?:budget|costs?|estimate|price|charges?) (?:only (?:covers?|includes?)|(?:includes?|covers?) only)/i
  // A note about a specific dose or implant is not a claim about the full bill.
  const narrowSurgery = (s:string) => narrow.test(s) && operationService.test(s) &&
    !/术前|入院前|初诊|pre[- ]?op|pre[- ]?admission|initial (?:visit|assessment)/i.test(s)
  const parts = (s:string) => s.split(/(?<=[。；;]|[.!?](?=\s|$))/u).map(t=>t.trim()).filter(Boolean)
  const join = (v:string[]) => v.join(zh?'':' ')
  if (b.standardDescription && narrowSurgery(b.standardDescription)) {
    const clinical = parts(b.standardDescription).filter(s=>!narrowSurgery(s))
    if (clinical.length)
      b.standardDescription = join(clinical).replace(/[；;]$/, zh?'。':'.')
    else b.standardDescription = zh
      ? '医生会根据术前评估确定能否手术和适合的术式。'
      : 'The preoperative assessment helps the team decide whether to operate and which approach is appropriate.'
  }
  if (b.standardNote.startsWith(summary)) return
  const exclusions = parts(b.standardNote).filter(s=>excludes.test(s) && !narrowSurgery(s))
  const onlyMain = narrowSurgery(b.standardNote)
  const missing = evaluation.some(r=>!b.standardNote.includes(r.item.split(/[（(]/)[0].trim()))
  if (!onlyMain && !missing) return
  const complete = join([summary,...exclusions])
  if (complete.length>1200) return
  // Preserve genuine inclusion details that are not spelled out in a title.
  const detail = parts(b.standardNote).filter(s=>!narrowSurgery(s) && !excludes.test(s) &&
    /(?:麻醉|耗材|护理|床位|假体|implant|supplies|ana?esthesia|nursing|room)/i.test(s))
  const add = detail.filter(s=>{
    const labels = s.replace(/^(?:含|包括|包含|includes?\s+)/i,'').replace(/[；;。.]$/,'')
      .split(/、|，|和|与|及|,\s*|\s+and\s+/i).map(v=>v.replace(/手术操作/,'手术').trim()).filter(Boolean)
    return !labels.length || !labels.every(label=>services.some(item=>item.toLowerCase().includes(label.toLowerCase())))
  })
  b.standardNote = add.length && join([summary,...add,...exclusions]).length<=1200
    ? join([summary,...add,...exclusions]) : complete
  const pair = b.guide?.faq?.find(([q])=>/预算.{0,10}(?:含|包括|覆盖)|(?:预算|费用|估算).{0,9}包括|what.{0,30}(?:include|cover)/i.test(q))
  if (pair && complete.length<=380) pair[1]=complete
}

export function alignTreatmentCharges(report: GeneratedReport, lang: string) {
  if (lang !== 'zh' && lang !== 'en') return
  const { budget: b, world: w } = report.aning
  if (!b?.standard || !b.medical?.length || !w?.routes?.length) return
  const previous = b.planComparison
  compareSurgery(b, lang)
  comparisonScope(report, lang)
  if (previous && b.planComparison && previous!==b.planComparison && w.interpretation)
    w.interpretation = w.interpretation.map(line=>line===previous ? b.planComparison! : line)
  reconcileAlternative(report, lang)
  // Co-occurrence in a proposed pathway does not imply simultaneous
  // treatment. The heading and the comparison must use the billed supply.
  const replacements = new Map<string, string>()
  for (const line of b.medical) {
    // A boost cannot bring the cumulative fraction count below the base
    // count. Retain the documented base and separate boost of the same
    // course. Never turn the ambiguous target into an extra dose count.
    const boost =
      /\b(\d+) (?:base )?fractions? (?:plus|and|with) (?:an? )?(?:IMRT )?boost to (\d+) fractions?\b/i.exec(
        line.item,
      )
    if (
      boost &&
      Number(boost[2]) <= Number(boost[1]) &&
      /boost (?:is )?(?:counted|billed) separately/i.test(line.note) &&
      /\b(?:one|a single|the) (?:planned |full |complete )?course\b/i.test(line.note)
    ) {
      const previous = line.item
      line.item = previous.replace(boost[0], boost[1] + ' base fractions and a separate boost')
      line.note =
        'This estimate covers one course. Ask the radiation team how many boost fractions are planned in addition to the ' +
        boost[1] +
        ' base fractions.'
      replacements.set(previous, line.item)
      if (line.chartLabel && /\bboost to\b/i.test(line.chartLabel)) line.chartLabel = line.item
    }
    if (
      /化疗联合免疫治疗/.test(line.item) &&
      /免疫药(?:物)?另(?:列|计|收)/.test(line.note) &&
      b.medical.some((other) => other !== line && /免疫(?:治疗)?药/.test(other.item))
    ) {
      const previous = line.item
      line.item = previous.replace('化疗联合免疫治疗', '化疗')
      if (line.chartLabel && line.chartLabel.includes('免疫')) line.chartLabel = line.item
      // This is a single billed component, not a change to the clinical plan.
    }
  }
  if (b.alternative) {
    const label = b.alternative
    // For an assessment-only quote retain the fee under the actual service.
    // Do not imply that the drugs explicitly excluded from it are included.
    const review =
      /仅包?含|只含|covers only|only includes/i.test(b.alternativeNote) &&
      /药物另计|药费另计|medicines? (?:are )?(?:separate|extra)/i.test(b.alternativeNote)
    if (review && /评估与药物治疗|assessment and drug therapy/i.test(label)) {
      b.alternative = label
        .replace(/评估与药物治疗/g, /复查/.test(b.alternativeNote) ? '评估与复查' : '评估')
        .replace(
          /assessment and drug therapy/gi,
          /review|follow-up/i.test(b.alternativeNote) ? 'assessment and review' : 'assessment',
        )
      replacements.set(label, b.alternative)
    }
    if (!b.alternativeCny && /全程预算$|full course estimate$/i.test(label)) {
      b.alternative = b.alternative.replace(/全程预算$|\s*full course estimate$/i, '').trim() || label
      replacements.set(label, b.alternative)
    }
    if (
      b.alternativeDescription &&
      /放[化射]?疗|radiotherapy|chemoradiation/i.test(b.alternative) &&
      /选择不放疗替代|不做放疗来替代手术|declines? radiation instead/i.test(b.alternativeDescription)
    ) {
      const before = b.alternativeDescription
      b.alternativeDescription =
        lang === 'zh'
          ? '如果医生判断不适合手术或你不打算手术，可与放疗科和肿瘤内科结合分期及身体状况讨论这种方案。'
          : 'If surgery is unsuitable or you prefer to avoid it, ask the radiation and medical oncology teams about this option based on the stage and your general health.'
      replacements.set(before, b.alternativeDescription)
    }
  }
  const items = b.medical.filter((m) => m.cny && therapy.some((t) => t.term.test(m.item)))
  // A drug mentioned in a treatment path is not part of a surgical
  // subtotal unless that same drug has a priced amount. Reuse only the
  // priced procedures as the label, also for previously saved reports.
  const priced = b.medical.filter(m => m.cny)
  const pendingDrug = systemicTherapy.some(({term}) =>
    term.test(b.standard) && b.medical.some(m => !m.cny && m.billing!=='included' && term.test(m.item)) &&
    !priced.some(m => term.test(m.item)))
  if (pendingDrug && operationService.test(b.standard) &&
      priced.some(m => operationService.test(m.item))) {
    const replacementsForBill = priced.map(m => m.item.replace(
      /[（(](?:住院手术|含手术|含麻醉|自费渠道|按住院|inpatient surgery|incl(?:udes|uding) anaesthesia)[^()（）]*[）)]$/iu, ''
    ).trim())
    const title = Array.from(new Set(replacementsForBill)).join(lang==='zh' ? '、' : ' + ')
    if (title.length <= 300 && title !== b.standard) replacements.set(b.standard,title)
  }
  if (items.length === 1 && operationService.test(b.standard) && !pendingDrug) {
    const count = medicationMonths(items[0].item, items[0].note)
    const drug = therapy.find((t) => t.term.test(items[0].item))
    if (count && drug && drug.term.test(b.standard) && !quantity.test(b.standard)) {
      const title =
        lang === 'zh'
          ? b.standard.replace(
              /(?:，|、)?并(?:行|用)(?:术后)?(?:辅助)?(?:靶向|内分泌|免疫)(?:治疗|用药|药物)$/u,
              '和' + count + '个月的' + drug.zh,
            )
          : b.standard.replace(
              /\b(?:concurrent|concomitant) (?:adjuvant )?(?:targeted|endocrine|hormonal|hormone|immune) (?:treatment|therapy|medication)$/i,
              count === 1 ? 'one month of ' + drug.en : count + ' months of ' + drug.en,
            )
      if (b.standard !== title) replacements.set(b.standard, title)
    }
  }
  if (!b.alternativeCny && b.alternative && operationService.test(b.alternative)) {
    const title = b.alternative
      .replace(/[，,]术后(?:再)?按病理决定放疗[，,]并行(?:内分泌|靶向|免疫)治疗$/, '（术后治疗另评估）')
      .replace(
        /,? (?:postoperative )?radiotherapy (?:depending on|based on) pathology and concurrent (?:endocrine|targeted|immune) therapy$/i,
        ' (further treatment depends on pathology)',
      )
    if (title !== b.alternative) replacements.set(b.alternative, title)
  }
  if (replacements.size) {
    b.standard = replacements.get(b.standard) ?? b.standard
    b.alternative = replacements.get(b.alternative) ?? b.alternative
    const update = (s: string) => {
      for (const [from, to] of replacements) s = s.replaceAll(from, () => to)
      return s
    }
    for (const row of w.routes) {
      row.method = replacements.get(row.method) ?? row.method
      for (const k of ['tech', 'experience', 'outcome'] as const) if (row[k]) row[k] = update(row[k])
    }
    for (const country of report.countries ?? []) {
      for (const k of ['tech', 'service', 'prognosis'] as const)
        if (country[k]) country[k] = update(country[k])
    }
    for (const site of report.aning.team?.hospitals ?? [])
      for (const field of ['fit', 'reason', 'choiceSummary', 'wait'] as const)
        if (site[field]) site[field] = update(site[field])
    if (w.interpretation) w.interpretation = w.interpretation.map(update)
    if (b.reminders) b.reminders = b.reminders.map(update)
    if (b.patientReminders) b.patientReminders = b.patientReminders.map(update)
    for (const k of [
      'message',
      'costAdvice',
      'uncertainty',
      'planComparison',
      'alternativeDescription',
    ] as const)
      if (b[k]) b[k] = update(b[k])
    for (const pair of b.guide?.faq ?? []) {
      pair[0] = update(pair[0])
      pair[1] = update(pair[1])
    }
  }
}

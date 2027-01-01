import { caseFacts, conflictsWithLesionSite, referralSubject as clinicalSubject } from './caseFacts.js'
export { clinicalSubject }

// Keep each decision tied to the information that actually informs it.
// NCI breast treatment: /surgery/lumpectomy and /hormone-therapy.
// The proposed operation must also be in the request, not just in the estimate.
export function surgicalConsultation(need: string, history: ReturnType<typeof caseFacts>, lang: 'zh'|'en') {
  if (history.conflictingHistory || history.prior.includes('surgery') ||
      !history.requested.includes('surgery')) return
  if (history.reported.includes('breast_cancer') &&
      /保乳|lumpectomy|breast[- ]conserv/i.test(need) && history.requested.includes('endocrine'))
    return lang === 'zh'
      ? '国内乳腺外科可结合影像和活检评估能否保乳。内分泌用药要另看受体结果和绝经状态。'
      : 'A breast surgeon in China can assess breast conservation using your scans and biopsy. Receptor results and menopausal status inform the choice of hormone therapy.'
}

// Surgery and possible postoperative medication are different decisions.
// Keep conditional costs outside the initial bill until a supply is known.
export function operationDecision(need: string, service: string, history: ReturnType<typeof caseFacts>, lang: 'zh'|'en') {
  if (history.conflictingHistory || history.prior.includes('surgery') ||
      !history.requested.includes('surgery') || !operation.test(service) ||
      !history.requested.some(k => ['targeted','immune','chemotherapy','endocrine','radiation'].includes(k)) ||
      /新辅助|术前治疗|术前用药|neoadjuvant|before surgery|instead of surgery/i.test(need)) return
  const zh = lang === 'zh'
  if (history.reported.includes('breast_cancer') && /保乳|lumpectomy|breast[- ]conserv/i.test(service))
    return zh
      ? '如果术后发现切缘仍有癌细胞，可能需要再次手术。可请乳腺外科医生说明这会怎样影响费用和后续治疗时间。'
      : 'If cancer cells are found at the edge of the removed tissue, another operation may be needed. Ask the breast surgeon how this could affect cost and timing.'
  if (!/术后|切除后|adjuvant|post[- ]?operati|after (?:surgery|resection)/i.test(need)) return
  if (history.requested.includes('targeted') && history.markers.some(s=>/^EGFR/i.test(s)))
    return zh
      ? '如果接受手术，肿瘤科会结合术后病理和 EGFR 检测结果评估辅助靶向治疗，再按药物和用药时间估算后续开支。'
      : 'If you have surgery, your oncologist can review the pathology and EGFR results to assess targeted therapy. The medicine and treatment duration will affect the cost.'
  if (history.requested.includes('chemotherapy') && /切除|resection|whipple|ectomy/i.test(service))
    return zh
      ? '如果接受手术，术后病理和恢复情况会影响辅助化疗的选择和开始时间。可再请肿瘤科按方案和周期估算费用。'
      : 'After surgery, pathology and recovery can affect the choice and timing of chemotherapy. Ask the oncologist to estimate costs for the proposed regimen and number of cycles.'
}

const endocrine =
  /内分泌科|内分泌与代谢|血糖|糖尿病|甲亢|甲减|甲状腺|diabet|endocrinolog|thyroid|blood glucose/i
const malignancy =
  /癌|肿瘤|肉瘤|白血病|淋巴瘤|骨髓瘤|cancer|carcinoma|tumou?r|malignan(?:cy|t (?:tumou?r|mass|disease))|sarcoma|lymphoma|myeloma|leuk[ae]+mia|NSCLC/i
export function specialtySubject(text: string) {
  const s = clinicalSubject(text)
  if (!malignancy.test(s)) return s
  return s
    .split(/[，,;；。\n]/)
    .filter((c) => !endocrine.test(c) || malignancy.test(c))
    .join(' ')
}
export function metabolicReferral(text: string) {
  const s = specialtySubject(text)
  return (
    endocrine.test(s) &&
    (!malignancy.test(s) ||
      /内分泌科(?:就诊|会诊|评估)|评估血糖|manage (?:my )?diabetes|endocrinology consult/i.test(s))
  )
}
export const metabolicDepartment =
  /内分泌(?:与代谢|科)|糖尿病|血糖|代谢科|甲状腺(?:功能|疾病)|endocrinolog|diabet|blood (?:glucose|sugar)|thyroid (?:function|disease)/i
export const operation = /手术|切除|重建|surg(?:ery|ical)|resection|ectomy|operation|\bwhipple\b/i
const postop = /术后|切除后|post[- ]?operati|after (?:surgery|resection)|following (?:resection|surgery)/i
const radiation = /立体定向|放疗|照射|\b(?:SBRT|SABR|IMRT)\b|radiation|radiotherapy/i
export const lung = /肺(?:癌|腺癌|鳞癌|部肿瘤)|NSCLC|lung (?:adenocarcinoma|cancer|carcinoma)/i
// A hospital can contribute to a decision without performing the main
// procedure. Keep the listed department and give it a role within its remit.
export function specialtyQuestion(department: string, procedure: string, lang: 'zh'|'en') {
  if (!operation.test(procedure) || /外科|手术中心|surgical|surgery|surgeon/i.test(department)) return
  if (/肿瘤内科|癌内科|肿瘤药物|medical oncology|medical oncologist/i.test(department))
    return lang === 'zh'
      ? '可请肿瘤内科结合病理和分期，评估是否需要用药，以及用药和手术的先后顺序。'
      : 'Ask the medical oncologist how the pathology and stage affect the need for medicines and their timing in relation to surgery.'
  if (/放疗科|放射治疗科|radiation oncology|radiotherapy department/i.test(department))
    return lang === 'zh'
      ? '可向放疗科了解是否需要放疗，以及如何与手术安排衔接。'
      : 'Ask the radiation oncology team whether radiation is indicated and how it would fit around surgery.'
}

// Only the primary service can establish surgical intent. A diagnosis,
// a past operation or a secondary option alone cannot change the referral.
export function lungSurgicalVisit(disease: string, standard: string) {
  if (typeof standard !== 'string' || !standard.trim()) return false
  if (
    /非手术|未行手术|不能手术|不宜手术|不(?:做|考虑|接受)(?:手术|切除)|不能切除|不可切除|拒绝手术|术后复查|non[- ]?surgical|inoperable|unresectable|without surgery|not (?:a candidate for |eligible for )?surgery/i.test(
      standard,
    )
  )
    return false
  if (
    /^(?:既往|曾行|术后|post[- ]?operative|prior |history of )|(?:术后|切除后|手术后)(?:辅助|靶向|免疫|放疗|用药|化疗|康复)|(?:follow[- ]?up|therapy|treatment|review|surveillance|consultation) after/i.test(
      standard,
    )
  )
    return false
  // “确认可以耐受手术后，行…” is a preoperative decision. Only the
  // subsequent procedure, never a historical operation, establishes intent.
  const service = standard.replace(
    /^(?:经|由|待|如|若|在|完成|评估|确认)[^。；;，,]{0,58}?(?:能耐受|可耐受|适合|适宜|可以接受|符合|耐受)手术(?:以后|之后|后)[、，,:：\s]*(?:再行|拟行|行|再做|进行|可行|安排)?(?=[^。；;，,]{0,30}(?:肺叶|肺段|肺楔形|肺切除|胸腔镜))/u,
    '',
  )
  const primary = service.split(
    /术后|切除后|手术后|post[- ]?operative|after (?:lung )?(?:surgery|resection|lobectomy)/i,
  )[0]
  // The clinical title may describe only an imaging finding. The requested
  // pulmonary resection itself identifies the organ, not the diagnosis.
  const serviceTarget = clinicalSubject(primary)
  if (/肺(?:叶|段|楔形)?切除|肺(?:上|中|下)叶切除|\bpneumonectomy\b|\b(?:pulmonary|lung) (?:lobectomy|resection|segmentectomy)\b/i.test(serviceTarget))
    return true
  const target = [clinicalSubject(typeof disease === 'string' ? disease : ''), serviceTarget].join(' ')
  if (!lung.test(target) && !/肺(?:部|[上中下]叶)?(?:肿瘤|结节|恶性|肿块|占位|病灶)|\b(?:lung|pulmonary|(?:upper|middle|lower) lobe) (?:nodule|tumou?r|mass|lesion)\b/i.test(target))
    return false
  return /胸外科|胸腔镜.{0,15}(?:手术|切除)|肺.{0,10}(?:切除|手术)|手术切除|肺叶切除|肺段切除|根治性?切除|^手术(?:治疗|评估)|lobectomy|pneumonectomy|lung (?:surgery|resection)|thoracic surg|segmentectomy|(?:VATS|pulmonary|surgical|wedge) resection/i.test(
    primary,
  )
}
// Review all statements about a primary lung lesion, including a comparison
// sentence that also mentions surgery. Metastasis treatment is a separate
// decision, as is a statement explaining why the procedure was not selected.
export function unsupportedLungOption(value: string, history: string) {
  if (
    !value ||
    !/立体定向(?:体部|放疗|放射)|\b(?:SBRT|SABR)\b|stereotactic (?:body |ablative )?radio(?:therapy|surgery)/i.test(
      value,
    ) ||
    /转移灶|脑(?:转移|病灶)|metastatic lesion|brain|not (?:recommended|suitable)|不适(?:用|合)|不推荐|不建议/i.test(
      value.replace(/不适合手术|not suitable for surgery/gi, ''),
    )
  )
    return false
  const positive = clinicalSubject(history)
  return (
    lung.test(positive) &&
    (/N[1-3]/.test(caseFacts(history).tnm.join(' ')) ||
      /(?:\b|T[0-4][a-c]?)N[1-3]|肺门淋巴结转移|纵隔淋巴结转移|node[- ]positive/i.test(positive))
  )
}
export function invalidAlternative(alt: string, history: string) {
  if (!alt) return false
  const facts = caseFacts(history)
  if (conflictsWithLesionSite(alt, facts.pancreaticSite)) return true
  const operated = facts.prior.includes('surgery') && !facts.conflictingHistory
  const standalone = alt.replace(
    /(?:手术后|术后|切除后|非手术|不手术|post[- ]?operative|after (?:surgery|resection)|non[- ]?surgical)/gi,
    '',
  )
  if (operation.test(standalone)) return false
  if (
    !operated &&
    postop.test(alt) &&
    radiation.test(alt) &&
    /加|联合|配合|结合|\+|\b(?:with|plus|and)\b/i.test(alt)
  )
    return true
  return unsupportedLungOption(alt, history)
}
export function isNextPhase(primary: string, alt: string) {
  return (
    operation.test(primary) &&
    !postop.test(primary) &&
    postop.test(alt) &&
    /辅助|化疗|内分泌|放疗|adjuvant|therapy|radiation/i.test(alt) &&
    !operation.test(alt.replace(/手术后|切除后|after (?:surgery|resection)/gi, ''))
  )
}
// Use one vocabulary for both the qualitative answer and its study citation.
export const prognosisQuestion =
  /预后|生存|治愈|prognosis|survival|outlook|chance of cure|goal of treatment for early disease/i
export function stageOneNpc(text: string) {
  const s = text.normalize('NFKC')
  if (
    /排除.{0,5}(?:I|1|一)期|不是.{0,5}(?:I|1|一)期|not stage (?:1|I)\b|疑似|尚未分期|分期不明|stage unknown/i.test(
      s,
    )
  )
    return false
  return (
    /鼻咽|nasopharyn|\bNPC\b/i.test(s) &&
    /(?:^|[^I1])(?:I|1|一)期|stage\s*(?:I|1)\b|T1\s*N0\s*M0/i.test(s) &&
    !/(?:II|III|IV|[二三四234])期|stage\s*(?:II|III|IV|[234])\b|T[234]|N[123]|M1|复发|recurren/i.test(s)
  )
}

type DraftOption = {
  standard: string
  alternative: string
  alternativeNote: string
  alternativeCny: [number, number] | null
  alternativeBasis?: 'independent' | 'basePlus' | 'variable'
  alternativeDescription?: string
  planComparison?: string
}

// Resolve an over-broad visit label using the actual billable scope. Merely
// discussing a report is different from ordering a new test or rereading slides.
const visitAdditions = [
  /病理(?:切片)?(?:会诊|复阅|复核)|(?:切片|原片)(?:会诊|重读|复阅)|(?:pathology|slide|specimen) (?:re[- ]?review|review|consultation)/i,
  /多学科(?:会诊|讨论)|\bMDT\b|multidisciplinary (?:review|consultation)|tumou?r board/i,
  /(?:新做|补做|加做|新增|额外)(?:影像|化验|检查|检测)|(?:new|further|additional|repeat) (?:tests?|scans?|imaging)/i,
  /(?:制定|制订|设计)(?:放疗|治疗)计划|(?:radiation |treatment )planning/i,
]
// The specialty may precede a visit, including names not in our directory.
// A treatment mentioned as the subject of that visit is not a billed drug.
export const visitUnit = /(?:一次|按次|单次|一场)(?:[\p{Script=Han}]{0,12}(?:专科|门诊|科|中心)|多学科|联合|医生|专家)?(?:会诊|初诊|问诊|面诊|就诊|咨询|门诊|诊查)|\b(?:one|a single|per|single|a) (?:[\p{L}-]+ ){0,4}(?:consultation|visit|meeting|discussion)\b/iu
export function alignVisitInclusions(b: DraftOption, locale: string) {
  if (!['zh', 'en'].includes(locale) || !b.alternative || !b.alternativeNote) return
  const parsed = /^([^（()）\n]+?)\s*[（(]\s*(?:包?含|包括|including\b|includes?\b|with\b)([^（）()]+)[）)]$/iu.exec(b.alternative)
  if (!parsed || !/初诊|专科(?:门诊|问诊)|consultation\b|specialist visit\b/i.test(parsed[1])) return
  const clauses = b.alternativeNote.split(/[；;。]|(?<=\.)\s+|[，,]\s*(?=不含|未含|不包括|不包含|不计入|若|如|除|exclud|but\b|if\b|without|not includ)/iu)
  const separate = (s: string) =>
    /不含|不包括|不包含|未含|未包含|不计入|另计|另收|另付|单独收|exclud|not included|does not include|separately|extra (?:fee|charge)/i.test(s)
  if (!visitAdditions.some(service => service.test(parsed[2]) &&
    clauses.some(s => separate(s) && service.test(s) &&
      !/(?:不另收|不另计|无需另付|at no extra|not charged separately)/i.test(s)))) return

  const previous = b.alternative
  b.alternative = parsed[1].trim()
  // Retain an independent per-visit estimate only if both the billing note
  // and the unit support that narrower service. Never redistribute a package.
  const priceScope = b.alternativeNote + ' ' + (b.planComparison || '')
  if (b.alternativeBasis !== 'independent' || !visitUnit.test(priceScope) ||
      !/(?:含|包括|仅计|仅收)(?:一次)?(?:[\p{Script=Han}]{1,10}科)?(?:初诊|门诊|问诊|诊查)|(?:includes?|covers?|for) (?:one |a single )?(?:[\p{L}-]+ ){0,4}(?:visit|consultation)/iu.test(b.alternativeNote)) {
    b.alternativeCny = null
    b.alternativeBasis = 'variable'
  }
  const zh = locale === 'zh'
  b.alternativeDescription = zh
    ? '初诊时可以先和专科医生讨论已有报告，了解还缺哪些资料，再决定下一步。'
    : 'At the first visit, discuss your existing reports with the specialist and agree on what else is needed before deciding on care.'
  b.planComparison = zh
    ? '初诊先讨论现有资料和就医选择。需要另约的检查、会诊或治疗，费用与初诊分开。'
    : 'The first visit covers your records and care options. Tests, consultations or treatment booked separately have their own fees.'
  return previous
}

export const consultationBeforeSurgery = {
  zh: {
    title: '手术前专科评估与资料复核',
    note: '仅包括一次专科初诊时查看已有资料。新检查、住院和手术另计。',
    included: '上面的手术预算已包含这次初诊费。',
  },
  en: {
    title: 'Preoperative specialist consultation and records review',
    note: 'One specialist visit to discuss existing records. New tests, admission and surgery are separate.',
    included: 'The surgical budget above already includes this visit.',
  },
} as const

// A consultation is a separate service. It never inherits the price of a
// discarded intervention. Do this BEFORE requesting regional comparisons.
// If the primary itself is incompatible the draft must still fail review.
export function separateReviewOption(b: DraftOption, history: string, locale: string) {
  if (
    !['zh', 'en'].includes(locale) ||
    !invalidAlternative(b.alternative, history) ||
    invalidAlternative(b.standard, history) ||
    !operation.test(b.standard)
  )
    return false
  const zh = locale === 'zh'
  const visit = consultationBeforeSurgery[zh ? 'zh' : 'en']
  b.alternative = visit.title
  b.alternativeNote = visit.note
  b.alternativeCny = null
  b.alternativeBasis = 'independent'
  b.alternativeDescription = zh
    ? '如果尚未决定手术，可以先带影像和病理报告咨询，了解哪些结果会影响手术选择。'
    : 'If surgery is undecided, take your scans and pathology reports to ask what would change the decision.'
  b.planComparison = zh
    ? '可以先请专科判断能否手术，再决定是否安排住院。手术预算以医生确认适合手术为前提。'
    : 'A consultation can clarify whether surgery is an option before you plan an admission. The surgical budget applies only if the team confirms suitability.'
  return true
}

// The billed duration is explicit. Follow-up intervals, assessment of
// eligibility, testing and prices per month are not a dispensed supply.
export function medicationMonths(item: string, note = '') {
  if (
    !/药(?:物|品|费|量)?|用药|medication|drugs?|tablets?|capsules?/i.test(item) ||
    /评估|检测|测试|咨询|复查|随访|assessment|testing|consultation|follow[- ]?up/i.test(item)
  )
    return
  const text = item.normalize('NFKC')
  // A range, a refill interval or a unit price cannot establish the quantity supplied.
  if (
    /(?:每个?月|按月|每月|月均|第[一二三四五六七八九十\d]+个?月|per month|monthly|\/month|(?:\d|[一二两三四五六七八九十])(?:个?月|[ -]?months?)?\s*(?:到|至|[-–~—/]|to)\s*(?:\d|[一二两三四五六七八九十])|(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven)\s*(?:-|–|to|or)\s*(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b)/i.test(
      text,
    )
  )
    return
  const months = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二']
  const names = [
    'one',
    'two',
    'three',
    'four',
    'five',
    'six',
    'seven',
    'eight',
    'nine',
    'ten',
    'eleven',
    'twelve',
  ]
  const period = text.match(
    /(?<![\d一二三四五六七八九十至到–~-])(1[0-2]|[1-9]|十[一二]?|[一二两三四五六七八九])个?月(?![\d至到–~-])|\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|1[0-2]|[1-9])[ -]months?\b/i,
  )
  if (period) {
    const unit = (period[1] || period[2]).toLowerCase().replace('两', '二')
    return Number(unit) || months.indexOf(unit) + 1 || names.indexOf(unit) + 1
  }
  if (
    /首月|first[ -]month/i.test(text) ||
    /^(?:按|约|含)?(?:首月|[一1]个?月(?:量|药|用|费用|疗程))|^(?:a |includes? )?(?:first|one|1)[ -]month(?:'s)? supply/i.test(
      note,
    )
  )
    return 1
}

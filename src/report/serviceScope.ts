import { caseFacts, conflictsWithLesionSite, declinedTreatment, surgicalProcedure } from './caseFacts.js'
import { insuredAmount } from './pricing/selfPay.js'
import { asksForRemoteReview, priceTerms, selfPayQuestion } from './patientQuestions.js'
import { conditionalCharge } from './pricing/visitItems.js'
import { implantPlacement, lowerArchOnly, upperImplantService, upperProcedure, edentulousSite, extraction } from './implantSite.js'
import type { z } from 'zod'
import type { estimate } from './aningBudget.js'
import type { Evidence } from './pricing/catalog.js'
type Estimate = z.infer<typeof estimate>

export { lowerArchOnly }

// A quote expressly limited to assessment may cover pre-operative tests,
// but not the surgery or the hospital episode. Apply this same distinction
// before accepting a draft and when projecting an archived quote.
export function excludesIntervention(note: string) {
  return /仅评估不含治疗|仅评估口径|仅含评估与筛查|仅含评估复核|(?:assessment|evaluation|consultation) only|excludes? (?:surgery|treatment)(?=$|[.,;]| and )|tratamento excluído|sem (?:cirurgia|tratamento)|apenas avaliação|hanya (?:evaluasi|penilaian)|tidak termasuk (?:tindakan|operasi|pembedahan|rawatan)(?=$|[.,;]| dan )|penilaian sahaja/i.test(note)
    && !/治疗情景含|含治疗实施|含手术费/.test(note)
}
export function interventionCharge(item: string) {
  if (/术前|适配|会诊|咨询|评估|计划|pre[ -]?op|fitness|consultation|review of|assessment|planning|avaliação|pré-operat|penilaian|evaluasi|konsultasi|pra[- ]?(?:operasi|pembedahan)/i.test(item)) return false
  return operationCharge(item) || /切除|手术费|术中|术后|植体植入|治疗实施|固定修复体|放疗全疗程|照射治疗|细胞制备|回输|intraoperative|postoperative|implant placement|cell infusion|irradiation|mastectomia|admissão cirúrgica|internação|perioperatóri|pós-alta|pós-operat|lobektomi|mastektomi|operasi|pembedahan|rawat inap|penginapan hospital|\bCABG\b/i.test(item)
}

export const outpatientCharge=/初诊|初次门诊|首次门诊|专家诊查|门诊诊查|\b(?:initial|first|outpatient|specialist) (?:specialist )?(?:consultation|visit|assessment)\b/i
export const groupConsultation=/多学科会诊|多学科讨论|\bMDT\b|multidisciplinary (?:consultation|meeting|review)/i
export const operationService=/手术|切除|置换术|减压术|内固定术|搭桥术|移植术|\b(?:surgery|operation|resection|arthroplasty|[a-z]+ectomy|fusion|bypass|transplant(?:ation)?)\b/i
export const hospitalStay=/住院|围手术期|床位|\b(?:inpatient|hospital (?:stay|admission)|ward (?:care|fees?))\b/i
const combined=/初诊.{0,12}(?:和|含|及|与|加|后|\+|＋)(?:实施|进行|安排)?(?:治疗|手术|切除|住院)|(?:visit|consultation) (?:with|and|plus|followed by) (?:the )?(?:operation|surgery|treatment|admission)/i
export function visitHeading(title:string) {
  const text=title.replace(/(?:（[^（）]*）|\([^()]*\))\s*$/,'').trim()
  return (outpatientCharge.test(text)||groupConsultation.test(text)) && !combined.test(title) &&
    !includesTreatment(title) && !operationService.test(text) && !hospitalStay.test(text)
}

// Classify a visit for the patient's comparison. A trailing description of
// eligibility or excluded care does not turn the visit into a procedure.
// This does not authorize using a consultation tariff for the full label.
export function consultationOption(title: string) {
  if (!title) return false
  const scoped = title.replace(/(?:手术|治疗)(?=(?:适应证|适用性|可行性|耐受性)评估)/gu,'')
    .replace(/\b(?:surgical|surgery) (?=(?:fitness|eligibility|feasibility) assessment\b)/gi,'')
  if (visitHeading(scoped)) return true
  const head = title.split(/[，,：:；;（(]/,1)[0].trim()
  if (head === title.trim() || !visitHeading(head)) return false
  const description = title.slice(head.length)
  if (/(?:含|包括|加做|加上|随后|同时|实施|安排)(?:一次)?(?:手术|治疗|切除|化疗|住院)|(?:including|includes?|plus|followed by|with) (?:surgery|admission|treatment|chemotherapy)/i.test(
    description.replace(/(?:未|不)(?:含|包括|包含)|(?:excluding|not including|does not include)\b/gi, ''),
  )) return false
  return /(?:用于|面诊|医生|专科)(?:评估|复核|讨论|确认)|(?:讨论|评估|商讨).{0,28}(?:治疗|术式|手术|用药|方案)|\b(?:review|discuss|assess|consider)(?:ing)?(?: the)? (?:surgery|treatment|therapy|chemotherapy|medication)\b|(?:手术|治疗)适应证|判断.*适应证|不(?:含|包括|包含)(?:手术|治疗|住院)|(?:to (?:assess|discuss|review)|excludes?|without|not including) (?:the |your )?(?:surgery|surgical|treatment|hospital|eligibility|suitability|records)/i.test(description)
}

export function procedureAndVisit(standard: string, alternative: string, locale: string) {
  if (!operationService.test(standard) || !consultationOption(alternative) ||
      groupConsultation.test(standard) || groupConsultation.test(alternative) ||
      consultationOption(standard) || /术后(?:复诊|随访|复查|辅助)|post[- ]?operative (?:follow|review|adjuvant)/i.test(standard))
    return
  if (locale === 'zh')
    return '初诊时，专科医生会看现有检查，判断能否手术、是否需要补查。手术预算只适用于医生确认可以手术的情况，术式和住院时间会影响费用。'
  if (locale === 'en')
    return 'A specialist visit helps determine whether surgery is an option and what further tests you might need. The surgical estimate applies if the team recommends surgery. The procedure and hospital stay affect the cost.'
}

// A visit can include discussion of an existing scan. Ordering a scan
// or pre-operative tests goes beyond a consultation alone.
export function consultationOnly(title: string) {
  const service = (title || '').trim().replace(/(?:\s*[（(](?:仅评估|assessment only)[）)])$/i, '')
  if (/加做|另含|和检查|及检查|加检查|含检查|\s[+＋]\s|\b(?:plus|with tests?|and tests?)\b/i.test(service)) return false
  return /^(?:仅|只)(?:做|含|限|计)?(?:门诊|专科|国际|专家|多学科|第二意见|远程)*(?:问诊|初诊|会诊|咨询|门诊)(?:费)?$|(?:初诊|会诊|门诊)[（(· ]*仅(?:问诊|咨询)[）)]?$|\b(?:consultation|initial visit|second[- ]opinion|office visit|specialist visit)[ -]only$|^only (?:an? )?(?:initial |specialist )?consultation$/i.test(service)
}

export function visitCharge(item: string) {
  if (/(?:[+＋]\s*|另加|加做|含|及|与)(?:新开|新增|基础)?(?:影像检查|化验|血检|抽血|心电图)|(?:[+＋]\s*|\b(?:with|plus|and|including)\s+)(?:new\s+|baseline\s+)?(?:blood tests?|lab tests?|imaging tests?|scans?|laboratory tests?|(?:CT|MRI) scan)\b(?!\s+review)/i.test(item)) return false
  if (interventionCharge(item) || /(?:新增|加做|补做|复查)(?:影像|检查|化验|血检|CT|MRI)|术前(?:麻醉|心肺|检查)|\b(?:new|repeat) (?:scan|test|imaging|CT|MRI)|\bpre[- ]?op\w* (?:testing|an[ae]+sthe|clearance)/i.test(item)) return false
  return /会诊|门诊|初诊|问诊|诊查|挂号|查体|病历|复核|阅片|读片|解读|意见|咨询|\b(?:consult(?:ation)?|visit|appointment|review|exam(?:ination)?|second[- ]opinion|report discussion|registration|MDT)\b/i.test(item)
}

// A procedure can be the subject of a consultation. Determine the service
// from the actual lines, including unpriced treatment lines, before using
// a title for cross-country prices. An explicit exclusion of one procedure
// (e.g. surgery) does not exclude a different one (e.g. irradiation).
type PricedStage = {
  standard: string
  standardNote?: string
  medical: {item:string; cny?:unknown}[]
}
const assessmentItem = /(?:专科|医生|初诊|就诊|门诊|诊查|评估|复核|会诊|阅片|检查|咨询|影像|化验|核磁|报告|超声|采血|抽血|切片|病理|根尖片|分期|筛查|检测|心电图|血常规|设计|第二(?:诊疗)?意见)|\b(?:visit|assessment|review|opinion|consultation|evaluation|imaging|blood|ultrasound|workup|scans?|tests?|diagnostics?|pathology|ECG|staging|radiographs?|X-ray|laboratory|labs?|planning)\b|(?:CBCT|\bCTA?\b|MR[AI]|PET|DICOM)/i
const assessmentLabel = /(?:评估|检查|复核|初诊|门诊|会诊|咨询|复阅|阅片|筛查|体检|第二(?:诊疗)?意见)|\b(?:workup|assessment|evaluation|opinion|review|consultation|visit|diagnostics?|planning|screening)\b/i
const procedureLabel = /切除|置换|减压|融合|内固定|手术|植入|种植|修复|疗程|介入|放疗|化疗|回输|移植|消融|治疗|激光矫正|搭桥|正畸|矫治|根治术|\b(?:surgery|operation|procedures?|treatment|therapy|radiotherapy|chemotherapy|irradiation|removal|replacement|reconstruction|ablation|resection|implants?|implantation|infusion|transplant(?:ation)?|restoration|bypass|fusion|fixation|grafting|decompression|excision|arthroplasty|[a-z]+ectomy|CAR[- ]?T|IMRT|SBRT|CABG|PCI|all[- ]on[- ]\d+)\b/i
const excludesCare = /不含(?:[^，；。]{0,20}(?:、|或|及|和))?(?:手术|植体|种植体|治疗|治疗费|疗程|回输|放疗|药物)|(?:仅|只)(?:含|限|做|计)(?:初诊|门诊|评估|检查|复核)|\b(?:excludes?|excluding|without|no|does not include) (?:any |the |definitive |actual )?(?:surgery|treatment|therapy|intervention|implant placement|procedure|infusion)\b|\b(?:consultation|review|assessment|opinion|evaluation)[ -]only\b/i
function diagnosticItem(item:string) {
  if(!assessmentItem.test(item) || includesTreatment(item))return false
  // Pre-treatment blood tests and pretreatment imaging are diagnostics.
  const service=item.replace(/\bpre[- ]?(?:surgery|treatment|operative|op)\b/ig,'')
  return !coreTreatment(service) &&
    (!procedureLabel.test(service) || assessmentLabel.test(service) || /术前|术后|适应证|eligibility|candidacy/i.test(item))
}
export function assessmentLinesOnly(b: PricedStage) {
  if(!b.medical?.length || !b.medical.every(r=>diagnosticItem(r.item)))return false
  const note=b.standardNote||''
  return !includesTreatment(note) && (excludesCare.test(note) || assessmentLabel.test(b.standard) ||
    /第二(?:诊疗)?意见|second[- ]opinion|专科评估|专科复核|影像复核|assessment|consultation|diagnostic (?:workup|tests)/i.test(note) ||
    b.medical.some(r=>/第二(?:诊疗)?意见|second[- ]opinion/i.test(r.item)))
}

export function procedureExcludingCare(title:string,note?:string) {
  return procedureLabel.test(title) && !assessmentLabel.test(title) &&
    /(?:不含|不包括|不涉及)(?:任何)?治疗(?!期间|后的|相关)|\b(?:excludes?|without|no|excluding|does not include) (?:any |definitive |the )?treatment\b/i.test(note||'') &&
    !includesTreatment(note||'')
}

// A heading ending in "evaluation" cannot stand for an intervention if
// both the charged lines and the description explicitly cover delivery.
export function treatmentLabel(b: PricedStage) {
  const title=(b.standard||'').trim()
  const name=title.replace(/(?:的?评估(?:场景|情景|方案|预算|估算)?|\s+(?:assessment|evaluation)(?: (?:scenario|estimate|only))?)$/i,'').trim()
  if(!name || name===title || !procedureLabel.test(name) ||
    (assessmentLabel.test(name) && !procedureLabel.test(name.split(/[、+，与及]/).at(-1)!)) ||
    /(?:术前|适应证|资格|能否|是否|(?:can|before|eligibility|suitability|candidacy)(?: for)?)$/i.test(name) ||
    !b.medical?.some(r=>r.cny && !/(?:术前|术后|适应证|检查|评估|咨询|复核|计划|定位|pre[- ]?(?:op|treatment)|consult|review|assessment|planning|follow[- ]?up)/i.test(r.item) &&
      (coreTreatment(r.item) || /基台与固定修复|固定修复体/.test(r.item))))return
  return name
}

export function stageMismatch(b: PricedStage) {
  if(assessmentLinesOnly(b) && procedureLabel.test(b.standard) && !assessmentLabel.test(b.standard))return 'assessment'
  if(treatmentLabel(b))return 'treatment'
}

export function inconsistentScope(x: Pick<Estimate, 'standard' | 'standardNote'> & {medical: {item: string; cny?: unknown}[]}) {
  if (stageMismatch(x)) return true
  if (consultationOnly(x.standard) && x.medical.some(row => !visitCharge(row.item))) return true
  if (excludesIntervention(x.standardNote) && x.medical.some(row => row.cny && interventionCharge(row.item))) return true
  // An assessment cannot bill an operation its own scope explicitly rules out.
  // Rebuild the estimate, rather than just rewriting the exclusion to fit the sum.
  if (excludedTerms(x.standardNote).some(term => surgeryCategory.test(term)) &&
      x.medical.some(row => Array.isArray(row.cny) && operationCharge(row.item))) return true
  const evaluation =
    /仅评估不含治疗|(?:仅含|只含|仅包括|仅限|只做|仅做|仅为|仅计)[^。；，,;]{0,15}(?:评估|检查|初诊)(?!、(?:植入|手术|治疗)|与治疗|及手术)|(?:assessment|evaluation|consultation)[ -]only/i
  const surgery =
    /手术|植体植入|种植体植入|照射|全疗程|细胞制备|回输|输注|制剂|细胞产品|化疗费|融合术|置换术|surgery|implant placement|irradiation|infusion|cell (?:product|manufactur)|arthroplasty/i
  const statedTreatment =
    /含[^。；;]{0,24}(?:、|与|及)(?:手术|植入|治疗|固定修复|回输|制剂|照射)/.test(
      x.standardNote.replace(/不含[^。；;]*/g, ''),
    )
  return (
    ((evaluation.test(x.standardNote) && !statedTreatment) ||
      (/第二诊疗意见评估$|仅评估$|assessment only$|second opinion only$/i.test(x.standard) &&
        !/治疗|手术|置换|放疗|种植|treatment|surgery/i.test(x.standard))) &&
    x.medical.some(
      (r) => surgery.test(r.item) && !/评估|检查|咨询|assessment|consultation/i.test(r.item),
    )
  )
}

// Alternative procedures must not both contribute to the base sum. Combined
// operations can have a single charge, implants and ancillary fees remain separate.
export function conflictingProcedures(rows: Estimate['medical']) {
  const procedures = rows.filter(
    (r) =>
      r.cny &&
      !/检查|评估|耗材|器械|植入物|假体|麻醉|术后|康复|药品|影像|assessment|implant|device|aftercare|rehab/i.test(
        r.item,
      ),
  )
  const fusion = /融合|fusion|TLIF|PLIF/i
  const decompression = /椎间孔镜|微创减压|椎管减压|discectomy|decompression/i
  const robotic = /机器人|robot/i
  const beam = /重离子|carbon[ -]?ion|heavy[ -]?ion/i
  const separate = (a: RegExp, b: RegExp) =>
    procedures.some((r) => a.test(r.item) && !b.test(r.item)) &&
    procedures.some((r) => b.test(r.item) && !a.test(r.item))
  if (separate(fusion, decompression)) return true
  if (separate(beam, /质子|proton/i)) return true
  return [/髋|hip/i, /膝|knee/i].some((joint) => {
    const replacements = procedures.filter(
      (r) =>
        joint.test(r.item) &&
        /置换|replacement|arthroplasty/i.test(r.item) &&
        !/加收|附加|增量|辅助费|surcharge|add.on/i.test(r.item),
    )
    return (
      replacements.some((r) => robotic.test(r.item)) &&
      replacements.some((r) => !robotic.test(r.item))
    )
  })
}
// Restrict negation to its clause. A previous course or a request to
// exclude the treatment price cannot establish a second billable scenario.
const excludedPrice = /(?:不要|不问|无需|不需要|不含|不考虑|不估|不包括|不想了解|不打算).{0,14}(?:治疗|手术|疗程|放疗|药品)|\b(?:not|no|without|exclude|excluding|do not|don't|não|sem|jangan|tidak|tanpa|bukan)\b[^,.?!;]{0,58}\b(?:surgery|procedure|treatment|therapy|radiation|operation|cirurgia|tratamento|operasi|pembedahan|rawatan|pengobatan|terapi)\b/i
const reviewOnly = /(?:仅|只)(?:想|需|做|咨询|考虑|了解|要|先){0,3}(?:复核|检查|评估|咨询(?=费|医生|多少钱|价格|[。？、；，\s]|$)|初诊|会诊)|(?:evaluation|assessment|consultation|review)[ -]only|only (?:an? )?(?:evaluation|assessment|consultation|review)|(?:apenas|somente) (?:a )?(?:consulta|avaliação)|(?:consulta|avaliação) apenas|hanya (?:untuk )?(?:konsultasi|evaluasi|penilaian)|(?:evaluasi|penilaian|konsultasi) (?:saja|sahaja)/i
const visit = /门诊|会诊|初诊|咨询|评估|复核|consultation|second opinion|review|assessment|evaluation|avaliação|consulta|konsultasi|evaluasi|penilaian/i
const treatment = /细胞回输|细胞产品|细胞制剂|CAR[ ‐‑-]?T\b|infusão|infus (?:sel|CAR)|手术|治疗|疗程|置换|输注|种植|放疗|化疗|减压术|\b(?:surgery|operation|treatment(?! planning)|therapy|decompression)\b|radiotherapy|chemotherapy|immunotherapy|cirurgia|tratamento|operasi|pembedahan|rawatan|pengobatan|terapi/i
const historical = /术后|没(?:有)?(?:动|做|接受|进行)过?(?:手术|治疗|放疗|化疗|活检)|曾(?:经)?(?:做|行|接受|完成)|做过|已(?:经)?(?:接受|行|做|完成)|既往(?:曾|有|行|接受|做|手术|治疗)|(?:尚未|未曾?|从未|没(?:有)?)(?:接受|进行|做|行)?(?:手术|治疗|放疗|化疗)|(?:手术|治疗|放疗|化疗)后|\b(?:I|she|he|we|they|patient) (?:have |has |had )?(?:already )?(?:had|underwent|received|completed)\b|(?:prior|previous|already (?:had|underwent)|last year|(?:was|were) (?:performed|completed)|(?:months?|years?) ago|sebelumnya|sebelum ini)\b|(?:after|após) (?:surgery|treatment|radiotherapy|chemotherapy|cirurgia|tratamento)/i
const purposeOnly = /(?:consultation|opinion|review|assessment|evaluation) (?:about|for|of|to discuss|on whether) [^,.;]{0,40}(?:therapy|treatment|surgery|an? [a-z]+ectomy|[a-z]+ectomy|resection|whipple|transplant|replacement)|(?:治疗|手术|切除术?|置换术?)(?:前|的)?(?:评估|复核|会诊)(?:费|价格)|(?:avaliação|consulta) (?:sobre|para) (?:a |o )?(?:cirurgia|tratamento)|(?:konsultasi|penilaian|evaluasi) (?:untuk|tentang) (?:operasi|pembedahan|rawatan|pengobatan)/i
const priceQuestion=(s:string)=>priceTerms.test(s)||selfPayQuestion.test(s)
function pricesTreatment(clause: string) {
  const procedure = clause.replace(purposeOnly, '').replace(/(?:opinion|assessment|consultation|avaliação|consulta|penilaian|konsultasi|evaluasi) (?:on|for|about|para|sobre|untuk|tentang) CAR[ ‐‑-]?T\b/gi, '')
  return treatment.test(procedure) || surgicalProcedure.test(procedure) || implantPlacement.test(procedure) || /修复|移植|全程|\b(?:transplant|radiation|radiotherapy|IMRT|SBRT)\b/i.test(procedure)
}
export function positiveRequests(text: string) {
  const proposed=/术后/.test(text) && caseFacts(text).requested.includes('surgery')
  // Split a denial/history followed by a new request, including a
  // punctuation-free change from past to future within one sentence.
  return text
    .replace(/(?<=[\u3400-\u9fffA-Za-z0-9)])(?<!不|没|不再|没有)(?=(?:想(?:来|在|做|问|接受|了解|咨询|知道|确认)|希望|打算|拟行|考虑做))/gu,'。')
    .replace(/(?<!\bnot|n['’]t)\s+(?=(?:and |but )?(?:now )?(?:(?:i|we|he|she) )?(?:want(?:s)?|would like|(?:am |is )?considering|plan(?:s|ning)?|hope(?:s)?) (?:to )?(?:ask|have|get|undergo|seek|visit|discuss|know|learn|come|travel|an? )\b)/gi,'.')
    .split(/[.。！？!?;；\n]|[,，]\s*(?=not |no |without |não |bukan |tidak |(?:先|暂时|目前|这次|暂)?不|但|but |if |希望|想|考虑|拟|打算|请?问|现(?:在)?准备|(?:也|还)?没(?:有)?(?:动|做|接受)|(?:手术|治疗|放疗|化疗)(?:费用|要花))/i)
    .filter(s => !declinedTreatment.test(s) && !excludedPrice.test(s) &&
      !historical.test(proposed?s.replace(/([及和与并、])术后(?=辅助|化疗|靶向|内分泌|放疗|用药|治疗|康复)/g,'$1'):s) &&
      !/排除|不(?:含|做|考虑|包括|要.{0,5}(?:算|计|含))|(?:without|exclude|excluding|sem|não incluir|tanpa|jangan|tidak termasuk)\b/i.test(s))
}

// Detect two explicitly requested *prices* before interpreting "assessment only".
// A prior operation, an exclusion or "separate travel costs" is not a second quote.
export function separateVisitAndTreatment(text: string) {
  const request = text.normalize('NFKC').replace(/\s+/g, ' ')
  const split = /分开|分别|分列|两种(?:情况|情景|方案)|单独估|separate(?:ly)?|separad[ao]s?|à parte|terpisah|pisahkan|berasingan|asingkan/i
  if (!visit.test(request) || !priceQuestion(request) || !split.test(request)) return false
  return positiveRequests(request).some(s => pricesTreatment(s) && (priceQuestion(s) ||
    (split.test(s) && visit.test(s) && !/交通|生活费|travel|transport|acomodação|penginapan/i.test(s))))
}

// A negative treatment history is not a request to exclude treatment. Read
// the intended service and its price question across sentence boundaries.
// "How much is a consultation about surgery?" still means just a visit.
function proposedTreatmentBudget(text:string) {
  if(!priceQuestion(text) || reviewOnly.test(text))return false
  const explicit=/治疗费用|治疗预算|手术(?:费|要花)|用药费用|整个疗程|治疗全程|(?:costs?|price|estimate|budget)\s+(?:of|for)\s+(?:the |my )?(?:treatment|surgery|procedure|operation|therapy|full course)|(?:surgery|treatment|procedure|operation|therapy|full course)\s+(?:costs?|price|budget|estimate)\b/i
  const admission=/住院(?:时长|几天|多久|及|和|费|天数)|预计住院|\b(?:hospital stay|inpatient stay|hospital days|days in (?:the )?hospital|length of stay|admission costs?)\b/i
  const parts=positiveRequests(text)
  if(!parts.some(s=>explicit.test(s)||admission.test(s)))return false
  if(!parts.some(s=>priceQuestion(s) && !/(?:consultation|travel|lodging|hotel|assessment|visit)[ -](?:fee|cost|price)|(?:cost|price) of (?:a |the )?(?:consultation|visit|assessment)|(?:评估|初诊|复诊|咨询|旅行|住宿)(?:费|价格)/i.test(s)))return false
  const exclusion=/(?:不含|不包括|不计入|不要|不询问|不用估|不考虑)(?:手术|治疗|疗程|住院)|\b(?:no|not including|exclude|excluding|without|do not include|don't include) (?:the )?(?:surgery|procedure|treatment|hospitalisation|hospitalization|admission)\b/i
  if(exclusion.test(text))return false
  const history=caseFacts(text)
  return history.requested.length>0 && parts.some(s=>treatment.test(s) || surgicalProcedure.test(s) || /切除|放疗|置换|radiation|transplant/i.test(s))
}

// A past or proposed operation may explain why the person wants an
// appointment. If the only price they ask for is that appointment, do
// not turn the other clinical context into a surgical budget.
// Price the object of the question. Prior treatment, a recommendation
// or a deferred intervention in another clause isn't a request for its fee.
const visitGoal=/咨询|带片|看诊|就诊|问诊|面诊|初诊|门诊|看门诊|挂号|复诊|复查|补查|评估|阅片|读片|看片|复核|第二(?:诊疗)?意见|(?:听|听听|征求|问)(?:一?个|下|一下|另一位医生的?|医生的?)?(?:意见|看法|建议)|\b(?:appointments?|consultations?|outpatient|(?:this|that|first|initial|specialist) visit|second[ -]opinion|another opinion|(?:scan|imaging|records?|specialist|medical) review|review of (?:the |my |our )?(?:scans?|records?|imaging|results)|assessments?|evaluations?)\b/i
const limitedVisit=/(?:只|仅|光|单)(?:是|想|需|要|先|来|问|算|看|做|付|考虑|了解|这次|这一?趟|这回|本次|去中国|来华|一次|医生的?|专科|带片子?){0,6}(?:看诊|就诊|问诊|面诊|初诊|门诊|医生|看病|复核|复诊|复查|评估|挂号|看片|阅片|咨询(?=和|及|[。？、；，\s]|费|多少钱|$)|会诊|听.{0,6}意见)|\b(?:only|just) (?:(?:want|need|seeking|after|paying for|to get|to have|looking for|a|an|the|this|my|first|specialist|outpatient|second|another|scan|records?|medical) ){0,6}(?:opinion|appointment|visit|assessment|evaluation|review|consultation)\b/i

function visitFeeContext(text:string) {
  if(!visitGoal.test(text))return false
  const requests=positiveRequests(text)
  // An explicit second cost question still counts even when surgery is
  // not being booked today. Don't pair a refusal with a different price.
  if(requests.some(s=>pricesTreatment(s)&&priceQuestion(s)&&!purposeOnly.test(s)&&
    !/(?:判断|是否|需不需要|要不要|考虑要不要|whether|decide if|do I need)\s*(?:要|需要|做|动|接受|i need |to have )?(?:手术|治疗|开刀|放疗|surgery|treatment)/i.test(s)))return false
  if(limitedVisit.test(text))return true
  const deferred=text.split(/[，,。！？!?;；.\n]/u).some(s=>pricesTreatment(s) &&
    (declinedTreatment.test(s)||excludedPrice.test(s)||/\b(?:no|not scheduling|not booking) (?:any |an? )?(?:surgery|procedure|operation|treatment)\b/i.test(s)))
  if(deferred)return true
  return requests.some(s=>priceQuestion(s) && visitGoal.test(s) && !pricesTreatment(s) &&
    /挂号|看诊|问诊|面诊|门诊|复核|阅片|会诊|初诊|补查|检查|第二(?:诊疗)?意见|appointment|consultation|\bvisit\b|assessment|evaluation|imaging|review|opinion|test/i.test(s)) &&
    !requests.some(s=>pricesTreatment(s)&&/(?:打算|准备|想做|计划|考虑做|plan to|would like|want to|going to)/i.test(s))
}

function asksForVisitFee(text: string) {
  const visitFee = /(?:初诊|复诊|复查|复核|门诊|会诊|问诊|咨询|评估)(?:一次|本身|的)?(?:大概|大约|要|收|需|花)?(?:多少钱|收费|费|价格|预算)|(?:费用|预算|收费)(?:只|仅)(?:算|考虑|含|包含)?(?:初诊|评估|问诊)|\b(?:appointment|visit|consultation|review|assessment|follow[- ]?up)(?: itself)? (?:fees?|costs?|prices?)\b|\b(?:cost|price|budget|fee)s? (?:of|for) (?:an? |that |the |my )?(?:(?:follow[- ]?up|first|initial|specialist) )?(?:appointment|visit|consultation|assessment|review)\b/i
  if (!visitFee.test(text)) return false
  const distinct = text.replace(new RegExp(visitFee, 'gi'), ' ')
  if(priceQuestion(distinct))return false
  // Test conjunctions at the quoted service. A list of treatments in the
  // history cannot expand a later, independently worded appointment fee.
  const combinedVisit=/(?:及|和|与|加|、|\+)(?:初诊|门诊|会诊|评估)|(?:初诊|门诊|会诊|评估)(?:及|和|与|加|、|\+)|\b(?:and|plus) (?:a |the )?(?:consultation|surgery|treatment|operation|radiotherapy|[a-z]+ectomy)\b/i
  return !text.split(/[.。！？!?;；\n]/).some(s=>visitFee.test(s) && combinedVisit.test(s))
}

export function assessmentRequested(text: string) {
  if (separateVisitAndTreatment(text) || proposedTreatmentBudget(text)) return false
  return visitFeeContext(text) || reviewOnly.test(text) || asksForVisitFee(text) || (visit.test(text) && (excludedPrice.test(text) || purposeOnly.test(text)) &&
    !positiveRequests(text).some(s => pricesTreatment(s) && priceQuestion(s)))
}
export const dualInstruction =
  '分别说明治疗费用和一次门诊费用，治疗仅在医生评估适合后才考虑。' +
  'standard必须是按用户所询技术假设实施一次治疗的完整情景，standardNote只说明这一情景的范围。medical仅列此情景各项必要费用，合并术式只算一次，材料若单列则操作费明确不含材料。' +
  'alternative固定为仅门诊评估与已有资料复核，alternativeNote明确不含治疗，alternativeBasis为independent，alternativeCny为该次评估独立估算。两个情景单独估算，面向患者只写各自适用的就医阶段与费用范围。各国同列同范围。无依据填null，不能臆造报价或适应证。'

// A request for a treatment budget is distinct from an assessment-only visit.
export function treatmentBudgetRequested(text: string) {
  if (separateVisitAndTreatment(text) || proposedTreatmentBudget(text)) return true
  if (assessmentRequested(text)) return false
  return priceQuestion(text) && positiveRequests(text).some(pricesTreatment)
}

// A question about submitting records before travelling is not an order
// for a written opinion, a video appointment or a radiology re-read. Only
// select one treatment budget when the object of *every* price question
// is explicit. Leave separate, combined and ambiguous requests intact.
export function recordsBeforeTreatment(text:string,careNeed?:string|null){
  if(!asksForRemoteReview(text)||careNeed==='second_opinion'||!treatmentBudgetRequested(text)||
     separateVisitAndTreatment(text))return false
  if(/书面|正式意见|第二(?:诊疗|医疗)?意见|视频|远程会诊|多学科|报告费|阅片费|诊查费|报价单|比较|对比|分别|[两二多2](?:种|个|套)(?:治疗|手术|方案)|或是|\b(?:written|formal|second[- ]opinion|video|teleconsultation|multidisciplinary|compare|versus|both|separately|instead of|two options)\b/iu.test(text))return false
  const clauses=text.normalize('NFKC').split(/[。!?；;！？\n]|[.](?=\s|$)|,\s*(?=(?:(?:出发|过去|行|来华)(?:之)?前)?(?:我想|能不能|可不可以|能否|请问|can (?:I|we)|could (?:I|we)))/iu)
  const priced=clauses.filter(s=>priceQuestion(s)||/多少钱|要钱|计费|付费|收钱|另付|另外付|单独付|多少元|免费|\b(?:pay|free|billed|how expensive)\b/iu.test(s))
  return priced.length>0&&priced.every(s=>(pricesTreatment(s)||hospitalStay.test(s))&&
    !/查片|看(?:片|报告)|寄送|传片|发给|发过去|邮寄|寄去|上传|行前|复核|看片|意见|阅片|问诊|初诊|门诊|咨询|会诊|挂号|远程|线上|在线|还是|或者|\b(?:send|upload|share|review|opinion|consultation|appointment|outpatient|online|remote|telemedicine|virtual|report|versus|or)\b/iu.test(s))
}
export function preTravelOption(lang:'zh'|'en'){
  const zh=lang==='zh'
  const note=zh?'行前可以先问接诊科室能否看现有资料。若需另约正式会诊，请先确认形式和费用。':
    'Ask whether the clinic can check your existing records before travel. If a separate consultation is needed, confirm the format and fee before booking.'
  return {singlePlan:true,alternative:zh?'评估后再决定治疗方案':'Decide on treatment after assessment',
    alternativeCny:null,alternativeBasis:'variable' as const,alternativeNote:note,alternativeDescription:note,
    planComparison:zh?'可先列出手头的报告、影像和日期，了解哪些能沿用。是否需要来院和治疗，要结合专科评估再决定。':
      'List the reports and images you have, with dates, to check which can be used. A specialist can advise whether to travel and what care to consider.'}
}

// A disease or procedure mentioned anywhere is not necessarily the
// object of a price question. Scope only a package lookup, never veto
// the report when the requested service is unclear.
const completeBill=/全程|整个(?:治疗|疗程)|一共|总(?:共|费用|价|花费)|套餐|打包|从.{1,18}(?:到|至).{1,14}|\b(?:in total|overall|package|all[- ]in|entire|full (?:price|cost|treatment|course)|from .{1,35} (?:through|to) )\b/iu
const itemCharge=/(?:初诊|门诊|评估|住院|复诊|复查|药物?|制剂|材料|耗材|检查|麻醉|护理|挂号|入院手续|手术费|术后康复)(?:的|怎么|大概|要|需要|大约|要花|是多少钱|花|另收|只收|单独){0,3}(?:费用?|多少钱|价格|收费|花费|预算)|\b(?:dose|product|drug|material|implant fixture|test|consultation|assessment|evaluation|follow[- ]?up|admission|hospital stay|anaesthesia|anesthesia|scan|screening|medication|deposit)s?\b/iu
export function asksForWholeService(request:string,procedure:RegExp,component?:RegExp) {
  if(!priceQuestion(request)||assessmentRequested(request)||separateVisitAndTreatment(request))return false
  // Ignore previous procedures, exclusions and refusals. A question
  // about eligibility alongside an explicit full-course budget is valid.
  const sentences=request.split(/[。!！?？;；\n]|[.](?:\s|$)/u)
  const declined=/(?:已经|曾经|之前|以前|不|不想|不愿|不打算|无需|拒绝)(?:再|去|考虑|接受|选择|做|用|进行){0,3}\s*$|\b(?:not|never|don[’']t|decline|declined|without|previously|after|had|received|underwent|completed)\s+(?:(?:want|have|receive|consider|undergo|further|to|more|a|the)\s+)*$/iu
  const active=sentences.filter(s=>{
    const match=s.match(procedure)
    if(!match||match.index===undefined)return false
    return !declined.test(s.slice(0,match.index))&&
      !/^\s*(?:已经|早就)?(?:做过|结束后|治疗后复查|治疗后复发|已完成)/iu.test(s.slice(match.index+match[0].length))
  })
  if(!active.length)return false
  return sentences.some(s=>{
    if(!priceQuestion(s))return false
    // "Treatment including admission" and "the admission fee" have
    // different scopes even when both are called the total price.
    const subject=s.split(/(?:包括|包含|含有|\b(?:including|inclusive of|with)\b)/iu)[0]
    // A quote for a part of a treatment is not an episode price. Look at
    // the object of the question, not the membership list of a package.
    if(component){
      const target=subject.split(/[，,]|(?:单独|单问|只算|只问|想知道|只装)/u).at(-1)??subject
      if(component.test(target)&&(!procedure.test(target)||/(?:单独|单问|仅|只|另付|单价)|\b(?:alone|individually|separately|on (?:its|their) own|only|just)\b/iu.test(s)))return false
    }
    if(itemCharge.test(subject)||/(?:复查|复诊|随访|康复)(?:要|会|需|还|得|再|花)*多少/iu.test(subject))return false
    if(completeBill.test(s))return true
    return active.includes(s)||!pricesTreatment(s)||/治疗费|治疗.{0,4}多少钱|\btreatment (?:cost|budget|price)/iu.test(s)
  })
}

// Look at the billable items as well as the title. A treatment name can
// describe the purpose of a consultation without pricing the intervention.
function assessmentRowsOnly(rows: Estimate['medical']) {
  const workup = /初诊|门诊咨询|会诊|评估|问诊|复核|读片|阅片|检查|抽血|筛查|诊断|影像|化验|检验|方案(?:设计|制定|确认)|(?:CT|MRI|X线|拍片|超声)(?:费|扫描)?$|consultation|screening|assessment|diagnostic|imaging|evaluation|workup|laboratory|treatment planning/i
  const bundled = /(?:含|[、和与及+＋]|加)(?:完整|全程|全疗程)?(?:治疗|手术|植入|修复|输注|放疗|化疗|置换|照射)|(?:including|plus|and|with) (?:surgery|infusion|therapy|implant placement|treatment(?! planning))/i
  return rows.length > 0 && rows.every(({item}) => workup.test(item) && !bundled.test(item))
}
export function scopeInstruction(complaint: string) {
  if (separateVisitAndTreatment(complaint)) return dualInstruction
  if (assessmentRequested(complaint)) return '患者明确仅询问评估费用。standard和medical只写本次专科门诊与既有资料复核。按患者提供的检查和不同意见说明本次能判断什么，影像提示不等于确诊。治疗及手术只作病史或讨论内容，不作为任何报价或行程。' +
    (/补.{0,6}检查|补查|复查|新检查|additional (?:tests?|scans?)|repeat (?:tests?|imaging|scans?)/i.test(complaint)
      ? '患者询问可能补查的预算。alternative若可给出具体场景，独立估算同一自费渠道下本次门诊加一项有条件的检查的完整费用，名称点明检查和次数，说明适用条件。不得用单次检查费替代合计或把检查视为必做。'
      : 'alternative写按需进一步评估，不自行指定检查。') +
    '其他补查列入extras，按项说明条件，无价格依据填null。不要用治疗限价说明评估费。'
  const limits = '比较时同一栏使用同一阶段和服务范围。'
  const treatment = treatmentBudgetRequested(complaint)
    ? '患者询问治疗预算。假设经医生评估适用，用所询治疗命名standard，medical必须包含核心治疗或明确包含治疗的套餐，费用未知仍保留该项。比较两种术式时，standard和alternative各写一种。未指定方式且可以合理估算时明确所选方式只作预算假设。'
    : '仅给病名、病史或询问就医方式时，从初诊和已有资料复核讲起，不据病名指定治疗。患者已指定服务时按所询项目评估。涉及治疗须写明适用前提，不当作个人治疗建议。'
  return limits + treatment
}
export function implantSiteInstruction(complaint: string) {
  const remaining=edentulousSite(complaint)?
    '所问部位已经没有天然牙，未提残根。预算与加收说明不列拔牙，不假设还有牙要拔。':''
  if(!lowerArchOnly(complaint))return remaining
  return (
    remaining+
    '本次目标是下颌牙位。所有章节只写该部位可能涉及的服务，排除项、额外费用和建议也不要列上颌专属项目（窦提升、穿颧、穿翼等）。' +
    (/all[ -]?on[ -]?4/i.test(complaint)
      ? '如比较完整治疗，基准统一按单颌四枚植体及固定修复的假设估算，不得混用4到6枚或其他植体数量，不适用时另行评估。'
      : '')
  )
}

// The amount ledger, not a second free-text list, determines the estimate.
// Match explicit exclusions conservatively. Keep location and timing qualifiers:
// "off-site follow-up" must not cancel an included on-site visit.
function excludedTerms(text: string) {
  const exclusions = text.normalize('NFKC').toLowerCase().matchAll(
    /(?:不包括|未包括|不包含|未包含|不含|未含|另计项目|另收费项目|\b(?:excludes?|excluding|does not include|not including|não inclui|exclui|sem incluir|tidak termasuk|tidak mencakup|tidak meliputi)\b)\s*[:：]?\s*([^。；;.!?\n]+)/gu,
  )
  return Array.from(exclusions, ([, clause]) =>
    clause.split(/[,、/]|与|和|及|以及|\s+(?:and|or|e|ou|dan|atau)\s+/u),
  ).flat().map((part) => part.trim().replace(/(?:费用|收费|费)$/, ''))
}

// Compare a broad exclusion with an explicitly named operation. Planning,
// risk assessment and follow-up for that operation can still be chargeable.
const surgeryCategory = /^(?:手术|手术治疗|外科手术|surgery|surgical treatment|operation|cirurgia|pembedahan|operasi)$/u
function operationCharge(item: string) {
  const name = item.normalize('NFKC').trim().toLowerCase()
  if (/术前|术后|会诊|复查|复核|咨询|评估|计划|预案|检查|风险|consult|assess|review|follow[- ]?up|pre[- ]?op|post[- ]?op|planning|evaluation|imaging|rehab|risk|exam|screening|clearance|avalia|pré-|pós-|konsultasi|penilaian|sebelum|selepas|pasca/.test(name)) return false
  return /(?:手术|切除|减压术|置换术|移植术|搭桥术|融合术|矫形术)(?:费|费用|术)?$|\b(?:surgery|decompression|dekompresi|descompressão|lobectomy|mastectomy|resection|arthroplasty|cirurgia|ressecção|pembedahan|operasi)\b/u.test(name)
}

function sameCharge(item: string, term: string) {
  if (term.length < 2) return false
  const name = item.normalize('NFKC').trim().toLowerCase().replace(/(?:费用|收费|费)$/, '')
  if (name === term) return true
  if (surgeryCategory.test(term) && operationCharge(item)) return true
  // A line title may insert a short modifier between the same two concepts.
  if (/^\p{Script=Han}{4,}$/u.test(term) && name.length > term.length && name.length <= term.length + 4) {
    for (let i = 2; i <= term.length - 2; i++)
      if (name.startsWith(term.slice(0, i)) && name.endsWith(term.slice(i))) return true
  }
  const words = term.split(/\s+/)
  const parts = name.split(/\s+/)
  return words.length === 2 && parts.length === 3 && words[0] === parts[0] && words[1] === parts[2]
}

export function excludesPricedItem(
  text: string,
  items: ReadonlyArray<{item: string; cny?: unknown}>,
) {
  return excludedTerms(text).some(term =>
    items.some(({item, cny}) => Array.isArray(cny) && sameCharge(item, term)),
  )
}

// Totals come from reconciled rows. A prose estimate can drift as each
// price is checked, even when it originally fell inside the range.
function containsAmount(text: string) {
  return /(?:[￥¥$€£]|(?:CNY|RMB|USD|人民币|美元))\s*[\d.,]+|\d[\d,.]*\s*万?\s*(?:元|美元|人民币|USD|CNY|RMB|美金)(?!素)|(?:约|合计|总价|预算|估算)\s*\d+(?:\.\d+)?万/iu.test(text)
}

export function conflictingScopeFields(
  plan: Pick<Estimate, 'standardNote' | 'medical' | 'reminders'>,
) {
  const conflict = (text: string) => excludesPricedItem(text, plan.medical)
  const fields: ('standardNote' | 'reminders')[] = []
  if (conflict(plan.standardNote)) fields.push('standardNote')
  if (plan.reminders.some(conflict)) fields.push('reminders')
  return fields
}

// A dual-clinic label is not a transferable quote. A legacy self-pay
// estimate may be attributed to one channel only if both its service
// heading and the actual items point to it. A patient's nationality
// never identifies a clinic. Keep exclusions after the opening clause.
const mixedZh = /^(?:(?:机构)?口径为|按)?(公立(?:三级)?医院)?(普通部|普通门诊)\s*(?:[、和与或／/]|及)\s*(国际医疗门诊|国际门诊|国际部|特需门诊|特需|VIP)(?:全额)?自费(?:估算)?(?=[，；。]|$)/i
const mixedEn = /^(?:self[- ]pay(?: estimate)?(?: for)?[ :,]*)?(general|standard|regular)(?: department| clinic)?\s*(?:\/|and|or)\s*(international|VIP|private) (?:departments?|clinics?)(?: self[- ]pay)?(?=[,;.]|$)/i
export function clarifySelfPayChannel(plan: Pick<Estimate,'standard'|'standardNote'|'medical'>, lang:string) {
  if ((lang !== 'zh' && lang !== 'en') || !plan.standardNote) return false
  const zh = lang === 'zh'
  const original = plan.standardNote.replace(/^费用描述涉及不同收费渠道，未取得同一渠道报价，请分别向普通部和国际门诊询价。/,'')
  // If a ward is explicitly quoted and an upgrade to international care
  // is explicitly extra, the visit channel is not the admission channel.
  // Do not use the outpatient label to describe that admission.
  let clarified = false
  for (const line of plan.medical || []) {
    if (!line.cny || !line.note || !hospitalStay.test(line.item)) continue
    const note = line.note
    if (zh && /(?:若|如|改|转|升).{0,32}(?:特需|国际医疗部|国际部|VIP).{0,25}(?:另计|另收|另付|加收)/iu.test(note))
      line.note = note.replace(/^(?:按)?国际(?:医疗)?门诊(?:或同等自费渠道)?的?(?:普通部|普通病房)(?=[^。；]{0,18}住院)/u,'普通部自费')
    if (!zh && /(?:upgrade|transfer|move).{0,32}(?:international|private|VIP).{0,35}(?:extra|separate|additional)/i.test(note))
      line.note = note.replace(/^international outpatient (?:or equivalent self[- ]pay )?(?:rate for |channel for )?(?:a )?general ward admission/i, 'Self-pay admission to a general ward')
    clarified ||= line.note !== note
  }
  const channels = original.match(zh ? mixedZh : mixedEn)
  plan.standardNote = original
  if (!channels) return clarified
  const general = zh ? /普通部|普通门诊/ : /\b(?:general|standard|regular) (?:clinic|department|ward)\b/i
  const special = zh ? /国际(?:医疗|部|门诊)|特需|VIP/i : /\b(?:international|private|VIP) (?:clinic|department|ward)\b/i
  const lines = plan.medical.map(row=>row.item + ' ' + row.note).join(' ')
  const ordinary = general.test(plan.standard) && general.test(lines) && !special.test(plan.standard + ' ' + lines)
  const lead = zh
    ? ordinary ? '按' + (channels[1] || '') + channels[2] + '自费估算'
      : '这是自费估算，预约前可分别了解' + channels[2] + '和' + channels[3] + '的收费'
    : ordinary ? 'Self-pay estimate for the general clinic'
      : 'Self-pay estimate. Ask for separate prices for the general and ' + channels[2] + ' clinics'
  plan.standardNote = lead + original.slice(channels[0].length)
  return true
}

// Only the raw model draft is barred from quoting prices in scope notes.
// Later the evidence checker may append a sourced unit cap to a missing total.
export function draftScopeIssues(plan: Pick<Estimate, 'standardNote' | 'alternativeNote' | 'medical' | 'reminders'>) {
  const fields = new Set<'standardNote' | 'alternativeNote' | 'reminders'>(conflictingScopeFields(plan))
  if (containsAmount(plan.standardNote) || mixedZh.test(plan.standardNote) || mixedEn.test(plan.standardNote)) fields.add('standardNote')
  if (containsAmount(plan.alternativeNote) || mixedZh.test(plan.alternativeNote) || mixedEn.test(plan.alternativeNote)) fields.add('alternativeNote')
  return [...fields]
}

// Recognize delivery and the product itself even when its price is unknown.
// Planning or checking eligibility for an intervention is not delivery.
export function includesTreatment(item:string) {
  const included = item.replace(/(?:不含|不包括|排除|没有|不做|无须|不涉及|without|not including|exclud(?:e|es|ing)|sem |não inclui|tanpa |tidak termasuk)[^。.;；]*/gi,'')
  return /(?:评估|会诊|检查)(?:通过)?后(?:再|可|即|并|继续)?(?:实施|治疗|做手术|回输|输注|住院)|(?:评估|检查|会诊)(?:和|与|加|及)(?:照射|住院|回输|手术|治疗|完整疗程)|(?:assessment|consultation|evaluation|review) (?:then|followed by|and) (?:a |the )?(?:procedure|surgery|treatment|infusion|admission|irradiation)|(?:avaliação|consulta) (?:e|seguida de) (?:tratamento|cirurgia|infusão|internação)|(?:evaluasi|penilaian|konsultasi) (?:dan|kemudian|diikuti) (?:rawatan|pengobatan|perawatan|pembedahan|operasi|infus[iã]?)\b/i.test(included)
}
export function coreTreatment(item: string) {
  if(includesTreatment(item))return true
  if (/评估|咨询|适配|复核|检查|术前|术后|监测|随访|筛查|eligibility|evaluation|consult|screening|review|assessment|planning|monitoring|follow.up|work.up|pre.op|post.op|avaliação|triagem|penilaian|evaluasi|konsultasi|pemantauan|perancangan/i.test(item))
    return /(?:含|合并|加做|包括|plus |including |includes? |and |e |dan )(?:手术|治疗|回输|surgery|infusion|treatment|cirurgia|tratamento|pembedahan|operasi|pengobatan|rawatan)(?!前|后| planning| review| assessment| evaluation)/i.test(item)
  return interventionCharge(item) ||
    /疗程|置换|治疗费|放疗|手术|输注|细胞(?:产品|制剂)|制剂费|药品费|植入|化疗|回输|treatment|surgery|cirurgia|tratamento|pengobatan|rawatan|terapi|radioter|quimioter|kemoter|infusion|infusão|infus(?:i)?\b|cell (?:product|therapy)|produto celular|produk sel|CAR[ ‐‑-]?T\b|immunotherapy|chemotherapy|radiotherapy|arthroplasty|replacement|transplant|\b(?:IMRT|SBRT|ACDF|PCI)\b/i.test(item)
}

export function visitOption(title: string) {
  if (coreTreatment(title)) return false
  return visit.test(title) || /专科复诊|第二诊疗意见|outpatient|record[s ]+review|second[- ]opinion|clinic visit|revisão|parecer|rawat jalan|pendapat kedua|pesakit luar|semakan|tinjauan|pemeriksaan/i.test(title)
}

export function sectionConflict(key: string, value: unknown, complaint: string, separateBeamEstimate=false) {
  if (key === 'budget') {
    const b = value as Estimate
    const { pancreaticSite } = caseFacts(complaint)
    if (pancreaticSite && [b.standard, ...(b.medical ?? []).map(row => row.item)]
        .some(item => conflictsWithLesionSite(item, pancreaticSite)))
      return '术式与已知病灶部位不符。仅列符合原始病情的项目，不沿用其他部位的手术价格'
    if ((b.medical?.some(r => r.cny) && insuredAmount(b.standard, b.standardNote)) ||
        (b.alternativeCny && insuredAmount(b.alternative, b.alternativeNote)) ||
        [...(b.medical ?? []), ...(b.extras ?? [])].some(r => r.cny && insuredAmount(r.item, r.note)))
      return '已把保险支付标准或报销后自付额当作诊疗费。请按同一服务的全额自费费用填写，不假设享有当地保险待遇'
  }
  // An explicit exclusion in the scope is not a prescribed procedure.
  if (lowerArchOnly(complaint) && upperProcedure.test(JSON.stringify(value, (k, v) =>
    typeof v === 'string' && /^(?:standardNote|alternativeNote)$/.test(k)
      ? v.replace(/(?:不含|不包括|不涉及|excludes?\b)[^，,。;；.\n]*/gi, '')
      : v)))
    return '出现与下颌不匹配的上颌技术'
  if (
    key === 'budget' &&
    /质子|proton/i.test(complaint) &&
    /重离子|carbon[ -]ion/i.test(complaint)
  ) {
    const b = value as Estimate
    if (
      /粒子照射|粒子放疗|particle therapy/i.test(b.standard) &&
      !/质子|重离子|proton|carbon[ -]ion/i.test(b.standard)
    )
      return '两种粒子疗法不可混价，请明确基准和备选的技术名称，未明确时仅计评估'
  }
  if (key === 'budget' && conflictingProcedures((value as Estimate).medical))
    return '互斥术式混入基准费用。仅保留一套基准手术，其他术式放在备选，不能合计'
  if(key==='budget'&&edentulousSite(complaint,(value as Estimate).standard)&&
    (value as Estimate).medical.some(r=>r.cny&&extraction.test(r.item)&&!/不含|不包括|exclud|without/i.test(r.item)))
    return '所问部位已无天然牙。请重新核对本次种植和修复的收费，不能把拔牙费计入整项。'
  if (key === 'budget' && assessmentRequested(complaint)) {
    const b = value as Estimate
    if (b.medical.some(row => interventionCharge(row.item)) ||
        (b.alternativeCny && interventionCharge(b.alternative)))
      return '仅询问评估，不得计入治疗、手术和住院实施费。仅保留评估和资料复核，其他检查按需分列。'
  }
  if (key === 'budget' && treatmentBudgetRequested(complaint)) {
    const { standardNote, standard, medical, alternative } = value as Estimate
    if (separateVisitAndTreatment(complaint) &&
        (!visitOption(alternative) || !medical.some(row => coreTreatment(row.item))))
      return dualInstruction
    if (!separateBeamEstimate && visitHeading(standard))
      return '主项仍是问诊。请以所询治疗实施为主项，给出实际治疗或包含它的整项预算。初诊和会诊不属于核心治疗，不得把手术或住院写成诊查费的含项'
    if (!separateBeamEstimate && assessmentRowsOnly(medical))
      return '费用明细只有评估或检查。按患者咨询的治疗情景列入核心治疗费；无价格依据仍列出该项目，cny填null。不得只将评估费相加当作全程费用'
    if (/(?:评估|检查|初诊|会诊|咨询)(?:与|和|及)?(?:基础处理|方案确认|制定方案|方案制定|方案设计|费用估算)?$|(?:assessment|consultation|evaluation) and planning$/i.test(standard) &&
        !/评估(?:与|和|及|后)(?:手术|治疗|修复)|治疗(?:与|及)评估/.test(standard))
      return '基准标题仅为评估，需明确所询的治疗项目和对应费用范围。无依据的项目保留空金额'
    // Excluding surgery from a radiation plan (or vice versa) is valid.
    const excludedOperation = /不含(?:完整|全程)?手术/.test(standardNote) &&
      (/手术|切除|置换|融合术/.test(standard) || medical.some(r => operationCharge(r.item)))
    if (excludedOperation || /(?:仅含|只含|仅限|仅计|只计|只包括|仅包括)[^，。；]{0,16}(?:复核|评估|检查|会诊)(?=[，。；]|$)|不含(?:完整|全程)?(?:放疗|治疗|疗程)|(?:evaluation|assessment|consultation)[ -]only/i.test(standardNote) ||
        /^(?:第二诊疗意见|初诊|诊断)?(?:复核|评估|检查|会诊)$/.test(standard))
      return '仅列评估，不能与完整治疗比较。按所询的治疗情景补齐核心收费项目；缺乏估价时保留项目并填null'
  }
  if (key === 'budget') {
    const budget = value as Estimate
    if (consultationOnly(budget.standard) && budget.medical.some(row=>!visitCharge(row.item)))
      return '只做初诊或会诊时仅列本次看诊与已有资料复核，不能把新增检查、术前准备或治疗算入初诊费。按需补查列入相应说明。'
    if (stageMismatch(budget) === 'assessment' || procedureExcludingCare(budget.alternative,budget.alternativeNote))
      return '标题写了治疗，费用范围只含评估。按本次服务对齐标题、描述、收费明细和各地对比。不能为治疗沿用评估金额。'
    if (inconsistentScope(budget)) return '仅评估的范围与实际治疗明细不一致'
  }
  return ''
}

export function checkServiceScope(
  raw: Estimate,
  prices: Evidence,
  complaint: string,
  locale: string,
) {
  if (!lowerArchOnly(complaint)) return
  raw.extras = raw.extras.filter((row) => {
    if (!upperImplantService(row.item)) return true
    prices.flags.push('excluded_out_of_scope_extra')
    return false
  })
  for (const row of raw.medical) {
    if (!upperImplantService(row.item)) continue
    prices.flags.push('unpriced_scope_conflict')
    row.cny = null
    row.note =
      locale === 'zh'
        ? '与本次预算部位不符，暂停合计，请核实计费范围。'
        : 'Anatomical scope mismatch. Confirm billed services before calculating totals.'
  }
}

// Only move an unpriced row when both its own condition and the plan's
// exclusions agree. An unpriced mandatory item always blocks the total.
export function separateConditionalFees(raw:Pick<Estimate, 'standardNote'|'medical'|'extras'>) {
  const exclusions = Array.from(raw.standardNote.matchAll(
    /(?:不含|未含|不包括|另计项目|不包含|排除|excludes?|not included|excluding)\s*([^。；;.]+)/gi
  ), m=>m[1].toLowerCase())
  if (!exclusions.length || !raw.medical.some(r=>r.cny)) return
  raw.medical=raw.medical.filter(r=>{
    if(r.cny || raw.extras.length>=16 || !/另计|另收费|另收|单独收费|额外收费|billed separately|additional charge/i.test(r.note))return true
    const alternatives=r.item.toLowerCase().split(/(?:或|\/|\bor\b)/).map(name=>name.trim())
    if(!alternatives.some(name=>name.length>=2 && exclusions.some(t=>t.includes(name))))return true
    // Only a conditional line can leave the base. Do not infer this from a missing price.
    if(!/若|如需|按需|视|确认|可能|需要时|评估后|if needed|if required|conditional/i.test(r.note))return true
    if(!raw.extras.some(x=>x.item===r.item))raw.extras.push(r)
    return false
  })
}

// In a consultation budget an explicitly optional test is not an unavoidable
// fee. Keep real unknown costs intact. Ask for a corrected breakdown rather
// than dropping a line or treating it as free.
// Only the actual, priced consultation can absorb its own unpriced
// components. A possible inclusion, another visit or an add-on is not coverage.
const visitFee = /医事服务费|门诊(?:服务|诊查)?费|初诊费|诊察费|诊查费|(?:first|initial|specialist) visit|\bconsultation\b|\bconsulta\b|\bkonsultasi\b/i
const covered = /(?:已|通常)?(?:包?含在|并入|计入)(?:首次|普通|初诊)?(?:门诊|初诊|医事|诊查|问诊)|(?:already )?included in (?:the )?(?:first |initial |specialist )?(?:visit|consultation)|termasuk (?:dalam )?(?:(?:biaya|caj|yuran) )?konsultasi|inclu[íi]d[oa]s? (?:na|no preço da) (?:primeira )?consulta/i
const uncertain = /不含|不包|未含|未包|是否|可能|若|如需|另收|另计|除外|不一定|(?:\bnot|\bif|\bmay|\bmight|\bunconfirmed|\bunless|\bpossibly|\btidak|\bjika|\bmungkin|\bnão|\bse|\btalvez)\b|additional charge|charged separately|à parte|terpisah|berasingan/i
export function includedInVisit<T extends Pick<Estimate['medical'][number],'item'|'cny'|'note'|'billing'>>(row:T, rows:T[]) {
  if (row.cny || (row.billing && row.billing !== 'included') ||
    !covered.test(row.note) || uncertain.test(row.note.replace(/不另收(?:费)?/g,''))) return
  const parents = rows.filter(p => p !== row && p.cny && (!p.billing || p.billing === 'separate') &&
    visitFee.test(p.item) && !/复诊|随访|follow[- ]?up|return visit|retorno|susulan|lanjutan/i.test(p.item))
  if (parents.length === 1) return parents[0]
}

export function assessmentFeeConflict(plan: Pick<Estimate,'medical'|'standard'>) {
  // The draft partition has already moved the eligible rows. If a trigger
  // remains (e.g. the entire draft was conditional), do not total it.
  if (plan.medical.some(r=>r.billing==='conditional' || conditionalCharge(r.item,r.note||'')))
    return '本次费用只列确定包含的基础项目，必须保留至少一项实际服务。按需收费项目移至extras，合并重复条件，不能为了补总价计入。'
  if(!/初诊|门诊评估|咨询|初步检查|首次就诊|(?:initial|first) (?:specialist )?(?:visit|consultation|assessment)/i.test(plan.standard)) return
  const conflict=plan.medical.some(({note,cny},i)=>!cny && !includedInVisit(plan.medical[i],plan.medical) &&
    /不单独收费|已含在|已包含在|不另收|no separate charge|already included/i.test(note))
  if(conflict) return '初诊费用中混入可选检查或已含的条目。可选检查只放extras，不单独收费的内容合并到对应收费项说明。保留无法估价的必需项目为null。'
}

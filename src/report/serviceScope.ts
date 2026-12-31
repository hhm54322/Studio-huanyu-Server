import { insuredAmount } from './pricing/selfPay.js'
import { conditionalCharge } from './pricing/visitItems.js'
import type { z } from 'zod'
import type { estimate } from './aningBudget.js'
import type { Evidence } from './pricing/catalog.js'
type Estimate = z.infer<typeof estimate>

// Distinguish the requested treatment site from the opposing dentition
// mentioned in a history. Ambiguous or bilateral requests are not narrowed.
const upperProcedure =
  /上颌窦|窦底提升|窦提升|穿颧|穿翼|颧骨种植|zygomatic|pterygoid|sinus (?:floor|lift|augmentation)/i
const placement = /种植|植入|植体|implant|all[ -]?on[ -]?[46]/i
const lower = /下颌|下牙|lower (?:jaw|arch)|mandibular/i
const upper = /上颌|上牙|upper (?:jaw|arch)|maxillary/i
export function lowerArchOnly(text: string) {
  if (
    !placement.test(text) ||
    !lower.test(text) ||
    /上下颌|双颌|两颌|both arches|bimaxillary|upper and lower|lower and upper/i.test(text)
  )
    return false
  const clauses = text.split(/[。；，,;.!?！]/)
  return !clauses.some((s) => upper.test(s) && (placement.test(s) || upperProcedure.test(s)))
}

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

// "Consultation only" is narrower than an assessment. A visit can include
// discussion of an existing scan, but ordering a new scan or pre-op testing
// is a different service. Do not apply this rule to named work-up bundles.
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
const reviewOnly = /(?:仅|只)(?:想|需|做|咨询|考虑|了解|要|先){0,3}(?:复核|检查|评估|咨询|初诊|会诊)|(?:evaluation|assessment|consultation|review)[ -]only|only (?:an? )?(?:evaluation|assessment|consultation|review)|(?:apenas|somente) (?:a )?(?:consulta|avaliação)|(?:consulta|avaliação) apenas|hanya (?:untuk )?(?:konsultasi|evaluasi|penilaian)|(?:evaluasi|penilaian|konsultasi) (?:saja|sahaja)/i
const visit = /门诊|会诊|初诊|咨询|评估|复核|consultation|second opinion|review|assessment|evaluation|avaliação|consulta|konsultasi|evaluasi|penilaian/i
const price = /费用|预算|价格|报价|多少钱|花费|cost|price|quote|budget|estimate|custa|custo|orçamento|estimativa|preço|biaya|kos|anggaran|harga/i
const treatment = /细胞回输|细胞产品|细胞制剂|CAR[ ‐‑-]?T\b|infusão|infus (?:sel|CAR)|手术|治疗|疗程|置换|输注|种植|放疗|化疗|减压术|surgery|operation|treatment(?! planning)|therapy|decompression|cirurgia|tratamento|operasi|pembedahan|rawatan|pengobatan|terapi/i
const historical = /术后|曾做|做过|已接受|既往(?:手术|治疗)|(?:prior|previous|already (?:had|underwent)|last year|sebelumnya|sebelum ini)\b|(?:after|após) (?:surgery|treatment|radiotherapy|chemotherapy|cirurgia|tratamento)/i
const purposeOnly = /(?:consultation|opinion|review|assessment|evaluation) (?:about|for|of|to discuss|on whether) [^,.;]{0,40}(?:therapy|treatment|surgery)|(?:治疗|手术)(?:前|的)?(?:评估|复核|会诊)(?:费|价格)|(?:avaliação|consulta) (?:sobre|para) (?:a |o )?(?:cirurgia|tratamento)|(?:konsultasi|penilaian|evaluasi) (?:untuk|tentang) (?:operasi|pembedahan|rawatan|pengobatan)/i
function pricesTreatment(clause: string) {
  return treatment.test(clause.replace(purposeOnly, '').replace(/(?:opinion|assessment|consultation|avaliação|consulta|penilaian|konsultasi|evaluasi) (?:on|for|about|para|sobre|untuk|tentang) CAR[ ‐‑-]?T\b/gi, ''))
}
export function positiveRequests(text: string) {
  return text.split(/[.。！？!?;；\n]|[,，]\s*(?=not |no |without |não |bukan |tidak |不|但|but |if )/i)
    .filter(s => !excludedPrice.test(s) && !historical.test(s) &&
      !/排除|不(?:含|做|考虑|包括|要.{0,5}(?:算|计|含))|(?:without|exclude|excluding|sem|não incluir|tanpa|jangan|tidak termasuk)\b/i.test(s))
}

// Detect two explicitly requested *prices* before interpreting "assessment only".
// A prior operation, an exclusion or "separate travel costs" is not a second quote.
export function separateVisitAndTreatment(text: string) {
  const request = text.normalize('NFKC').replace(/\s+/g, ' ')
  const split = /分开|分别|分列|两种(?:情况|情景|方案)|单独估|separate(?:ly)?|separad[ao]s?|à parte|terpisah|pisahkan|berasingan|asingkan/i
  if (!visit.test(request) || !price.test(request) || !split.test(request)) return false
  return positiveRequests(request).some(s => pricesTreatment(s) && (price.test(s) ||
    (split.test(s) && visit.test(s) && !/交通|生活费|travel|transport|acomodação|penginapan/i.test(s))))
}

export function assessmentRequested(text: string) {
  if (separateVisitAndTreatment(text)) return false
  return reviewOnly.test(text) || (visit.test(text) && (excludedPrice.test(text) || purposeOnly.test(text)) &&
    !positiveRequests(text).some(s => pricesTreatment(s) && price.test(s)))
}
export const dualInstruction =
  '分别说明治疗费用和一次门诊费用，治疗仅在医生评估适合后才考虑。' +
  'standard必须是按用户所询技术假设实施一次治疗的完整情景，standardNote只说明这一情景的范围。medical仅列此情景各项必要费用，合并术式只算一次，材料若单列则操作费明确不含材料。' +
  'alternative固定为仅门诊评估与已有资料复核，alternativeNote明确不含治疗，alternativeBasis为independent，alternativeCny为该次评估独立估算。两个情景单独估算，面向患者只写各自适用的就医阶段与费用范围。各国同列同范围。无依据填null，不能臆造报价或适应证。'

// A request for a treatment budget is distinct from an assessment-only visit.
export function treatmentBudgetRequested(text: string) {
  if (separateVisitAndTreatment(text)) return true
  if (assessmentRequested(text)) return false
  const positive = positiveRequests(text).join(' ')
  return price.test(text) && (treatment.test(positive) || /修复|移植|全程|implant|transplant|radiation/i.test(positive))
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
  if (assessmentRequested(complaint)) return '患者明确仅询问评估费用。standard只写专科门诊与既有资料复核，alternative写按需进一步评估。治疗及手术仅是病史或评估目的，不计入任一报价。新检查、可能复做、可能免收和另行计划评估放入extras，按项说明条件，无价格依据填null。不要用治疗限价说明评估费。'
  const limits = '比较时同一栏使用同一阶段和服务范围。仅给病名、病史或询问就医方式时，从初诊和已有资料复核讲起，不据病名指定治疗。'
  const treatment = treatmentBudgetRequested(complaint)
    ? '患者询问治疗预算。假设经医生评估适用，用所询治疗命名standard，medical必须包含核心治疗或明确包含治疗的套餐，费用未知仍保留该项。比较两种术式时，standard和alternative各写一种。未指定方式且可以合理估算时明确所选方式只作预算假设。'
    : '患者已指定服务时按所询项目评估。涉及治疗须写明适用前提，不当作个人治疗建议。'
  return limits + treatment + (lowerArchOnly(complaint) ? lowerInstruction(complaint) : '')
}
function lowerInstruction(complaint: string) {
  return (
    '本次目标仅为下颌。对颌天然牙只是病史。所有章节限定为下颌服务，严禁列出上颌项目（含窦提升、穿颧、穿翼），不要在建议、清单或报价说明里提及它们。' +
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
  const channels = original.match(zh ? mixedZh : mixedEn)
  plan.standardNote = original
  if (!channels) return false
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

export function sectionConflict(key: string, value: unknown, complaint: string) {
  if (key === 'budget') {
    const b = value as Estimate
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
    if (assessmentRowsOnly(medical))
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
  const mismatch = (item: string) =>
    upperProcedure.test(item) || (upper.test(item) && placement.test(item))
  raw.extras = raw.extras.filter((row) => {
    if (!mismatch(row.item)) return true
    prices.flags.push('excluded_out_of_scope_extra')
    return false
  })
  for (const row of raw.medical) {
    if (!mismatch(row.item)) continue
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

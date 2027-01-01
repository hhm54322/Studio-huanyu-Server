import { medicationMonths } from './clinicalIntent.js'
import { consultationTopic } from './consultationTopics.js'
import type { ReportSubmissionInput } from '../validators/reportSubmission.js'
import { assessmentLinesOnly, includesTreatment, positiveRequests, scopeInstruction, separateVisitAndTreatment, treatmentBudgetRequested } from './serviceScope.js'

const intervention = /fakoemulsifikasi|phacoemulsification|facoemulsifica|extracção|penggantian (?:lutut|pinggul|sendi)|penukaran sendi|pemasangan implan|implan gigi|maste[ck]tomi|lobektomi|dekompresi|penyahmampatan|fus[iã]o? (?:lumb|vertebr)|descompressão|remoção (?:de |da )?lesão|pembuangan lesi|reseksi|ressecção|infus[iã]o?|细胞回输|药物干预|化学治疗|输注|输液|用药|根治术|矫治|激光治疗|拔牙|洗牙|牙齿美白|洁牙|穿刺|dental cleaning|root canal|whitening|dental crown|infusion|支架|搭桥|移植|置换|植入|种植|正畸|牙冠|贴面|根管治疗|修复术|切开|融合术|介入治疗|细胞治疗|\b(?:PCI|CABG|CAR[- ]?T)\b|stent|bypass|implant|orthodont|replacement|transplant|手术|切除|放疗|放射治疗|化疗|质子治疗|重离子治疗|消融|肺段切|药物治疗|药物疗程|抗癌药|靶向药|奥希替尼|osimertinib|ablation|pneumonectomy|靶向|免疫治疗|放化疗|照射|\b(?:IMRT|SBRT|SABR|VATS)\b|resection|lobectomy|lobectom|surgery|surgical|radiother|radioter|radiation|chemother|quimioter|kemoter|immunotherap|imunoter|targeted|terapi (?:target|sasaran)|cirurgia|pembedahan|operasi|операци|химиотерап|лучев|мэс засал/i
const workup = /第二意见|再次咨询|再次评估|(?:pendapat|opini) (?:medis |perubatan )?kedua|segunda opini[ãa]o|evaluasi|ujian semula|semakan (?:keputusan|imej|rekod)|saringan|paket dasar (?:CBC|EKG)|pakej (?:asas|saringan)|hemograma|初次就诊|初次看诊|初评|问诊|门诊|体检|体查|筛检|第二诊疗意见|second opinion|check[ -]?up|screening|triage|tinjauan|avaliação|triagem|осмотр|скрининг|зөвлөгөө|үнэлгээ|评估|初诊|会诊|复核|检查|分期|诊断|复诊|复查|咨询|筛查|检测|assessment|(?:first|initial|specialist) (?:general )?(?:outpatient )?visit|review|consult|work.?up|staging|diagnos|evaluation|avalia|penilaian|pemeriksaan|konsultasi|обследован|консультац|онош|үзлэг/i

export function lungScope(disease: string, request: string) {
  if (!/肺癌|肺腺癌|肺恶性|lung (?:cancer|carcinoma)|NSCLC|kan[ks]er paru|câncer de pulmão/i.test(disease)) return
  const positive = request.replace(/(?:不做|未做|不能|不适合|不考虑|尚未|未定|没有|排除|不想做|未确定)(?:接受)?(?:手术|放疗|化疗|靶向治疗|免疫治疗)/g, '')
    .replace(/(?:既往|曾经?|已(?:经)?|完成|做过|接受过)(?:接受|做过|完成|行)?(?:手术|肺叶切除|放疗|化疗|靶向治疗|免疫治疗)|(?:手术|切除|放疗|化疗)后|(?:prior|previous|after|had|no) (?:surgery|lobectomy|radiotherapy|chemotherapy)/gi, '')
  const evaluation = /(?:只|仅)(?:想|要|咨询|做|需|了解)*(?:初诊|评估|复核|会诊)|(?:consultation|assessment) only/i.test(request) ||
    (!intervention.test(positive) && !treatmentBudgetRequested(positive))
  const note =
    '区分肺结节评估与确诊后的决定。解释已有影像、病理、分期或既往治疗如何影响当前选择。病名、收费目录、既往治疗或否定描述不能证明本次治疗已确定。'
  return {
    evaluation,
    radiationRequested: /放疗|放射治疗|照射|IMRT|SBRT|SABR|radiother|radioter|radiation/i.test(positive),
    instruction: note + (evaluation
      ? '本次仅估初诊评估。standard为一次专科初诊与已有资料复核，问诊、查体、讨论已有报告写在同一项。alternative为医生认为需要时的补充检查评估，写清假设与范围。初诊说明已有资料能否回答当前问题、还缺什么、如何影响下一步，不要求先做检查。'
      : scopeInstruction(request) + '未定治疗方式时，不用两个放疗项目代替不同路径的比较。'),
  }
}

// Specialty names such as "neurosurgery" are not operations.
const withoutDepartment = (text: string) => text
  .replace(/\b(?:implantodontia|implantologia|implantology|neurocirúrgic[ao]|pakar bedah saraf)\b/gi,' ')
  .replace(
  /\b(?:neurosurgery|neurocirurgia|(?:spine|spinal|cardiothoracic) surgery (?=clinic|consultation|assessment)|cirurgia (?:da coluna|cardiotorácica) (?=consulta|avaliação))\b/gi, ' ')
export function evaluationOnly(standard: string) {
  if (!workup.test(standard) || includesTreatment(standard)) return false
  const opinion = withoutDepartment(standard)
    .replace(/(?:搭桥|支架|手术|植入|切除|种植|介入治疗)(?:的)?(?:可行性|适应证|适用性)(?=复核|评估|会诊)/g,'')
    .replace(/\b(?:CABG|surgery|resection|implant|bypass) (?:eligibility|feasibility|candidacy)(?= review| assessment)/gi,'')
  return !intervention.test(opinion)
}

export const opinionService = /第二(?:诊疗|诊断|医疗)?意见|二次诊疗意见|second[- ](?:medical )?opinion|segunda opini[ãa]o|(?:pendapat|opini|pandangan) (?:medis |perubatan )?kedua/i
export function requestedOpinion(request:string, need?:string|null) {
  if (treatmentBudgetRequested(request) || /(?:不想|不需要|不要|不考虑|不用|no |without )(?:听取|获取|an? )?(?:第二(?:诊疗)?意见|second[- ]opinion)/i.test(request)) return false
  return need==='second_opinion' || positiveRequests(request).some(clause =>
    opinionService.test(clause) && !/已(?:有|经得到|经获得|经取得)|already (?:got|have|received)/i.test(clause))
}

export function intakeScope(disease: string, input: ReportSubmissionInput) {
  const p = input.basicInfo
  const submitted=[p.chiefComplaint,p.careNeedOther].filter(Boolean).join(' ').trim()
  if (separateVisitAndTreatment(submitted)) return
  if (requestedOpinion(submitted,p.careNeed)) return {
    evaluation:true, radiationRequested:false, opinion:true,
    instruction:'本次需要第二诊疗意见。standard和medical都点明第二意见服务，说明医生可根据现有资料复核什么、会影响哪项选择。只按明确的服务范围估价。一次初诊不能代替第二意见，不假定包含书面报告、切片重阅、远程服务、多学科会诊、新检查或治疗。alternative只比较另一种适用的评估方式，保留其适用条件。',
  }
  const request = consultationTopic(submitted)
  if (p.careNeed && !['other', 'second_opinion'].includes(p.careNeed)) return
  if (input.uploadedFiles.length || input.parsedFiles.length) return
  const lung = lungScope(disease, request)
  if (lung) return lung
  if (treatmentBudgetRequested(submitted)) return
  // Only an intake without a chosen procedure gets this default. Do not
  // turn a checkup request into a cancer workup or a dental visit into implants.
  const namedCondition = /^(?:[\u3400-\u9fffBT]{1,22}(?:癌|肿瘤|瘤|结石|结节|炎|疾病|病|畸形|血管病变|鳞状细胞癌|血管瘤|神经痛|坏死|发育不良|狭窄|滑脱|退变|间盘突出|淋巴瘤转化)|(?:[a-z]+ ){1,3}(?:cancer|tumou?r|disease|arthritis)|gallstones)$/i.test(request)
    && !intervention.test(request) && !treatmentBudgetRequested(request)
  if (request && request !== disease && !namedCondition &&
      !/^(?:衰老干预|衰老评估|抗衰老评估|咨询评估|初诊|仅咨询|只想初诊|仅评估|consultation only|assessment only)$/i.test(request)) return
  const screening = p.visitPurpose === 'premium_checkup'
  return {
    evaluation: true, radiationRequested: false, screening,
    instruction: screening
      ? '本次只评估健康体检。standard写基础体检，alternative写按风险补充筛查，只计明示体检范围，不指定治疗。'
      : '患者未指定治疗。standard为初诊与已有资料复核，medical只列一次国际门诊诊查费。alternative为按需补充检查评估。各地分别对比同一范围。解释该病种的就医资源、可能路径和决定条件，不预选治疗、疗程或套餐。诊断未明只作初步分诊。'
  }
}

export function scopeConflict(scope: ReturnType<typeof intakeScope>, budget: {
  standard: string
  alternative: string
  medical: { item: string }[]
}) {
  if (!scope) return false
  if (!scope.evaluation)
    return !scope.radiationRequested && [budget.standard, budget.alternative].every(s =>
      /放疗|放射治疗|IMRT|SBRT|SABR|radiother|radioter|radiation/i.test(s))

  if ('opinion' in scope && scope.opinion) {
    const covered = (s:string) => opinionService.test(s) && !includesTreatment(s)
    return !covered(budget.standard) || !budget.medical.some(r=>covered(r.item)) ||
      budget.medical.some(r=> !covered(r.item) && intervention.test(withoutDepartment(r.item))) ||
      (!covered(budget.alternative) && !evaluationOnly(budget.alternative))
  }
  return [budget.standard, budget.alternative].some(s => !evaluationOnly(s)) ||
    budget.medical.some(({ item }) => intervention.test(withoutDepartment(item)) ||
      (!('screening' in scope && scope.screening) &&
      (!/复核|复阅|阅片|读片|review|revisão|telaah|semakan/i.test(item) &&
        /PET|\bCT\b|MRI|抽血|会诊|显像|检测|检查费|免疫组化|化验|biopsy|imaging|testing|scan|laborat|biópsia|検査/i.test(item))))
}

export function comparisonRows(
  rows: {country: string; kind: string}[],
  budget: {standard: string; alternative: string; standardNote: string; alternativeNote: string},
) {
  return rows.map(row => ({
    ...row,
    method: row.kind === '常规' ? budget.standard : budget.alternative,
    scope: row.kind === '常规' ? budget.standardNote : budget.alternativeNote,
  }))
}

// The service named in the heading can be the reason for a consultation.
// A planning charge is not a treatment course. Price only the billed stage.
type EstimateScope = { standard: string; standardNote?: string; medical: {item: string; cny?: unknown}[] }
const limitedAssessment = /仅(?:作|做|含|限)?(?:门诊|初诊|评估|检查|会诊)|只(?:做|含|评估).{0,12}(?:评估|检查|会诊)|(?:assessment|evaluation|review|consultation|workup) only|only (?:an? )?(?:assessment|evaluation|consultation)|(?:apenas|somente) (?:a )?(?:avaliação|consulta|exames)|(?:avaliação|consulta) apenas|(?:penilaian|pemeriksaan|konsultasi|evaluasi) (?:sahaja|saja)|hanya (?:untuk )?(?:penilaian|pemeriksaan|konsultasi|evaluasi)/i
const planningLine = /放疗定位|放疗计划|定位与计划|计划设计|放疗模拟|(?:radiotherapy|radiation|treatment) planning|plane(?:ja|a)mento (?:da |de )?radioterapia|perancangan radioterapi|perencanaan radioterapi/i
const planningNote = /仅评估与计划|planning only|apenas avaliação e plane(?:ja|a)mento|penilaian dan perancangan sahaja|hanya evaluasi dan perencanaan/i
const delivered = /切除术?|植体植入|种植体及基台|基台与固定修复|手术与麻醉|手术费|减压术|椎间孔镜.*减压|固定修复体|放疗照射|照射治疗|照射治疗费|放疗全疗程|IMRT全?疗程|回输|细胞制备|置换术|术后住院|(?:放疗|照射|治疗)疗程|surgical resection|chemotherapy cycles|lobectomy|surgery fee|implant placement|radiotherapy course|tumor removal|surgical fee|taxa cirúrgica|ressecção|ciclos de quimioterapia|cirurgia e anestesia|biaya operasi|caj pembedahan|pemasangan implan|lobektomi|mastektomi|radical mastectomy|(?:segment |surgical )resection|bayaran pembedahan|pembedahan dan|asumsi operasi/i
const assessmentLine = /^(?:术前|preoperative)|咨询费|评估费|方案评估|适配评估|consultation fee|surgical assessment|avaliação pré|penilaian pra|evaluasi pra/i
export function budgetScope(b: EstimateScope): 'planning'|'consultation'|'treatment' {
  const note = b.standardNote ?? ''
  const charged = b.medical.filter(row => row.cny && !assessmentLine.test(row.item))
  if (charged.some(row => medicationMonths(row.item) || /药(?:物|品)?(?:费|一个周期)/i.test(row.item) && !/评估|检测|测试|咨询|复查|随访/i.test(row.item))) return 'treatment'
  if (charged.some(row => delivered.test(row.item))) return 'treatment'
  // A missing fee affects the subtotal, not the requested clinical stage.
  // Excluding surgery, for example, does not exclude a listed irradiation.
  const includesDelivery = /(?:含|包括|涵盖|includes?|including|inclui|incluindo|merangkumi|mencakup|termasuk)[^;；。.]{0,68}(?:照射|回输|化疗|切除术|植体植入|irradiation|beam delivery|irradiação|penyinaran|infusion|infusão|infusi|infus\b)/i
  const positive = note.replace(/(?:不含|未含|不包括|排除|excludes?|excluding|without|não inclui|sem\b|tidak termasuk|tanpa)[^;；。.]+/gi,'')
  if (!planningNote.test(note) && !limitedAssessment.test(note) && includesDelivery.test(positive) &&
      b.medical.some(r=>!r.cny && !assessmentLine.test(r.item) &&
        (delivered.test(r.item) || /照射|irradiation|beam delivery|irradiação|penyinaran/i.test(r.item)) &&
        !/评估|计划|咨询|适用|可行性|assessment|evaluation|planning|consultation|avaliação|penilaian|evaluasi/i.test(r.item))) return 'treatment'
  const assessment = assessmentLinesOnly(b) || evaluationOnly(b.standard) || limitedAssessment.test(note) ||
    /体检|健康筛查|check[- ]?up|health screen|pemeriksaan (?:kesehatan|kesihatan|asas)|saringan kesihatan/i.test(b.standard) ||
    (workup.test(b.standard) && /不含手术|不含治疗|excludes surgery|without treatment|sem cirurgia|tidak termasuk (?:operasi|pembedahan)/i.test(note))
  if (planningNote.test(note) || (charged.some(r => planningLine.test(r.item)) && (assessment || planningLine.test(b.standard)))) return 'planning'
  return assessment ? 'consultation' : 'treatment'
}
// Score the priced stage, independent of whether this is a new result
// or a reopened one. A planning-only visit does not document delivery.
export function scoringService(b:EstimateScope, enquiry=false) {
  const visit = evaluationOnly(b.standard)
  const assessment = enquiry || visit || (!!b.medical?.length && budgetScope(b)!=='treatment')
  let standard=assessment && !visit ? '专科初诊与资料复核' : b.standard
  // A generic course heading can have one unambiguous delivery technique
  // in the actual price line. Never infer delivery from planning or extras.
  if(!assessment && /放疗|放射治疗|外照射|radiotherapy|radiation therapy/i.test(standard)
    && !/IMRT|调强|IMPT|SBRT|SABR|proton|carbon[ -]?ion|质子|重离子/i.test(standard)){
    const delivered=b.medical?.some(r=>r.cny&&
      /调强(?:适形)?(?:放疗|放射治疗|照射)(?:全程|疗程|实施|费)|IMRT\s*(?:照射|实施|全疗程)|(?:IMRT\)?|intensity[ -]modulated radiotherapy) (?:delivery|sessions?|fractions?|course)|course of IMRT\b/i.test(r.item)&&
      !/(?:不含|不包括|未含|除外|另计|exclud(?:es?|ing)|without|not including)|(?:仅|only )?(?:计划设计|plan only|planning only)/i.test(r.item))
    if(delivered)standard+=' (IMRT)'
  }
  return {assessment,standard}
}

export function consultationBudget(b: EstimateScope) {
  return budgetScope(b) === 'consultation'
}

const alternatives = [
  [/全髋|total hip|\bTHA\b/i, /全膝|单髁|total knee|\bTKA\b/i],
  [/单髁|unicompartmental/i, /全膝|total knee/i],
  [/单颗|single[- ]tooth/i, /全口|全颌|全弓|all[- ]on[- ]\d|full[- ]arch/i],
  [/all[- ]on[- ]4|四(?:枚|颗)植体/i, /all[- ]on[- ]6|六(?:枚|颗)植体/i],
  [/质子|\bproton/i, /重离子|carbon[- ]ion|heavy[- ]ion/i],
  [/IMRT|SBRT|放疗|radiotherapy|radioterapia/i, /肺叶切除|切除肺叶|lobectom|肺段切除|pneumonectomy/i],
  [/CAR[- ]?T|嵌合抗原受体/i, /造血干细胞移植|stem cell transplant/i],
  [/融合术|TLIF|OLIF|spinal fusion/i, /单纯减压|decompression alone/i],
  [/冠脉搭桥|冠状动脉旁路|\bCABG\b/i, /冠脉支架|\bPCI\b/i],
] as const

// Do not conflate a comparison or a discussed alternative with the service
// actually delivered. Combined approaches may explicitly name both.
export function contradictoryRoute(method: string, tech: string) {
  const affirmative = tech.split(/[。；;，,]/).filter(s =>
    !/不含|不适|无法|不能|排除|不采用|不涉及|不做|并非|而非|可考虑|ineligible|unfit|instead of|without|\bnot\b|exclud|sem |tidak |sebagai alternatif/i.test(s)
  ).join(' ')
  return alternatives.some(([left,right]) =>
    (left.test(method) && !right.test(method) && !left.test(affirmative) && right.test(affirmative)) ||
    (right.test(method) && !left.test(method) && !right.test(affirmative) && left.test(affirmative)))
}

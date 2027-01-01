import { outsideGeneralClinic } from './selfPay.js'
import { specifiesSite } from '../archiveStage.js'
import { interventionCharge, treatmentBudgetRequested } from '../serviceScope.js'
import type { Budget } from '../patientContext.js'
import { archivedExam } from './clinicEstimates.js'
import type { GeneratedReport } from '../types.js'

type Draft=Pick<Budget,'medical'|'extras'|'standard'|'standardNote'|'standardDescription'|'alternative'|'alternativeCny'|
  'alternativeNote'|'alternativeBasis'|'singlePlan'|'costAdvice'|'patientReminders'|'reminders'|'schedule'|'planComparison'|
  'firstVisit'|'next'|'alternativeDescription'|'followingStage'>
const tests={
  periodontal:/牙周(?:专科)?(?:系统|专科|初诊)?(?:检查|评估|探诊)|牙周专科初诊|(?:periodontal|gum) (?:health )?(?:exam|check|assessment|charting|evaluation|consultation)/i,
  panorama:/全景(?:片|牙片|影像|X线)|口腔曲面(?:体层|断层)|panoramic (?:dental )?(?:radiograph|image|scan|x[- ]?ray|film)|\bOPG\b/i,
  cbct:/\bCBCT\b|口腔CBCT|锥形束(?:CT|计算机)|cone[- ]beam/i,
  mri:/MRI|磁共振|核磁/i,
  ct:/(?<![a-z-])CT(?![a-z])|计算机断层(?!摄影牙片)/i,
  pet:/PET[- /]?CT|正电子/i,
  ultrasound:/超声|彩超|[Bb]超|ultrasonography|ultrasound/i,
  ecg:/心电图|\bECG\b|\bEKG\b|electrocardiogram/i,
  mammo:/钼靶|乳腺X线|mammogra/i,
  cbc:/血常规|全血细胞计数|\bCBC\b|complete blood count/i,
  psa:/\bPSA\b|前列腺特异(?:性)?抗原/i,
  eyePressure:/眼压(?:测定|测量|检查)|tonometry/i,
}
type Test=keyof typeof tests
const services=(text:string)=>(Object.keys(tests) as Test[]).filter(key=>tests[key].test(text))
const asking=/希望做|想(?:做|查|了解|问|知道)|只(?:做|查|问|要)|仅(?:做|问|查)|检查费|查一下|多少钱|费用|价格|how much|\b(?:want|need|only|cost|price|fee)\b/i
const procedure=/手术|术前|术后|治疗|放疗|化疗|切除|穿刺|活检|药费|用药|住院|刮治|根面平整|洗牙|洁治|正畸|种植|拔牙|修复|补牙|根管|牙冠|体检套餐|复诊|复查|会诊|第二意见|重阅|阅片|开药|评估方案|surgery|operation|treatment|therapy|biopsy|extraction|cleaning|implant|scaling|planing|aftercare|second opinion|medication|follow.up|admission|package/i
const prior=/已经|已做|已拍|现有|带来|带着|复核|做过|看过|显示|结果|未做|不做|不要|不含|或|与否|对比|比较|现持|already|results?|prior|had |done |previous|without|compare|versus|\bor\b/i
const billedTogether=/套餐|打包|签约|按院方|押金|实际已付|凭证|报价单|收据|含在|已包含在|bundled|package|invoice|quoted by|already paid|included in/i
const otherService=/疗程|费用合计|治疗费|随访|复诊|术前|术后|术中|复查|再评估|麻醉|病房|药费|护理|复诊|follow.up|reassessment|\b(?:pre|post)[- ]?op/i
const anyIntervention=(s:string)=>procedure.test(s)||interventionCharge(s)
export function requestedTests(request:string) {
  const s=request.normalize('NFKC')
  if(!asking.test(s)||prior.test(s)||procedure.test(s)||treatmentBudgetRequested(s))return
  const wanted=services(s)
  if(!wanted.length)return
  // Mixed requests for tests and interventions retain the full care plan.
  // An isolated mention of imaging in medical history is not an order.
  if(wanted.length===1&&!/(?:只|仅)(?:需|要|做|估|想|算|问|查|了解)|(?:only|just)\b/i.test(s))return
  return wanted
}
export function testInstruction(text:string) {
  return requestedTests(text)
    ? '本次只估患者点名的检查，逐项写出服务范围、部位和计费数量。分清已做和拟做检查。面诊、取样、判读已含在检查中时不重复计费。其他备选检查、治疗或复诊只能说明何时需要，不加进本次金额。'
    : undefined
}

// Select only independent rows in the same bill. A row offering two
// different modalities never prices the cheaper one by itself.
export function selectTests(b:Draft,lang:'zh'|'en',request:string){
  const wanted=requestedTests(request)
  if(!wanted||!b.medical?.length||billedTogether.test(b.standard+' '+b.standardNote)||
    b.medical.some(r=>billedTogether.test(r.item+' '+r.note))||
    !b.medical.some(r=>anyIntervention(r.item)||otherService.test(r.item)))return false
  const rows:Draft['medical']=[]
  for(const key of wanted){
    const options=b.medical.filter(r=>tests[key].test(r.item)&&!otherService.test(r.item)&&
      r.billing!=='included'&&r.billing!=='conditional'&&r.billing!=='bundlable'&&r.billing!=='historical')
    if(options.length!==1)return false
    const [item]=options
    if(services(item.item).length!==1||anyIntervention(item.item))return false
    rows.push({...item})
  }
  if(b.medical.some(r=>!services(r.item).length&&!anyIntervention(r.item)&&!otherService.test(r.item)&&
     r.item.length>1&&request.toLowerCase().includes(r.item.toLowerCase())))return false
  if(new Set(rows.map(r=>r.item)).size!==wanted.length||!rows.some(r=>r.cny))return false
  return testVisit(b,rows,lang)
}

function testVisit(b:Draft,rows:Draft['medical'],lang:'zh'|'en'){
  const zh=lang==='zh'
  const names=rows.map(r=>r.item).join(zh?'、':', ')
  const title=rows.some(r=>tests.periodontal.test(r.item))&&rows.some(r=>tests.panorama.test(r.item)||tests.cbct.test(r.item))?
    zh?'牙周检查与牙片评估':'Gum assessment and dental imaging':zh?'门诊检查':'Outpatient testing'
  const detail=zh?'本次按'+names+'估算。补充检查和治疗另计。':
    'This estimate covers '+names+'. Additional tests and treatment are separate.'
  const action=zh?'把现有检查和你想了解的问题发给我们，便于核对检查项目、是否需要预约和出结果的时间。':
    'Share your existing results and questions so we can check which tests to arrange, booking requirements and when to expect results.'
  const special=rows.some(r=>tests.periodontal.test(r.item))&&rows.some(r=>tests.panorama.test(r.item)||tests.cbct.test(r.item))
  const reason=special
    ? zh?'先由牙周科检查牙龈和牙齿松动情况，结合牙片了解牙齿周围的骨支持，再讨论哪些牙可以保留。':
      'A periodontist can assess your gums and tooth mobility and check bone support on the X-ray before discussing which teeth can be saved.'
    :zh?'医生结合检查结果说明可能的原因，再和你讨论是否需要进一步诊疗。':
      'A clinician can review the results, explain possible causes and discuss whether further care is needed.'
  const limits=zh?'治疗和复诊需结合检查结果再安排。':'Treatment and follow-up depend on your results.'
  b.standard=title
  b.medical=rows
  b.standardNote=detail
  b.standardDescription=reason
  b.planComparison=reason
  b.costAdvice=action
  b.next=action
  b.firstVisit=reason
  b.extras=[]
  b.alternativeCny=null
  b.alternativeBasis='variable'
  b.alternative=zh?'检查后再讨论治疗':'Discuss care after testing'
  b.alternativeNote=limits
  b.singlePlan=true
  delete b.alternativeDescription
  delete b.followingStage
  b.patientReminders=b.reminders=[detail,action,limits]
  // A change in medical scope says nothing about whether the archived
  // living amounts were daily rates or already covered the entire trip.
  b.schedule={trips:[],arrival:null,treatmentDays:null,continuous:false,dailyLiving:b.schedule?.dailyLiving,reviewOnly:true}
  return true
}

export function restoreTests(a:GeneratedReport['aning'],lang:'zh'|'en',request:string){
  const b=a.budget
  if(selectTests(b,lang,request))return true
  const wanted=requestedTests(request)
  if(!wanted||a.team.hospitals.length!==1||specifiesSite(request)||
     !/合作机构|partner (?:clinic|hospital)/i.test(b.standardNote)||
     outsideGeneralClinic(request,b.standardNote)||billedTogether.test(request+' '+b.standardNote)||
     /指定|合作价|医院报价|书面意见|第二诊疗|二次意见|(?:多|两|\d+)次|multiple|twice|private|written|second opinion|quote/i.test(request)||
     !b.medical.some(x=>services(x.item).length>1)&&!b.medical.some(x=>!x.cny)||
     !b.medical.some(x=>anyIntervention(x.item))||
     b.medical.some(row=>billedTogether.test(row.item+' '+row.note)||outsideGeneralClinic(row.item,row.note)))return false
  const example=archivedExam(a.team.hospitals[0].name,wanted,lang==='zh')
  if(!example)return false
  const e=a.pricing??={status:'no_match',flags:[],records:[],missing:[]}
  e.budgetBasis=example.basis
  return testVisit(b,example.medical,lang)
}

import type {GeneratedReport} from '../types.js'
import {includesTreatment,interventionCharge,operationService} from '../serviceScope.js'
type Budget=GeneratedReport['aning']['budget']
type Input=Pick<Budget,'standard'|'standardNote'|'medical'|'alternative'|'alternativeNote'|'alternativeCny'|'planComparison'|'costAdvice'> &
  Partial<Pick<Budget,'alternativeBasis'|'standardDescription'|'alternativeDescription'|'schedule'|'patientReminders'|'reminders'|'singlePlan'|'imrtSessions'>>
const visit=/病理会诊|复核|检查|评估|问诊|初诊|第二意见|诊疗意见|咨询|assessment|consultation|evaluation|work.up|second opinion|review|avaliação|consulta|konsultasi|penilaian|evaluasi/iu
const limited=/(?:不含|不包括|不包含|不计入|仅做评估.{0,8}不涉及)(?:后续|任何|实际|正式|进一步的?)?(?:治疗(?!期|计划|方案|前|中|后)|手术和治疗)|(?:评估|检查|复核|会诊)(?:费)?(?:另计)?[，。； ]*(?:治疗|手术)另计|\b(?:(?:evaluation|consultation|assessment|review) only|no (?:active )?treatment|(?:exclud(?:e[sd]?|ing)|without|does not include) (?:any |the |subsequent |active |further )?treatment|treatment is separate)\b|não inclui tratamento|tidak termasuk (?:pengobatan|rawatan)/iu
const later=/(?:术中|术后|住院照护|术后病理|手术室|术中耗材|切除|治疗费|放疗期间|放疗实施|化疗药|放射治疗|住院护理|(?:光子|质子|调强|术后)放疗|实际照射|放疗照射|回输|种植体植入)|\b(?:post.op\w*|intraoperative|inpatient stay|operating room|radiation delivery|chemotherapy cycle|adjuvant|infusion|irradiation|radiotherapy|radioterapia|pembedahan|operasi)\b/iu
const review=/适应证|是否需要|可行性|咨询|评估|复核|术前|治疗前|评审|意见|pre.op\w*|review|pre.treatment|assessment|consultation|eligibility|decision/iu
const projection=/定位|计划设计|模拟定位|照射计划|simulation|treatment planning|radiation planning|dosimetry/iu
const namesPlan=/含定位|包括定位|与定位|及定位|含放疗计划|含模拟|including simulation|includes (?:simulation|treatment planning)|plus simulation/iu

// An assessment can itself include treatment planning. Only separate later
// care where the primary plan explicitly excludes treatment and the ledger
// contains both an independent assessment and an actual treatment charge.
export function separateVisit(b:Input,lang:string){
  const limit=[b.standardNote,b.standardDescription].filter(Boolean).join(' ')
  if(!visit.test(b.standard)||!limited.test(limit)||includesTreatment(b.standard)||
    /(?:[+＋]|加|与|和|及|plus |and |dan |com )(?:治疗|疗程|手术|照射|住院|放疗|切除|植入|surgery|treatment|radiation|lobectomy|mastectomy|therapy|operative|operasi|pembedahan)/iu.test(b.standard))return false
  const treatment=(item:string)=>!review.test(item)&&!projection.test(item)&&
    (interventionCharge(item)||operationService.test(item)||later.test(item))
  if(!b.medical.some(row=>treatment(row.item)))return false
  const keepPlanning=namesPlan.test([b.standard,limit].join(' '))
  const removed=b.medical.filter(row=>treatment(row.item)||(!keepPlanning&&projection.test(row.item)))
  const evaluation=b.medical.filter(row=>!removed.includes(row))
  if(!evaluation.length||!evaluation.some(row=>row.cny&&visit.test(row.item+' '+row.note)))return false
  b.medical=evaluation
  if(!evaluation.some(row=>/照射|IMRT|irradiation/iu.test(row.item)))b.imrtSessions=null
  if(b.schedule&&!keepPlanning)b.schedule.planningOnly=false
  const zh=lang==='zh'
  if(lang==='zh'||lang==='en'){
    const scope=zh?'本次按评估和资料复核估算，后续治疗另计。':
      'This budget covers assessment and review of your records. Further treatment is separate.'
    const factors=zh?'能否沿用已有检查结果、是否需要补做检查，会影响评估费用。':
      'Assessment costs depend on which existing results the specialist can use and whether further tests are needed.'
    const clarify=zh?'出发前可以先把已有报告发给我们，了解哪些资料能用、哪些需要补充。':
      'Send existing reports before travel so we can ask which results can be used and what else is needed.'
    const hasOption=!!b.alternativeCny&&!b.singlePlan&&treatment(b.alternative||'')&&
      !/含评估|含初诊|includes? (?:the )?(?:first visit|assessment)/iu.test(b.alternativeNote||'')
    if(hasOption)b.alternativeBasis='independent'
    b.planComparison=hasOption?zh?'先看评估需要准备的费用。医生确认适合后，再考虑下面的治疗方案和预算。':
      'Start with the assessment budget. The separate treatment estimate applies only if the specialist recommends that option.':scope
    b.standardNote=scope
    b.costAdvice=factors
    b.reminders=[scope,factors,clarify]
    if(b.patientReminders)b.patientReminders=[...b.reminders]
  }
  return true
}

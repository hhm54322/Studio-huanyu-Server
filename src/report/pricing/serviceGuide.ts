import { estimate } from '../aningBudget.js'
import type { ArchiveIntake } from '../archiveReadiness.js'
import { budgetScope } from '../comparisonScope.js'
import { complexImplant } from '../dentalKnowledge.js'
import { edentulousSite, singleImplantArch, upperProcedure } from '../implantSite.js'
import { asksAboutStay } from '../patientQuestions.js'
import { asksForWholeService } from '../serviceScope.js'
import type { GeneratedReport } from '../types.js'
import type { Evidence } from './catalog.js'
import { shortVisitAllowance, standardLiving } from './living.js'
import { hasOtherSite } from './providerSheet.js'
import { paediatricRequest } from './serviceTopics.js'
import { archGuide, singleArch, type GuidePrice } from './servicePublication.js'

type Language='zh'|'en'
type Arch=NonNullable<ReturnType<typeof singleImplantArch>>
const four=/\ball[ -]*on[ -]*(?:4(?!\d)|four\b)|(?:四|4)颗?植体(?:支撑|支持)(?:的)?(?:单颌|半口|整排)固定桥/iu
const anotherPlan=/all[ -]*on[ -]*(?:6|six|8|eight)|植骨|骨增量|骨移植|额外植体|加种|覆盖义齿|单颗|单个植体|翻修|再种植|修理|换桥|修补|(?:\b(?:bone )?graft(?:s|ing)?|augmentation|overdentures?|extra implants?|replacement bridge|revision|repairs?|single (?:implant|tooth)|[568] implants?)\b/iu
const specified=/鼎植|美奥|德系|诺贝尔|士卓曼|瑞士|韩国植体|\b(?:ding[ -]?zhi|straumann|nobel|osstem|zirconia only|insured|insurance coverage|reimbursement)\b|医保|报销|只用氧化锆/iu
const otherStage=/做过|术后|复诊费|已(?:经)?(?:做|种|植入|装)|更换|单独|仅(?:要|做|问|算|想)|只(?:要|做|问|算|想了解)(?:临时|最终|修复|手术|植体)|不做|不想做|不要|不含|拒绝|\b(?:already (?:have|got|placed)|instead of|without (?:the )?(?:final|temporary|provisional|surgery)|(?:only|just) (?:the )?(?:implant|bridge|surgery|provisional|temporary|definitive|final)|(?:bridge|abutment|fixtures?|surgery|evaluation|teeth) (?:alone|only)|declin(?:e|ed)|do not want|don['’]t want)\b/iu
const component=/临时(?:桥|牙|假牙|修复)|(?:正式|最终|永久)(?:桥|牙|修复)|基台|牙冠|扫描|牙片|(?:治疗|术前|手术)检查|(?:临时|永久)?牙桥|植体(?:单价|费)|\b(?:(?:temporary|provisional|permanent|final|definitive|interim) (?:fixed )?(?:teeth|dentures?|bridge|restoration)|abutments?|fixtures?|crowns?|scan|radiographs?|x[- ]?rays?|ct|cbct)\b/iu
const previousProcedure=/\b(?:had|received|completed|after|since)\s+(?:an? |the |my |his |her |lower |upper |successful |a previous ){0,5}all[ -]*on|(?:做完|做过|种完|已经做了|刚做完).{0,12}all[ -]*on/iu
const normalize=(s:string)=>s.normalize('NFKC').replace(/[‐‑–—]/gu,'-').replace(/[ \t]+/gu,' ')

// The form's selected topic is not permission to bill a procedure the
// patient has declined, completed or only wants reviewed.
export function guideScope(request:string,birth?:string|null) {
  const s=normalize(request)
  if(!four.test(s)||hasOtherSite(s)||specified.test(s)||anotherPlan.test(s)||
    complexImplant.test(s)||upperProcedure.test(s)||paediatricRequest(birth,s))return
  const intent=s.replace(/^(?:Consultation topic|咨询项目|咨询主题|就诊方向)[^\n]*\n/iu,'')
  const bill=s.replace(/(?:包含|含有|含)(?=临时|过渡|最终|手术|牙冠|植体|基台)/gu,'包括')
  if(otherStage.test(intent)||previousProcedure.test(intent)||!asksForWholeService(bill,four,component))return
  return singleImplantArch(s)
}

function description(lang:Language,arch:Arch) {
  const zh=lang==='zh'
  const site=zh?{upper:'上颌',lower:'下颌',single:'单颌'}[arch]:{upper:'upper arch',lower:'lower arch',single:'one arch'}[arch]
  return {
    service:zh?site+' All-on-4 种植修复（临时桥和最终固定桥）':'All-on-4 for '+site+' with provisional and final fixed bridges',
    scope:zh?'包括面诊和扫描、手术、四颗植体和基台、临时桥与最终固定桥、加工、用药及在华复查影像。':
      'Includes the consultation, scan, surgery, four implants and abutments, provisional and final fixed bridges, lab work, medication and follow-up imaging in China.',
    exclusions:zh?'如果需要植骨或增加植体，医生会调整方案，费用另算。':
      'If you need a bone graft or additional implants, the clinic will need to revise the plan and price.',
    factors:zh?'植体系统和最终牙桥的材质会影响费用。请医生说明不同材料的咬合感受、清洁方式和维修费用。':
      'The implant system and final bridge material affect the price. Ask how the options differ in bite, cleaning and repair costs.',
    decision:zh?'医生会先了解骨量和咬合情况，再判断四颗植体能否支撑固定桥。当天能否装临时牙还要看植体的初期稳定性。':
      'Your dentist will check your bone and bite to see whether four implants can support a fixed bridge. Same-day temporary teeth depend on how stable the implants are at surgery.',
    travel:zh?'常规方案通常分两次来华，每次约 10 至 14 天。第一次检查、种植并装临时牙。回家愈合约半年后，医生复查合适再装最终固定桥。':
      'A typical plan involves two trips to China of about 10–14 days each. The first covers assessment, surgery and provisional teeth. After about six months of healing at home, you return for the final bridge if the dentist confirms you are ready.',
    next:zh?'有近期牙片的话，可以和希望来华的时间一起发给我们。我们可以帮你向种植团队了解临时牙安排、最终桥材质和两次到院的时间。':
      'Send us your preferred travel dates and any recent dental images you have. We can help you check temporary tooth options, final bridge materials and the dates for each visit.',
  }
}

export function serviceBudget(request:string,lang:string,birth?:string|null) {
  if(lang!=='zh'&&lang!=='en')return
  const arch=guideScope(request,birth)
  if(!arch)return
  const guideSource=archGuide()
  if(!guideSource)return
  const d=description(lang,arch),zh=lang==='zh'
  const budget=estimate.parse({
    disease:edentulousSite(request)?(zh?'牙列缺失':'Complete tooth loss in one arch'):(zh?'种植牙咨询':'Dental implant consultation'),
    standard:d.service,standardNote:d.scope,standardDescription:d.decision,
    medical:[{item:d.service,cny:guideSource.cny,billing:'separate',note:d.scope}],
    message:d.decision,firstVisit:d.decision,next:d.next,uncertainty:d.exclusions,costAdvice:d.factors,
    planComparison:d.travel,course:d.travel,stay:d.travel,
    schedule:{trips:[],arrival:null,treatmentDays:null,continuous:false,dailyLiving:true},
    singlePlan:true,alternative:zh?'评估后再决定治疗方案':'Decide on treatment after assessment',
    alternativeBasis:'variable',alternativeCny:null,alternativeNote:d.decision,
    living:standardLiving(lang,request)??shortVisitAllowance(lang),extras:[],
    reminders:[d.exclusions,d.factors,zh?'机票和在华食宿另作预算，两次往返都要考虑。':'Budget separately for flights, accommodation and meals on both trips.'],
  })
  return {budget,guideSource}
}

export function bindGuide(e:Evidence,source:GuidePrice){
  e.budgetBasis={kind:'self-pay',source:source.scope.id,checkedAt:source.checkedAt,digest:source.digest}
  delete e.optionalPrices
  delete e.scenarios
}

export function restoreServiceBudget(report:GeneratedReport,lang:string,request:string,input?:ArchiveIntake){
  const {budget:b,pricing:e,world:w}=report.aning
  if(!e||input?.hasRecords||input?.visitPurpose==='premium_checkup'||!four.test(normalize(b.standard))||
    e.budgetBasis?.source&&e.budgetBasis.source!==singleArch.id||
    e.budgetBasis&&e.budgetBasis.kind!=='self-pay'||e.visitExample||e.consultationPair||e.screeningExample||
    b.schedule?.planningOnly||b.schedule?.reviewOnly||budgetScope(b)!=='treatment'||
    b.scoreBasis&&'status'in b.scoreBasis&&['mismatch','urgent'].includes(b.scoreBasis.status))return
  const scope=[b.standard,...b.medical.map(r=>r.item)].join(' ')
  if(hasOtherSite(scope)||specified.test(scope)||anotherPlan.test(scope)||
    !singleImplantArch(scope+' '+request)||!/(临时|过渡|temporary|interim|provisional)/iu.test(scope+' '+b.standardNote)||
    !/(最终|永久|正式|final|definitive|permanent)/iu.test(scope+' '+b.standardNote))return
  const plan=serviceBudget(request,lang,input?.dateOfBirth)
  if(!plan)return
  if(e.budgetBasis?.digest===plan.guideSource.digest&&b.medical.length===1&&
     b.medical[0].cny?.every((n,i)=>n===plan.guideSource.cny[i])&&!b.alternativeCny)return
  bindGuide(e,plan.guideSource)
  Object.assign(b,{...plan.budget,disease:b.disease,living:b.living,schedule:b.schedule,
    patientReminders:[...plan.budget.reminders]})
  delete b.factors
  delete b.alternativeDescription
  delete b.followingStage
  for(const [i,row] of w.routes.entries()){
    delete row.visitQuote
    row.local=i===0?[...plan.guideSource.cny]:null
    row.usd=null
    row.method=i%2?b.alternative:b.standard
    row.tech=i%2?b.alternativeNote:b.standardNote
    row.scores=[null,null,null,null,null]
  }
  w.interpretation=[]
  w.warning=b.standardNote
  w.waitSummary=''
}

export function describeService(report:GeneratedReport,lang:Language){
  const {budget:b,pricing:e,team:t}=report.aning
  if(e?.budgetBasis?.kind!=='self-pay'||e.budgetBasis.source!==singleArch.id)return
  const arch=singleImplantArch(b.standard)
  if(!arch||!four.test(b.standard))return
  const d=description(lang,arch),zh=lang==='zh'
  b.next=d.next
  b.costAdvice=d.factors
  const travel=zh?'如果回家等愈合，通常需要第二次来华安装最终固定桥。下方单颌预算已包括临时牙和最终固定桥。':
    'If you go home to heal, plan to return to China for your final bridge. The estimate for one arch covers both the provisional and final teeth.'
  b.message=report.treatment=travel+'\n'+d.decision
  t.costFactors=zh?'植体系统、最终桥材质以及是否需要额外的骨增量治疗。':
    'The implant system, final bridge material and any additional grafting needed.'
  t.upgrade=zh?'专业评估可以结合你的牙片，说明骨量是否足够、何时能用临时牙，并向拟就诊的门诊核对两次行程的具体收费和复诊安排。':
    'A professional review can help assess bone support and when temporary teeth may be possible. We can also check the proposed clinic’s fees for both visits and its follow-up arrangements.'
  if(!b.guide)return
  const faq=b.guide.faq
  if(faq[1])faq[1][1]=d.scope
  if(faq[2])faq[2][1]=d.exclusions
  if(!b.schedule||b.schedule.reference||b.schedule.trips?.length&&!b.schedule.dailyLiving)return
  // Both visits are planning ranges from the same offer. Exclude the
  // interval spent at home. The daily basket remains a per-day amount.
  b.schedule.trips=[[10,14],[10,14]]
  b.stay=t.duration=zh?'通常分两次来华，每次约 10 至 14 天。':'Usually two trips of about 10–14 days each.'
  if(report.plan)report.plan.duration=b.stay
  b.course=zh?'两次来华，间隔约半年':'Two trips about six months apart'
  b.guide.captions[1]=zh?'两次行程合计，不含回家等待愈合的时间':'Total for both trips, excluding recovery at home'
  b.guide.courseTitle=zh?'种植到最终修复':'From surgery to the final bridge'
  b.guide.captions[3]=zh?'通常每次约 10 至 14 天，按愈合情况安排第二次':'Usually 10–14 days per trip. Healing determines the return date.'
  const trip=faq.find(([q])=>asksAboutStay(q))
  if(trip)trip[1]=d.travel
}

import type { GeneratedReport } from './types.js'
import type { Budget, PatientLanguage } from './patientContext.js'
import { mixedLine } from './includedServices.js'
import { invalidAlternative } from './clinicalIntent.js'
import { shortVisitAllowance } from './pricing/living.js'
import { withoutIllustrativeLimit } from './pricing/courseBudget.js'
import { clearUnsupportedOffer } from './patientComparison.js'
import { episodeMatch, investigationMatch, statedFractions, type Match } from './pricing/episodeMatch.js'
import { applyBill, episodeLedger, postoperativeLimit, type EpisodeBill } from './pricing/episodeLedger.js'
import { clinicOrder } from './pricing/clinicOrders.js'
import { orderKind, orderMatch } from './pricing/orderMatch.js'
import type { Evidence } from './pricing/catalog.js'

type Data=GeneratedReport['aning']
type Draft=Omit<Budget,'score'>
const repriceable=(id?:string):id is Match['source']=>!!id && ['xhImrt','pdAdmission','vatsAdmission','conservingAdmission','bjWorkup'].includes(id)
const isPaid=(rows:Draft['medical'])=>rows.some(x=>x.cny!=null)
const treatmentEstimate=(b:Draft)=>b.medical.length>1 && b.medical.every(r=>!!r.cny || r.billing!=='included'&&r.billing!=='conditional')
const quoteNumber=/(?:已确认|实际支付|已支付|已缴费|首付款|发票|报价单|患者提供|原始收据|[Ii]nvoice|amount paid|quoted by|paid deposit)/i

// Keep the clinical reasoning, including questions about subsequent
// treatment. Remove sentences about the superseded price and inclusions.
function clinicalLead(text:string|undefined, fallback:string, zh:boolean){
  const fragments=(text||'').split(/\n+/).map(p=>p.split(zh?/(?<=[。！？])/:/(?<=[.!?])\s+/)
    .filter(s=>!/(?:费用|付费|自费|预算|开支|额外收费|花费|报价|价目|单价|价格|计入|包含|另计|首月|本次只|方案[一二]|两种方案|备选|国际部|普通部|特需|[¥￥$€£]|\d\s*(?:万?元|美元)|\b(?:charges?|costs?|fees?|covers?|included?|includes|prices?|estimates?|budget|quoted?|first month|CNY|RMB|USD|alternative|both options|VIP)\b)/iu.test(s))
    .join(zh?'':' ').trim()).filter(Boolean)
  return fragments[0]&&fragments[0].length>=(zh?15:45)?fragments.join('\n'):fallback
}

function replaceOrder(b:Draft,lang:'zh'|'en',request:string,birth?:string|null,prior?:Evidence['budgetBasis']) {
  const match=orderMatch(b,request,birth,prior?.source)
  if(!match||prior?.source&&orderKind(prior.source)&&match.kind!==orderKind(prior.source))return
  const zh=lang==='zh',bill=clinicOrder(match,zh)
  if(!bill)return
  applyBill(b,bill,zh)
  const assessment=['stagingReview','thoracicAssessment','recordsVisit','paediatricReview'].includes(match.kind)
  // Replacing the order also replaces its alternatives. Retain conditional
  // services only if they belong to this clinical stage.
  b.extras=b.extras?.filter(row=>!assessment&&!row.cny&&row.billing==='conditional'&&
    /^(?:如需|若需|若医生|如果|若发生|如出现|仅在|if |when |only if )/i.test(row.note))??[]
  b.singlePlan=true
  b.alternativeCny=null
  b.alternativeBasis='variable'
  b.alternative=assessment?(zh?'按需补充检查':'Further testing if needed'):(zh?'由专科评估后确认方案':'Confirm the plan after specialist review')
  b.alternativeNote=bill.advice
  delete b.alternativeDescription
  delete b.followingStage
  delete b.factors
  delete b.firstMonthIncluded
  b.planComparison=bill.decision
  b.message=['thoracicAssessment','paediatricReview'].includes(match.kind)?bill.decision:clinicalLead(b.message,bill.decision,zh)
  b.uncertainty=bill.advice
  if(assessment){
    b.firstVisit=bill.decision
    // No schedule on a legacy basket means unknown units. Leave those
    // units for restoreDailyLiving to recover from the original row notes.
    b.schedule={trips:[],arrival:null,treatmentDays:null,continuous:false,dailyLiving:b.schedule?.dailyLiving,reviewOnly:true}
    b.course=zh?'本次先做专科评估':'Initial specialist assessment'
  }
  return bill
}

// A line classified as paid, invoiced, provider-specific or packaged is
// never transplanted. Only replace a self-pay illustration as an entire
// episode. This runs before downstream writing, and on the detached copy
// when opening older reports.
export function useSelfPayEpisode(b:Draft,lang:PatientLanguage,request:string,birth?:string|null,
  prior?:Evidence['budgetBasis']) {
  if(lang!=='zh'&&lang!=='en'||prior?.kind==='partner'||prior?.kind==='posted'&&!repriceable(prior.source)||
      !b.medical?.length || b.screeningOffers ||
      b.schedule?.planningOnly || b.extras?.some(x=>x.cny&&(x.billing==='upgrade'||x.billing==='replacement'||quoteNumber.test(x.note))) || quoteNumber.test(request) ||
      b.medical.some(x=>quoteNumber.test(x.item+' '+x.note))||
      /两种方案|比较两|两套费用|分别报价|两种术|compare (?:the |both )?(?:two |treatment )?(?:approaches|options|costs)|\bversus\b|\bvs\.?\s/i.test(request))return
  if(lang==='en'&&/\p{Script=Han}/u.test(b.standard))return
  const order=replaceOrder(b,lang,request,birth,prior)
  if(order)return order
  if(b.schedule?.reviewOnly&&prior?.source!=='bjWorkup')return
  if(prior?.source && !repriceable(prior.source) && prior.source!=='bj' &&
      !/^(?:ordinary-pancreaticoduodenectomy|initial-npc-workup-imrt|npc-pathology-mri-ebv)-v1$/.test(prior.source))return
  const raw=withoutIllustrativeLimit(b) as Draft, mixed=raw.medical.some(mixedLine)
  if(!mixed && !repriceable(prior?.source)){
    if(!treatmentEstimate(raw))return
    const priced=raw.medical.filter(x=>x.cny)
    // A missing delivery line can be repriced together with its old
    // simulation/plan as a coherent service. A lone paid test cannot.
    if(priced.length>0 && priced.length!==raw.medical.length && prior?.source!=='bj' &&
       !priced.some(x=>/放疗定位|放疗计划|IMRT plan|simulation/i.test(x.item)))return
    if(!priced.length && (b.alternativeCny || /(?:单独报价|另有报价|医院收费|院方收费)/.test(b.standardNote||'')))return
    if(raw.medical.some(r=>r.billing==='included'||r.billing==='conditional'||r.billing==='replacement'||
       r.billing==='upgrade'||/医院套餐|套餐总价|合同价|quoted package|fixed package price/i.test(r.item+' '+r.note)))return
  }
  // The provider printed in a verified historical reference does not make
  // it the requested site. Recheck the receipt, service and current source
  // without using that display text as intake or as price evidence.
  const key=prior?.source
  const previous=repriceable(key)?episodeLedger({source:key,fractions:b.imrtSessions??undefined},lang==='zh'):undefined
  const same=previous&&b.standard===previous.standard&&b.medical.length===previous.medical.length&&
    b.medical.every((r,i)=>r.item===previous.medical[i].item)
  const matched=!!same&&key!=='bjWorkup'?{...raw,standardNote:'',medical:raw.medical.map(r=>({...r,note:''}))}:raw
  const match:Match|undefined=same&&key==='bjWorkup'&&!/医院报价|院区|invoice|quoted by/i.test(request)
    ?{source:key}:episodeMatch(matched,request,birth) ?? investigationMatch(matched,request,birth)
  if(!match)return
  if(repriceable(key)&&match.source!==key)return
  const zh=lang==='zh', bill=episodeLedger(match,zh)
  if(!bill)return
  // A new total only replaces the primary episode. A separate particle
  // option still goes through its own tariff and assessment checks. A
  // later drug course, in contrast, is not a competing surgical option.
  const beamChoice=match.source==='xhImrt' && !b.singlePlan &&
    /质子|重离子|粒子放疗|proton|heavy[ -]ion|carbon[ -]ion|particle (?:therapy|radiation)/i.test(b.alternative)
  const separateChoice=beamChoice || !b.singlePlan && !!b.alternativeCny && !invalidAlternative(b.alternative,request) &&
    (!bill.basis.basis?.startsWith('inpatient-') || /初诊|咨询|会诊|outpatient|consultation/i.test(b.alternative) ||
      !!b.alternative&&request.includes(b.alternative)) &&
    b.alternativeBasis==='independent' && !/术后|巩固|辅助化疗|后续治疗|先手术|系统治疗|after (?:discharge|surgery)|post[- ]?operative|adjuvant|added to|plus the base|额外加收/i.test(b.alternative)&&
    !/差额|差价|增量|另加|on top|difference|supplement/i.test(b.alternativeNote)
  const other=b.alternativeNote
  applyBill(b,bill,zh)
  // Keep genuine contingencies for the care team. A former paid line can
  // never become an extra on top of the new complete admission.
  b.extras=(b.extras||[]).filter(row=>!row.cny&&row.billing==='conditional'&&
    /^(?:如需|若需|若医生|如果|若发生|如出现|仅在|if |when |only if )/i.test(row.note))
  if(!separateChoice){
    b.singlePlan=true
    b.alternativeCny=null
    b.alternativeBasis='variable'
    b.alternative=zh?'评估后再决定治疗方案':'Decide on treatment after assessment'
    b.alternativeNote=bill.advice
    delete b.alternativeDescription
  }else{
    b.alternativeNote=other.replace(/(?:上面|上述|本次|前面)?的?(?:手术|住院|治疗)预算已包含[^。]*。?|(?:the )?(?:surgery|admission) (?:budget|estimate) already includes [^.]*\./gi,'').trim()
  }
  if(match.source==='bjWorkup'){
    const missingLiving=!b.living?.length
    if(missingLiving)b.living=shortVisitAllowance(lang)
    b.schedule={trips:[],arrival:null,treatmentDays:null,continuous:false,dailyLiving:missingLiving||b.schedule?.dailyLiving}
    b.course=zh?'治疗前资料复核与检查':'Record review and testing before treatment'
    b.alternativeNote=bill.decision
  }
  delete b.firstMonthIncluded
  delete b.followingStage
  b.planComparison=beamChoice ? zh?'放疗科可以根据靶区位置和周围器官的受照剂量，比较不同照射方式的利弊。':
    'The radiation team can compare the plans by checking coverage of the target and the dose to nearby organs.' :bill.decision
  b.message=clinicalLead(b.message,bill.decision,zh)
  b.uncertainty=bill.advice
  return bill
}

function clearPrevious(a:Data) {
  const {budget:b,world:w}=a
  for(const [index,r] of w.routes.entries()){
    clearUnsupportedOffer(r)
    delete r.visitQuote
    if(index<2 && /^(?:中国|China|🇨🇳)/i.test(r.country)){
      r.method=index?b.alternative:b.standard
      r.tech=index?b.alternativeNote:b.standardDescription||b.standardNote
      r.currency='CNY'
    }
    r.local=r.usd=null
    r.scores=[null,null,null,null,null]
  }
  w.interpretation=[]
  w.warning=b.standardNote
  w.waitSummary=''
}

export function bindEpisode(p:Evidence,bill:EpisodeBill) {
  delete p.scenarios
  delete p.optionalPrices
  p.budgetBasis=bill.basis
}

export function restoreEpisode(a:Data,locale:PatientLanguage,request:string,birth?:string|null) {
  const {budget:b,pricing:p}=a
  if(!p||p.consultationPair||p.screeningExample||p.visitExample||a.alert||
      b.scoreBasis&&'status' in b.scoreBasis&&['urgent','mismatch'].includes(b.scoreBasis.status))return
  const id=p.budgetBasis?.source
  const bill=useSelfPayEpisode(b,locale,request,birth,p.budgetBasis)
  if(!bill){
    if(repriceable(id)||orderKind(id)){
      for(const item of b.medical)item.cny=null
      p.budgetBasis={kind:'partial'}
      clearPrevious(a)
    }
    return
  }
  bindEpisode(p,bill)
  clearPrevious(a)
}

export function isolateMixedCharges(a:Data,lang:PatientLanguage,request:string,birth?:string|null) {
  if(lang!=='en'&&lang!=='zh')return
  const b=a.budget
  if(!b.medical.some(mixedLine))return
  restoreEpisode(a,lang,request,birth)
  const mixed=b.medical.filter(mixedLine)
  if(!mixed.length)return
  for(const r of mixed){
    r.cny=null
    r.note=lang==='zh'?'按实际选择的普通部或国际部单独核价。':
      'Ask for the rate at your chosen clinic, general or international.'
  }
  if(a.pricing)delete a.pricing.budgetBasis
  clearPrevious(a)
}

export function explainEpisode(a:Data,locale:'zh'|'en',request:string){
  const {budget:b,pricing:p,world:w}=a
  const source=p?.budgetBasis?.source
  const current=orderKind(source)
  if(current && p?.budgetBasis?.basis==='tariff'){
    const zh=locale==='zh'
    const bill=clinicOrder({kind:current,fractions:b.imrtSessions??undefined},zh)
    // Copy may be refreshed after reconciliation. Never restore a price
    // that an independent stage or consistency check has removed.
    if(!bill||p.budgetBasis.digest!==bill.basis.digest||
      b.medical.length!==bill.medical.length||bill.medical.some((line,i)=>{
        const row=b.medical[i]
        return row.billing!=='separate'||!row.cny||line.cny?.some((price,j)=>row.cny![j]!==price)
      }))return
    b.standard=bill.standard
    b.standardNote=bill.standardNote
    for(const [i,line] of bill.medical.entries()){
      b.medical[i].item=line.item
      b.medical[i].note=line.note
    }
    b.costAdvice=bill.advice
    b.patientReminders=b.reminders=[bill.advice,bill.limits,bill.action]
    if(b.guide){
      b.guide.captions[0]=bill.caption
      b.guide.faq[1]=[zh?'这笔费用包括哪些服务？':'What does the estimate include?',bill.standardNote]
      b.guide.faq[2]=[zh?'哪些费用需要另外准备？':'What might cost extra?',bill.advice+(zh?'':' ')+bill.limits]
    }
    a.team.costFactors=bill.advice
    a.team.quoteNote=bill.limits
    if(w.routes[0])w.routes[0].method=bill.standard
    return
  }
  if(!p||!repriceable(source)||!isPaid(b.medical))return
  const zh=locale==='zh'
  const bill=episodeLedger({source,
    fractions:b.imrtSessions??undefined},zh)
  if(!bill||p.budgetBasis?.digest!==bill.basis.digest)return
  const after=source==='conservingAdmission'&&/术后放疗|全乳(?:照射|放疗)|radiotherapy|radiation/i.test(request)
    && !/不(?:需|做|要|想|考虑)(?:术后|全乳)?放疗|partial breast|hypofraction|大分割|短程|不含放疗|no radiotherapy|without radiation/i.test(request)
  const count=after?statedFractions(request):undefined
  const cap=after&&(count===undefined||count===25)?postoperativeLimit(zh):undefined
  const clinical=source==='conservingAdmission'&&/内分泌|激素治疗|hormone|endocrine/i.test(request)
    ?zh?'内分泌治疗需结合受体结果选药，可再核对每月自费金额。':
      'The receptor results guide the choice of endocrine therapy. Ask for the monthly cost once the medicine is selected.'
    :undefined
  const answer=[cap,clinical].filter(Boolean).join(zh?'':' ')
  b.standard=bill.standard
  b.standardNote=bill.standardNote
  b.medical=bill.medical
  b.costAdvice=bill.advice
  b.next=bill.action
  b.patientReminders=b.reminders=[bill.advice,bill.limits,bill.action]
  if(b.guide){
    b.guide.captions[0]=bill.caption
    b.guide.faq[1]=[zh?'这笔费用包括哪些服务？':'What does this amount cover?',bill.standardNote]
    // Pricing notes are deliberately currency-free. A regional ceiling can
    // answer a question about the next phase, never supply an invoice row.
    const earlier=b.guide.faq[2]
    if(answer)b.guide.faq[2]=[zh?'术后还要准备哪些费用？':'Which costs come after surgery?',answer]
    else if(!earlier || !/靶向|术后化疗|内分泌|targeted|endocrine|adjuvant/i.test(earlier[0]) ||
        !/未计入|不包括|不含|另计|not included|excludes?|separate/i.test(earlier[1]) ||
        /[¥￥$€£]|\d\s*万?元|\b(?:CNY|USD|RMB)\b/i.test(earlier[1]))
      b.guide.faq[2]=[zh?'哪些情况会改变费用？':'What can change the cost?',bill.advice+(zh?'':' ')+bill.limits]
  }
  if(w.routes[0])w.routes[0].method=bill.standard
}

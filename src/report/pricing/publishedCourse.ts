import { estimate } from '../aningBudget.js'
import { team } from '../aningSchema.js'
import { namesProvider, quotedService } from './episodeMatch.js'
import { budgetScope } from '../comparisonScope.js'
import type { ArchiveIntake } from '../archiveReadiness.js'
import type { GeneratedReport } from '../types.js'
import type { Evidence } from './catalog.js'
import { coversPathway, courseLabels, courseSource, hasCourseReceipt, reviewedPackage } from './internationalCart.js'
import { shortVisitAllowance, standardLiving } from './living.js'
import { cellReview } from './cellScope.js'
import { cellConsultation, clinicLabel } from './cellVisit.js'
import {programmeExample} from './planningSources.js'
import { cart } from './projects.js'
import { storedCourse,storedCellReferences } from './references.js'
import { shanghaiCentre } from './centreIdentity.js'
import { asksAboutStay } from '../patientQuestions.js'

type Ref=NonNullable<Evidence['references']>[number]
type Indication=NonNullable<ReturnType<typeof cellReview>>
type Language='zh'|'en'

// The clinical criteria belong to this provider, not to the drug class.
// https://cartcelltherapychina.com/conditions/multiple-myeloma
function courseSections(lang:Language,request:string,indication:Indication,source?:Ref) {
  if(!source)return
  const offer=reviewedPackage(source)
  if(!offer||!programmeExample([source],indication.disease))return
  const zh=lang==='zh',names=courseLabels(lang)
  const ask=zh?'把每次治疗的药名、起止日期、换药原因和近期复查结果发给血液科，请医生核对治疗线数和复发情况。':
    'Send the names and dates of past treatments, why each changed and the latest results. Ask the haematologist to review the lines of therapy and evidence of relapse.'
  const threshold=
    indication.myeloma ? (zh?
    '上海曜影医院评估骨髓瘤时，通常要求既往至少三线全身治疗，用过蛋白酶体抑制剂和免疫调节剂。换药次数不能直接算作治疗线数。':
    'For myeloma, Shanghai SinoUnited Hospital generally looks for at least three prior lines of systemic therapy, including a proteasome inhibitor and an immunomodulatory drug. A drug change does not always start a new line.') :
    (zh?'先请血液科核对病理分型、复发或耐药证据和既往用药反应，再判断是否适合 CAR-T 治疗。':
      'Ask haematology to review the subtype, evidence of relapse or resistance and response to prior therapy before deciding if CAR-T is an option.')
  const assessment=zh?'上海曜影医院可在行前免费远程初评病历。到院前可请医生列明哪些面诊、补查或病理会诊需要另付费。':
    'Shanghai SinoUnited Hospital offers a free initial review of your records before travel. Ask which in-person visits, tests or formal pathology reviews would cost extra before you travel.'
  const scope=zh?'如评估后适合治疗，套餐包括一人份 CAR-T 制剂和采集、回输及观察两次住院的医疗费。':
    'For eligible patients, the package covers the CAR-T product for one person and both admissions for collection, infusion and monitoring.'
  const exclusions=zh?'若需要桥接治疗、处理并发症、延长住院或另约复诊，费用另计。':
    'Bridging treatment, care for complications, extra hospital days and follow-up visits cost extra if needed.'
  const cost=zh?'制剂是主要开支，具体费用取决于医生根据病情选用的产品。':
    'The cell product accounts for most of the cost. The price depends on which product the team recommends.'
  const timing=zh?'先采集细胞，制备完成并经医生复评后，再安排回输和住院观察。':
    'Collection comes first. Infusion and monitoring follow once the cells are ready and the team has reassessed you.'
  const clinical=zh?'医生还要评估当前病情、感染风险、体能和器官功能，才能决定能否采集和回输。':
    'The team will also check disease activity, infection risk, fitness and organ function before deciding on collection and infusion.'
  const budget=estimate.parse({
    disease:indication[lang],standard:names.service,standardNote:scope,standardDescription:threshold,
    message:assessment+' '+threshold,next:ask,uncertainty:clinical,firstVisit:assessment,course:timing,stay:timing,
    schedule:{trips:[],arrival:null,treatmentDays:null,continuous:false,dailyLiving:true},
    planComparison:assessment,singlePlan:true,
    alternative:zh?'行前远程病历初评（免费）':'Free pre-travel records assessment',
    alternativeNote:assessment,alternativeCny:null,alternativeBasis:'variable',
    medical:[
      {item:names.product,cny:offer.product,billing:'separate',note:cost},
      {item:names.admission,cny:[offer.admissions,offer.admissions],billing:'separate',
        note:zh?'首次住院采集细胞，第二次住院回输并观察反应。':'The first admission covers collection and the second covers infusion and monitoring.'},
    ],
    living:standardLiving(lang,request)??shortVisitAllowance(lang),extras:[],costAdvice:cost,
    reminders:[scope,exclusions,zh?'来回机票和在院外的食宿另作预算，陪同家属按实际人数和天数准备。':
      'Budget separately for flights and living costs outside hospital, including each companion’s stay.'],
  })
  const department=zh?'血液科':'Haematology'
  const sites=team.pick({hospitals:true,selection:true}).parse({
    selection:assessment,hospitals:[{
      name:names.centre,city:zh?'上海':'Shanghai',level:zh?'CAR-T 细胞治疗中心':'CAR-T Cell Therapy Center',
      profile:scope,tech:threshold,international:assessment,reason:ask,
      fit:zh?'希望先了解治疗条件、再安排跨境行程的患者。':'Patients considering travel who need to check eligibility first.',
      mdt:zh?'申请血液科远程评估时，可以问问是否需要其他专科一起讨论治疗风险。':
        'Ask the haematology team to review your records remotely and advise whether other specialists should join the discussion.',
      wait:timing,fee:'',volume:'',
      doctors:[{department,role:zh?'血液科专科医生':'Haematologist',duty:clinical,why:ask}],
    }],
  })
  return {budget,sites,courseReference:source}
}

export async function publishedCourse(request:string,lang:string,birth?:string|null) {
  if(lang!=='zh'&&lang!=='en')return
  const indication=cellReview(request,birth)
  if(!indication)return
  if(indication.listing)return cellConsultation(lang,request,indication,storedCellReferences(indication.listing,indication.showDrug))
  if(!indication.canBill)return
  return courseSections(lang,request,indication,await storedCourse())
}

export function bindCourseEvidence(e:Evidence,ref:Ref) {
  if(ref.id==='imsBlood'||ref.id==='imsLymphoma'){
    e.budgetBasis={kind:'posted',source:ref.id,checkedAt:ref.checkedAt,digest:ref.digest}
    e.references=[...(e.references??[]).filter(r=>r.id!==ref.id&&r.id!==courseSource&&r.id!=='shRelmaIntl'),ref]
    e.flags=e.flags.filter(f=>f!=='drug_cost_unconfirmed')
    delete e.optionalPrices
    delete e.scenarios
    return
  }
  if(!reviewedPackage(ref))return
  e.budgetBasis={kind:'posted',source:ref.id,checkedAt:ref.checkedAt,digest:ref.digest}
  e.references=[...(e.references??[]).filter(r=>r.id!==ref.id&&r.id!=='shRelmaIntl'),ref]
  e.flags=e.flags.filter(f=>f!=='drug_cost_unconfirmed')
  delete e.optionalPrices
  delete e.scenarios
}

// Capture bindings before reconciliation replaces unsupported historical
// totals and notes. A hospital recommendation alone cannot bind a bill.
export function courseBoundElsewhere({budget:b,pricing:e}:GeneratedReport['aning']){
  if(!cart.test(b.standard))return false
  const mark=e?.budgetBasis
  if(mark?.kind==='partner'||mark?.kind==='posted'&&mark.source!==courseSource||
      mark?.source&&mark.source!==courseSource&&mark.source!=='product-required'&&mark.source!=='bj')return true
  if(e?.consultationPair||e?.screeningExample||e?.visitExample)return true
  const description=[b.standard,b.standardNote,...b.medical.flatMap(r=>[r.item,r.note])].join(' ')
    .replace(/上海曜影医院|Shanghai SinoUnited Hospital/gi,'')
  return namesProvider(description)||quotedService(description)||
    /嘉会|协和|瑞金|华西|中山医院|复旦|已支付|实付|已缴|定金已交|已付款|\b(?:Jiahui|Fudan|Ruijin|PUMCH|paid deposit|paid in full|quoted by|actual bill)\b/i.test(description)||
    b.medical.some(r=>r.billing==='replacement'||r.billing==='upgrade')
}
function boundToOtherProvider(title:string){
  return /医院|诊所|门诊部|嘉会|瑞金|协和|\b(?:hospital|clinic|Jiahui|PUMCH|Ruijin)\b/i.test(title.replace(/上海曜影医院|Shanghai SinoUnited Hospital|hospital (?:admission|stay|care|fees?|costs?|charges?)/gi,''))
}

// The old object stores a receipt, not a second price book. A failed
// network check keeps the last confirmed publication in SourceStore.
// When it actually disappears, neither component may survive on its own.
export function retireWithdrawnCourse(data:GeneratedReport['aning'],extra:Ref[]){
  const {budget:b,pricing:e,team:t,world:w}=data
  if(e?.budgetBasis?.source!==courseSource)return
  const refs=extra.filter(ref=>ref.id===courseSource)
  if(refs.length===1&&reviewedPackage(refs[0]))return
  e.references=e.references?.filter(r=>r.id!==courseSource)
  e.budgetBasis={kind:'partial',source:'product-required'}
  b.medical.forEach(r=>{r.cny=null})
  for(const row of w.routes){ row.local=null;row.usd=null }
  for(const h of t.hospitals.filter(shanghaiCentre)){h.fee='';delete h.feeLabel}
}

// Rebuild only an incomplete, matching episode or a reissued price at
// that same institution. Do not copy a product into another provider's
// subtotal. The hospital, bill and domestic comparison change together.
export function restoreCourseQuote(report:GeneratedReport,lang:string,extra:Ref[],request:string,input?:ArchiveIntake){
  if(lang!=='zh'&&lang!=='en'||input?.hasRecords)return
  const {budget:b,pricing:e,team:t,world:w}=report.aning
  const profile=cellReview(request,input?.dateOfBirth)
  const receipt=e?.budgetBasis
  const previousVisit=!!receipt?.source&&['imsBlood','imsLymphoma'].includes(receipt.source)&&
    (b.standard===clinicLabel(lang)||receipt.kind==='posted'&&profile?.listing===receipt.source&&
      b.singlePlan&&b.schedule?.reviewOnly&&b.medical.length===1&&
      e?.references?.some(ref=>ref.id===receipt.source&&ref.digest===receipt.digest))
  const previousPackage=b.standard===courseLabels(lang).service && e?.budgetBasis?.source===courseSource
  if(!e||report.aning.alert||b.scoreBasis&&'status'in b.scoreBasis&&['urgent','mismatch'].includes(b.scoreBasis.status))return
  if(!previousVisit&&!previousPackage&&(
    boundToOtherProvider(b.standard)||courseBoundElsewhere(report.aning)||!cart.test(b.standard)||budgetScope(b)!=='treatment'||
    b.schedule?.planningOnly||b.schedule?.reviewOnly||e.budgetBasis?.kind!=='partial'||e.budgetBasis.source!=='product-required'))return
  const [ref,duplicate]=extra.filter(r=>r.id===courseSource)
  const plan=profile?.listing ? cellConsultation(lang,request,profile,extra) :
    profile?.canBill && !duplicate ? courseSections(lang,request,profile,ref):undefined
  if(!plan){
    if(previousVisit||previousPackage){
      for(const line of b.medical)line.cny=null
      for(const row of w.routes){row.local=null;row.usd=null}
      delete e.budgetBasis
    }
    return
  }
  bindCourseEvidence(e,plan.courseReference)
  Object.assign(b,{...plan.budget,disease:profile?.unspecified?profile[lang]:b.disease,
    patientReminders:[...plan.budget.reminders]})
  if(profile?.unspecified)report.disease=b.disease
  delete b.alternativeDescription
  delete b.followingStage
  delete b.factors
  Object.assign(t,plan.sites)
  for(const [i,row] of w.routes.entries()){
    delete row.visitQuote
    row.usd=null
    row.local=i===0?(profile?.listing?plan.budget.medical[0].cny:ref.courseOffer!.total):null
    row.method=i%2?b.alternative:b.standard
    row.tech=i%2?b.alternativeNote:b.standardNote
    row.scores=[null,null,null,null,null]
  }
  w.interpretation=[]
  w.waitSummary=''
  w.warning=b.standardNote
}

export function explainPublishedCourse(report:GeneratedReport,lang:Language) {
  const a=report.aning
  const {budget:b,pricing:e,team:t}=a
  if(!hasCourseReceipt(b,e,lang)||!shanghaiCentre(t.hospitals[0]))return
  const zh=lang==='zh'
  // The decision comes before travel. Paid coordination is not required
  // to obtain this centre's preliminary review.
  b.next=zh?'你可以把历次用药的时间、换药原因和近期复查报告发给我们。我们可以协助你向上海曜影医院申请免费病历评估，方便你决定是否来华。':
    'Send us your treatment dates, reasons for any changes and most recent reports. We can help you request a free records review at Shanghai SinoUnited Hospital before deciding whether to travel.'
  const offer=e?.references?.find(r=>r.id===courseSource)?.courseOffer
  // A recognised package supersedes all earlier billing narratives. Keep
  // the patient's history and clinical questions intact, including relapse,
  // current symptoms and prior treatment. Derive only the billing and travel
  // answers from the same source as the bill.
  const extra=zh?'桥接治疗、并发症处理、超出套餐的住院天数和回输后的复诊需要另付费。':
    'Bridging therapy, care for complications, additional hospital days and follow-up visits cost extra.'
  if(b.singlePlan){
    b.planComparison=zh?'套餐按一次治疗计算。采集前支付的定金可抵扣总价，回输入院前再付余款。':
      'The package is for one course. The deposit paid before collection counts towards the total. The balance is due before admission for infusion.'
  }
  const personal=zh?'请单独准备往返机票及院外生活费，陪同人员按实际停留天数估算。':
    'Allow separately for flights and living costs outside hospital, including any companion’s stay.'
  b.patientReminders=b.reminders=[b.costAdvice,extra,personal]
  t.costFactors=zh?'套餐金额随制剂选择变化。'+extra:
    'The price depends on the cell product selected. '+extra
  t.quoteNote=zh?'行前请医院列出制剂、两次住院及可能另付的费用。定金抵扣套餐费。若未进行采集，退款时会扣除已做的检查费。':
    'Before travelling, request an itemised quote. The deposit counts towards the package. If collection does not go ahead, the hospital refunds the deposit less the cost of tests already performed.'
  if(!b.guide)return
  const faq=b.guide.faq
  if(faq?.[1])faq[1]=zh?
    ['行前评估和治疗分别怎么收费？','行前远程病历初评免费。符合条件后，套餐包括一人份制剂和两次住院的采集、回输与观察。若要另外面诊或补做检查，请先确认是否收费。']:
    ['What do the assessment and treatment fees cover?','The remote review of your records is free. If eligible, the package covers the product and two admissions for collection, infusion and monitoring. Ask whether any extra visits and new tests will be billed separately.']
  if(faq?.[2])faq[2]=zh?['哪些情况会增加费用？',extra]:['What could add to the cost?',extra]
  if(!offer?.journey||b.schedule?.reference||b.schedule?.trips?.length)return
  b.stay=zh?'首次约一周，第二次约两至三周':'About a week, then two to three weeks'
  b.guide.captions[1]=zh?'身体条件允许时可回家等待制备':'You may wait at home with medical clearance'
  t.duration=zh?'首次来沪采集细胞。制备期间经医生同意可回家等候，再来沪回输和观察。':
    'The first trip is for collection. If cleared to travel, you can wait at home during manufacturing and return for infusion and monitoring.'
  if(report.plan)report.plan.duration=b.stay
  const steps=zh?[
    ['出发前','免费远程初评','向血液科提交病理、近期检查和历次用药记录。先确认是否适合来沪评估和采集，再订机票。'],
    ['首次来沪约一周','到院复评和采集','医生确认适合采集后安排首次住院，套餐包含这次住院两天的医疗服务。'],
    ['制备约三至四周','等待细胞制备','身体条件允许并经医生同意后可回家等待。若需要桥接治疗，请先确认治疗安排和预算。'],
    ['再次来沪约两至三周','回输和住院观察','复评后安排回输。套餐含第二次住院二十一天的医疗服务，出院和返程日期由医生根据恢复情况判断。'],
  ]:[
    ['Before travel','Free remote assessment','Send pathology reports, recent tests and treatment records. Check whether the team recommends a visit before booking flights.'],
    ['First trip, about a week','Review and cell collection','If cleared for collection, you will be admitted in Shanghai. The package covers two inpatient days for this stay.'],
    ['Three to four weeks','Cell preparation','With medical clearance, you can wait at home. If you need bridging treatment, ask the team about arrangements and cost.'],
    ['Second trip, about two to three weeks','Infusion and observation','The team reassesses you before infusion. The package covers 21 inpatient days for this stay. Discharge and return travel depend on your recovery.'],
  ]
  if(t.timeline?.length===steps.length)t.timeline.forEach((step,i)=>{
    const [time,title,description]=steps[i]
    Object.assign(step,{time,title,description})
  })
  b.course=zh?'约两个月，通常分两次来华':'About two months across two trips'
  b.guide.courseTitle=zh?'评估到治疗结束':'From review to the end of treatment'
  b.guide.captions[3]=zh?'包括两次来华之间的细胞制备期':'Includes cell preparation between visits'
  const family=zh?'按两次来沪分别安排陪同和住宿，是否可以中途回家要请医生评估。':'Plan support for both visits. Confirm with the team whether you can travel home between admissions.'
  t.family=family
  for(const pair of b.guide.family??[])if(/continuous|uninterrupted|stay|住宿|停留|全程/i.test(pair[1]))pair[1]=family
  for(const trip of b.guide.faq??[])if(asksAboutStay(trip[0])||/中途|回家|return home during|continuous stay|between visits/i.test(trip.join(' ')))trip[1]=zh?
    '如适合治疗，第一次来沪约一周，期间住院采集细胞。经医生同意，可回家等候制备约三至四周。第二次来沪回输和观察，套餐含这一阶段住院二十一天。返程前请医生评估能否乘机。':
    'If eligible, allow about a week in Shanghai for the first visit, including collection. With medical clearance, you can wait at home for three to four weeks. The second admission covers 21 days for infusion and monitoring. Ask the team when it is safe to fly.'
}

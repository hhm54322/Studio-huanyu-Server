import { estimate } from '../aningBudget.js'
import { team } from '../aningSchema.js'
import { budgetScope } from '../comparisonScope.js'
import type { ArchiveIntake } from '../archiveReadiness.js'
import type { GeneratedReport } from '../types.js'
import type { Evidence } from './catalog.js'
import { courseLabels, courseSource, hasCourseReceipt, reviewedPackage } from './internationalCart.js'
import { shortVisitAllowance, standardLiving } from './living.js'
import { requestedInternationalCourse } from './providerNotice.js'
import { cart } from './projects.js'
import { storedCourse } from './references.js'
import { shanghaiCentre } from './centreIdentity.js'
import { asksAboutStay } from '../patientQuestions.js'

type Ref=NonNullable<Evidence['references']>[number]
type Indication=NonNullable<ReturnType<typeof requestedInternationalCourse>>
type Language='zh'|'en'

// The clinical criteria belong to this provider, not to the drug class.
// https://cartcelltherapychina.com/conditions/multiple-myeloma
function courseSections(lang:Language,request:string,indication:Indication,source?:Ref) {
  if(!source)return
  const offer=reviewedPackage(source)
  if(!offer)return
  const zh=lang==='zh',names=courseLabels(lang)
  const ask=zh?'把每次治疗的药名、起止日期、换药原因和近期复查结果发给血液科，请医生核对治疗线数和复发情况。':
    'Send the names and dates of past treatments, why each changed and the latest results. Ask the haematologist to review the lines of therapy and evidence of relapse.'
  const threshold=indication.myeloma ? (zh?
    '上海曜影医院评估骨髓瘤时，通常要求既往至少三线全身治疗，用过蛋白酶体抑制剂和免疫调节剂。换药次数不能直接算作治疗线数。':
    'For myeloma, Shanghai SinoUnited Hospital generally looks for at least three prior lines of systemic therapy, including a proteasome inhibitor and an immunomodulatory drug. A drug change does not always start a new line.') :
    (zh?'先请血液科核对病理分型、复发或耐药证据和既往用药反应，再判断是否适合 CAR-T 治疗。':
      'Ask haematology to review the subtype, evidence of relapse or resistance and response to prior therapy before deciding if CAR-T is an option.')
  const assessment=zh?'可先向上海曜影医院申请免费远程病历评估，再根据医生意见决定是否来华。':
    'Shanghai SinoUnited Hospital offers a free remote records review. Ask for the team’s assessment before deciding whether to travel.'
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
    message:threshold,next:ask,uncertainty:clinical,firstVisit:assessment,course:timing,stay:timing,
    schedule:{trips:[],arrival:null,treatmentDays:null,continuous:false,dailyLiving:true},
    planComparison:assessment,singlePlan:true,
    alternative:zh?'评估后再决定治疗方案':'Decide on treatment after assessment',
    alternativeNote:clinical,alternativeCny:null,alternativeBasis:'variable',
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
  const indication=requestedInternationalCourse(request,birth)
  if(!indication)return
  return courseSections(lang,request,indication,await storedCourse())
}

export function bindCourseEvidence(e:Evidence,ref:Ref) {
  if(!reviewedPackage(ref))return
  e.budgetBasis={kind:'posted',source:ref.id,checkedAt:ref.checkedAt,digest:ref.digest}
  e.references=[...(e.references??[]).filter(r=>r.id!==ref.id),ref]
  e.flags=e.flags.filter(f=>f!=='drug_cost_unconfirmed')
  delete e.optionalPrices
  delete e.scenarios
}

// Rebuild only an incomplete, matching episode or a reissued price at
// that same institution. Do not copy a product into another provider's
// subtotal. The hospital, bill and domestic comparison change together.
export function restoreCourseQuote(report:GeneratedReport,lang:string,extra:Ref[],request:string,input?:ArchiveIntake){
  if(lang!=='zh'&&lang!=='en'||input?.hasRecords)return
  const {budget:b,pricing:e,team:t,world:w}=report.aning
  if(!e||!cart.test(b.standard)||budgetScope(b)!=='treatment'||b.schedule?.planningOnly||b.schedule?.reviewOnly||
    b.scoreBasis&&'status'in b.scoreBasis&&['urgent','mismatch'].includes(b.scoreBasis.status))return
  const old=hasCourseReceipt(b,e,lang)
  // Reconciliation classifies unverified amounts and legacy coverage
  // labels alike. A completed assessment or another provider's receipt
  // must never be upgraded to a treatment charge.
  if(!old&&(e.budgetBasis?.kind!=='partial'||e.budgetBasis.source!=='product-required'))return
  const indication=requestedInternationalCourse(request,input?.dateOfBirth)
  if(!indication)return
  const [ref,duplicate]=extra.filter(r=>r.id===courseSource)
  if(!ref||duplicate||old&&ref.digest===e.budgetBasis?.digest&&shanghaiCentre(t.hospitals[0]))return
  const plan=courseSections(lang,request,indication,ref)
  if(!plan)return
  bindCourseEvidence(e,ref)
  Object.assign(b,{...plan.budget,disease:b.disease,living:b.living,schedule:b.schedule,
    patientReminders:[...plan.budget.reminders]})
  delete b.alternativeDescription
  delete b.followingStage
  delete b.factors
  Object.assign(t,plan.sites)
  for(const [i,row] of w.routes.entries()){
    delete row.visitQuote
    row.usd=null
    row.local=i===0?[...ref.courseOffer!.total]:null
    row.method=i%2?b.alternative:i===0?b.standard:lang==='zh'?'CAR-T 细胞治疗':'CAR-T therapy'
    row.tech=i%2?b.alternativeNote:b.standardNote
    row.scores=[null,null,null,null,null]
  }
  w.interpretation=[]
  w.waitSummary=''
  w.warning=b.standardNote
}

export function explainPublishedCourse(a:GeneratedReport['aning'],lang:Language) {
  const {budget:b,pricing:e,team:t}=a
  if(!hasCourseReceipt(b,e,lang)||!shanghaiCentre(t.hospitals[0]))return
  const zh=lang==='zh'
  // The decision comes before travel. Paid coordination is not required
  // to obtain this centre's preliminary review.
  b.next=zh?'你可以把历次用药的时间、换药原因和近期复查报告发给我们。我们可以协助你向上海曜影医院申请免费病历评估，方便你决定是否来华。':
    'Send us your treatment dates, reasons for any changes and most recent reports. We can help you request a free records review at Shanghai SinoUnited Hospital before deciding whether to travel.'
  const offer=e?.references?.find(r=>r.id===courseSource)?.courseOffer
  if(!offer?.journey||!b.guide||b.schedule?.reference||b.schedule?.trips?.length)return
  b.course=zh?'约两个月，通常分两次来华':'About two months across two trips'
  b.guide.courseTitle=zh?'评估到治疗结束':'From review to the end of treatment'
  b.guide.captions[3]=zh?'包括两次来华之间的细胞制备期':'Includes cell preparation between visits'
  const trip=b.guide.faq?.find(([q])=>asksAboutStay(q))
  if(trip)trip[1]=zh?
    '如适合治疗，第一次来沪约一周，期间住院采集细胞。经医生同意，可回家等候制备约三至四周。第二次来沪回输和观察，套餐含这一阶段住院二十一天。返程前请医生评估能否乘机。':
    'If eligible, allow about a week in Shanghai for the first visit, including collection. With medical clearance, you can wait at home for three to four weeks. The second admission covers 21 days for infusion and monitoring. Ask the team when it is safe to fly.'
}

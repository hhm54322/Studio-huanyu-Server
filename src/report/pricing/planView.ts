import {treatmentExample} from './estimateWording.js'
import {separateTreatment,type Base} from './wholeQuotes.js'
import {reusableRules} from './planning.js'
import {planningIntent,type Stage} from './planScope.js'
import {cellProfile,cellReview} from './cellScope.js'

type Language='en'|'zh'
type Text=[string,string]
const special:Partial<Record<Stage,Text>>={
  bridging:['桥接治疗的用药和次数','medicines and sessions for bridging therapy'],
  intensive:['重症监护的每日费用','the daily charge for intensive care'],
  complications:['并发症处置','management of complications'],
  extraStay:['超出计划的住院天数和日费','the daily rate for any additional inpatient days'],
  followup:['回国后的复诊','follow-up after returning home'],
}
// Assemble questions only about the requested period and stages. The
// consultation bill is separate from treatment even after a later quote.
export function courseAdvice(request:string,lang:Language,birth?:string|null){
  const intent=planningIntent(request,birth)
  if(!intent||intent.treatment!=='CAR-T')return
  const cell=cellProfile(request,birth)
  const zh=lang==='zh'
  const c=intent.context
  const choose=(pair:Text)=>pair[zh?0:1]
  if(c.historical)return {
    preview:zh?'回看当时的费用，请按实际回输日期核对原医院的结算清单。':'For a past infusion, use the itemised bill issued by the treating centre for that date.',
    coverage:zh?'请分别核对当时的制剂名称和金额、采集、回输及各次住院的明细。':'Check the product, collection, infusion and each admission on the original bill.',
    follow:zh?'我们可以协助核对原始账单与付款凭据。':'We can help you compare the original invoice with the receipts.',
    question:zh?'如何核对以前实际支付的费用？':'How can I check what I paid for past treatment?',
    answer:zh?'先确认各次住院是否分开结算，再核对押金抵扣、退款和最后支付的金额。':'Check whether admissions were billed separately, how deposits were credited and whether any payments were refunded.',
  }
  if(!cell&&cellReview(request,birth)?.listing){
    const exclusion=c.excludedB
    const unresolved=c.unconfirmedB||c.targetConflict
    return {
      preview:unresolved?(zh?'现有信息还不能确定具体分型和可用靶点。先由血液科复核病理和免疫组化，再讨论相应方案的费用。':
        'The available information does not establish a subtype and target for treatment. Have a haematologist review the pathology and markers before requesting a quote.'):
        exclusion?(zh?'你提到医生已排除 B 细胞淋巴瘤。请先由血液科复核病理和免疫分型，再讨论适合的治疗。':'You said B-cell lymphoma was ruled out. A haematologist can review the pathology and markers before discussing other options.'):
        (zh?'指定医院的费用需按该院的自费方案确认。以下为来华咨询的另一种选择，仅列北京协和医院一次血液科初诊。':
          'Ask your chosen hospital for its own self-pay quote. The China option below covers a single haematology visit at PUMCH in Beijing.'),
      coverage:zh?'本次只比较初诊。病理复核、补充检测和后续治疗另计。':'This comparison covers the first visit only. Pathology review, tests and treatment are separate.',
      follow:zh?'可提交病理和免疫组化，请血液科先核对分型。':'Send your pathology and marker reports for a specialist review.',
      question:zh?'如何确定后续治疗费用？':'How can I check the cost of treatment?',
      answer:exclusion||unresolved?(zh?'先明确具体分型和治疗方向，再请接诊医院按实际方案分项报价。':'Confirm the subtype and treatment options first, then request an itemised quote for the proposed plan.'):
        (zh?'请指定医院列明制剂、采集、清淋、回输和住院的收费及所含天数。':'Ask your chosen hospital to list the product, collection, lymphodepletion, infusion and the number of inpatient days covered.'),
    }
  }
  if(intent.purpose==='visit'||!cell?.listing||cell.strictReview||cell.showOffer)return
  const already=(stage:Stage)=>['completed','exclude'].includes(c.stages[stage]??'')
  const collected=already('collection')
  const remaining=collected||intent.purpose==='remaining'
  const unresolved=cell.unspecified
  const restrictions=intent.restriction==='excluded'
  const clauses:Text[]=[]
  if(c.ward.includes('single'))clauses.push(['单人病房每天的房费和预计天数','the private room rate and expected number of nights'])
  if(c.ward.includes('international'))clauses.push(['国际病区的床位和护理费','bed and nursing fees in the international ward'])
  if(c.ward.includes('general'))clauses.push(['普通病房的床位和护理费','bed and nursing fees in a shared ward'])
  for(const name of Object.keys(special) as Stage[]){
    if(c.stages[name]&&!already(name))clauses.push(special[name]!)
  }
  const extra=clauses.map(choose).join(zh?'、':' and ')
  const steps:Text[]=[]
  if(!collected&&!remaining)steps.push(['采集','cell collection'])
  if(!already('conditioning'))steps.push(['清淋','lymphodepletion'])
  if(!already('infusion'))steps.push(['回输','infusion'])
  if(!already('admission'))steps.push(['住院监测','inpatient monitoring'])
  const tasks=steps.map(choose).join(zh?'、':', ')
  const preview=c.targetConflict?(zh?'靶点检测结果会影响治疗选择，请先让血液科复核检测方法和病理结果，再询问适用方案的费用。':
    'Ask the haematologist to review the target marker tests and pathology before seeking a price for a specific treatment.'):collected?
    (zh?'如已在当地完成采集，先请接诊中心确认能否接收这批细胞。若可以，请医院只报后续阶段的费用。':
      'If cells were collected locally, first check whether the treating centre can accept them. If so, ask for the cost of the remaining stages only.'):
    remaining?(zh?'请按已经完成的治疗记录，让接诊医院只列余下阶段的费用。':
      'Ask the centre to review the treatment record and price only the remaining stages.'):
    unresolved?(zh?'同样是淋巴瘤复发，病理亚型和靶点会影响能否做 CAR-T 以及可选制剂。可以先提交病历，出发前再根据接诊医院的分项报价决定是否来华。':
      'The lymphoma subtype and target markers determine which CAR-T products, if any, are suitable. A remote review can help you get an itemised estimate before deciding whether to travel.'):
    (zh?'先请血液科核对病理、既往治疗反应和可选制剂，再由接诊医院按计划回输日期报价。':
      'Ask the haematologist to review the pathology and past treatment response before the centre prices a product for the planned infusion date.')
  const coverage=zh?'请接诊医院把适用制剂的自费价与'+tasks+'的费用分开列明。':
    'Ask the treating centre for the self-pay price of the selected product and a separate breakdown covering '+tasks+'.'
  const follow=extra?(zh?'请同时问清'+extra+'，以及哪些已包含在报价里。':
      'Ask for '+extra+' and check what is included in the quote.'):
    collected?(zh?'请提交采集报告、保存方式和转运记录。':'Send the collection, storage and transport records for review.'):
    (zh?'提供病理、免疫组化和历次治疗记录后，我们可以协助申请分项报价。':
      'We can help request an itemised estimate using your pathology, marker results and treatment history.')
  const rules=reusableRules(intent)
  const found=(section:string)=>rules.some(r=>r.section===section)
  const question=zh?'向医院询价时，哪些项目值得单独问？':'Which costs should I check with the centre?'
  const answer=extra?follow:collected&&found('evaluation')?
    (zh?'若采集和回输分属两家医院，请带上已付清单，先问回输医院如何收取评估和方案制定费。':
      'If two hospitals handle collection and infusion, show the infusion centre your previous bill and ask how it charges for assessment and planning.'):
    (found('monitoring')||c.stages.bridging==='exclude')&&!already('infusion')?
    (zh?'先问回输费是否已含心电、血氧和血压监测，再问住院期间如需加强监护或延长住院，每天要多准备多少。':
      'Check whether infusion includes heart, oxygen and blood pressure monitoring. Ask what extra monitoring or additional days in hospital would cost.'):
    found('storage')?(zh?'请医院区分制备过程中所需的冻存和另行委托的样本保存，分别确认用途和收费。':
      'Ask the centre to distinguish storage during manufacturing from any separate sample storage you request.'):
    (zh?'问清住院费包括多少天、是否需要桥接治疗，以及超出计划的每一天如何收费。':
      'Check how many inpatient days are covered, whether bridging treatment is needed and the charge for each extra day.')
  const product=cell.namedProduct&&restrictions?
    (zh?'已排除的制剂不计入治疗预算。请与血液科讨论其他选择。':'Leave out the product you ruled out and discuss other options with the haematologist. '):
    cell.namedProduct&&!restrictions?(zh?'你提到的制剂需先由血液科确认适用条件。':'Ask the team to check eligibility for the specific product you mentioned. '):''
  const example=treatmentExample(intent,lang)
  return {preview:example?.preview??product+preview,coverage:example?.coverage??coverage,follow,question,answer}
}

export function renderSeparateQuote(b:Base&{planComparison?:string;costAdvice?:string;alternativeCny?:unknown},lang:'en'|'zh',need:string,birth?:string|null){
  const price=separateTreatment(b,lang,need)
  if(!price){
    if(b.alternativeCny)return
    const intent=planningIntent(need,birth)
    if(!intent)return
    const example=treatmentExample(intent,lang,b.medical.length===1)
    if(example){
      b.planComparison=example.preview
      b.costAdvice=example.coverage
    }
    return
  }
  const total=[...new Set(price.cny)].map(n=>n.toLocaleString('en-US')).join('–')
  b.planComparison=lang==='zh'?
    '如果评估后采用这项治疗，一次完整疗程的自费报价为 '+total+' 元。下表单列本次评估费用。':
    'If this treatment is selected after assessment, the self-pay quote for one course is CNY '+total+'. The table below covers this assessment separately.'
}

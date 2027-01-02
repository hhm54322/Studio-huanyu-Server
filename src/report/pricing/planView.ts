import {separateTreatment,type Base} from './wholeQuotes.js'
import {reusablePlans,rounded} from './planning.js'
import {referencesFor} from './planningSources.js'
import {planningIntent} from './planScope.js'

// The consultation and the hypothetical course are different decisions.
// Never put the latter in a hospital card, a subtotal or a currency sum.
export function courseExamples(request:string,lang:'en'|'zh',birth?:string|null){
  const intent=planningIntent(request,birth)
  if(!intent)return
  const refs=referencesFor(intent),plans=reusablePlans(intent,refs)
  if(!plans.length)return
  const zh=lang==='zh'
  const values=plans.map(({estimate,source})=>{
    const precision=refs.find(r=>r.id===source)!.precision
    const anchor=estimate.anchor!
    const money=(n:number)=>zh?String(n/10000):n.toLocaleString('en-US')
    const range=[...new Set(estimate.total.map(v=>money(rounded(v,precision))))].join('–')
    return zh?'制剂自费价若为 '+money(anchor)+' 万元，整疗程约 '+range+' 万元':
      'with a product priced at CNY '+money(anchor)+', about CNY '+range+' in total'
  })
  const open=intent.condition==='unspecified'
  const heading=zh?
    (open?'分型尚未明确。':'')+'若血液科确认适合 CAR-T，按国内一家医院普通病房的一次自费疗程估算，':
    (open?'Your lymphoma subtype still needs confirmation. ':'')+'If CAR-T is suitable, here are illustrative self-pay costs for one course in a standard ward at a single hospital in China: '
  const preview=heading+values.join(zh?'；':'; ')+(zh?'。':'.')
  const coverage=zh?'上述治疗预算已含制剂、评估和采集、清淋、回输、住院监测及常规支持治疗。桥接治疗、严重并发症处理、延长住院和差旅另计。':
    'Each estimate includes the cell product, work-up, collection, lymphodepletion, infusion, inpatient monitoring and routine support. Bridging therapy, major complications, longer stays and travel cost extra.'
  const follow=zh?'把病理、免疫组化和历次治疗记录发给我们。我们可以协助血液科复核分型，再按适用的制剂向接诊医院申请一份完整的自费报价。':
    'Send us your pathology, marker results and treatment history. We can help arrange a haematology review and request an itemised quote from the treating centre for the appropriate product.'
  const question=zh?'哪种治疗预算适合我？':'Which treatment budget applies to me?'
  const answer=zh?'关键在于病理分型、靶点和既往治疗反应。先由医生确认是否适合 CAR-T 和可选制剂，再核对该院对国际患者的实际药价和住院安排。':
    'Your subtype, target markers and response to past treatment guide the choice. A specialist can assess suitability first. Then confirm which products the centre offers, its self-pay price for international patients and the planned hospital stay.'
  return {preview,coverage,follow,question,answer}
}

export function renderSeparateQuote(b:Base&{planComparison?:string},lang:'en'|'zh',need:string){
  const price=separateTreatment(b,lang,need)
  if(!price)return
  const total=[...new Set(price.cny)].map(n=>n.toLocaleString('en-US')).join('–')
  b.planComparison=lang==='zh'?
    '如果评估后采用这项治疗，一次完整疗程的自费报价为 '+total+' 元。下表单列本次评估费用。':
    'If this treatment is selected after assessment, the self-pay quote for one course is CNY '+total+'. The table below covers this assessment separately.'
}

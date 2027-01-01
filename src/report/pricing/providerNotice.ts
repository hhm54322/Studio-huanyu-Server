import { priceTerms, selfPayQuestion } from '../patientQuestions.js'
import { asksForWholeService, separateVisitAndTreatment } from '../serviceScope.js'
import { shanghaiCentre } from './centreIdentity.js'
import { reviewedPackage, type CourseOffer } from './internationalCart.js'
import { paediatricRequest } from './serviceTopics.js'
import type { GeneratedReport } from '../types.js'
import type { ArchiveIntake } from '../archiveReadiness.js'
import type { Evidence } from './catalog.js'
import { patientCopy, type PatientLanguage } from '../patientContext.js'
import { approvedReference } from './references.js'
import { cart } from './projects.js'
import { hasOtherSite } from './providerSheet.js'

type Site = GeneratedReport['aning']['team']['hospitals'][number]
type Source = NonNullable<Evidence['references']>[number]

// A hospital may publish a conditional price for a specific service before
// a treatment decision. Only that hospital's own card can carry the notice.
// No numerical field is returned to the budget or the comparison engine.
// Early records often called the product "cell collection and preparation".
// Look up a notice for those names too, then attach only to an actual course.
const courseLine = (x:{item:string}) => cart.test(x.item) ||
  /细胞(?:采集与制备|制备|回输|输注|产品|制剂)|cell(?:ular)? (?:product|manufactur|infusion|collection and preparation)|infusão de células|infus(?:i)? sel/iu.test(x.item)
const site = (h:Site) =>
  /^(?:上海(?:市)?|Shanghai )?(?:嘉会国际(?:医院|肿瘤中心|细胞治疗中心)|Jiahui International (?:Hospital|Cancer Cent(?:er|re)|Cell Therapy Cent(?:er|re))|Centro Internacional de Câncer Jiahui|Pusat Kanker Internasional Jiahui|Pusat Kanser Antarabangsa Jiahui)$/iu.test(h.name?.trim()) &&
  /^(?:上海市?|Shanghai|Xangai)$/iu.test(h.city?.trim())
const lymphoma = /(?:弥漫性?)?大\s*B\s*细胞淋巴瘤|滤泡(?:性|型)?淋巴瘤|套细胞淋巴瘤|\b(?:DLBCL|LBCL|large B[- ]cell lymphoma|follicular lymphoma|mantle cell lymphoma|linfoma (?:difuso de grandes células B|folicular|de células do manto)|limfoma (?:sel B besar|folikular|sel mantel))\b/iu
const recurrence = /复发|难治|耐药|relaps|refractor|refratári|recidiv|recaída|recorrente|kambuh|refraktori|berulang/iu
const other = /阿基仑赛|奕凯达|纳基奥仑赛|西达基奥仑赛|axicabtagene|axi[- ]cel|Yescarta|Kymriah|Breyanzi|cilta[- ]cel|tisagenlecleucel|lisocabtagene|Carvykti|tecartus|brexucabtagene|trial|investigational|试验|初治|未复发|未确诊|医保(?:报销|结算)|过往账单|历史价格|newly diagnosed|first.line only|疑似|排除|怀疑|suspected|rule out|possible lymphoma|no relaps|without relapse|not relapsed|exclud|不考虑|不接受|不适合|拒绝|不含药费|仅问医院费|仅评估|仅问初诊|assessment only|consultation only|不在上海|只考虑其他|202[0-6]\s*(年|[-/.]\d)|prior (?:bill|invoice)/iu

// A named site or an exclusive location in any supported language can
// restrict the quote even when the recommendation list contains our example.
const restrictedChoice=/只(?:去|考虑|接受|限定|限)|指定|仅限|\b(?:only|solely|exclusively|apenas|somente|exclusivamente|hanya|sahaja|saja)\b/iu

// The patient's own request is decisive. Do not infer subtype from a
// recommended hospital, a model-suggested product or the Figma illustration.
export function noticeFor(raw:unknown, input?:ArchiveIntake) {
  const r=raw as GeneratedReport|undefined, b=r?.aning?.budget
  if(!r || !b || !r.aning.team?.hospitals?.some(site) ||
    !cart.test(b.standard||'') || !b.medical?.some(courseLine) ||
    b.schedule?.reviewOnly || b.schedule?.planningOnly) return
  const q=[input?.chiefComplaint || r.need, input?.careNeedOther].filter(Boolean).join(' ')
  if(!cart.test(q) || !lymphoma.test(q) || !recurrence.test(q) || paediatricRequest(input?.dateOfBirth,q) ||
    other.test([q,b.disease,b.standard].join(' '))) return
  const remainder=q.replace(/(?:上海(?:市)?|Shanghai )?(?:嘉会国际医院|嘉会国际肿瘤中心|嘉会|Jiahui(?: International (?:Hospital|Cancer Cent(?:er|re)))?)/gi,'')
    .replace(/(?:hospital (?:charges|fees|costs)|医院(?:费|收费|开支|成本))/gi,'')
  if(hasOtherSite(remainder)||restrictedChoice.test(remainder)||/SinoUnited|曜影|JICC only|PUMCH|Ruijin|华山|瑞金|协和|上海之外/iu.test(remainder))return
  return 'shRelmaIntl' as const
}

// Service descriptions use their own evidence. A research profile never
// qualifies a centre to offer an infusion or to quote a treatment package.
type ServiceSource = 'shJiahui' | 'nkHeme'
function serviceSource(h: Site): ServiceSource | undefined {
  if (typeof h?.name!=='string' || typeof h.city!=='string') return
  if (site(h)) return 'shJiahui'
  if (/^(?:天津市第一中心医院|Tianjin First Central Hospital)$/iu.test(h.name?.trim()) &&
      /^(?:天津市?|Tianjin)$/iu.test(h.city?.trim())) return 'nkHeme'
}
export function serviceRequests(raw: unknown, lang: string): ServiceSource[] {
  if (lang !== 'zh' && lang !== 'en') return []
  const a=(raw as GeneratedReport | undefined)?.aning
  if (!Array.isArray(a?.team?.hospitals) || !cart.test([a.budget?.disease,a.budget?.standard].join(' '))) return []
  return [...new Set(a.team.hospitals.flatMap(h => {
    const id=serviceSource(h)
    return id ? [id] : []
  }))]
}
function describeService(r: GeneratedReport, lang: PatientLanguage, refs: Source[]) {
  for (const id of serviceRequests(r,lang)) {
    const [record,duplicate]=refs.filter(ref => ref.id===id)
    if (!record || duplicate || !approvedReference(id,record.url) || !/^[a-f0-9]{64}$/i.test(record.digest)) continue
    const age=Date.now()-Date.parse(record.checkedAt)
    if (!Number.isFinite(age) || age<0) continue
    const cards=r.aning.team.hospitals.filter(h => serviceSource(h)===id)
    if (cards.length!==1) continue
    const h=cards[0]
    if (id==='shJiahui') {
      h.profile=lang==='zh' ? '嘉会国际肿瘤中心接诊过来自海外的淋巴瘤和骨髓瘤患者。' :
        'The centre has treated international patients with lymphoma or myeloma.'
      h.tech=lang==='zh' ? '可请团队评估是否适合 CAR-T 治疗。询价时，可分别了解药品费和住院等医疗服务费。' :
        'Ask the team whether CAR-T is an option for you and what you would pay for the cell product and for hospital care.'
    } else {
      h.profile=lang==='zh' ? '医院血液科有医生从事 CAR-T 相关研究。' :
        'Doctors in the haematology department study CAR-T therapies.'
      h.tech=lang==='zh' ? '先把病理和既往治疗记录交给血液科，了解医院是否接诊你这一类型的患者，以及能否安排回输。' :
        'Share your pathology and treatment history with haematology. Ask whether the hospital accepts cases like yours and can arrange an infusion.'
    }
  }
}

export function attachProviderNotice(r:GeneratedReport,lang:PatientLanguage,refs:Source[],input?:ArchiveIntake) {
  // Rebuild the reading aid after all clinical and price calculations.
  // A previously rendered copy cannot serve as evidence for a new read.
  const b=r.aning?.budget
  if(!b)return
  // A previously rendered example contains the then-current date and
  // price. Remove just this sentence group, even after a price revision.
  for (const render of [courseExample,standaloneCourse]) {
    const example=render(lang,'\0','\0').split('\0')
      .map(part=>part.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('[^\\n]{1,72}')
    if(b.planComparison)b.planComparison=b.planComparison.replace(new RegExp(example+'$'),'').trimEnd()
  }
  describeService(r,lang,refs)
  const guidance=attachCourse(r,lang,refs,input)
  attachProduct(r,lang,refs,input)
  return guidance
}

function attachProduct(r:GeneratedReport,lang:PatientLanguage,refs:Source[],input?:ArchiveIntake) {
  const id=noticeFor(r,input)
  // Refresh even if the archive carried an old drug price. Only the
  // reconciled ledger can tell whether today's subtotal excludes the drug.
  if(!id||!r.aning.budget.medical.some(x=>cart.test(x.item) && !x.cny &&
    /制剂|产品|药品|药费|制备|product|preparat|preparação|produto|produk|pembuatan|pengeluaran|ubat|obat/i.test(x.item)))return
  const [record,duplicate]=refs.filter(x=>x.id===id)
  if(duplicate)return
  if(!record || !approvedReference(id,record.url) || !/^[a-f0-9]{64}$/i.test(record.digest))return
  const age=Date.now()-Date.parse(record.checkedAt)
  if(!Number.isFinite(age)||age<0)return
  const matched=r.aning.team.hospitals.filter(site)
  if(matched.length!==1)return
  const tx=patientCopy(lang)
  const h=matched[0]
  h.feeLabel=tx('倍诺达®预计药费（成人）','Estimated Carteyva® drug cost for adults',
    'Custo estimado do medicamento Carteyva® para adultos',
    'Perkiraan biaya obat Carteyva® untuk dewasa','Anggaran kos ubat Carteyva® untuk dewasa')
  h.fee=tx('若医生确认适用，2027年1月1日起回输的药费约30万元，住院等费用另计。',
    'If eligible, expect about CNY 300,000 for the drug alone for infusion on or after 1 Jan 2027. Hospital care is separate.',
    'Cerca de CNY 300.000 se houver indicação para infusão a partir de 1 de janeiro de 2027. Só o medicamento, fora do subtotal.',
    'Sekitar CNY 300.000 jika memenuhi syarat untuk infus mulai 1 Januari 2027. Hanya obat, di luar subtotal.',
    'Kira-kira CNY 300,000 jika layak menerima infusi mulai 1 Januari 2027. Ubat sahaja, di luar jumlah kecil.')
}


const requestedCourse = /淋巴瘤|急性\s*B\s*淋巴细胞白血病|B\s*细胞急性淋巴细胞白血病|多发性骨髓瘤|\b(?:DLBCL|PMBCL|B[- ]ALL|lymphoma|linfoma|limfoma|multiple myeloma|mieloma múltiplo|mieloma multipel|mieloma berbilang|B[- ]cell acute lymphoblastic leuk[ae]+mia)\b/iu
const unrelatedCourse = /(?:^|[^非])霍奇金淋巴瘤|(?<!non[ -])\bhodgkin['’s ]*lymphoma|(?:\bT[- ]?cell\s+lymphoma|T\s*细胞淋巴瘤)|(?:NK|T)\s*淋巴瘤|伯基特|Burkitt|NK[- ]?T|T[- ]ALL|allogeneic|异体|off[- ]the[- ]shelf|not a candidate|does not qualify|without (?:the )?(?:cells|product)|drug only|product only|仅药费|只问药|仅问制剂|自体移植费用|不含住院|não (?:quero|aceito)|tidak (?:ingin|mahu|sesuai)|hanya (?:pemeriksaan|konsultasi)|apenas (?:a )?(?:consulta|avaliação)|嘉会|Jiahui|PUMCH|JICC|Ruijin|华山|瑞金|协和|不去上海|不考虑上海|not (?:in )?Shanghai|only (?:a |an )?(?:assessment|consultation)/iu
const genericHospital = /(?:hospital (?:charges|fees|costs|stays?|admissions?|services?|bills?)|(?:住院|医院)(?:费|收费|开支|成本|支出)|(?:custos|taxas|despesas) hospitalares|(?:biaya|kos|caj) (?:rumah sakit|hospital))/gi
const centreName=/(?:上海市?\s*|Shanghai\s+)?(?:曜影(?:医院|医疗)?|SinoUnited(?: Health| Hospital)?)(?:\s*国际\s*CAR-T\s*中心| International CAR-T Cent(?:er|re))?/gi
const individualCharge=/(?:住院|药品|药物|制剂|单采|检查|回输|预处理|复诊|初诊|门诊|评估)(?:大约|大概|需|要|需要|的)?(?:费用|价格|预算|多少钱|费)|(?:hospital stay|drug|medicine|cell collection|admission|infusion|consultation|assessment) (?:price|costs?|fees?)/giu
function courseContext(q:string,birth?:string|null){
  if(!cart.test(q) || !requestedCourse.test(q) || !recurrence.test(q) || paediatricRequest(birth,q))return
  // The provider publishes a single course. A prior infusion, repeat
  // collection or request to re-treat cannot be priced as a first course.
  if(/(?:再次|二次|第二次|重做|重新|重复)(?:接受|做|采集|回输|治疗|同类)?\s*CAR[ ‐‑–-]?T|既往.{0,8}CAR[ ‐‑–-]?T(?:回输|治疗)|CAR[ ‐‑–-]?T(?:治疗|回输|失败)?后.{0,8}(?:复发|进展)|\b(?:(?:have|has|had) (?:already )?|previously |already )?(?:received|completed|underwent|failed|repeat|second|another|repeating|previous) (?:a |the )?(?:course of )?CAR[ ‐‑–-]?T|CAR[ ‐‑–-]?T (?:again|retreatment|reinfusion)/iu.test(q))return
  const topic=q.replace(/CAR[\s‐‑–-]?T(?:[- ]?cell|细胞)?/gi,'')
  if(other.test(topic)||unrelatedCourse.test(topic))return
  const unnamed=q.replace(centreName,'')
  const rest=unnamed.replace(genericHospital,'')
    .replace(/中国(?:的)?医院|\b(?:a |an )?(?:hospital|clinic|cent(?:er|re)) in China\b/giu,'')
  if(hasOtherSite(rest.replace(/(?:到|来|去|在)上海市?(?=做|接受|治疗|进行|咨询|了解|[，。\s])|\b(?:in|to) Shanghai\b/giu,'')))return
  return {named:unnamed!==q,rest,courseQuestion:q.replace(individualCharge,'')}
}
// Prices are for a programme, not for a diagnosis or a particular drug.
// A broad question can use the whole programme as a conditional example
// without relabelling the patient or deciding eligibility.
const indications=[
  [/多发性骨髓瘤|\bmultiple myeloma\b/iu,'多发性骨髓瘤','Multiple myeloma'],
  [/弥漫性?大\s*B\s*细胞淋巴瘤|\b(?:DLBCL|diffuse large B[- ]cell lymphoma)\b/iu,'弥漫大 B 细胞淋巴瘤','Diffuse large B-cell lymphoma'],
  [/滤泡(?:性|型)?淋巴瘤|\bfollicular lymphoma\b/iu,'滤泡性淋巴瘤','Follicular lymphoma'],
  [/套细胞淋巴瘤|\bmantle cell lymphoma\b/iu,'套细胞淋巴瘤','Mantle cell lymphoma'],
  [/原发性?纵隔大\s*B\s*细胞淋巴瘤|\b(?:PMBCL|primary mediastinal large B[- ]cell lymphoma)\b/iu,'原发纵隔大 B 细胞淋巴瘤','Primary mediastinal large B-cell lymphoma'],
  [/急性\s*B\s*淋巴细胞白血病|B\s*细胞急性淋巴细胞白血病|\b(?:B[- ]ALL|B[- ]cell acute lymphoblastic leuk[ae]+mia)\b/iu,'B 细胞急性淋巴细胞白血病','B-cell acute lymphoblastic leukaemia'],
] as const
const lymphomaUnspecified=/(?:^|[。！？：:，,、\s]|患有|得了|确诊|患|我的|有|是)(?:非霍奇金|B\s*细胞)?淋巴瘤(?:[，。？、\s]|治疗|之前|化疗|复发|难治|又|已|$)|\b(?:relapsed|refractory|recurrent|my|with|of|have|diagnosed with)\s+(?:non[- ]Hodgkin['’s]* |B[- ]cell )?lymphoma\b|^lymphoma\b/iu
const differentSubtype=/霍奇金氏|中枢神经|原发中枢|皮肤|周围T|外周T|间变|边缘区|淋巴母细胞淋巴瘤|蕈样|T[- ]?细胞淋巴瘤|淋巴瘤白血病|\b(?:PTCL|MZL|PCNSL|CTCL|ALK[-+ ]|lymphoblastic lymphoma|cutaneous|marginal zone|anaplastic|Hodgkin['’s]* disease|primary CNS|T[- ]cell|Burkitt)\b/iu
const transformed=/(?:转化(?:为|成|至)?|转为|转成|转型为|病理(?:已)?变为|transform(?:ed|ation)(?:\s+(?:from|to|into|of))?)\s*(?:弥漫性?大\s*B|DLBCL|diffuse large B[- ]cell)|(?:原为|原先|既往|previously|prior|from)\s*(?:滤泡(?:性|型)?淋巴瘤|follicular lymphoma).{0,50}(?:现在|现为|now)\s*(?:弥漫性?大\s*B|DLBCL|diffuse large B[- ]cell)/iu
const excludesCourse=/不(?:想|考虑|问|算|做|含|需要|打算|接受)(?:估算|了解|计算|做|问|去)?\s*(?:治疗(?:费|价格)?|疗程|住院|CAR[- ]?T)|(?:已|曾)(?:经)?(?:接受|做|完成)(?:过)?\s*CAR[- ]?T|仅(?:了解|询问|咨询|需|要|做)?(?:初诊|评估|会诊|复查)|只(?:需|问|要|想|做).{0,5}(?:评估|复查|初诊|会诊|门诊)|\b(?:after|post|previous|prior|already (?:had|received)|not (?:interested in|asking (?:about|for)|seeking)|do not (?:want|need|include)|don't (?:want|need|include))\s+(?:a |the )?(?:price of |cost of )?(?:CAR[- ]?T|treatment|admission)|\b(?:only|just) (?:the |an? )?(?:consultation|visit|assessment|evaluation|second opinion)|\b(?:consultation|evaluation|visit|review) only\b/iu
function courseAndReview(q:string) {
  // "List the assessment alone separately" asks for two separate scopes.
  // Require an actual request for treatment, independent of the review fee.
  if(!separateVisitAndTreatment(q))return false
  return /完整疗程|商业化?CAR[- ]?T|制剂.{0,16}住院|治疗(?:费|预算|价格)|一(?:个|次)疗程|\b(?:commercial|full|complete|single|one) (?:commercial )?CAR[- ]?T|CAR[- ]?T (?:treatment|course|therapy)|(?:product|cells?).{0,32}(?:admission|hospital)/iu.test(q)
}
export function requestedInternationalCourse(request:string,birth?:string|null){
  const q=request.normalize('NFKC').replace(/[‐‑‒–—]/gu,'-').replace(/\s+/gu,' ').trim()
  const scope=courseContext(q,birth)
  if(!scope||excludesCourse.test(q)||differentSubtype.test(q.replace(/CAR[- ]?T[- ]?cell/gi,''))||
     !(priceTerms.test(scope.courseQuestion)||selfPayQuestion.test(scope.courseQuestion)))return
  const dual=courseAndReview(q)
  // A general planning question can include an assessment. A price for
  // assessment alone is never a price for a course.
  const planning=/评估.{0,5}(?:和|与|及)(?:治疗)?(?:费用|预算)|\b(?:planning|plan|estimate|budget for) (?:my |the |treatment )?(?:costs|expenses)\b/iu.test(q)
  if(!dual&&!planning&&!asksForWholeService(q,cart))return
  // Leave product, admission, special-channel and named-site enquiries to
  // their own evidence. A broad programme price cannot resolve them.
  if(/公立|普通部|医保|临床研究|不含|另找|没有复发|无复发|否认|未见复发|不是|并非|(?:仑赛|基仑|奥仑)|\b(?:public|government|insurance|research|not refractory|no evidence|without (?:a )?recurrence|denies|post[- ]CAR|retreatment|[a-z]+-cel|[a-z]+cabtagene)\b/iu.test(scope.rest) ||
     !scope.named && restrictedChoice.test(scope.rest) ||
     /(?:只|仅)(?:想|问|做|了解)?.{0,6}(?:药价|药费|采集费|制剂费|回输费|住院费)|(?:product|drug|hospital stay|admission|infusion) (?:alone|only)|(?:CAR[\s‐‑–-]?T|回输).{0,5}(?:后|以后).{0,6}(?:又)?复发/iu.test(q))return
  const matches=indications.filter(([pattern])=>pattern.test(q))
  const [match,second]=matches
  if(!match) {
    if(!lymphomaUnspecified.test(q)||/疑似|可能是|有待排除|perhaps|might be|potentially|suspect/i.test(q))return
    return {zh:'复发或难治性淋巴瘤（分型待明确）',en:'Relapsed or refractory lymphoma, subtype to be confirmed',myeloma:false,unspecified:true}
  }
  // Transformation names a former and a current pathology, not two
  // competing disease alternatives. Require an explicit relationship.
  if(second){
    if(matches.length!==2||match!==indications[1]||second!==indications[2]||!transformed.test(q)||
       /并非转化|没有转化|未转化|未见转化|是否转化|可能转化|no transformation|possible transformation|not transformed/i.test(q))return
    return {zh:'滤泡性淋巴瘤转化为弥漫大 B 细胞淋巴瘤',en:'Diffuse large B-cell lymphoma transformed from follicular lymphoma',myeloma:false,transformed:true}
  }
  return {zh:match[1],en:match[2],myeloma:match===indications[0],twoLines:match===indications[1]||match===indications[5]}
}
function courseRequested(raw:unknown,input?:ArchiveIntake){
  const r=raw as GeneratedReport|undefined,b=r?.aning?.budget
  if(!r || !b || b.schedule?.reviewOnly || b.schedule?.planningOnly ||
     !cart.test(b.standard||'') || !b.medical?.some(courseLine))return false
  const q=[input?.chiefComplaint||r.need,input?.careNeedOther].filter(Boolean).join(' ')
  // A broad lymphoma question can get a conditional *example* at this
  // provider, never a diagnosis, prediction of eligibility or drug selection.
  const scope=courseContext(q,input?.dateOfBirth)
  if(!scope)return false
  const topic=[b.disease,b.standard].join(' ').replace(/CAR[\s‐‑–-]?T(?:[- ]?cell|细胞)?/gi,'')
  if(other.test(topic) || unrelatedCourse.test(topic))return false
  const hospitals=r.aning.team?.hospitals ?? []
  const attached=hospitals.filter(shanghaiCentre).length
  if(attached>1)return false
  if(!attached){
    const {courseQuestion}=scope
    if(requestedInternationalCourse(q,input?.dateOfBirth)&&!hospitals.some(h=>/曜影|SinoUnited/i.test(h.name)))return true
    // The recommendation list is not the patient's hospital choice. For a
    // non-directed course budget, give a separate, explicitly named provider
    // example. Never put it on a different provider's card or in the ledger.
    // Request the source before reconciliation. An old combined line may
    // split into a priced assessment and an unquoted course. Only attach
    // the example if a course item is still missing in the final ledger.
    if((!selfPayQuestion.test(courseQuestion) && !/费用|价格|预算|多少钱|\b(?:costs?|prices?|budget|fees?|preço|custo|orçamento|biaya|harga|kos|anggaran|bajet)\b/iu.test(courseQuestion)) ||
       restrictedChoice.test(q) || /只(?:想|看|问)|另找|公立|普通部|医保|只去|医院|门诊|天津|北京|海南|广州|深圳|上海|外地|嘉会|协和|瑞金|复旦|华西|肿瘤中心|\b(?:just|exclusiv\w*|public|hospital|clinic|centre|center|shanghai|beijing|tianjin|hainan|shenzhen|guangzhou|público|negeri|kerajaan)\b/iu.test(q) ||
       hospitals.some(h=>/曜影|SinoUnited/i.test(h.name)))return false
  }
  return true
}
export function noticeRequests(raw:unknown,input?:ArchiveIntake){
  const notices:('shRelmaIntl'|'shSinoCourse')[]=[]
  const drug=noticeFor(raw,input)
  if(drug)notices.push(drug)
  if((raw as GeneratedReport|undefined)?.aning?.pricing?.budgetBasis?.source==='shSinoCourse'||
      courseRequested(raw,input))notices.push('shSinoCourse')
  return notices
}


function courseAmounts(lang:PatientLanguage,offer:CourseOffer){
  const [year,month]=offer.published.split('-').map(Number)
  const date=new Date(Date.UTC(year,month-1,1))
  const short=new Intl.DateTimeFormat(lang,{month:'short',timeZone:'UTC'}).format(date)
  const published=lang==='zh' ? `${year} 年 ${month} 月` :
    new Intl.DateTimeFormat(lang,{month:'long',year:'numeric',timeZone:'UTC'}).format(date)
  const label=lang==='zh' ? published : `${short} ${year}`
  const amount=([lo,hi]:[number,number])=>{
    const values=lo===hi?[lo]:[lo,hi]
    if(lang==='zh')return values.map(v=>v/10000).join(' 万至 ')+' 万元'
    const formatter=new Intl.NumberFormat(lang==='pt'||lang==='id'?'pt-BR':'en-US')
    return 'CNY '+values.map(v=>formatter.format(v)).join('–')
  }
  return {published,label,total:amount(offer.total),product:amount(offer.product),
    admissions:amount([offer.admissions,offer.admissions])}
}
function courseExample(lang:PatientLanguage,price:string,month:string){
  return patientCopy(lang)(
    `如果评估后适合做 CAR-T，可以参考上海曜影医院的国际患者套餐。${month}的套餐价约 ${price}，含制剂和两次住院的医疗费。`,
    `If CAR-T is right for you, Shanghai SinoUnited Hospital’s ${month} package for international patients costs about ${price}. It covers the cell product and care during both hospital stays.`,
    `Se houver indicação, o pacote do Hospital SinoUnited de Xangai de ${month} custa ${price} pelo produto e duas internações. Não some esse valor à tabela. Veja o que fica de fora na seção 4.`,
    `Jika memenuhi syarat, paket Rumah Sakit SinoUnited Shanghai pada ${month} sebesar ${price} mencakup produk dan dua kali rawat inap. Jangan tambahkan ke angka di tabel. Biaya di luar paket ada di bagian 4.`,
    `Jika layak, pakej Hospital SinoUnited Shanghai pada ${month} berharga ${price} termasuk produk dan dua kemasukan ke hospital. Jangan tambah kepada angka dalam jadual. Lihat bahagian 4 untuk kos di luar pakej.`)
}
function standaloneCourse(lang:PatientLanguage,price:string,month:string) {
  return patientCopy(lang)(
    `如果评估后适合做 CAR-T，上海曜影医院的国际患者套餐约 ${price}（${month}），含制剂和采集、回输两次住院的医疗费。桥接治疗、并发症处理、延长住院、随访和差旅另计。`,
    `For eligible international patients, Shanghai SinoUnited Hospital’s CAR-T package costs about ${price} (${month}). It covers the cell product and both hospital stays for collection and infusion. Bridging therapy, complications, extra days, follow-up and travel are separate.`,
    `Como referência independente, o Hospital SinoUnited de Xangai cobra ${price} de pacientes internacionais elegíveis (${month}). O pacote de CAR-T inclui o produto celular e duas internações para coleta e infusão. Terapia de ponte, complicações, diárias extras, seguimento e viagens ficam à parte. Não some esse valor à tabela.`,
    `Sebagai acuan tersendiri, paket CAR-T di Rumah Sakit SinoUnited Shanghai untuk pasien internasional yang memenuhi syarat seharga ${price} (${month}). Termasuk produk sel serta dua kali rawat inap untuk pengambilan sel dan infus. Terapi penghubung, komplikasi, hari tambahan, kontrol, dan perjalanan dibayar terpisah. Jangan tambahkan harga ini ke tabel.`,
    `Sebagai rujukan berasingan, pakej CAR-T Hospital SinoUnited Shanghai untuk pesakit antarabangsa yang layak berharga ${price} (${month}). Pakej ini merangkumi produk sel dan dua kemasukan untuk pengumpulan sel dan infusi. Terapi perantara, komplikasi, hari tambahan, susulan dan perjalanan dicaj berasingan. Jangan tambah harga ini kepada jadual.`)
}
// A named package can explain the difference between an assessment and
// treatment. These are reading aids only. Do not give a package the same
// numerical role as the patient's bill, a foreign rate or a drug quote.
function packageGuidance(lang:PatientLanguage,total:string,month:string){
  const tx=patientCopy(lang)
  return {
    warning:tx(
      '如果还想了解后续治疗费用，上海曜影医院为符合条件的国际患者提供 CAR-T 套餐，约 '+total+'（'+month+'），含制剂和两次住院的医疗费。',
      'For treatment after assessment, Shanghai SinoUnited Hospital offers eligible international patients a CAR-T package at '+total+' ('+month+'). It covers the cell product and care during both hospital stays.',
      'Para pacientes internacionais elegíveis, o pacote de CAR-T do Hospital SinoUnited de Xangai custa cerca de '+total+' ('+month+'). Inclui o produto celular e duas internações. Não some esse valor aos da tabela.',
      'Bagi pasien internasional yang memenuhi syarat, paket CAR-T di Rumah Sakit SinoUnited Shanghai sekitar '+total+' ('+month+'). Paket mencakup produk sel dan dua kali rawat inap. Jangan tambahkan ke biaya dalam tabel.',
      'Bagi pesakit antarabangsa yang layak, pakej CAR-T di Hospital SinoUnited Shanghai sekitar '+total+' ('+month+'). Pakej ini termasuk produk sel dan dua kemasukan ke hospital. Jangan campurkan dengan kos dalam jadual.'),
    interpretation:[
      tx('上海曜影医院可在出发前免费评估病历。你可以先了解是否适合到院，再决定要不要订机票。',
        'Shanghai SinoUnited Hospital offers a free review of your records before travel. You can ask whether a visit makes sense before booking flights.',
        'O Hospital SinoUnited de Xangai avalia seus documentos médicos gratuitamente antes da viagem. Pergunte se vale a pena ir antes de comprar as passagens.',
        'Rumah Sakit SinoUnited Shanghai dapat meninjau rekam medis Anda secara gratis sebelum keberangkatan. Tanyakan apakah Anda perlu datang sebelum membeli tiket.',
        'Hospital SinoUnited Shanghai menawarkan semakan rekod perubatan percuma sebelum perjalanan. Tanya sama ada anda perlu datang sebelum membeli tiket.'),
      tx('采集细胞需住院 2 天，回输和观察需住院 21 天。两次住院之间还要留出制备细胞的时间。',
        'The package covers 2 inpatient days for collection and 21 for infusion and monitoring. Allow time between admissions for the cells to be prepared.',
        'O pacote cobre 2 dias de internação para coleta e 21 para infusão e observação. Reserve tempo entre as internações para o preparo das células.',
        'Paket mencakup 2 hari rawat inap untuk pengambilan sel dan 21 hari untuk infus dan pemantauan. Sisihkan waktu di antaranya untuk penyiapan sel.',
        'Pakej meliputi 2 hari di hospital untuk pengambilan sel dan 21 hari untuk infusi serta pemantauan. Peruntukkan masa antara dua kemasukan untuk penyediaan sel.'),
      tx('桥接治疗、并发症处理、延长住院和后续复诊另计。可把现有病历发给我们，先帮你问清哪些费用可能与你有关。',
        'Bridging therapy, complications, extra hospital days and follow-up cost extra. Share your records with us and we can ask which of these may apply to you.',
        'Terapia de ponte, tratamento de complicações, diárias extras e retornos são cobrados à parte. Com seus documentos, podemos perguntar quais custos podem se aplicar ao seu caso.',
        'Terapi penghubung, penanganan komplikasi, tambahan hari rawat dan kontrol dikenakan biaya terpisah. Kirim rekam medis Anda agar kami bisa menanyakan biaya yang mungkin berlaku.',
        'Terapi perantara, rawatan komplikasi, hari tambahan di hospital dan rawatan susulan dicaj berasingan. Kongsikan rekod anda supaya kami boleh bertanya tentang caj yang mungkin dikenakan.'),
    ],
  }
}

function attachCourse(r:GeneratedReport,lang:PatientLanguage,refs:Source[],input?:ArchiveIntake){
  if(!courseRequested(r,input))return
  const [source,duplicate]=refs.filter(x=>x.id==='shSinoCourse')
  if(!source || duplicate)return
  const offer=reviewedPackage(source)
  if(!offer)return
  const {published,label,total,product,admissions}=courseAmounts(lang,offer)
  const age=Date.now()-Date.parse(source.checkedAt)
  if(!Number.isFinite(age)||age<0)return
  const h=r.aning.team.hospitals.find(shanghaiCentre)
  const tx=patientCopy(lang)
  const b=r.aning.budget
  const incomplete=b.medical.some(x=>!x.cny && courseLine(x))
  const guidance=incomplete ? packageGuidance(lang,total,published) : undefined
  if(incomplete)
    b.planComparison=[b.planComparison,(h ? courseExample : standaloneCourse)(lang,total,published)].filter(Boolean).join(' ')
  if(!h)return guidance
  // Use the current centre's terms, not a generic ranking or an older case
  // description. A records review does not establish eligibility for therapy.
  if (lang==='zh' || lang==='en') {
    const zh=lang==='zh'
    h.profile=zh
      ? '医院为国际患者提供 CAR-T 治疗，从采集细胞到回输后观察，分两次住院完成。'
      : 'International patients receive CAR-T care in two hospital stays, one for cell collection and one for infusion and monitoring.'
    h.fit=zh
      ? '希望先了解能否接受 CAR-T 治疗、需要准备多少费用的患者。'
      : 'People who want to check eligibility and treatment costs before travelling.'
    h.reason=zh
      ? '出发前可免费评估病历。如果符合治疗条件，医院可提供分项报价，方便你提前安排预算。'
      : 'The hospital can review your records at no charge before you travel. If you are eligible, you can get an itemised quote before booking flights.'
    h.choiceSummary=h.name+(zh?' · 出发前先评估病历和治疗费用':' · Check eligibility and costs before travelling')
  }
  // These two stays overlap the cost table. State the total and components
  // together on this card. Do not change the ledger, routes or length of stay.
  h.feeLabel=tx(`国际患者套餐（${label}）`,`International package · ${label}`,
    `Pacote internacional · ${label}`,`Paket internasional · ${label}`,`Pakej antarabangsa · ${label}`)
  h.fee=tx(`约 ${total}，含 CAR-T 制剂和两次住院的医疗费。`,
    `About ${total} for the CAR-T product and care during both hospital stays.`,
    `${total} se houver indicação. Há itens em comum com o orçamento acima. Não some os dois valores.`,
    `${total} jika memenuhi syarat. Sebagian biaya sudah ada di anggaran di atas. Jangan jumlahkan keduanya.`,
    `${total} jika layak. Ada kos yang sama dalam bajet di atas. Jangan campurkan kedua-dua jumlah.`)
  h.tech=tx(`制剂约 ${product}。两次住院的医疗服务费共 ${admissions}，含采集 2 天、回输和观察 21 天。桥接治疗、并发症处理、额外住院、后续复诊及差旅生活费另计。`,
    `The package includes the CAR-T product (${product}) and ${admissions} for both stays (2 days for collection, 21 for infusion and monitoring). Bridging therapy, complications, extra days, follow-up, travel and living costs are separate.`,
    `O pacote inclui o produto CAR-T (${product}) e ${admissions} pelas duas internações (2 dias para coleta e 21 para infusão e observação). Terapia de ponte, complicações, dias extras, retornos, viagem e estadia são à parte.`,
    `Paket mencakup produk CAR-T (${product}) dan ${admissions} untuk dua kali rawat inap (2 hari untuk pengambilan sel, 21 hari untuk infus dan pemantauan). Terapi penghubung, komplikasi, hari tambahan, kontrol, perjalanan dan biaya hidup terpisah.`,
    `Pakej termasuk produk CAR-T (${product}) dan ${admissions} bagi dua kemasukan (2 hari untuk pengambilan sel, 21 hari untuk infusi dan pemantauan). Terapi perantara, komplikasi, hari tambahan, susulan, perjalanan dan sara hidup dikira berasingan.`)
  if(offer.journey)h.wait=tx(
    '首次来沪约一周。采集后如医生同意，可回家等候制备约 3 至 4 周，再来回输。出院后何时能飞由医生评估。',
    'Plan about a week for the first visit. If your doctor agrees, you can wait at home for 3–4 weeks while the cells are prepared, then return for infusion. Ask when you can fly after discharge.',
    'A primeira viagem dura cerca de uma semana. Com autorização médica, você pode aguardar o preparo em casa por 3 a 4 semanas e voltar para a infusão. Confirme quando poderá voar após a alta.',
    'Kunjungan pertama sekitar seminggu. Dengan izin dokter, Anda bisa pulang selama 3–4 minggu saat sel disiapkan, lalu kembali untuk infus. Tanyakan kapan aman terbang setelah keluar dari rumah sakit.',
    'Lawatan pertama sekitar seminggu. Dengan izin doktor, anda boleh pulang selama 3–4 minggu sementara sel disediakan, kemudian kembali untuk infusi. Tanya bila anda boleh terbang selepas discaj.')
  return guidance
}

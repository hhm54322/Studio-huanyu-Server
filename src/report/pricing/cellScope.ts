import {paediatricRequest} from './serviceTopics.js'
import {hasOtherSite} from './providerSheet.js'
import {priceTerms,selfPayQuestion} from '../patientQuestions.js'
import {asksForWholeService} from '../serviceScope.js'
import {chargeContext,chargeChanges,excludedSelection} from './chargeContext.js'
import {cart} from './projects.js'

const recurrence = /复治后进展|再次发作|又复发|治疗后进展|又长出来|came back|returned after|progressed after|复发|复燃|又发作|又犯了|再度进展|再次进展|反复发作|(?:came|come|coming) back|has returned|recur(?:red|rent|rence)|resistant to (?:chemo|treatment)|难治|耐药|relaps|refractor|refratári|recidiv|recaída|recorrente|kambuh|refraktori|berulang/iu
const indications=[
  [/多发性骨髓瘤|\bmultiple myeloma\b/iu,'多发性骨髓瘤','Multiple myeloma','myeloma'],
  [/弥漫性?大\s*B\s*细胞淋巴瘤|(?<![a-z])DLBCL(?![a-z])|\b(?:diffuse large B[- ]cell lymphoma)\b/iu,'弥漫大 B 细胞淋巴瘤','Diffuse large B-cell lymphoma','dlbcl'],
  [/滤泡(?:性|型)?淋巴瘤|(?<![a-z])FL(?![a-z])|\bfollicular lymphoma\b/iu,'滤泡性淋巴瘤','Follicular lymphoma','fl'],
  [/套细胞淋巴瘤|(?<![a-z])MCL(?![a-z])|\bmantle cell lymphoma\b/iu,'套细胞淋巴瘤','Mantle cell lymphoma','mcl'],
  [/原发性?纵隔大\s*B\s*细胞淋巴瘤|(?<![a-z])PMBCL(?![a-z])|\b(?:primary mediastinal large B[- ]cell lymphoma)\b/iu,'原发纵隔大 B 细胞淋巴瘤','Primary mediastinal large B-cell lymphoma','pmbcl'],
  [/急性\s*B\s*淋巴细胞白血病|B\s*细胞急性淋巴细胞白血病|(?<![a-z])B[- ]ALL(?![a-z])|\b(?:B[- ]cell acute lymphoblastic leuk[ae]+mia)\b/iu,'B 细胞急性淋巴细胞白血病','B-cell acute lymphoblastic leukaemia','ball'],
] as const
const lymphomaUnspecified=/淋巴瘤|\b(?:lymphomas?|NHL|B[- ]NHL)\b/iu
const differentSubtype=/淋巴瘤样|NK细胞|淋巴浆细胞|小淋巴细胞|血管免疫母|成人T细胞|\b(?:SLL|CLL|CNS lymphoma|TCL|NK[- ]cell|lymphoplasmacytic|small lymphocytic|angioimmunoblastic)\b|霍奇金氏|中枢神经|原发中枢|皮肤|周围T|外周T|间变|边缘区|淋巴母细胞淋巴瘤|蕈样|T[- ]?细胞淋巴瘤|淋巴瘤白血病|\b(?:PTCL|MZL|PCNSL|CTCL|ALK[-+ ]|lymphoblastic lymphoma|cutaneous|marginal zone|anaplastic|Hodgkin['’s]* disease|primary CNS|T[- ]cell|Burkitt)\b/iu
const transformed=/(?:转化(?:为|成|至)?|转为|转成|转型为|病理(?:已)?变为|transform(?:ed|ation)(?:\s+(?:from|to|into|of))?)\s*(?:弥漫性?大\s*B|DLBCL|diffuse large B[- ]cell)|(?:原为|原先|既往|previously|prior|from)\s*(?:滤泡(?:性|型)?淋巴瘤|follicular lymphoma).{0,50}(?:现在|现为|now)\s*(?:弥漫性?大\s*B|DLBCL|diffuse large B[- ]cell)/iu
const excludesCourse=/不(?:想|考虑|问|算|做|含|需要|打算|接受)(?:估算|了解|计算|做|问|去)?\s*(?:治疗(?:费|价格)?|疗程|住院|CAR[- ]?T)|(?:已|曾)(?:经)?(?:接受|做|完成)(?:过)?\s*CAR[- ]?T|仅(?:了解|询问|咨询|需|要|做)?(?:初诊|评估|会诊|复查)|只(?:需|问|要|想|做).{0,5}(?:评估|复查|初诊|会诊|门诊)|\b(?:after (?:receiving )?CAR[- ]?T|(?:post|previous|prior|already (?:had|received)|not (?:interested in|asking (?:about|for)|seeking)|do not (?:want|need|include)|don't (?:want|need|include))\s+(?:a |the )?(?:price of |cost of )?(?:CAR[- ]?T|treatment|admission))|\b(?:only|just) (?:the |an? )?(?:consultation|visit|assessment|evaluation|second opinion)|\b(?:consultation|evaluation|visit|review) only\b/iu

const brands={
  relma:/倍诺达|瑞基奥仑赛|(?<![a-z])(?:carteyva|relma[- ]?cel|relmacabtagene(?: autoleucel)?)(?![a-z])/iu,
  axi:/奕凯达|阿基仑赛|yescarta|axi[- ]?cel|axicabtagene/iu,
  cnct:/纳基奥仑赛|源瑞达|CNCT[- ]?19|inaticabtagene/iu,
  puzo:/puzo[- ]?cel|puzolcabtagene/iu,
  other:/仑赛|HICARA|ranicabtagene|Kymriah|Breyanzi|Carvykti|tecartus|\b[a-z]+(?:[- ]cel|cabtagene|leucel)\b/iu,
}
const zhNums:Record<string,number>={一:1,二:2,两:2,三:3,四:4,五:5,六:6}
const enNums:Record<string,number>={one:1,first:1,two:2,second:2,three:3,third:3,four:4,fourth:4,five:5,six:6}
function priorLines(text:string){
  // Treatment cycles and a proposed next line do not count as completed lines.
  const counts:number[]=[]
  for(const m of text.matchAll(/([一二两三四五六\d])\s*线|(\d+|one|two|three|four|five|six|first|second|third|fourth)(?:st|nd|rd|th)?(?:\s+(?:previous|prior|systemic|earlier|different))?[- ]+lines?\b/giu)){
    const first=m.index!,end=first+m[0].length
    const before=text.slice(Math.max(0,first-45),first).split(/[,.，。；;]/).pop()!
    const after=text.slice(end,end+48)
    if(/拟|计划|准备|未接受|尚未|未做|建议|打算|不到|未满|next|planning|planned|considering|not (?:yet )?(?:had|received)|fewer than|proposed|recommended|about to/i.test(before))continue
    if(/^(?:治疗)?(?:还没|尚未|未开始|计划)|^\s+(?:is planned|planned|next|has not)/i.test(after))continue
    if(!/既往|已|经过|接受|做过|用过|after|prior|previous|completed|received|had|failed|through|despite|treated|following/i.test(before) &&
       !/后|过|失败|无效|耐药|复发|进展|难治|prior|previous|failed|completed|already|resistant/i.test(m[0]+after))continue
    counts.push(zhNums[m[1]]??enNums[m[2]?.toLowerCase()]??Number(m[1]||m[2]))
  }
  return counts.length?Math.max(...counts):undefined
}
const excluded=/异基因|未成年|未满18|男孩|女孩|异体|并未复发|未确诊|已缓解且|并未转化|已回输|after receiving CAR|no current (?:evidence of )?relapse|remains in remission|unsure whether|不打算接受|仅问复查|复查费|只问随访|previous CAR-T|history of CAR-T|retreatment|follow.up (?:after|cost)|不考虑上海|不去上海|不想做|无需治疗|不做CAR|不做 CAR|无复发|未曾复发|尚未复发|未证实|待排|(?:没有|否认).{0,6}复发|no (?:signs? of )?(?:relapse|recurrence)|ruled out|not refractory|not (?:seeking|interested in)|do not (?:want|need)|no history|not eligible|not yet confirmed|未复发|没有复发|未见复发|无复发|否认|并非|不考虑|不适合|不接受|不是|未确诊|疑似|排除|家族史|既往.{0,8}CAR[- ]?T|(?:再次|二次|重复|已做过|做过|已接受|既往接受过)(?:接受|做)?\s*CAR[- ]?T|CAR[- ]?T(?:治疗|回输)?后.{0,6}复发|临床试验|试验组|初治|医保|既往账单|历史价格|过往账单|(?:只问|查)20\d\d年|异体|不含药费|\b(?:allogeneic|trial|investigational|not a candidate|prior bill|repeat CAR|received CAR|previous CAR|post[- ]CAR|after CAR|another CAR|family history|no evidence|not relapsed|no relaps\w*|denies|suspected|rule out|without relapse|CAR-T (?:again|retreatment)|insurance|public|government|newly diagnosed)\b/iu
const whole=/治疗预算|治疗的费用|全(?:部|程)|总价|一共|完整|疗程|治疗费|住院时间|住院多久|回输.{0,9}住院|住院.{0,10}制剂|\b(?:course|complete|full|total|including the hospital|treatment costs?)\b/iu
const consult=/评估|初诊|问诊|复核|首诊|咨询|会诊|\b(?:assessment|evaluation|review|consultation|second opinion|first visit)\b/iu
const narrow=/仅远程|只.{0,4}(?:远程|在线)|remote (?:assessment|review) only|仅(?:问|想|需|了解)?(?:制剂|药|住院|采集|回输)|只(?:想|问|看|了解|需要|想知道|想问).{0,4}(?:药|制剂|住院|回输|采集)|\b(?:drug|product|admission|infusion) (?:alone|only)|single dose|cost of (?:the )?(?:drug|product) alone/iu
export function cellProfile(request:string,birth?:string|null){
  const q=request.normalize('NFKC').replace(/[‐‑‒–—]/gu,'-').replace(/\s+/gu,' ').trim()
  const topic=q.replace(/(?<![a-z])CAR[ -]?T(?:[ -]?cell|细胞)?(?![a-z])/gi,'')
  if(!cart.test(q)||excluded.test(q)||paediatricRequest(birth,q)||
      differentSubtype.test(topic)||/(?:^|[^非])霍奇金淋巴瘤|(?<!non[ -])\bhodgkin['’s ]*lymphoma|(?:NK|T)\s*淋巴瘤|伯基特|NK[- ]?T|T[- ]ALL|(?:疑似|可能|possibly|suspect|might be|possible).{0,15}(?:淋巴瘤|lymphoma|DLBCL)/iu.test(topic))return
  const recurrent=recurrence.test(q)
  // Mentioning a possible or unconfirmed subtype is not a diagnosis.
  const hits=indications.filter(([re])=>{
    const m=re.exec(q)
    if(!m)return false
    const preceding=q.slice(Math.max(0,m.index-22),m.index)
    const following=q.slice(m.index+m[0].length,m.index+m[0].length+28)
    return !/(?:是否|可能|不确定|不清楚|未明确|并非|排除|比如|例如|假如|假设|如果|尚不知|待查|what if|whether|maybe|possibly|suspected|such as|e\.g\.|not sure if|not)(?:是|为|属于|考虑|确诊|转化|成|\s+(?:it|this|is|could|be|into|a|the))*\s*$/i.test(preceding)&&
      !/^\s*(?:尚未确认|还未确定|未明确|待定|待排|(?:is |has )?(?:unconfirmed|not confirmed|not been confirmed|ruled out))/i.test(following)
  })
  const [first,second]=hits
  const converted=first?.[3]==='dlbcl'&&second?.[3]==='fl'&&hits.length===2&&transformed.test(q)&&
    !/并非转化|没有转化|未转化|未见转化|是否转化|可能转化|no transformation|possible transformation|not transformed/i.test(q)
  if(second&&!converted || !first&&!lymphomaUnspecified.test(q))return
  const disease=first?.[3]??'unspecified'
  const relma=brands.relma.test(q)
  const otherDrug=brands.axi.test(q)||brands.cnct.test(q)||brands.puzo.test(q)||brands.other.test(q.replace(new RegExp(brands.relma,'giu'),''))
  const product=relma||otherDrug
  const rejectedProduct=product&&Object.values(brands).some(term=>excludedSelection(q,term))
  const myeloma=disease==='myeloma'
  const lines=priorLines(q)
  const tooFew=lines!==undefined&&lines<(myeloma?3:2)
  const poorFit=/ECOG\s*[:=]?\s*[2-5]|CD19\s*(?:为?阴性|[:：]?\s*(?:is )?negative|-\s*negative|-(?![a-z]))|无法耐受|not fit for|不符合|不足两线|\bfewer than two lines/i.test(q)
  const extra=disease==='fl'? !/并非难治|不属于难治|not refractory/i.test(q)&&/难治|refractory|(?:within|less than)\s*(?:24 months|2 years)|(?:24个月|两年|2年)内复发/iu.test(q):
    disease==='mcl'? /用过|接受过|既往|治疗后|after|prior|received|including|treated/i.test(q)&&/BTK|伊布替尼|泽布替尼|ibrutinib|zanubrutinib/i.test(q)&&!/未用|没用|without|never|no (?:prior )?BTK/i.test(q):
    !myeloma||(/蛋白酶体|proteasome|bortezomib|硼替佐米/i.test(q)&&/免疫调节|immunomodulatory|lenalidomide|来那度胺/i.test(q)&&!/未用|没用|without|never/i.test(q))
  const forReview=consult.test(q)
  const price=priceTerms.test(q)||selfPayQuestion.test(q)||/费用|预算|多少钱|花费|备多少|花多少|要带多少|\b(?:costs?|afford|budget|quote|price|pay out of pocket)\b/i.test(q)
  const strictReview=excludesCourse.test(q)||
    /仅问诊查费|只想.{0,6}初诊|只做.{0,4}评估|仅(?:需|想)?.{0,4}门诊|只关心.{0,4}评估|仅问药价|assessment fees? only|cost of (?:the )?(?:first visit|assessment) alone$|(?:first )?consultation (?:fee|price) only/i.test(q)&&!whole.test(q)||/只问.{0,4}初诊|仅评估|仅问初诊|assessment only|just an evaluation/i.test(q)
  const treatment=price&&!strictReview&&!narrow.test(q)&&(whole.test(q)||!forReview&&asksForWholeService(q,cart))
  const sino=/(?:上海市?\s*|Shanghai )?(?:曜影(?:医院|医疗)?|SinoUnited(?: Health| Hospital)?)(?:国际CAR-T中心)?/gi
  const jh=/(?:上海市?\s*|Shanghai )?(?:嘉会(?:国际)?(?:医院|肿瘤中心|细胞治疗中心)?|Jiahui(?: International (?:Hospital|Cancer Center))?)/gi
  const named=q.match(sino), jiahui=q.match(jh)
  const remainder=q.replace(sino,'').replace(jh,'').replace(/\bhospital (?:care|expenses|stays?|charges|admissions?|fees|costs|services|monitoring|bills?)\b|医院(?:费用|收费)|在中国的医院/giu,'')
  const shanghai=/上海|\bShanghai\b/i.test(remainder)
  const otherCity=hasOtherSite(remainder.replace(/(?:在|去|到|来)上海(?=做|就诊|治疗)|\bin Shanghai\b/gi,''))||
    /公立|普通部|瑞金|复旦|华西|其他医院|PUMCH|Ruijin|Fudan|only at|hospital público|hanya Jakarta|hospital kerajaan/i.test(remainder)
  if(otherCity||named&&jiahui||/\b(?:other hospital|elsewhere)\b|在别处/i.test(q))return
  const specific=!!named||!!jiahui||shanghai
  const eligiblePattern=recurrent&&!!first&&!tooFew&&!poorFit&&extra
  // A public programme can inform a requested full-course comparison.
  // Only a named provider with documented intake criteria may own a bill.
  // Product-specific enquiries always need a product-specific source.
  const requestsCycle=price&&!strictReview&&!narrow.test(q)
  // The patient may plan for treatment before knowing whether it is
  // possible. This authorises a conditional illustration, never a bill.
  const planning=!!(!first&&recurrent&&!specific&&!product&&requestsCycle&&!tooFew&&!poorFit&&
    (treatment||!/(?:初诊|评估|咨询|门诊)(?:的)?(?:费|多少钱|花费|价格)|\b(?:assessment|consultation|review|visit) (?:fees?|price|costs?)\b|\bcost of (?:the |an? )?(?:assessment|consultation|visit)\b/i.test(q.replace(/\b(?:full|complete) treatment costs?\b/gi,'')))&&
    !/未接受过治疗|暂无治疗计划|不考虑后续治疗|没有治疗史|未经过治疗|未经治疗|疑问分型|未曾用药|无既往治疗|仅一线|只用过一线|treatment.naive|no (?:previous |prior )?(?:therapy|treatment)|without prior therapy|not yet treated|only one (?:prior )?line/i.test(q))
  // Cost planning for an unselected product can present a conditional
  // medication example. Never mark the person as eligible or priced.
  const comparison=planning||!!(recurrent&&!specific&&!product&&requestsCycle&&
    !tooFew&&!poorFit&&eligiblePattern&&['dlbcl','fl','mcl'].includes(disease)&&
    (treatment||whole.test(q)))
  const documented=eligiblePattern&&lines!==undefined
  const conditionalMyeloma=myeloma&&recurrent&&!tooFew&&!poorFit&&
    !/未用|没用|从未|未接受|不足三线|未满三线|without|never|fewer than three|no prior/i.test(q)
  const care=chargeContext(q)
  const priceRestricted=chargeChanges(care)||care.excludedB||
    /不适用|不能用|拒绝|过敏|不选|不想用|not (?:eligible|suitable)|contraindicat|allergic to|cannot receive/i.test(q)
  const showOffer=!priceRestricted&&!product&&!jiahui&&treatment&&(
    disease==='ball'&&eligiblePattern||conditionalMyeloma||
    disease==='dlbcl'&&!comparison&&documented&&whole.test(q))
  const canBill=showOffer&&!!named&&documented&&!forReview&&disease!=='dlbcl'&&
    !/评估费|诊查费|单项|hospital fees only|for collection only/i.test(q)
  const visit=!specific&&!canBill&&price&&!narrow.test(q)&&(forReview||
    requestsCycle&&(!product||relma)&&(!first||recurrent||treatment||/planning|规划|预算/i.test(q)))
  const asksAboutDrug=!!(!first&&recurrent&&price&&relma&&!otherDrug&&!poorFit&&!tooFew&&
    !strictReview&&!specific&&/(?:价格|药费|费用|多少钱|治疗费|自费|预算|price|cost|budget|out.of.pocket)/i.test(q))
  const showDrug=!rejectedProduct&&!care.unconfirmedB&&!care.targetConflict&&!care.excludedB&&!care.historical&&care.payer==='self-pay'&&!/不适用|不能用|不选|不想用|拒绝|过敏|not (?:eligible|suitable)|cannot receive|allergic to/i.test(q)&&relma&&!named&&!otherDrug&&!strictReview&&
    (asksAboutDrug||eligiblePattern&&['dlbcl','fl','mcl'].includes(disease))&&!/(?:曾经|历史|过往|prior invoice|retrospective|already infused)/i.test(q)
  return {
    zh:converted?'滤泡性淋巴瘤转化为弥漫大 B 细胞淋巴瘤':first?.[1]??(recurrent?'复发或难治性淋巴瘤（分型待明确）':'淋巴瘤（分型待明确）'),
    en:converted?'Diffuse large B-cell lymphoma transformed from follicular lymphoma':first?.[2]??(recurrent?'Relapsed or refractory lymphoma, subtype to be confirmed':'Lymphoma, subtype to be confirmed'),
    recurrent,transformed:converted,unspecified:!first,myeloma,disease,lines,tooFew,poorFit,extra,showOffer,canBill,showDrug,forReview,strictReview,planning,comparison,
    namedProduct:product,rejectedProduct,relma,selectedSite:specific,
    listing:visit?(myeloma||disease==='ball'?'imsBlood' as const:'imsLymphoma' as const):undefined,
  }
}
// A specifically requested institution, or an explicit exclusion, may
// prevent use of a treatment package. Never fall through to an archived
// treatment subtotal or transform a negative finding into an indication.
export function cellReview(request:string,birth?:string|null){
  const matched=cellProfile(request,birth)
  if(matched)return matched
  const q=request.normalize('NFKC').replace(/[‐‑‒–—]/gu,'-')
  const context=chargeContext(q)
  if(!cart.test(q)||paediatricRequest(birth,q)||!lymphomaUnspecified.test(q)||
    !recurrence.test(q)||!(priceTerms.test(q)||selfPayQuestion.test(q)||/费用|多少钱|价格|花费|预算|\b(?:cost|price|budget|fees?)\b/i.test(q))||
    !(context.excludedB||context.unconfirmedB||context.targetConflict||hasOtherSite(q)||context.historical)||
    !context.unconfirmedB&&indications.some(([re])=>re.test(q))||
    /家族史|未复发|临床试验|试验组|无复发|非霍奇金以外|family history|not relapsed|trial|no evidence of/i.test(q))return
  return {
    zh:'复发淋巴瘤（分型待明确）',en:'Relapsed lymphoma, subtype to be confirmed',recurrent:true,
    transformed:false,unspecified:true,myeloma:false,disease:'unspecified',lines:priorLines(q),tooFew:false,
    poorFit:false,extra:false,showOffer:false,canBill:false,showDrug:false,forReview:true,strictReview:true,
    planning:false,comparison:false,namedProduct:false,rejectedProduct:false,relma:false,selectedSite:hasOtherSite(q),listing:'imsLymphoma' as const,
  }
}
export function requestedInternationalCourse(request:string,birth?:string|null){
  const profile=cellProfile(request,birth)
  return profile?.canBill?profile:undefined
}

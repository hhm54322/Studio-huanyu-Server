// A patient's tooth description often names the position without naming the
// arch. Never infer a jaw from the side alone or from an unlabelled number.
export const implantPlacement=/种植|种牙|植体|植牙|\b(?:dental )?implants?\b|\ball[\s‐‑–—-]*on[\s‐‑–—-]*(?:[46](?!\d)|(?:four|six)\b)/i
function jaw(zh:string,en:string,clinical:string) {
  const tooth='(?:jaw|arch|teeth|tooth|molars?|premolars?|incisors?|canines?|dentures?|implants?|wisdom teeth|wisdom tooth)'
  const modifiers='(?:(?:left|right|hand|first|second|third|1st|2nd|3rd|back|front|central|lateral|missing|rear|permanent|side|posterior|anterior|wisdom)[ -]+){0,4}'
  return new RegExp(
    zh+'(?:颌|頜|(?:方|面|排|边|侧)?(?:靠?[左右]侧?)?的?(?:第?[一二三四五六七八1-8]颗?)?[大小后前门犬尖智槽磨臼切]{0,3}[牙齿])'+
    '|[左右]'+zh+'[一二三四五六七八1-8](?=缺|拔|种|坏|没|掉|[，。！？,]|$)'+
    '|\\b(?:'+clinical+'|(?:'+en+')[ -]+'+modifiers+tooth+')\\b','i')
}
const lower=jaw('下','lower|bottom','mandible|mandibular')
const upper=jaw('上','upper|top','maxilla|maxillary')
const bilateral=/上下(?:两?排)?[颌頜牙]|双颌|两颌|both (?:arches|jaws)|bimaxillary|(?:upper|top) (?:and|&) (?:lower|bottom)|(?:lower|bottom) (?:and|&) (?:upper|top)/i
const opposing=/天然牙|牙齿完好|上牙(?:都|还)?(?:好|在)|不(?:动|做|处理)上(?:颌|牙)|natural (?:upper |top )?(?:teeth|dentition)|(?:upper|top) (?:teeth|arch) (?:are |is )?(?:healthy|fine|intact)/i
export const upperProcedure=/上颌窦|窦底提升|窦提升|穿颧|穿翼|颧骨种植|zygomatic|pterygoid|sinus[ -](?:floor|lift|augmentation|elevation)/i

export function lowerArchOnly(text:string) {
  const s=text.normalize('NFKC').replace(/[‐‑–—]/g,'-')
  if (!implantPlacement.test(s)||!lower.test(s)||bilateral.test(s))return false
  return !s.split(/[。；，,;.!?！？\n]/).some(clause=>upper.test(clause) &&
    (!opposing.test(clause)||upperProcedure.test(clause)||implantPlacement.test(clause)))
}

export const upperImplantService=(item:string)=>upperProcedure.test(item) || (upper.test(item)&&implantPlacement.test(item))

// A quote for one arch can cover either jaw. Do not decide on an arch
// from the side of a single missing tooth, or halve a two-arch price.
export function singleImplantArch(text:string) {
  const s=text.normalize('NFKC').replace(/[‐‑–—]/g,'-')
  if(!implantPlacement.test(s)||bilateral.test(s)||/全口|两排|双排|上[、和及与]+下[颌牙排]|全嘴|\b(?:full[ -]mouth|both (?:upper|lower|top|bottom)|two (?:arches|jaws)|dual[- ]arch)\b/iu.test(s))return
  const bottom=lower.test(s)||/\b(?:lower|bottom)[ -]all[ -]*on/iu.test(s)
  const top=upper.test(s)||/\b(?:upper|top)[ -]all[ -]*on/iu.test(s)
  if(bottom&&top)return
  if(bottom)return 'lower'
  if(top)return 'upper'
  if(/单颌|半口|单牙弓|一个牙弓|\b(?:one|single|per)[ -](?:arch|jaw)\b/iu.test(s))return 'single'
}

// The number of supporting implants can overlap for fixed and
// removable restorations. It is not their defining difference.
// https://academy.iti.org/academy/consensus-database/consensus-statement/-/consensus/loading-protocols-2004-/1320
const fixedProsthesis=/固定(?:桥|修复|义齿)|(?:fixed (?:full[- ]arch )?(?:bridge|prosthesis|restoration))|all[\s‐‑–—-]*on[\s‐‑–—-]*[46]\b/iu
const removableProsthesis=/覆盖义齿|可摘(?:义齿|假牙|修复)|活动(?:义齿|假牙)|over[- ]?dentures?|removable (?:dentures?|prosthes[ie]s)/iu
export function compareRestorations(b:{standard:string;alternative?:string;planComparison?:string},lang:string){
  if(lang!=='zh'&&lang!=='en'||!b.standard||!b.alternative)return
  const options=[b.standard,b.alternative]
  if(!options.some(s=>fixedProsthesis.test(s)&&!removableProsthesis.test(s))||
    !options.some(s=>removableProsthesis.test(s)&&!fixedProsthesis.test(s)))return
  if(b.planComparison&&!/更少|较少|更[多省]|数量少|少用|少几|少[一二三四五六0-9]|fewer|less|more implants|half as many/iu.test(b.planComparison))return
  b.planComparison=lang==='zh'?'固定桥平时不用自己摘戴，需要清洁桥下。覆盖义齿可以自行取下清洁。医生会结合骨量、咬合和日常护理需求，与你讨论适合的修复方式和植体数量。':
    'A fixed bridge stays in place and needs cleaning underneath. You can take an overdenture out to clean it. Your dentist will assess bone support, bite and daily care needs before recommending a design and the number of implants.'
}

// Identify current absence of teeth from the intake, not from an implant
// technique or a clinic's proposed arch. Retained teeth and roots, planned
// extractions and another arch are different situations.
const absentTeeth=/无牙[颌頜]|(?:上|下)(?:排|颌|頜)(?:的)?(?:牙齿?|牙列)(?:已|都|全|一颗)?(?:全部|全都|都|完全)(?:脱落|缺失|掉光|没了|没有了|拔光|掉了|不剩)|(?:全口|半口|整排)(?:的)?(?:牙齿?|牙列)?(?:都|已|完全)?(?:缺失|脱落|掉光|拔光|没了)|(?:上牙|下牙|牙齿|上排牙|下排牙|下颌牙|上颌牙)(?:都|全|已经|已|一颗)*(?:掉光|全掉|拔光|不剩|全没了|都没了)|\b(?:edentulous|toothless|(?:lost|missing|removed|extracted) all (?:of )?(?:(?:my|his|her|the|our|their|upper|lower|top|bottom|natural) )*teeth|(?:no|without any) (?:remaining |natural )?(?:lower |upper |bottom |top )?teeth|all (?:of )?(?:(?:my|his|her|the|their|upper|lower|bottom|top|natural) )*teeth (?:have been |were |are )?(?:lost|removed|extracted|gone|missing))\b/iu
const uncertainLoss=/残根|残冠|还有.{0,6}(?:牙|齿)|剩.{0,6}(?:牙|齿)|未拔|没拔|准备拔|计划拔|考虑拔|部分缺失|不是无牙|\b(?:retained (?:roots?|teeth)|remaining (?:roots?|teeth)|root fragments?|still have|partial(?:ly)?|except|all but|plan(?:ning)? to|going to|need to|may lose|not edentulous)\b/iu
export function edentulousSite(request:string,service=''){
  const s=request.normalize('NFKC').replace(/\s+/gu,' ')
  const current=s.split(/[。！？,.，?!；;]/u).some(part=>absentTeeth.test(part)&&
    !/如果|假设|将来|并非|没有掉|未曾|\b(?:if|unless|might|may become|never|not lost)\b/iu.test(part))
  if(!implantPlacement.test(s+' '+service)||!current||uncertainLoss.test(s))return false
  const context=s+' '+service
  return !bilateral.test(context)&&!(lower.test(context)&&upper.test(context))
}
export const extraction=/拔(?:除|牙|掉)|(?:tooth |teeth |dental )?extractions?|\b(?:remove|removal of) (?:any |the )?(?:remaining )?(?:teeth|tooth)/iu
const extraTooth=/拔牙|拔除(?:余牙|剩余牙|患牙)|\b(?:(?:tooth|teeth|dental) )?extractions?\b/iu
function omitExtraction(text:string){
  // Only remove a list member. Never turn a combined price into a price
  // for the remaining members, or edit an independently quoted service.
  return text.replace(/[^。.!?！？;；\n]+/gu,part=>{
    if(!extraTooth.test(part)||/[$¥￥]|\b(?:CNY|RMB|USD)\b|\d\s*(?:元|万)/iu.test(part)||
      !/不含|不包括|未含|可能|如需|另计|加收|不计入|exclu|does not include|not included|extra (?:charge|cost)|separate|if needed|if .*needed|can change|may vary/iu.test(part))return part
    return part
      .replace(new RegExp(extraTooth.source+String.raw`(?:、|,\s*(?!(?:and|or)\b)|\s+(?:or|and)\s+)`,'giu'),'')
      .replace(new RegExp(String.raw`(?:、|或|及|和|,?\s+(?:and|or)\s+|,\s*)`+extraTooth.source,'giu'),'')
      .replace(/[ \t]{2,}/g,' ')
  })
}

// Only trim an incompatible member of an exclusion/conditional list. A
// proposed intervention, a billed item and a standalone clinical claim
// still have to go through the scope check. Never move or relabel a charge.
const optional=/另计|不含|不包[含括]|另收|未含|未计|(?:如果|若|如|可能).*(?:需|做|另)|\b(?:if|may need|might need|excludes?|excluding|not included|not (?:cover|include)|charged separately|extra fees? for)\b/i
const extraEN=String.raw`\b(?:(?:a|an|the) )?(?:maxillary )?sinus[ -](?:floor[ -])?(?:lifts?|augmentation|elevation)(?: surgery| procedures?)?\b`
const extraZH='(?:(?:上颌)?窦(?:底)?(?:内|外)?提升(?:术|植骨)?|上颌窦相关处理)'
const nextEN=new RegExp(extraEN+String.raw`(?:,\s*(?!(?:or|and)\b)|\s+(?:or|and)\s+)`,'gi')
const endEN=new RegExp(String.raw`(?:,?\s+(?:or|and)\s+|,\s*)`+extraEN,'gi')
const nextZH=new RegExp(extraZH+'(?:、|或|及|和|与|／|/)','gu')
const endZH=new RegExp('(?:、|或|及|和|与|／|/)'+extraZH,'gu')
export function compatibleOptions(s:string) {
  if(!upperProcedure.test(s))return s
  return s.replace(/[^.。!?！？;；\n]+/gu,clause=>{
    if(!optional.test(clause))return clause
    return clause
      .replace(nextEN,'').replace(endEN,'')
      .replace(nextZH,'').replace(endZH,'')
  })
}

export function alignImplantOptions<T extends {
  standard?:string,alternative?:string,planComparison?:string,
  standardNote?:string,alternativeNote?:string,costAdvice?:string,uncertainty?:string,
  guide?:{faq?:string[][]},
  reminders?:string[],patientReminders?:string[],extras?:{item:string;cny?:unknown}[]
}>(budget:T,request:string) {
  if(edentulousSite(request,budget.standard)){
    if(budget.extras)budget.extras=budget.extras.filter(r=>!!r.cny||!extraction.test(r.item))
    for(const field of ['standardNote','alternativeNote','costAdvice'] as const){
      const s=budget[field]
      if(s)budget[field]=omitExtraction(s)
    }
    for(const field of ['reminders','patientReminders'] as const){
      const lines=budget[field]
      if(lines)budget[field]=lines.map(omitExtraction)
    }
    // Older FAQs copied the whole fee note. Keep the same inclusions
    // on page, in the breakdown and in the downloadable questions.
    for(const pair of budget.guide?.faq?.slice(1,3)??[]){
      if(pair[1])pair[1]=omitExtraction(pair[1])
    }
  }
  if(!lowerArchOnly(request+' '+(budget.standard||'')))return
  for(const field of ['standardNote','alternativeNote','costAdvice','uncertainty'] as const){
    const s=budget[field]
    if(s)budget[field]=compatibleOptions(s)
  }
  for(const field of ['reminders','patientReminders'] as const){
    const rows=budget[field]
    if(rows)budget[field]=rows.map(compatibleOptions).filter(s=>!upperProcedure.test(s))
  }
  if(budget.extras)budget.extras=budget.extras.filter(row=>!upperImplantService(row.item))
}

// Provisional loading depends on stability. Receiving temporary teeth on
// the first trip does not establish when the definitive bridge can be fitted.
// https://network.iti.org/academy/consensus-database/consensus-statement/-/consensus/loading-protocols-for-fixed-prostheses-in-edentulous-jaws/1313
export function implantReturnVisit(lang:'zh'|'en'){
  return lang==='zh'?'若第一次只装临时牙，回国等愈合后再由原医生做最终修复，就要预留第二次来华的时间。订票前先问清试戴和复查安排。'
    :'If you go home to heal with temporary teeth and the same clinic will fit the final restoration, plan for a return trip. Ask about fitting and follow-up dates before booking.'
}
export function restorationSteps(
  b:{standard:string;message:string;standardNote:string;medical:{item:string}[]},
  t:{upgradeIntro?:string},lang:'zh'|'en',asked:boolean,
){
  const service=[b.standard,b.standardNote,...(b.medical??[]).map(r=>r.item)].join(' ')
  if(!implantPlacement.test(service)||!/(临时|过渡|provisional|temporary|interim)/iu.test(service)||
    !/(永久|最终|终修复|正式修复|\bfinal\b|definitive|permanent)/iu.test(service))return
  if(t.upgradeIntro&&/(?:一次|同一|当天).{0,15}完成|(?:same|single|one) (?:day|appointment|visit|trip)/iu.test(t.upgradeIntro))
    t.upgradeIntro=lang==='zh'?'能否当天装临时牙要看植体的初期稳定性。最终修复的时间取决于愈合情况，可以请医生列出需要到院的步骤。':
      'A temporary bridge on the day of surgery depends on implant stability. Healing affects when the final bridge can be fitted. Ask which visits need to be in person.'
  if(asked&&b.message)b.message=b.message.replace(
    /临时牙和最终修复可能需要分次到院。先请种植医生评估愈合和试戴安排，再确认是否要再来中国。|Temporary teeth and the final restoration may require separate visits\. Ask about healing and fitting dates before deciding whether a second trip is needed\./giu,
    implantReturnVisit(lang))
}

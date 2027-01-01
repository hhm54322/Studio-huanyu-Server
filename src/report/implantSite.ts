// A patient's tooth description often names the position without naming the
// arch. Never infer a jaw from the side alone or from an unlabelled number.
const placement=/种植|种牙|植体|植牙|\bimplants?\b|all[\s-]*on[\s-]*[46]/i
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
const bilateral=/上下颌|上下牙|双颌|两颌|both (?:arches|jaws)|bimaxillary|(?:upper|top) (?:and|&) (?:lower|bottom)|(?:lower|bottom) (?:and|&) (?:upper|top)/i
const opposing=/天然牙|牙齿完好|上牙(?:都|还)?(?:好|在)|不(?:动|做|处理)上(?:颌|牙)|natural (?:upper |top )?(?:teeth|dentition)|(?:upper|top) (?:teeth|arch) (?:are |is )?(?:healthy|fine|intact)/i
export const upperProcedure=/上颌窦|窦底提升|窦提升|穿颧|穿翼|颧骨种植|zygomatic|pterygoid|sinus[ -](?:floor|lift|augmentation|elevation)/i

export function lowerArchOnly(text:string) {
  const s=text.normalize('NFKC').replace(/[‐‑–—]/g,'-')
  if (!placement.test(s)||!lower.test(s)||bilateral.test(s))return false
  return !s.split(/[。；，,;.!?！？\n]/).some(clause=>upper.test(clause) &&
    (!opposing.test(clause)||upperProcedure.test(clause)||placement.test(clause)))
}

export const upperImplantService=(item:string)=>upperProcedure.test(item) || (upper.test(item)&&placement.test(item))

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
  standardNote?:string,alternativeNote?:string,costAdvice?:string,uncertainty?:string,
  reminders?:string[],patientReminders?:string[],extras?:{item:string}[]
}>(budget:T,request:string) {
  if(!lowerArchOnly(request))return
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

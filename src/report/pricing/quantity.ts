import type { GeneratedReport } from '../types.js'

type Line = GeneratedReport['aning']['budget']['medical'][number]
type Range = [number, number]
const integer = (x: unknown): x is number => Number.isSafeInteger(x) && Number(x)>0
const money = (x: unknown): x is number => typeof x==='number' && x>0 && x<=1e10 && Math.round(x*100)/100===x
const pair = (v:unknown):v is Range => Array.isArray(v)&&v.length===2&&v.every(money)&&v[0]<=v[1]

// Input is either the signed-off line amount or a tariff plus its applicable
// number of billing units. Days in China, a recommended review interval and
// a maximum number of charges are never a quantity.
export function extendedCharge(rate:Range, count:Range, cap?:number):Range|undefined {
  if(!pair(rate)||!pair(count)||!count.every(integer)||(cap!=null&&!integer(cap)))return
  const amount=(k:0|1)=>Math.round(rate[k]*100)*Math.min(count[k],cap??count[k])
  const lo=amount(0), hi=amount(1)
  return Number.isSafeInteger(lo)&&Number.isSafeInteger(hi)&&hi<=1e12 ? [lo/100,hi/100] : undefined
}

const units={
  day:['天','day'], night:['晚','night'], session:['次','session'], cycle:['个周期','cycle'],
  month:['个月','month'], eye:['只眼','eye'], tooth:['颗牙','tooth'], arch:['颌','arch'],
  joint:['个关节','joint'], dose:['剂','dose'], visit:['次门诊','visit'], course:['个疗程','course'], side:['侧','side'],
} as const
type Unit = keyof typeof units
const quantityText = (unit:Unit,n:number,zh:boolean)=>{
  const [cn,en]=units[unit]
  if(zh)return n+cn
  const plural=en==='tooth'?'teeth':en==='arch'?'arches':en+'s'
  return n+' '+(n===1?en:plural)
}
const numberValue=(v:unknown)=>typeof v==='string'&&/^[1-9]\d*$/.test(v.trim())?Number(v):v
const capRule=/限收|限计|封顶|计费上限|最多收|阶梯|折扣|减免|半价|capped|maximum (?:fee|charge)|discount|tiered|billing cap/i
const beam=/照射|放疗|调强|\b(?:SBRT|IMRT|IGRT|irradiation|radiotherapy|radiation)\b/i
const denominators=[
  ['day',/每天|每日|按天|按日|\b(?:per day|daily|per diem)\b|\/day\b/i],
  ['night',/每晚|每夜|按晚|按夜|\b(?:per night|nightly)\b|\/night\b/i],
  ['cycle',/每(?:个)?周期|按周期|per cycle\b/i],
  ['month',/每(?:个)?月|按月|per month\b/i],
  ['eye',/按眼|每眼|per eye\b/i],
  ['tooth',/每颗|按颗|per tooth\b/i],
  ['arch',/每颌|按颌|per arch\b/i],
  ['joint',/每关节|每个关节|per joint\b/i],
  ['session',/按次|每次|per session\b/i],
  ['course',/按疗程|每疗程|per course\b/i],
  ['dose',/每剂|按剂计|per dose\b/i],
  ['side',/每侧|按侧计|per side\b/i],
] as const
const aliases = new Map<string, Unit>()
for (const unit of Object.keys(units) as Unit[]){
  const [zh,en]=units[unit]
  aliases.set(zh,unit).set(zh.replace(/^[个只颗]/,''),unit).set(en,unit)
  aliases.set(quantityText(unit,2,false).slice(2),unit)
}
for(const [name,id] of [['日','day'],['颗','tooth'],['each eye','eye'],['门诊','visit']] as const)
  aliases.set(name,id)
function numberPair(v:unknown) {
  const decimal=(x:unknown)=>typeof x==='string' && /^\d+(?:,\d{3})*(?:\.\d{1,2})?$/.test(x.trim())
    ?Number(x.trim().replace(/,/g,'')):x
  const raw=Array.isArray(v)?v.map(decimal):decimal(v)
  if(pair(raw))return raw
  if(money(raw))return [raw,raw] as Range
}
function conflict(text:string,unit:Unit,n:number){
  const token=/(?:^|[^\d.])(\d+)(?:\s*(?:[-–~/]|至|到|or|或)\s*(\d+))?\s*(天|晚|次(?:门诊)?|个?周期|个月|只?眼|颗牙?|颌|个?关节|剂|个?疗程|侧|(?:days?|nights?|sessions?|cycles?|months?|eyes?|teeth|tooth|arch(?:es)?|joints?|doses?|visits?|courses?|sides?)\b)/gi
  for(const m of text.normalize('NFKC').matchAll(token)) {
    const key=aliases.get(m[3].toLowerCase())
    if((key===unit||unit==='visit'&&key==='session') && (Number(m[1])!==n||m[2]!=null&&Number(m[2])!==n))return true
  }
  if((unit==='side'||unit==='eye'||unit==='arch'||unit==='joint')&&
     (n!==2&&/双侧|双眼|上下颌|双颌|双膝|双髋|bilateral|both (?:eyes|sides|arches|hips|knees)/i.test(text)||
        n!==1&&/单侧|单眼|仅[左右]眼|单颌|unilateral|one (?:eye|side|arch|hip|knee)\b/i.test(text)))return true
  return false
}

// Retain only the calculated total in the ordinary report shape. Dropping
// the transient unit rate prevents another read from multiplying it again.
// If the supplied pair disagrees, return the row to targeted correction.
export function extendDraft(row:Record<string,unknown>,lang:string,allowIncomplete=false) {
  if(row.unitCny==null)return row
  const n=numberValue(row.quantity)
  const unit=aliases.get(String(row.unit||'').toLowerCase().trim())
  const rate=numberPair(row.unitCny)
  const item=String(row.item||''), note=String(row.note||'')
  const text=item+' '+note
  const {quantity:_n,unitCny:_price,unit:_billing,...clean}=row
  const invalid={...clean,cny:allowIncomplete?null:undefined}
  if(!integer(n)||!rate||!unit||!note||capRule.test(text)||conflict(text,unit,n)||
    /(?:[$€£]|\b(?:USD|HKD|EUR|SGD|GBP|JPY)\b|美元|港币|欧元|万元|万人民币)/i.test(text)||
    beam.test(item)||denominators.some(([key,p])=>key!==unit&&!(unit==='visit'&&key==='session')&&p.test(text)))return invalid
  const computed=extendedCharge(rate,[n,n])
  const stated=numberPair(row.cny)
  if(!computed||row.cny!=null&&(!stated||stated.some((v,k)=>v!==computed[k])))return invalid
  const scope=quantityText(unit,n,lang==='zh')
  // Keep quantity with the label when the draft was phrased as a rate.
  const label=item.replace(/\s*[（(]?(?:按[天晚日次]计?|每[天晚日次]|每日单价|单价|per (?:day|night|session|cycle)|daily rate|unit price)[)）]?\s*$/i,'').trim()
  const description=note.replace(/^(?:按[天晚日次]计费|每[天晚日次]单价|单价|daily rate|per (?:day|night|session)|unit price)\s*[。.，,；;]\s*/i,'').trim()
  return {...clean,item:label||item,cny:computed,note:((lang==='zh'?'按'+scope+'合计。':'Total for '+scope+'. ')+description).trim()}
}

// A whole admission is not a daily rate. A rate, an optional extra or a
// quotation explicitly given per unit does not become a whole admission by
// multiplying it by the stay on the itinerary.
const explicitlyUnit=/每日单价|每天单价|每晚单价|日单价|每日费用|单日(?:费用|价格|收费)|日费率|每(?:天|晚|日)(?:价格|收费|计费)|(?:元|人民币)\s*[/／]\s*[天晚日]|按[天日]单价|单价按[天日]|(?:仅|只)(?:为|含|计)?(?:一天|一晚|单日)|\b(?:daily|nightly|per[- ](?:day|night)) (?:fee|cost|charge|price|rate)|\b(?:rates?|price|fee|cost) per (?:night|day)|\bper diem\b|(?:CNY|RMB)\s*\/(?:day|night)/i
const assertedTotal=/按\s*\d+\s*[天晚日]\s*合计|(?:住院|整个|本次|全程|期间|天|晚)(?:费用)?(?:合计|总额|总计|总价|共计)|(?:总额|合计|共计|含|包括|按)(?:约|共)?\s*\d+(?:\s*[–至~-]\s*\d+)?\s*[天晚日]|\b(?:total for|covers?|includes?) (?:the |an? )?(?:entire |full )?(?:(?:\d+|one)(?:\s*[-–]\s*\d+)?[ -](?:days?|nights?)|hospital (?:stay|admission))\b/i
const variableDay=/(?:按(?:住院|实际)?(?:天|日|晚)(?:数)?(?:和实际用药)?(?:收|计)|按(?:住院)?天数和病房|按病房级别和住院天数|charged (?:daily|per (?:day|night))|billed (?:daily|per (?:day|night)))/i
const admission=/住院|监护|病房|床位|护理|病床|住宿|inpatient|ward|bed (?:fee|charge)|admission|hospital (?:stay|room)|nursing/i
export function unresolvedRate(r:Line) {
  if(!r.cny)return false
  const text=(r.item+' '+r.note).normalize('NFKC')
  return !assertedTotal.test(text) && (explicitlyUnit.test(text) ||
    /(?:[（(]\s*(?:每[天晚日]|按[天晚日](?:计)?)\s*[）)]|每[天日]|每晚|per (?:day|night)\b|\/(?:天|日|晚|day|night)\b)/i.test(r.item))
}

export function alignQuantity(lines:Line[],lang:string) {
  if(lang!=='zh'&&lang!=='en')return false
  const zh=lang==='zh'
  let changed=false
  for (const r of lines) {
    if(!r.cny)continue
    const text=r.item+' '+(r.note??'')
    if(unresolvedRate(r)){
      r.cny=null
      r.note=admission.test(r.item)
        ?zh?'按实际入住天数和病房类型单独核算。':'The room type and number of nights determine the charge for the stay.'
        :zh?'费用取决于实际使用天数和每天的用量。':'The cost depends on how many days are needed and the quantity used each day.'
      changed=true
    }else if(admission.test(r.item)&&variableDay.test(r.note)&&!assertedTotal.test(text)){
      // Legacy medical.cny is a total for the named line. The old free
      // text often described how the ward bills without naming that total.
      const note=r.note.replace(/按(?:住院|实际)?(?:天|日|晚)(?:数)?(?:和实际用药)?(?:收|计)(?:费)?[；，。、]?/g,'')
        .replace(/(?:charged|billed) (?:daily|per (?:day|night))[,.;]?\s*/gi,'')
        .replace(/^[，、；,;\s]+|[；，。、,.;\s]+$/gu,'').trim()
      const inclusion=zh&&note.split(/[；，。]/).filter(s=>/不含|另(?:外|计|算|收)|除外|药|监护|护理|病区|不包括|包含|床位/.test(s))
      const extra=inclusion?inclusion.join('，'):''
      r.note=zh?'按本次住院合计，费用随病房和住院天数变化。'+(extra?extra+'。':''):
        'Total for the hospital stay. Room type and length of stay affect the cost.'+(note?' '+note+'.':'')
      changed=true
    }
  }
  return changed
}

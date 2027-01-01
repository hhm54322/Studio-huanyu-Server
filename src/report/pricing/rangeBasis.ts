import { mixedLine } from '../includedServices.js'
import { insuredAmount } from './selfPay.js'
import { unresolvedRate } from './quantity.js'
import type { Episode } from './episode.js'
type Line=Episode['medical'][number]
type Draft=Pick<Episode,'medical'|'standard'|'standardNote'|'alternative'|'alternativeNote'|'alternativeCny'>

// Provider and channel evidence can constrain an estimate. The model's
// labels can never certify a price. Compare only explicit identities, not
// generic phrases such as "the treating hospital" or example exclusions.
type Declared= {item?:unknown;note?:unknown;facility?:unknown;hospital?:unknown;channel?:unknown;currency?:unknown}
function institution(x:unknown){
  if(typeof x!=='string')return ''
  const name=x.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase()
  if(/^(?:医院|(?:公立|综合|三级|三甲|当地|接诊|目标|同一家|一家|未指定|未定|普通|专科|不同|私立)(?:三级|三甲)?医院|(?:general|public|private|specialty|tertiary|treating|same) hospital|unspecified|unknown|n\/a|null)$/i.test(name))return ''
  return name
}
function providerKey(row:Declared){
  const stated=institution(row.facility)||institution(row.hospital)
  if(stated)return stated
  for(const s of [row.item,row.note])if(typeof s==='string'){
    const part=s.trim().replace(/^(?:按|依据|参考|采用|来自|根据|由|取自)(?!照)/,'')
    const match=part.match(/^([\p{Script=Han}A-Z0-9·]{1,30}(?:医院|诊所)(?:\p{Script=Han}{1,5}院区)?)(?=收[费取]|报价|公示|价目|[，：:（(]|提供)/u) ||
      part.match(/^(?:at |from |issued by )?([A-Z][\w.'-]+(?: [A-Z][\w.'-]+){0,6} (?:Hospital|Clinic|Medical Cent(?:re|er)))(?=[: (])/u)
    const name=institution(match?.[1])
    if(name)return name
  }
  return ''
}
// Use the same provider scope at ingestion and when reading a previous
// draft. A named tariff needs a fresh lookup by source ID. It cannot be
// treated as a provider-independent amount in the shared knowledge store.
export function providerBoundDraft(body:{standard?:unknown;standardNote?:unknown;medical:Declared[]}) {
  if(body.medical.some(row=>row&&providerKey(row)))return true
  return [body.standard,body.standardNote].some(v=>typeof v==='string'&&v.split(/[，。；,;\n]/u).some(s=>{
    const head=s.trim().replace(/^(?:以|按|依据|参考|采用|来自|根据|由|取自)(?!照)/u,'')
      .replace(/^.*?\b(?:at|from|by)\s+(?=[A-Z])/u,'')
    const name=head.match(/^[\p{Script=Han}A-Z0-9·]{1,30}(?:医院|诊所)/u)?.[0] ??
      head.match(/^(?:[A-Z][\w.'-]*\s+){1,7}(?:Hospital|Clinic|Medical Cent(?:re|er))\b/u)?.[0]
    return !!institution(name)
  }))
}
export function incompatibleSites<T extends Declared>(lines:T[]){
  const sites=new Map<T,string>(),channels=new Map<T,string>(),rejected=new Set<T>()
  for(const line of lines){
    const name=providerKey(line)
    if(name)sites.set(line,name)
    const value=String(line.channel||'').normalize('NFKC').trim().toLowerCase()
    if(/^(?:普通部|普通门诊|general|standard|public)$/.test(value))channels.set(line,'general')
    if(/^(?:特需|特需门诊|vip|premium)$/.test(value))channels.set(line,'premium')
    if(/^(?:国际部|国际门诊|international)$/.test(value))channels.set(line,'international')
    if(typeof line.currency==='string'&&/^(?:USD|SGD|EUR|GBP|JPY|AUD|CAD|HKD|美元|港元|英镑|欧元|日元)$/i.test(line.currency.trim()))rejected.add(line)
  }
  for(const map of [sites,channels]){
    if(new Set(map.values()).size>1)for(const row of map.keys())rejected.add(row)
  }
  return rejected
}

// Check what the endpoints pay for. No ratio, spread, or price cut-off.
// Preserve a legitimate wide interval and a single exact charge alike.
const minimum=/(?:低(?:端|值|价)|下限|最少|lower (?:end|bound|estimate)|low end|minimum)\s*(?:按|含|为|取|来自|包括|仅|是|指|只|:|covers?|includes?|assumes?|is\b)/i
const maximum=/(?:高(?:端|值|价)|上限|最多|upper (?:end|bound|estimate)|high end|maximum)\s*(?:按|含|为|取|来自|包括|仅|是|指|只|:|covers?|includes?|assumes?|is\b)/i
const differs=[
  [/普通部|普通门诊|基础病房|普通病房|\b(?:general department|regular clinic|standard ward|shared room)/i,/国际(?:部|门诊)|特需|单人间|\b(?:international clinic|VIP|private (?:room|ward))\b/i],
  [/单眼|单侧|单颌|单颗|\b(?:one (?:eye|side|arch|tooth)|unilateral)\b/i,/双眼|双侧|双颌|全口|\b(?:both (?:eyes|sides|arches)|bilateral|full mouth)\b/i],
  [/仅(?:含|做|算|为)?(?:初诊|手术费|药费)|只含(?:检查|手术|门诊)|consultation only|drug only|surgery alone/i,/全程|整个疗程|住院|连同|加上|(?:full|entire) course|inpatient|hospital stay/i],
  [/不含|不做|未含|不计|未计|无需|不使用|不带|exclude[sd]?|without/i,/(?<!不|未)(?:加做|含|包括|计入|使用)|另加|加上|includes?|with (?:a|the)\b/i],
  [/医保|报销|参保|insurance|co-?pay/i,/全额自费|未报销|full (?:charge|bill)|self[- ]?pay/i],
  [/常规|普通|无并发症|uncomplicated|routine/i,/并发症处置|再入院|发生并发症|入ICU|complication treatment|readmission/i],
] as const

function combined(s:string) {
  const normalized=s.normalize('NFKC').replace(/\s+/gu,' ')
  const low=minimum.exec(normalized), high=maximum.exec(normalized)
  if(!low||!high)return false
  const lo=normalized.slice(low.index,low.index<high.index?high.index:undefined)
  const hi=normalized.slice(high.index,high.index<low.index?low.index:undefined)
  if(differs.some(([a,b])=>a.test(lo)&&b.test(hi)||a.test(hi)&&b.test(lo)))return true
  const quantity=/(\d+)\s*(?:个)?(次|颗|颌|侧|天|晚|周期|月|疗程|病区|盒|眼|sessions?|days?|cycles?|months?|doses?|packs?|nights?)/iu
  const q1=lo.match(quantity),q2=hi.match(quantity)
  if(q1&&q2&&q1[2].toLowerCase().replace(/s$/,'')===q2[2].toLowerCase().replace(/s$/,'')&&Number(q1[1])!==Number(q2[1]))return true
  const site=/(?:[\p{Script=Han}A-Za-z]{1,18}医院|\b[A-Z][a-z]+ Hospital\b)/u
  const x=lo.match(site), y=hi.match(site)
  return !!x&&!!y&&x[0].replace(minimum,'')!==y[0].replace(maximum,'')
}
const pooled=/(?:汇总|合并|拼接|综合|最低价取自|根据|取自|参考)(?:了)?(?:多地|跨省|不同(?:医院|机构|地区|院区)|多家医院|各省(?:市)?)(?:的)?(?:指导价|收费标准|报价|最高|最低|单价|价格)|(?:range|bounds?|endpoints?) (?:is |are )?(?:drawn |combined |pooled )?(?:from|across|based on) (?:rates (?:at|from) )?(?:different|several|multiple) (?:hospitals|providers|regions)/iu
const nonBill=/(?:按|采用|取|根据)(?:医院|省级)?(?:药品|耗材)?(?:采购价|中标价|进货价|挂网价|住院押金|预交金|预缴金|预付款|预交款|起步价)(?:测算|计|估|定价|为准|作|作为)?|(?:^|[。；.])\s*(?:仅为|仅有|只含)?(?:住院押金|预交金|预缴金|采购价|中标价|挂网价)(?:$|[。；，])|\b(?:calculated|based|estimated) (?:from|on|using) (?:an? |the )?(?:deposit|advance payment|procurement price|starting price|tender price)/iu
function notComparable(item:string,note:string){
  const text=[item,note].join(' ').replace(/(?:不(?:含|按|采用|以|涉及)|未(?:计入|按)|不代表|并非|非)(?:住院)?(?:押金|预付款|采购价|挂网价|中标价)|(?:不|未)(?:汇总|合并|拼接|综合|取自|参考)(?:多地|不同(?:医院|机构|地区)|多家医院)/gu,'')
  return pooled.test(text)||combined(text)||nonBill.test(text)||conflictingProcedures(item,note)||conflictingImaging(item,note)
}
// A contrast scan can exclude the contrast agent. An explicit exclusion
// of the scan itself is a different service. Similarly, diagnostic
// alternatives cannot each contribute one endpoint of a single quote.
function conflictingImaging(item:string,note:string){
  const scan=/MRI|CT|超声|造影|磁共振|影像|扫描|scan|imaging|ultrasound/i
  if(!scan.test(item))return false
  if(/增强|contrast[- ]enhanced|with (?:IV )?contrast/i.test(item)&&
     /增强(?:扫描|检查|成像|拍片)(?:与造影剂|和对比剂)?(?:费)?另(?:计|算|收)|不含增强(?:扫描|检查|成像)|(?:excludes?|without) (?:the )?contrast[- ]enhanced scan|enhanced (?:scan|imaging) (?:is )?(?:extra|separate)/i.test(note))return true
  const s=item+' '+note
  const other=s.replace(/PET[\s\-/]*CT/gi,' ')
  const choices=Number(other!==s)+[/(?<![a-z-])CT(?![a-z])|computed tomography/i,/MRI|磁共振/i,/骨扫描|bone scan/i,/超声|ultrasound/i]
    .filter(p=>p.test(other)).length
  return choices>1&&/(?:或|二选一|按一种|\bor\b)/i.test(s)&&
    /(?:取|拉高|抬高|按|计入)(?:价格|费用)?(?:上限|下限|高值|低值)|(?:upper|lower|high|low) (?:end|bound) (?:assumes|is for|covers)|at the (?:higher|lower) end/i.test(note)
}
// Extent of resection or number of treated sites defines a different
// service. Variations in duration or monitoring for one chosen operation
// may legitimately have a large cost spread.
const differentExtent=/(?:保乳(?:手术)?|乳房局部切除)(?:或|至|与|\/)(?:全切|乳房切除|全乳切除)|(?:肺段|肺叶|楔形)(?:切除术?)?(?:或|至|\/)(?:全肺|肺叶)切除|(?:单侧|单眼|单颌|单颗|每颗|象限)(?:或|至|\/)(?:双侧|双眼|双颌|全口|整颌)|\b(?:lumpectomy or mastectomy|lobectomy or pneumonectomy|(?:one|per) (?:eye|side|tooth|arch) or (?:both|full)|partial or (?:total|complete) (?:removal|resection))\b/i
function conflictingProcedures(item:string,note:string) {
  if(/评估|讨论|咨询|复核|会诊|检查|适用性|第二意见|review|evaluat|consultation|opinion|assessment/i.test(item))return false
  return [item,note].some(s=>s?.split(/[；;。]/).some(clause=>differentExtent.test(clause)&&
    !/另(?:计|算|收|询)|不含|不包括|排除|额外|不覆盖|separate|excludes?|not included|additional charge/i.test(clause)))
}
export function unsupportedRange(b:Draft) {
  const every=notComparable(b.standard||'',b.standardNote||'')
  const sites=incompatibleSites(b.medical.filter(r=>r.cny))
  const rows=b.medical.filter(r=>r.cny&&(every||sites.has(r)||mixedLine(r)||notComparable(r.item,r.note)))
  const alternative=!!b.alternativeCny&&(notComparable(b.alternative||'',b.alternativeNote||'')||
    mixedLine({item:b.alternative,note:b.alternativeNote,cny:b.alternativeCny})||insuredAmount(b.alternative,b.alternativeNote))
  return {rows,alternative}
}
export function incompatibleEstimate(b:Draft){
  if(!b || !Array.isArray(b.medical))return false
  const {rows,alternative}=unsupportedRange(b)
  return !!(rows.length||alternative || insuredAmount(b.standard,b.standardNote) ||
    b.medical.some((r:Line)=>r?.cny && (unresolvedRate(r)||insuredAmount(r.item,r.note))))
}
export function detachUnsupported(b:Draft,lang:string) {
  if(lang!=='zh'&&lang!=='en')return false
  const {rows,alternative}=unsupportedRange(b)
  if(!rows.length&&!alternative)return false
  const why=lang==='zh'?'请接诊医院按本次所需项目和数量列明全额自费费用。':
    'Ask the hospital for a self-pay estimate covering the services and quantities you need.'
  const imaging=rows.some(r=>conflictingImaging(r.item,r.note))
  for(const r of rows){
    r.cny=null
    r.note=conflictingImaging(r.item,r.note)?lang==='zh'
      ?'先由医生核对已有影像，再按需检查的部位、扫描方式和是否使用造影剂核算。'
      :'The specialist can review your scans first. Costs depend on the body area, imaging method and whether contrast is needed.'
      :conflictingProcedures(r.item,r.note)?lang==='zh'
      ?'先由专科医生确定治疗范围，再请医院按选定的方案列出各项费用。'
      :'Ask the specialist to confirm the extent of treatment, then request an itemised estimate for the chosen procedure.'
      :why
  }
  if(imaging&&/会诊|评估|意见|second opinion|assessment/i.test(b.standard)){
    // The submitted price cannot include a pre-treatment intervention.
    // Keep the review and its unresolved diagnostics; later treatment
    // must not be represented as a required fee of a second opinion.
    for(const r of b.medical)if(/(?:放疗|化疗|手术|治疗)前.{0,15}(?:治疗|牙科处理)|(?:pre[- ]treatment|before radiation).{0,20}dental treatment/i.test(r.item)){
      r.cny=null
      r.note=lang==='zh'?'如后续治疗需要，专科医生会再说明处理项目和费用。':'Your specialist can check whether this is needed before further treatment and what it would cost.'
    }
  }
  if(alternative){b.alternativeCny=null;b.alternativeNote=why}
  return true
}

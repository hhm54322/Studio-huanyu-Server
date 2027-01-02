import {createHash} from 'node:crypto'
// A charge is described by the patient's constraints, never inferred from
// an institution in a recommendation or from the last price on file.
const stages={
  evaluation:/初诊|评估|检查|\b(?:work[ -]?up|(?:first|initial) visit|evaluation|assessment|tests?)\b/i,
  collection:/单采|(?:细胞|白细胞|淋巴细胞|采血)采集|采集(?!资料|信息|病史|数据|费用说明)|\b(?:leuk[ao]pheresis|apheresis|(?:cell )?collection|(?:T[- ]?)?cells? (?:collected|harvested)|(?:collect|harvest)(?:ed|ing) (?:my |the |his |her )?(?:T[- ]?)?cells?)\b/i,
  conditioning:/清淋|淋巴细胞清除|预处理化疗|\b(?:lymphodeplet\w*|conditioning chemotherapy)\b/i,
  infusion:/回输|细胞输注|\binfusion\b/i,
  admission:/住院|留院|\b(?:hospitali[sz]ations?|hospital stays?|admissions?|inpatient (?:care|stays?))\b/i,
  surgery:/手术|切除|置换术|\b(?:surgery|resection|operation|arthroplasty)\b/i,
  implant:/植入物|种植体|假体|\b(?:implants?|prosthe[st]\w*)\b/i,
  bridging:/桥接|过渡化疗|\bbridg(?:ing|e) (?:treatment|care|therapy|chemo\w*)\b/i,
  intensive:/重症监护|监护病房|重症病房|\b(?:ICU|intensive care|critical care)\b/i,
  complications:/并发症|不良反应处理|\b(?:complications?|adverse event management)\b/i,
  extraStay:/延长住院|额外住院|多住|多留院|extra (?:days|nights)|extended (?:hospital )?stay|longer (?:admission|hospital stay)/i,
  followup:/随访|复诊|复查|\bfollow[ -]?up\b/i,
  travel:/机票|住宿|陪同费|翻译费|\b(?:airfare|travel expenses|flights?|hotels?|lodging|accommodation|interpreter fees?)\b/i,
}
export type Stage=keyof typeof stages
type Status='completed'|'include'|'exclude'|'mention'|'conflict'
const completed=/(?:已(?!知|决定|计划|打算|经计划|经预约)(?:经)?|做过|完成了?|做完了?|结束了?|做了|刚做|在当地做了|此前在|上周做|做过了|做完|做过|之前做)|\b(?:already|completed|done|finished|previously|underwent|had|harvested|collected|post-procedure|got my)\b/i
const negative=/并未|从没|尚未|没有|\b(?:had|has|have|was|were|did) not (?:had|have|been|previously|already|undergone|received)|\b(?:haven|hasn|hadn|didn|wasn|weren)['’]t|未(?:曾|做|完成|采集|行|接受)|还没|尚无|没(?:有|做)|不曾|无需|不用|\b(?:not yet|never|haven't|hasn't|hadn't|not (?:done|completed|collected)|no prior|yet to)\b/i
const except=/\bno\s*$|不想(?:要|算|考虑|包括)|不必|不打算|\b(?:no (?!prior |previous |previously |history |need to confirm)|not (?:considering|interested in|looking for|including)|(?:do not|don['’]t|would not|wouldn['’]t) want (?:to (?:include|add|pay for) )?|leave out|omit)\b|(?:不(?:含|包含|包括|算|考虑|需要|要|计入|再做)|去掉|剔除|除去|无需|排除|另算)|\b(?:excluding|excluded?|do(?:es)? not (?:include|need)|don.t (?:include|need)|no need for|without|apart from|except)\b/i
const included=/(?:包含|含有|含|连同|加上|算入|包括|考虑|算上|纳入|计入|连带|需要|连.{0,8}一起|计费)|\b(?:including|includes?|included|plus|and add|with|need|allow for|budget for|price of|cost of)\b/i
const single=/(?:单人|单间|独立|私人|一人一间|一人间|单床)(?:的)?(?:房|病房|间|床|住院)|单间|\b(?:single|one)[- ](?:bed(?:ded)?[- ]?)?(?:room|ward)|\b(?:private|individual|solo|own) (?:hospital )?(?:room|suite)|\broom (?:of my own|to myself)\b/iu
const special=/国际(?:部|病区|病房|诊疗中心)|特需|贵宾|高端病房|套间|套房|\b(?:VIP|deluxe|suite|international (?:wing|department|ward|unit|room)|private (?:international )?(?:ward|hospital))\b/i
const regular=/普通(?:部|病区|病房|床位|住院)|多人间|双人(?:病房|间)|标准病房|\b(?:shared|standard|general|regular|ordinary|double) (?:ward|room|bed|department)\b/i
function requested(re:RegExp,text:string){
  return text.split(/[，。；;,.!?\n]/u).some(clause=>{
    const m=clause.match(re)
    return m&&!except.test(clause.slice(Math.max(0,m.index!-18),m.index))&&!/^(?:不需要|不用|不要| not needed| excluded)/i.test(clause.slice(m.index!+m[0].length))
  })
}
function stagesIn(text:string){
  const result:Partial<Record<Stage,Status>>={}
  for(const part of text.split(/[，。；;,.!?！？\n]|\b(?:but|instead)\b|但(?:是)?/iu)){
    for(const k of Object.keys(stages) as Stage[]){
      const re=new RegExp(stages[k].source,'giu')
      for(const m of part.matchAll(re)){
        const prefix=part.slice(Math.max(0,m.index!-55),m.index)
        const suffix=part.slice(m.index!+m[0].length,m.index!+m[0].length+30)
        const future=/^(?:后|以后|之后|完(?:后|以后)|时|前|期间|\s+before (?:I|we) can)/i.test(suffix)&&
          !/已经|当地|上周|上个月|之前做|已完成|已经在|\b(?:last (?:year|month|week)|already|previously)\b/i.test(prefix)
        const active=k==='admission'&&/正(?:在)?住院|(?:已|刚)(?:经)?住院(?:中|了|$)|currently (?:an inpatient|in (?:the )?hospital)/i.test(part)
        const already=!active&&!future&&!negative.test(prefix+m[0]+suffix)&&
          (completed.test(prefix+m[0])||/^(?:已经?|过了|做完|完成|结束|在.{0,9}完成|\s*(?:(?:is|has been|was|were) )?(?:already |now )?(?:done|complete[d]?|finished|collected))/.test(suffix))
        const skip=except.test(prefix)||/^(?:不算|另计|不含|除外|不计|不考虑|用不着|\s*(?:excluded|not (?:included|needed|required))\b)/i.test(suffix)
        const status:Status=already?'completed':skip?'exclude':
          included.test(prefix)||/^(?:也?算上|也?要算|一起算|算进去|费用|费要算|.{0,15}included\b)/i.test(suffix)?'include':'mention'
        const old=result[k]
        if(!old||old==='mention')result[k]=status
        else if(old!==status&&status!=='mention')result[k]='conflict'
      }
    }
  }
  return result
}

// Record the entity actually ruled out. A pending work-up, a negative
// marker, and exclusion of one specific subtype are different statements.
function pathologyConstraints(text:string){
  let excludedB=false,unconfirmedB=false,targetConflict=false
  for(const phrase of text.split(/[。；;!?！？\n]|\b(?:but|whereas)\b|但是/iu)){
    const broad=/b\s*细胞(?:淋巴瘤)?|b[- ]cell(?: lymphoma)?/i
    const possible=/未排除|尚不能排除|还没(?:有)?排除|不(?:能|可|足以)排除|未能排除|未证实|未明确|未确定|待排|待查|尚未确诊|不确定|有待确认|是否为|没法排除|并未排除|仍不能排除|\b(?:cannot|can't|can’t|not|hasn['’]t|haven['’]t|couldn['’]t|unable to|yet to|too early to) (?:yet |fully |been |be |completely )*(?:rule[ds]? out|excluded?|confirmed?|established)|\b(?:pending|unconfirmed|unclear whether|not sure if)\b/i
    const broadNegative=/(?:排除|不属于|并非|不是|不支持|否认)(?:了|为|是|有|该病是|属于|\s)*b\s*细胞淋巴瘤|(?:not |ruled out |excluded |negative for )(?:a )?b[- ]cell lymphoma|(?<!large )(?<!small )b[- ]cell lymphoma (?:was |has been |is )?(?:excluded|ruled out)|b\s*细胞淋巴瘤(?:已|已经|被|可)?(?:被)?排除/i
    if(broad.test(phrase)&&possible.test(phrase))unconfirmedB=true
    else if(broadNegative.test(phrase))excludedB=true
    else if(/排除.{0,15}(?:大\s*b\s*细胞|弥漫|滤泡|套细胞)|(?:ruled out|excluded) (?:DLBCL|large B[- ]cell)/i.test(phrase))unconfirmedB=true
    if(/(?:排除|未证实|否认).{0,7}CD19阳性|CD19.{0,12}(?:阴性|negative)|(?:not positive for|negative for|ruled out)\s+CD19/i.test(phrase))targetConflict=true
  }
  return {excludedB:excludedB&&!unconfirmedB,unconfirmedB,targetConflict}
}

export function excludedSelection(text:string,term:RegExp){
  for(const clause of text.split(/[，。；;,!?\n]|\b(?:but|instead)\b|但(?:是)?/iu)){
    const m=term.exec(clause)
    if(!m)continue
    const start=clause.slice(Math.max(0,m.index-60),m.index)
    const end=clause.slice(m.index+m[0].length,m.index+m[0].length+42)
    if(/(?:不宜|不用|不要|不选|不打算|不需要|不适用|不适合|不能|不可以|不想|无法|不考虑|过敏|禁用|排除|拒绝|不耐受).{0,9}$|\b(?:allergic to|not (?:a candidate for|suitable for|eligible for|interested in|considering)|(?:cannot|can['’]t|couldn['’]t|unable to|should not|must not|do not|don['’]t|not allowed to) (?:take|receive|use|tolerate|have|want|be given)|without|no|contraindication to|intolerant of|excluded?|ruled out|avoid(?:ing)?)\s+(?:the (?:drug |medicine )?)?$/i.test(start)||
       /^\s*(?:不适用|用不了|不合适|不能用|被排除|不考虑|过敏|有禁忌|禁用|不要|不适合|(?:is |was |has been )?(?:contraindicated|excluded|not (?:suitable|an option)|ruled out))/i.test(end))return true
  }
  return false
}

function eventTime(text:string,now:Date){
  const today=new Date(now.getTime()+28800000).toISOString().slice(0,10)
  const explicitPast=/当时|那时|那年|已经支付|以前的(?:价格|药费)|历史(?:价格|费用|账单)|(?:上个月|去年|前年)(?:的)?(?:账单|费用|价格|收费)|\b(?:previous bill|back then|past price|retrospective|historical (?:price|cost|bill)|last (?:year|month).?s (?:price|bill|charge|cost)|original invoice|already paid)\b/i.test(text)
  const periods=new Set<string>()
  const months='jan feb mar apr may jun jul aug sep oct nov dec'.split(' ')
  for(const phrase of text.split(/[。；;!?\n]/)){
    const named=Array.from(phrase.matchAll(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(?:\d\d?,?\s+)?(20\d\d)\b/gi))
    for(const m of named){
      if(!explicitPast&&!/\b(?:infus\w*|price|bill|surgery|admission|cost|paid|charges?|fee)\b/i.test(phrase))continue
      periods.add(m[2]+'-'+String(1+months.indexOf(m[1].toLowerCase())).padStart(2,'0'))
    }
    for(const m of phrase.matchAll(/(?<!\d)20\d\d(?:[年/.-](?:1[0-2]|0?[1-9])(?:[月/.-](?:3[01]|[12]\d|0?[1-9])日?|月)?)?(?!\d)/g)){
      const n=m.index!
      if(/(?:人民币|[$¥]|CNY|RMB|USD|EUR|GBP)\s*$/i.test(phrase.slice(0,n))||
         /^\s*(?:元|万|块|美元|美金|千|[\d,.]*\d\s*元|yuan|RMB|USD|dollars?)/i.test(phrase.slice(n+m[0].length)))continue
      if(named.some(date=>n>=date.index!&&n<date.index!+date[0].length))continue
      if(!explicitPast&&!/手术|输注|回输|采集|就医|来华|价格|费用|报价|付费|治疗|\b(?:infusion|price|bill|treatment|surgery|admission|cost|paid)\b/i.test(phrase.slice(Math.max(0,n-33),n+m[0].length+33)))continue
      if(!explicitPast&&(/^\s*年?\s*(?:确诊|诊断|复发|发现|查出|初诊|检查|[a-z]*diagnos|relaps|recur)/i.test(phrase.slice(n+m[0].length))||
        /(?:确诊|复发|诊断|\b(?:relapsed|diagnosed)(?: in)?)\s*$/i.test(phrase.slice(0,n))))continue
      const [y,mo,day]=m[0].match(/\d+/g)!
      periods.add(y+(mo?'-'+mo.padStart(2,'0'):'')+(day?'-'+day.padStart(2,'0'):''))
    }
  }
  const period=[...periods].sort().join('/')||null
  const historical=explicitPast||[...periods].some(d=>d<today.slice(0,d.length))
  return {period,historical}
}
export function chargeContext(input:string,now=new Date()){
  const q=input.normalize('NFKC').replace(/[‐‑‒–—]/g,'-').replace(/[\t ]+/g,' ').trim().toLowerCase()
  const ward=[requested(single,q)&&'single',requested(special,q)&&'international',requested(regular,q)&&'general'].filter((s):s is string=>!!s)
  const internationalWard=requested(/国际(?:住院部|病区|病房)|贵宾病房|特需病房|\b(?:private|international|VIP) (?:room|ward|suite|inpatient unit)\b/i,q)&&ward.includes('international')
  const payer=/医保(?:结算|报销|后|定点|支付)|报销后|商业保险|商保|报销多少|\b(?:reimbursement|copay|insured (?:cost|price)|after insurance|insurance coverage)\b/i.test(q)&&
    !/没有医保|无医保|不(?:用|走)医保|without insurance|no insurance/i.test(q)?'insured':'self-pay'
  const visits=/(?:仅|只)(?:想|需|要|了解|看|知道|问|咨询|做|先|的|一下|关心){0,5}(?:初诊|评估|门诊|会诊|咨询|复查)|(?:only|just) (?:the |an? )?(?:first |initial )?(?:consultation|review|assessment|visit|evaluation)|(?:assessment|visit|consultation)(?: fee)? only/i.test(q)
  const units=Array.from(q.matchAll(/(?:[一二三四五六七八九十两\d]+)\s*(?:个)?(?:疗程|天住院|周期|次回输|颗|只眼|侧|颌)|\b(?:one|two|three|four|\d+)\s*(?:cycles?|courses?|infusions?|nights?|admissions?|eyes?|implants?)\b/gi),m=>m[0].replace(/\s+/g,''))
  const stages=stagesIn(q)
  const late=/(?:余下|剩下|剩余|后半|仅剩|只做回输|后续费用|后续要花)|\b(?:remaining cost|remainder of|rest of the (?:treatment|course)|only the remaining)\b/i.test(q)
  const findings=pathologyConstraints(q)
  // Do not share a case-specific decision between unrecognised modifiers.
  // Only the digest enters the local key; it is never a model input.
  const identity=createHash('sha256').update(q.replace(/^(?:年龄\s*\d+\s*岁|age\s+\d+)\s*/i,'')).digest('hex')
  return {...eventTime(q,now),ward,internationalWard,payer,units,stages,late,...findings,visits,identity}
}
export type ChargeContext=ReturnType<typeof chargeContext>
export const chargeChanges=(c:ChargeContext)=>!!(c.unconfirmedB||c.excludedB||c.targetConflict||c.ward.length||c.late||c.historical||c.period||c.payer!=='self-pay'||
  c.units.some(v=>!/^(?:1|one|一)(?:个)?(?:疗程|courses?|回输|次回输|infusion)$/i.test(v))||
  Object.entries(c.stages).some(([k,v])=>v==='conflict'||v==='completed'||v==='exclude'&&['collection','evaluation','infusion','admission','surgery','implant','conditioning'].includes(k)||
    v!=='exclude'&&['bridging','intensive','complications','extraStay'].includes(k)))

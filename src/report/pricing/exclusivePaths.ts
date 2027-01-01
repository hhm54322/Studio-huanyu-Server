import type { Budget } from '../patientContext.js'
import { total } from '../aningBudget.js'
import { onlyIfNeeded } from './conditionalServices.js'
import { reconcileInclusions } from '../includedServices.js'

type Line = Budget['medical'][number]
type Choices = Pick<Budget,'medical'|'standard'|'standardNote'|'alternative'|'alternativeNote'|'alternativeCny'> &
  Partial<Pick<Budget,'standardDescription'|'alternativeDescription'|'alternativeBasis'|'planComparison'|
    'costAdvice'|'patientReminders'|'extras'|'singlePlan'>>
type Branch = { label:string; rows: Line[] }

// Section titles may include a billing caption absent from the actual row.
// Remove administrative suffixes only. Laterality, technique, clinical stage,
// institution, quantities and incidental services remain part of identity.
function serviceKey(value:string) {
  const title=value.normalize('NFKC').trim().toLowerCase()
  return title
    .replace(/(?:[,;（(、]\s*(?:(?:单次|一次|自费|住院|手术|治疗|入院|费用|阶段|估算|预算|计费|费)+|(?:(?:one|single|self[- ]pay|inpatient|surgical|surgery|hospital|admission|procedure|fee[s]?|stay|estimate|charges?|costs?|phase)\s*)+)[）)]?\s*)+$/iu,'')
    .replace(/[\s·]+/gu,'')
}

// Use the declared owners of the two services before calculating anything.
// A copy of the alternative may carry its own row inside medical even when
// neither service is named "Option A/B". An equal amount alone is meaningless.
// Never treat one component of a joint course as an independent choice.
export function separateDeclaredAlternative(b: Choices) {
  if (!b.standard || !b.alternative || b.singlePlan || b.medical.length < 2 ||
      b.alternativeBasis !== 'independent' || !b.alternativeCny) return false
  const main = serviceKey(b.standard), other = serviceKey(b.alternative)
  if (!main || !other || main.includes(other)) return false
  const primary = b.medical.filter(row => serviceKey(row.item) === main)
  if (!primary.some(row => row.cny)) return false
  const separate = b.medical.filter(row => serviceKey(row.item) === other)
  if (!separate.length || labelled.test(b.standard) || labelled.test(b.alternative)) return false
  // The price already attached to the independent plan remains its own.
  // Do not infer a new total from a partial charge or move shared rows.
  b.medical = b.medical.filter(row => !separate.includes(row))
  return true
}

// Recognize explicit alternative bills, never a treatment just because its
// name occurs in another line ("surgery followed by radiotherapy" is additive).
const labelled=/^(.{1,45}?\b(?:pathway|option|route|arm)|(?:option|pathway|route|plan)\s+[A-D1-4]|[^:：；。]{1,30}?(?:路径|方案)|(?:路径|选择|方案)[甲乙丙丁一二三四ABCD1-4])\s*[:：]\s*(.+)$/i
const separate=/二选一|互斥|任选其一|仅选一项|不同方案分别|单选|选择其中一|one primary treatment|(?:one|either|choose|select) (?:of )?(?:the )?(?:two |different )?(?:pathways?|options?|alternatives?)|mutually exclusive|instead of/i
const condition=/^(?:若|如|仅当|选择|如果|适用(?:于)?|按(?:方案|路径)[一二AB]|if |only if |when (?:chosen|selected)|for (?:option|pathway) )/i
const sequence=/(?:术后|术前)(?:辅助|放疗|化疗|治疗)|新辅助|序贯|联合(?:治疗|方案|用药)|同期放化|术后再|然后(?:接受|进行)|先.{1,22}再(?:行|做|接受)|\b(?:followed by|(?:neo[- ]?)?adjuvant|sequential|combined[- ]modality|concurrent chemoradiation)\b/i
const treatment=/切除|手术|放疗|药物治疗|化疗|靶向|免疫治疗|照射|消融|移植|介入|置换|矫正|种植|surgery|operative care|resection|transplant|ablation|therapy|irradiation|delivery|implant|replacement|drug course/i
const ambiguousSupport=/按需|必要时|视情况|如有指征|as (?:needed|indicated)|if (?:needed|indicated)|when indicated/i

export function distinctPaths(b:Pick<Choices,'medical'|'standard'|'standardNote'>) {
  const choices=new Map<string, Branch>()
  const common: Line[]=[]
  for(const line of b.medical) {
    const exact=labelled.exec(line.item.trim())
    const match=exact || (separate.test(b.standardNote) && treatment.test(line.item) &&
      /^(?:if (?:the )?.{1,44} (?:is )?(?:chosen|selected)|(?:若|如|如果)选择.{1,24}(?:方案|手术|治疗|放疗))/i.test(line.note)
      ? [line.item,line.item,line.item] : undefined)
    if (!match) {
      common.push(line)
      continue
    }
    const key=match[1].toLowerCase().replace(/\s/g,'')
    const branch=choices.get(key) ?? {label:match[1],rows:[]}
    const topic=match[1].replace(/\s+(?:pathway|option|route|arm)$|路径$|方案$/i,'').trim()
    const content=match[2].trim()
    const item=/^resection$/i.test(topic) && /^surgery and inpatient care$/i.test(content)
      ? 'Resection and inpatient care'
      : /^(?:radiotherapy|radiation)$/i.test(topic) && /^(?:IMRT|SBRT|radiotherapy)/i.test(content) ? content
      : topic && !/^(?:option|pathway|plan|route)\s+[A-D1-4]$|^(?:方案|路径|选择)[甲乙丙丁一二三四ABCD1-4]$/i.test(topic) && !content.toLowerCase().includes(topic.toLowerCase())?
      topic+(/[\u3400-\u9fff]/.test(topic)?'，':' – ')+content:content
    const note=line.note.replace(/^If (.{1,38}) chosen:/i,'If $1 is chosen, this includes')
    branch.rows.push({...line,item,chartLabel:item,note})
    choices.set(key,branch)
  }
  const groups=[...choices.values()]
  if(groups.length<2)return
  const description=b.standard+' '+b.standardNote
  if(!separate.test(description)){
    if(sequence.test(description+' '+groups.map(g=>g.rows.map(r=>r.item+' '+r.note).join(' ')).join(' ')))return
    const explicit=groups.every(g=>/^(?:option|pathway|route|plan)\s+[A-D1-4]$|^(?:方案|路径|选择)[甲乙丙丁一二三四ABCD1-4]$/i.test(g.label))
    if(!explicit && !groups.every(g=>g.rows.some(r=>condition.test(r.note.trim()))))return
  }
  return {groups,common}
}

// Recalculate only from independently priced lines of this one self-pay
// scenario. A second hospital, a second billing channel or a bundled
// component cannot inherit the first option's fees.
export function separatePathCharges(b:Choices, lang:string) {
  if(lang!=='zh'&&lang!=='en')return false
  const paths=distinctPaths(b)
  if(!paths)return false
  const zh=lang==='zh'
  const original=b.standard
  const {groups,common}=paths
  const headline=(g:Branch)=>g.rows.map(v=>v.item).join(zh?'、':' and ')
  const key=(text:string)=>text.toLowerCase().replace(/(?:pathway|option|route|arm|方案|路径)\s*$/i,'').trim()
  const specific=groups.filter(g=>key(g.label).length>=2 && b.standard.toLowerCase().includes(key(g.label)))
  const first=specific.length===1?specific[0]:groups[0]
  const other=groups.find(g=>g!==first)!
  const conditional=common.filter(r=>r.billing==='conditional'||onlyIfNeeded(r.item,r.note)||
    (/支持(?:用药|治疗)|辅助用药|supportive (?:care|medication)/i.test(r.item) && ambiguousSupport.test(r.note)))
  const regular=common.filter(r=>!conditional.includes(r))
  const external=/院区|私立|国际部|普通部|特需|医院|院方|(?:private|public|international|premium|VIP|ordinary) (?:channel|clinic|department|patient|hospital)|hospital [A-Z]\b|campus/i
  const shared=/共同|均含|均需|两种方案都|两条路径都|(?:includes?|including) (?:an? )?(?:assessment|evaluation|workup)|both (?:paths|options)|common to both|shared by/i.test(b.standardNote)
  const same=shared && groups.every(g=>!external.test(g.label+' '+g.rows.map(r=>r.item+' '+r.note).join(' '))) &&
    !regular.some(r=>treatment.test(r.item) || external.test(r.item))
  const alt=same?[...regular,...other.rows]:other.rows
  // Keep the original sequence of the independent services, including any
  // follow-up after the intervention. Avoid reusing a total after a rerender.
  const firstIndex=b.medical.findIndex(r=>!common.includes(r))
  const at=regular.filter(r=>b.medical.indexOf(r)<firstIndex).length
  b.medical=[...regular.slice(0,at),...first.rows,...regular.slice(at)]
  const second=structuredClone(alt)
  reconcileInclusions(second,lang)
  b.standard=headline(first)
  b.alternative=headline(other)
  const base=zh?'按列出的自费项目估算。':'Self-pay estimate for the listed services.'
  const channel=/public (?:tertiary )?(?:hospital )?(?:general|ordinary) department|公立医院普通部/i.test(original+' '+b.standardNote)
  const scope=channel?(zh?'按公立医院普通部自费估算。':'Estimated for self-pay care in the general department of a public hospital.'):base
  const natural=(s:string)=>zh?s:s.replace(/^[A-Z](?=[a-z])/,c=>c.toLowerCase())
  const list=(xs:string[])=>zh ? xs.join('、') : xs.length<2 ? xs.join('') :
    xs.slice(0,-1).join(', ')+(xs.length>2?', and ':' and ')+xs.at(-1)
  const sharedList=list(regular.map(r=>natural(r.item)))
  const commonScope=same && sharedList
    ? (zh?'两种选择都包含'+sharedList+'。':'Both options include '+sharedList+'.'):''
  const conditions=conditional.map(r=>natural(r.item))
  const additional=conditions.length?(zh?'若需要'+conditions.join('、')+'，费用另计。':'The estimate excludes '+list(conditions)+', which may cost extra if needed.'):''
  b.standardNote=[scope,commonScope,additional].filter(Boolean).join(zh?'':' ')
  b.standardDescription=first.rows.map(x=>x.note).join(' ')
  b.alternativeDescription=other.rows.map(x=>x.note).join(' ')
  b.alternativeCny=total(second)
  b.alternativeBasis='independent'
  b.alternativeNote=[same?scope:(zh?'仅包括这项服务。':'This estimate covers this service alone.'),commonScope,b.alternativeDescription].filter(Boolean).join(zh?'':' ')
  b.planComparison=zh?'这两种治疗各有适用条件。请医生结合检查结果，比较适用性、风险和恢复时间。':
    'Ask the specialist which approach is suitable, how the risks differ and how long recovery may take.'
  b.costAdvice=zh?'确定治疗方案后，请医院按实际选择列出治疗、检查与复查费用。':
    'Ask the hospital for an itemised estimate for the selected treatment, tests and follow-up.'
  if(b.patientReminders)b.patientReminders=[b.standardNote,b.costAdvice,additional || b.planComparison]
  delete b.singlePlan
  for(const option of groups.filter(g=>g!==first && g!==other))for(const charge of option.rows){
    if(b.extras && b.extras.length<16)b.extras.push({...charge,cny:null,billing:'replacement'})
  }
  return true
}

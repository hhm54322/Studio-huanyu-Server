import type {GeneratedReport} from '../types.js'
import type {Evidence} from './catalog.js'
import {partnerEstimate} from '../dentalKnowledge.js'

type Budget=GeneratedReport['aning']['budget']
type Line=Budget['medical'][number]

// A referral, a recommendation and a priced catalogue item are different
// things. Only the matched single charge can carry the catalogue attribution.
export function partnerLine(b:Budget){
  if(b.medical?.length!==1)return
  const offer=partnerEstimate(b.standard)
  const row=b.medical[0]
  if(!offer?.cny||!row.cny?.every(v=>v===offer.cny)||row.cny.length!==2||
    !/合作(?:机构|目录)|partner estimate|mitra|parceir|rakan/i.test((b.standardNote||'')+' '+row.note))return
  return offer
}
function anonymous(text:string,zh:boolean){
  return zh?text
    .replace(/(?:与|和)合作机构参考价/g,'和本次计划的检查与治疗')
    .replace(/(?:按)?(?:深圳或上海)?合作机构(?:的)?自费(?:方案)?(?:估算|预算)?(?:、非正式(?:情景)?预算)?/g,'按本次方案自费估算')
    .replace(/(?:估价按本次方案自费估算|费用为按本次方案自费估算)/g,'本次按自费估算')
    .replace(/(?:^估算仅按自费合作机构|^按自费合作机构(?:估算)?)。?$/,'预约前可请接诊机构列明本次自费项目。')
    .replace(/(?:自费估算|自费参考)按合作机构/g,'自费估算按本次计划的')
    .replace(/按本次方案自费估算(?:估算|、非正式预算)/g,'按本次方案自费估算')
    :text.replace(/\b(?:based on |at |using )?(?:a |the )?partner (?:clinic|institution|hospital|provider)(?:'s|’s)? (?:self-pay )?(?:rates?|fees?|prices?|pricing|quote|estimate)\b/gi,'an illustrative self-pay estimate')
}
function supportMedicine(row:Line){
  if(!row.cny||row.billing&&row.billing!=='separate')return false
  if(/讨论|咨询|复核|会诊|评估用药|用药评估|药物反应评估|discuss|consult|review of|medication review/i.test(row.item))return false
  const premise=[row.item,row.note].join(' ').split(/[；。;]/).filter(s=>
    !/(?:不含|排除|另计|另算|单独询问|excluded|not included|separately)/i.test(s)).join(' ')
  return /(?:支持|对症|基础|常规|止痛|止吐|麻醉|术前|术中|术后|围手术)|\b(?:supportive|symptom|routine|post[- ]?op\w*|peri[- ]?op\w*)\b/i.test(premise)&&
    /用药|药物费|药品|止吐药|镇痛药|抗感染药|\b(?:medicines?|medications?|drugs?|analgesics?|antiemetics?|antibiotics?)\b/i.test(premise)
}
function adjustExclusions(text:string,zh:boolean){
  // Restrict a blanket exclusion, never change a named exclusion such as
  // endocrine treatment or medicines after discharge.
  return zh?text
    .replace(/(不含|不包括|不计入)(?:全部|任何|所有)?(?:药费|药物费用|药品费用|药品)(?=[、，,；。]|$)/g,'$1明细以外的药费')
    .replace(/(?<!其他|额外|院外|其余|出院|后续|住院|自带|以上|靶向|免疫|带回|治疗)(?<![\u3400-\u9fff])药费另计/g,'明细以外的药费另计')
    .replace(/不含药械另计、/g,'不含明细外的药品和耗材、')
    :text.replace(/\b(excludes?|excluding|does not include) (?:all |any )?(?:(?:drug|medication|medicine) costs?|medications?|medicines?|drugs?)(?=[,.;]|$)/gi,
      '$1 medicines beyond those itemised')
      .replace(/(^|[.]\s+)(?:medications|medicines|drugs) (are )?(?:charged )?separately\b/gi,
        '$1Medicines beyond those itemised are separate')
}
export function alignEstimateNarrative(b:Budget,locale:string,pricing?:Evidence){
  if(!b?.medical?.length||!['zh','en'].includes(locale))return
  const zh=locale==='zh'
  const unbound=!pricing?.budgetBasis?.source&&!pricing?.primaryReceipts?.length&&!partnerLine(b)
  const included=b.medical.some(supportMedicine)
  const apply=(value:string)=>{
    const edited=unbound?anonymous(value,zh):value
    return included?adjustExclusions(edited,zh):edited
  }
  for(const k of ['standardNote','costAdvice','standardDescription','uncertainty','message','planComparison'] as const)if(b[k])b[k]=apply(b[k]!)
  for(const lines of [b.reminders,b.patientReminders]){
    if(lines)lines.forEach((v,k)=>{if(typeof v==='string')lines[k]=apply(v)})
  }
  if(included&&b.alternativeNote&&/同(?:一)?(?:服务|收费)?范围|same (?:services|scope)/i.test(b.alternativeNote)){
    b.alternativeNote=adjustExclusions(b.alternativeNote,zh)
  }
}

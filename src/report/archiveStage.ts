import type { GeneratedReport } from './types.js'
import type { ArchiveIntake } from './archiveReadiness.js'
import type { Budget, PatientLanguage } from './patientContext.js'
import { patientCopy } from './patientContext.js'
import { oralCancer } from './pricing/serviceTopics.js'
import { internationalVisits } from './pricing/internationalVisits.js'
import { consultationTopic } from './consultationTopics.js'
import { hasOtherSite } from './pricing/providerSheet.js'
import { complexImplant, dentalImplantPriceItems } from './dentalKnowledge.js'

type Line = Budget['medical'][number]
type Listing = keyof typeof internationalVisits
export const archiveVisit = 'archive:initial-visit'

// Asking for hospital recommendations does not bind a price to a site.
// Leave names, cities, campuses, branded packages and explicit preferences
// intact. Never use a generic service for an explicitly named institution.
export function withoutGenericRequest(request:string) {
  // A standalone list item is a request for options. Do not strip named hospitals.
  return request
    .replace(/\b(?:recommend|advise on|suggest|which|what|list|find|suitable|recommended) (?:the |a )?hospitals?\b(?!\s+(?:called|named|of)\b)/gi,' ')
    .replace(/(^|[,;:]\s*|\b(?:my|the|a|one|an|and|or|expected|estimated|total|about|for|of|during|long|typical)\s+)hospital (?:stay|days?|admission|time|length of stay|fees?|costs?|expenses?)\b/gi,'$1')
    .replace(/(^|[,;:]\s*|\band\s+|\bor\s+)hospitals\b(?=\s*(?:[,;.!?]|$|and\b|or\b))/gi,'$1').replace(/推荐(?:哪些|哪家|合适的|的)?医院|医院(?:推荐|选择|建议|对比|安排|比较|排名|情况)|(?:哪家|哪些|什么|合适的|国内的?|中国的?)医院|(?:^|[、，,；;：:。和与及\s])(?:想?了解|咨询|推荐|想知道|看看)?医院(?:(?:和|及|与)?(?:专家|医生))?(?=[、，,；;和与及。！？\s]|$)|\bhospital (?:recommendations?|options?|selection)\b|\b(?:suitable|recommended|possible|which|what|recommend) hospitals?\b/gi,' ')
}

export function specifiesSite(request:string) {
  const names=withoutGenericRequest(request)
  return hasOtherSite(names) || /附属|指定|只考虑|仅限|鼎植|瑞金|和睦家|复旦|华西|中山|嘉会|\b(?:PUMCH|Fudan|Ruijin|Jiahui|Dingzhi|United Family|West China)\b/i.test(names)
}

export function clinicTopic(disease:string):Listing|undefined {
  if(oralCancer.test(disease))return
  const topic=consultationTopic(disease)
  const options=(Object.keys(internationalVisits) as Listing[]).filter(k=>internationalVisits[k].match(topic))
  if(options.length===1)return options[0]
  if(options.length)return
  if(/乳腺癌|乳腺肿瘤|breast cancer/i.test(topic))return 'imsBreast'
  if(/肺腺癌|lung (?:cancer|adenocarcinoma)/i.test(topic))return 'imsLung'
  if(/\bPMBCL\b/i.test(topic))return 'imsLymphoma'
  if(/前列腺癌|prostate cancer/i.test(topic))return 'imsProstate'
  if(/心脏占位|心房占位/.test(topic))return 'imsCardiacTumour'
  if(/牙痛|牙髓|正畸|口腔专科/.test(topic))return 'imsDental'
}

// Preserve one self-pay assessment as originally priced. This old export
// had no billing relationships. It cannot establish whether admission was
// already included in surgery, whether tests were repeated or whether two
// interventions were alternatives. Never sum the free-form rows.
const opinion=/^(?:诊断复核[与/](?:专家会诊|专科会诊)|病理报告复核与专家会诊|专家多学科会诊评估手术方案|diagnostic (?:confirmation|re-?review|review)\b)/i
const pathology=/^病理报告复核与免疫组化确认$/
const oral=/^口腔检查(?:与|[+])/
const exam=/^(?:基础体检与实验室检查|高端体检套餐)/
const reviewTerms:[RegExp,string][]=[
  [/病理|切片/,'pathology'],[/影像|增强CT|MRI|PSMA-PET|PET-CT/,'imaging'],
  [/内镜|胃镜|肠镜/,'endoscopy'],[/免疫组化/,'immunohistochemistry'],[/FISH/,'FISH'],[/PSA/,'PSA'],
  [/骨髓/,'bone marrow findings'],[/流式/,'flow cytometry'],[/染色体/,'cytogenetics'],
  [/分子|NGS/,'molecular testing'],[/分型/,'disease subtype'],[/分期/,'staging'],
]
function reviewNote(s:string){
  if(!/\p{Script=Han}/u.test(s))return s
  const subjects=reviewTerms.filter(([pattern])=>pattern.test(s)).map(([,term])=>term)
  const review=subjects.length?'Specialist review of '+new Intl.ListFormat('en').format(subjects)+'.':'Specialist review of your existing results.'
  const team=/MDT|多学科/.test(s)
    ? /MDT费用另计/.test(s)?' Multidisciplinary consultation and international registration fees are extra.'
    : /必要时|如需|费用上浮/.test(s)?' A joint review may be discussed if needed.'
    :' Includes a multidisciplinary review.' : ''
  return review+team+(/含国际部.{0,10}挂号与读片费/.test(s)?' Includes international or premium registration and image reading.':'')
}

// Complete, de-identified self-pay episodes. The scope, service list and
// ranges travel together. Each row describes one service in the same
// scenario, not a fee from any of the facilities in the recommendations.
export type Stage={name:string,lines:Line[],scope:string,alternative?:{name:string,note:string,amount:Line['cny']},clinic?:boolean}
function breastReview(lang:PatientLanguage):Stage|undefined {
  if(lang!=='zh' && lang!=='en')return
  const zh=lang==='zh'
  const name=zh?'乳腺专科第二诊疗意见':'Breast cancer second opinion'
  const scope=zh?'按普通门诊自费估算，含专科查体、病理和影像复阅及多学科讨论。重新取样、新做检查和治疗另计。':
    'This self-pay estimate covers a breast specialist visit, review of pathology and scans, and a team discussion. New samples, tests and treatment are separate.'
  const services:[string,string,number,number,string,string][]=[
    ['门诊问诊查体','Outpatient consultation and examination',100,600,'一次专科门诊，讨论现有诊疗意见。','One specialist visit to discuss the advice you have received.'],
    ['病理切片会诊','Pathology slide review',800,2500,'复阅已有切片。可先问清如何借片和归还。','Review of existing slides. Ask how to borrow and return them.'],
    ['影像资料读片复核','Review of existing scans',300,1200,'复阅原始影像，预约前可确认医院接受的文件格式。','Ask which file formats the team accepts before sending your scans.'],
    ['多学科会诊','Multidisciplinary consultation',1500,4000,'就治疗选择听取多位专科医生的意见。','A joint review of the treatment options by several specialists.'],
  ]
  return {name,scope,lines:services.map(([cn,en,lo,hi,c,e])=>({item:zh?cn:en,cny:[lo,hi],note:zh?c:e,billing:'separate'}))}
}

export function archiveStage(r:GeneratedReport,lines:Line[],lang:PatientLanguage,input?:ArchiveIntake):Stage {
  const tx=patientCopy(lang)
  const scope=tx('按本次专科评估自费估算。新做的检查和后续治疗另计。',
    'Self-pay estimate for this specialist review. New tests and treatment are separate.',
    'A estimativa inclui a avaliação particular. Exames novos e tratamento são cobrados à parte.',
    'Perkiraan untuk konsultasi mandiri. Tes baru dan pengobatan terpisah.',
    'Anggaran untuk penilaian persendirian. Ujian baharu dan rawatan berasingan.')
  const request=[input?.chiefComplaint || r.need,input?.careNeedOther].filter(Boolean).join(' ')
  const disease=r.disease
  const core=r.plan.costBreakdown?.coreMedical
  const bound=specifiesSite(request) || /远程问诊|远程会诊|仅限国际|只看国际|保险直付|国际部|国际门诊|私立|VIP|international clinic|teleconsult|remote opinion/i.test(request)
  const repeat=input?.careNeed==='second_opinion' || /术后|二诊|第二(?:诊疗)?意见|second opinion|after surgery/i.test([request,input?.visitPurpose].join(' '))
  if(!bound && !repeat && /^症状评估（[^）]+咨询）$/.test(disease) &&
    !/术前|已决定手术|准备手术|手术评估|手术费用|治疗费用|化疗|放疗|病理复核|专科会诊|仅体检/.test(request)){
    const name='专科初诊'
    const note='先把症状和变化告诉医生，由医生判断是否需要进一步检查。新检查和治疗另计。'
    return {name,scope:note,clinic:true,lines:[{item:name,note,cny:null,billing:'separate'}]}
  }
  if(!bound && /乳腺癌|breast cancer/i.test(disease) && repeat &&
     !/排除|家族史|仅(?:初诊|问诊)|只(?:需|想)?(?:挂号|初诊)|无需|不要|不需|不做|不考虑|只问|专门|仅需|仅咨询|only|do not|no need|family history/i.test(request)){
    const review=breastReview(lang)
    if(review)return review
  }
  if(core && lang==='zh' && !repeat && /乳腺/.test(disease) && !/复发|转移|姑息|良性|术后|已切除/.test(disease+request)){
    const first=lines.find(x=>x.cny && /^术前检查与病理复核/.test(x.item) && /乳腺|HER2|钼靶/.test(x.item+x.note) && !/鼻咽|穿颧/.test(x.item+x.note))
    if(first) return {name:'乳腺术前检查与病理复核',scope:'仅估算决定手术前的检查和病理复核。是否适合手术，要结合病理和影像判断。手术、住院和药物另计。',
      lines:[{...first,item:'乳腺术前检查与病理复核',note:'请医生先看已有影像和病理资料，再决定哪些检查需要补做。'}]}
  }
  if(core && lang==='zh' && /鼻咽癌/.test(disease) && !/乳腺|鼻咽癌以外/.test(request)){
    const first=lines.find(x=>x.cny && /^影像分期与鼻咽镜\/病理复核$/.test(x.item) && !/乳腺|肺癌/.test(x.note))
    if(first)return {name:'鼻咽癌分期评估',scope:'按本次分期评估自费估算，治疗费用另计。',lines:[{...first,note:first.note.split('；')[0]}]}
  }
  if(core && lang==='zh' && !oralCancer.test(disease) && /牙|口腔|正畸/.test(disease)){
    const single=dentalImplantPriceItems[0]
    const standard=lines.find(x=>/半口即刻负重/.test(x.item) && !complexImplant.test(x.item) && /all[ -]?on[ -]?6/i.test(x.item))
    if(standard && /半口/.test(disease) && !/穿颧|穿翼|复杂种植|全口|双颌/.test(request) &&
        /深圳/.test(core.tip||'') && /鼎植/.test(core.tip||'') && standard.cny?.every(n=>n===single.cny) &&
        r.hospitals.length===1 && r.hospitals[0].name.includes('鼎植') && r.hospitals[0].city==='深圳') {
      const name='深圳鼎植单颌常规即刻负重（All-on-6）'
      return {name,lines:[{...standard,item:name,note:single.note}],scope:'按一侧牙弓的常规方案估算。医生需结合口腔影像评估骨量，并确认临时牙和最终修复体的费用。'}
    }
    const examination=lines.find(x=>x.cny && (oral.test(x.item) || (opinion.test(x.item) && /口腔检查|牙髓活力测试/.test(x.note))))
    if(examination){
      const test=/活力测试/.test(examination.note)
      const name=test?'口腔初诊、牙髓活力测试与方案评估':examination.item
      const note=test?'供评估患牙能否保留。需要新拍的影像另计。':
        /影像|全景片|CBCT/.test(name)?'含口腔检查与影像评估。拍哪种片由医生根据已有资料和查体结果判断。':'医生会根据疼痛的位置和诱因判断还需要哪些检查。'
      return {name,lines:[{...examination,item:name,note}],scope:'按这次口腔评估自费估算，治疗与修复费用另计。'}
    }
  }
  if(core && lang==='zh' && /体检/.test(disease)){
    const base=lines.find(x=>x.cny && exam.test(x.item))
    if(base)return {name:base.item,lines:[{...base,note:base.note.replace(/；.*$/,'')}],
      scope:'按所列体检项目自费估算，额外筛查、复查与治疗另计。'}
  }
  const assessments=lines.filter(x=>x.cny && (opinion.test(x.item) || pathology.test(x.item)))
  if(core && assessments.length===1 && (lang==='zh'||lang==='en') &&
      !/牙|体检/.test(disease) && !/鼎植|专属套餐/.test(core.tip||'')){
    const first=assessments[0]
    const name=lang==='zh'?first.item.replace('诊断复核/专家会诊','诊断复核与专家会诊'):
      /\p{Script=Han}/u.test(first.item)?'Diagnostic review and specialist consultation':first.item
    const note=lang==='en'?reviewNote(first.note):first.note.split(/；(?:不能替代|不可替代|需要向|需医生确认)/)[0]
    return {name,lines:[{...first,item:name,note}],scope}
  }
  // A single unambiguous item is still a valid historical estimate. An
  // attachment, trip, mixed currency, conditional treatment or service
  // package is never turned into one by parsing away its qualifiers.
  if(lines.length===1 && lines[0].cny && !/住宿|生活|翻译|陪诊|可选|如需|套餐|打包|hotel|travel|optional/i.test(lines[0].item) &&
     (lang==='zh'||!/[\u4e00-\u9fff]/.test(lines[0].item+lines[0].note)))
    return {name:lines[0].item,lines,scope:''}
  // A separate general visit is useful only when no institution or channel
  // was specified. Preserve a named request instead of pricing it elsewhere.
  if(bound){
    const safe=lines.filter(x=>lang==='zh'||!/[一-龥]/.test(x.item+x.note)).map(x=>({...x,cny:null}))
    if(safe.length)return {name:disease,lines:safe,scope:''}
    const name=tx('指定机构的专科评估','Specialist review at the requested centre','Avaliação no centro indicado','Evaluasi di pusat yang diminta','Penilaian di pusat pilihan')
    const note=tx('请提供院区和接诊渠道，以便核对初诊与检查收费。','The campus and clinic determine which consultation and test charges apply.','O custo depende da unidade e do serviço.','Biaya tergantung lokasi dan poliklinik.','Caj bergantung pada lokasi dan klinik.')
    return {name,lines:[{item:name,cny:null,note}],scope:note}
  }
  const name=tx('专科初诊','First specialist visit','Primeira consulta','Konsultasi awal','Konsultasi pertama')
  return {name,scope,clinic:true,lines:[{item:name,note:scope,cny:null,billing:'separate'}]}
}

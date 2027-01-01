import { caseFacts, type CaseFacts } from './caseFacts.js'
import { visitStage, type Budget, type ReportContent } from './patientContext.js'
import type { GeneratedReport } from './types.js'
import { assumesPriorTests, noPriorTesting } from './patientQuestions.js'
import { implantPlacement, edentulousSite } from './implantSite.js'

const tissueReview=/病理(?:切片|标本|原片)?(?:复阅|重阅|复核|会诊)|切片(?:复阅|重阅|复核|会诊)|(?:复阅|会诊|重阅|复核)(?:既有|已有)?病理(?:切片|标本)?|\b(?:pathology|histology|biopsy|slides?|specimens?) (?:slides? )?(?:re[- ]?)?(?:review|consultation|reading)|\b(?:review|reread)(?:ing)? (?:of )?(?:the |your |existing |prior )*(?:pathology|slides|biopsy specimens?)\b/i
const deferred=/待(?:取得|取材)|取得(?:组织|标本)后|今后(?:取得|做)|将来|术后(?:才|再)|若后续|if (?:tissue|a sample) (?:is|becomes) available|once tissue|after (?:a |the )?(?:future |planned )?(?:biopsy|surgery)/i
const notApplicable=/本次(?:暂时?|目前|现阶段)?(?:不涉及|不适用|无需进行|不需要做)|目前不适用|无此项目|does not apply (?:here|to (?:this|the present) visit)|not applicable (?:to this visit|at present|in this case)/i
const secondRead=/原片重读|影像(?:原片)?(?:复读|重新解读|重读)|(?:formal )?(?:image|scan|radiology) re[- ]?read/i
const written=/书面第二(?:诊疗)?意见|written second opinion/i

// A symptom questionnaire can be appropriate without a diagnosis. It must
// not assert a symptom the patient has not reported, or ask for details of
// an absent tooth. A history of pain and current limitations are distinct.
const pain=/疼|痛|\b(?:pain(?:ful)?|hurts?|aches?|toothache|headache|sore(?:ness)?)\b/iu
const sitePain=/疼痛(?:部位|位置|牙位|范围|程度|评分|时间|史)|疼痛的牙|牙痛|痛处|痛点|疼痛日记|(?:location|site|history|severity|onset|pattern|level|intensity|description|duration) of (?:the |your |any )?(?:pain|toothache)|\bpain(?:ful (?:teeth|tooth|area|joints?)| (?:score|map|diary|pattern|history|location|site|severity|onset))\b|where (?:it|your .+) hurts/iu
const reportedPain=(s:string)=>s.split(/[。；，,;.!?！？\n]/u).some(v=>pain.test(v.replace(
  /(?:无|不|没|没有|否认|未出现)(?:明显|任何|感到|出现|过|牙|胸|腰)*(?:疼痛|疼|痛)|\b(?:no|without|denies?|never (?:had|felt)|do not (?:feel|have)) (?:any |tooth |back |chest |dental )*(?:pain|toothache)\b|\bpain[- ]free\b/giu,'')))
const historySheet=/术后病理|手术记录|化疗记录|放疗记录|治疗小结|\b(?:operative notes?|operation records?|surgical pathology|chemotherapy records?|radiation treatment summary)\b/iu
const specimen=/病理(?:切片|标本|报告)|活检(?:结果|报告|标本)|(?:组织|肿瘤)蜡块|\b(?:pathology (?:slides?|blocks?|reports?)|biopsy (?:specimens?|results?|reports?)|tissue blocks?)\b/iu

// Topics the patient can describe, as distinct from documents to upload.
// Match the purpose, not just the wording of the title.
const subjects=[
  /咀嚼|咬合|进食困难|chewing|\bbite\b/iu,
  /日常(?:活动|生活|影响|受限)|生活.{0,3}(?:影响|受限)|活动受限|功能影响|daily activities|impact on (?:work|life)|functional limitations/iu,
  /诉求|疑问|目标|想.*(?:弄清|解决)|问题|questions?|goals?|main concerns?/iu,
  /出行安排|旅行限制|行程限制|交通安排|travel (?:constraints|plans|arrangements)/iu,
  /用药|过敏|药物|medications?|medicines?|allerg/iu,
  /当地复诊条件|当地随访条件|follow-up near home/iu,
]
const subject=(title:string)=>subjects.findIndex(test=>test.test(title))
export const discussionTopic=(title:string)=>subject(title)>=0&&
  !/检查|结果|记录|影像|报告|记录单|病历|reports?|records?|results?|images?|tests?/iu.test(title)
const testRecord=/检查|化验|检验|影像|病理|活检|切片|牙片|胸片|旧片|超声|磁共振|心电图|验光单|\b(?:PET[- /]?)?(?:CBCT|CT|MRI)\b|(?:test|scan|imaging|lab|biopsy|pathology|ultrasound) (?:report|record|result)|X[- ]?rays?/iu

export function groundPreparation(a:ReportContent,lang:'zh'|'en',request:string,facts:CaseFacts){
  const {team:t,budget:b}=a
  if(!request||!Array.isArray(t.preparation)||!t.preparation.length)return
  const zh=lang==='zh',oral=implantPlacement.test(request+' '+b.standard)
  const symptoms=reportedPain(request)
  const untested=noPriorTesting(request)
  const absent=oral&&edentulousSite(request,b.standard)
  const assumed=(s:string)=>{
    if(deferred.test(s))return false
    return (!symptoms&&sitePain.test(s))||
      (absent&&!symptoms&&/患牙|冷热刺激|牙髓活力|\b(?:affected tooth|tooth sensitivity|pulp vitality)\b/iu.test(s))||
      (!!facts.noSpecimen&&specimen.test(s))||
      (facts.untreated&&!facts.prior.length&&historySheet.test(s))||
      (untested&&testRecord.test(s))||
      assumesPriorTests(s,request)
  }
  const options=[
    ...(oral?[[zh?'咀嚼和咬合情况':'Chewing and bite',
      zh?'说明进食时哪里不方便，便于医生评估修复体的稳定性和使用需求。':
        'Describe any difficulty eating so the dentist can assess stability and the support you need.']]:[]),
    [zh?'对日常生活的影响':'Impact on daily activities',
      zh?'说说哪些活动受到影响，帮助医生了解你最希望改善什么。':
        'Tell the clinician which activities, if any, are affected and what you most want to improve.'],
    [zh?'本次希望弄清的问题':'Questions for this visit',
      zh?'把最想解决的问题排在前面，方便医生有针对性地解释下一步。':
        'Put your main concern first so the specialist can address it when discussing next steps.'],
    [zh?'出行安排':'Travel constraints',
      zh?'说明大致可停留的时间，便于讨论哪些步骤需要到院。':
        'Share how long you could stay to help plan which steps need an in-person visit.'],
    [zh?'药物与过敏情况':'Medicines and allergies',
      zh?'如有常用药或已知过敏，请告诉医生，以便评估用药安全。':
        'Mention any regular medicines or known allergies so the team can review medication safety.'],
    [zh?'当地复诊条件':'Follow-up near home',
      zh?'说明当地能安排哪些复查，方便医生与你商量后续随访。':
        'Tell the team what follow-up is available near home so you can plan care together.'],
  ]
  const used=new Set(t.preparation.filter(m=>!assumed(m.title)).map(m=>subject(m.title)))
  let revised=false
  for(const row of t.preparation){
    if(!assumed(row.title))continue
    const next=options.find(([title])=>!used.has(subject(title)))
    if(!next)continue
    row.title=next[0]
    row.description=next[1]
    used.add(subject(row.title))
    revised=true
  }
  if(revised){
    if(t.optional&&assumed(t.optional))t.optional=t.optional.split(/ · |、|, /u).filter(s=>!assumed(s)).join(zh?'、':', ')
    if(t.requiredTests&&assumed(t.requiredTests))delete t.requiredTests
    if(t.requiredRecords&&assumed(t.requiredRecords))delete t.requiredRecords
  }
}

// A priced visit-plus-test option already explains the first performance
// of that test. Keep separately ordered repeats, upgrades, other counts
// and all independently evidenced charges, even if the names overlap.
function coveredTest(title:string,item:string) {
  const service=title.match(/(?:初诊|门诊|看诊|就诊|问诊|会诊)\s*(?:加|含|和|及|与|[+＋])\s*(.+)$|\b(?:visit|consultation|appointment) (?:with|including|plus|and|\+) (.+)$/i)
  if(!service)return false
  const test=(service[1]||service[2]).trim()
  if(!/^(?:一[次项]|1[次项]|one |a |an )/i.test(test))return false
  const name=item.replace(/(?:（|\()(?:一|1)(?:次|项)(?:，含[^，。）]{1,25})?[）)]$/u,'')
    .replace(/\s*\((?:one|1) (?:scan|test|session|time)\)$/i,'').trim()
  const normalize=(s:string)=>s.toLowerCase().replace(/^(?:一[次项]|1[次项]|one |a |an )/,'').trim()
  return !!name && normalize(test)===normalize(name)
}

// Determine applicability before presenting an item name without its
// supporting note. A clinical discussion of a future biopsy stays intact.
export function applicableVisitItems(b:Budget,history:CaseFacts,lang:'zh'|'en'){
  const review=visitStage(b)==='consultation'||visitStage(b)==='planning'
  return (b.extras??[]).filter(r=>{
    if(notApplicable.test(r.note||''))return false
    if(review&&history.noSpecimen&&tissueReview.test(r.item))return false
    if(review&&!r.cny&&r.billing==='conditional'&&b.alternativeCny?.[0]&&b.alternativeBasis==='independent'&&
      /已包含初诊|includes both the visit/i.test(b.alternativeNote)&&coveredTest(b.alternative,r.item))return false
    return true
  }).map(r=>{
    if(review&&!r.cny&&secondRead.test(r.item)&&written.test(r.item))
      return {...r,item:lang==='zh'?'另约影像科出具书面第二意见':'A separate written radiology opinion'}
    return r
  })
}

// Only clarify a separately estimated visit-plus-test when the title AND
// the inclusion sentence describe the same package. Never add a test price
// or change a quantity to make a partial charge look complete.
export function clarifyCombinedVisit(b:Budget,lang:'zh'|'en'){
  if(!b.alternativeCny?.[0]||b.alternativeBasis!=='independent'||!b.alternativeNote||
    visitStage(b)!=='consultation'||!b.medical?.length||b.medical.some(r=>!r.cny))return false
  const combined=/(?:初诊|门诊|看诊|就诊|问诊|会诊).{0,12}(?:加|含|和|及|与|[+＋])[^，。；]{0,32}(?:检查|复查|核磁|磁共振|化验|超声|影像|CT|MRI)|\b(?:visit|appointment|consultation) (?:with|including|plus|and|\+) [^.;]{0,50}\b(?:test|scan|MRI|CT|ultrasound|imaging|X-ray)s?\b/i
  const [inclusion,...conditions]=b.alternativeNote.split(/[。；;]|(?<=\.)\s+/u)
  if(!combined.test(b.alternative)||!/(?:初诊|门诊|就诊).{0,19}(?:加做|增加|加上|包含|包括)|(?:includes?|covers?).{0,36}(?:appointment|consultation|visit).{0,12}(?:and|plus|with)/i.test(inclusion)||
    /不含|不包|除外|不包括|(?:not |doesn.t )include|excludes?/i.test(b.alternativeNote) ||
    !conditions.some(s=>/按需(?:另计|另收|另付)|charged separately if (?:needed|required)/i.test(s)))return false
  if([0,1].some(i=>b.alternativeCny![i]<b.medical.reduce((n,r)=>n+r.cny![i],0)))return false
  const zh=lang==='zh'
  b.alternativeNote=zh?'这笔预算已包含初诊和上述检查。医生看过现有资料后，如无需补查，只需按初诊准备费用。'
    :'This estimate includes both the visit and the test shown above. If the clinician can use your existing results, budget for the visit alone.'
  for(const list of [b.reminders,b.patientReminders]){
    if(list?.length&&/本次只估算|only (?:estimates?|budgets? for)/i.test(list[0]))
      list[0]=zh?'只看诊时参考初诊费用。若医生建议补查，可参考“'+b.alternative+'”的合计费用。'
        :'For a visit alone, use the consultation estimate. If your doctor recommends the test, “'+b.alternative+'” gives the combined cost.'
  }
  return true
}

// The role cards describe what the specialist can do. A report, the
// original specimen and a new procedure are three different things.
export function alignRecordReview(a:ReportContent,lang:'zh'|'en',facts:CaseFacts){
  const {team:t,budget:b}=a
  const zh=lang==='zh'
  if(!['consultation','planning'].includes(visitStage(b)))return
  for(const role of t.roles||[]){
    const body=role.description
    if(/病理|patholog|histolog/i.test(role.title) && tissueReview.test(body) &&
        !facts.noSpecimen && /取材|取得.{0,5}(?:组织|切片)|\b(?:obtain\w*|collect\w*|tak(?:e|en|ing))\b.{0,22}\b(?:sample|tissue|specimen)|\b(?:tissue|specimen|sample)\b.{0,20}\b(?:obtained|collected|taken)\b/i.test(body))
      role.description=zh?'如有必要，可请病理科复阅原有切片，说明结果是否会改变诊断或治疗建议。'
        :'If necessary, a pathologist can review the original slides and explain whether the findings change the diagnosis or treatment options.'
  }
  if(b.costAdvice)b.costAdvice=b.costAdvice
    .replace(/\b(the (?:total|cost|fee|price)(?: cost| fee)?s?) (?:rises?|increases?|goes? up) only if\b/i,'$1 may increase if')
    .replace(/(费用|开支)(?:只|仅)会在(.{1,60})时增加/g,'$1可能会在$2时增加')
}

export function alignVisitRecords(report:GeneratedReport,lang:'zh'|'en',request:string){
  const {budget:b,team:t}=report.aning
  if(visitStage(b)!=='consultation'&&visitStage(b)!=='planning')return
  const facts=caseFacts(request),zh=lang==='zh'
  alignRecordReview(report.aning,lang,facts)
  const impossible=(s?:string)=>!!s&&facts.noSpecimen&&tissueReview.test(s)&&!deferred.test(s)
  clarifyCombinedVisit(b,lang)
  if(b.extras)b.extras=applicableVisitItems(b,facts,lang)
  const faq=b.guide?.faq
  const check=zh?'医生会先看已有资料是否足够，再决定还需要哪些检查。':'The clinician will review your records before deciding whether further tests are needed.'
  const timing=zh?'补查会影响这次费用和停留时间。出发前可先确认医院能否读取你已有的影像和报告。'
    :'Further tests can change your costs and length of stay. Ask which of your records the clinic can use before you travel.'
  if(impossible(b.uncertainty))b.uncertainty=timing
  if(impossible(report.disclaimer))report.disclaimer=b.uncertainty
  if(impossible(t.costFactors))t.costFactors=check
  if(impossible(b.costAdvice))b.costAdvice=check
  if(t.upgradeIntro&&!/两家|两所|不同医院|another hospital|two hospitals/i.test(request))
    t.upgradeIntro=t.upgradeIntro.replace(/(?:两家|两所|不同)医院(?:的)?(?=意见|建议|判断)/g,'不同医生的').replace(/(?:the )?two hospitals['’] (?:differing )?opinions/gi,'the different opinions')
  for(const p of t.preparation??[]){
    if(/原片|影像|光盘|磁共振|核磁|scan|imaging|images?/i.test(p.title)&&/比报告更准确|more accurate than (?:the |your )?report/i.test(p.description))
      p.description=zh?'便于医生对照报告查看原始影像。':'The clinician can compare the images with the written report.'
  }
  if(faq?.length===7){
    if(impossible(faq[2][1])||secondRead.test(faq[2][1])&&written.test(faq[2][1])){
      faq[2]=[zh?'哪些情况会改变这次的费用？':'What might change the cost of this visit?',
        b.costAdvice&&!impossible(b.costAdvice)?b.costAdvice:check]
    }
    if(impossible(faq[5][1]))faq[5]=[zh?'回国后怎样复查？':'How can I follow up at home?',
      zh?'离院前请医生写清下一次复查的时间、项目和需要提前就诊的变化，带回本次检查结果和建议。'
        :'Before leaving, ask when to follow up, which tests to arrange and what changes need earlier attention. Take the results and recommendations home.']
  }
  for(const pair of b.guide?.family??[]){
    if(impossible(pair[1]))pair[1]=zh?'可以记录医生对现有资料的判断、补查的原因，以及何时能拿到意见。'
      :'Note what the records show, why any further tests are needed and when the results will be available.'
  }
}

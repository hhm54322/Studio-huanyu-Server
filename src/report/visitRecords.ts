import { caseFacts, type CaseFacts } from './caseFacts.js'
import { visitStage, type Budget } from './patientContext.js'
import type { GeneratedReport } from './types.js'

const tissueReview=/病理(?:切片|标本|原片)?(?:复阅|重阅|复核|会诊)|切片(?:复阅|重阅|复核|会诊)|(?:复阅|会诊|重阅|复核)(?:既有|已有)?病理(?:切片|标本)?|\b(?:pathology|histology|biopsy|slides?|specimens?) (?:slides? )?(?:re[- ]?)?(?:review|consultation|reading)|\b(?:review|reread)(?:ing)? (?:of )?(?:the |your |existing |prior )*(?:pathology|slides|biopsy specimens?)\b/i
const deferred=/待(?:取得|取材)|取得(?:组织|标本)后|今后(?:取得|做)|将来|术后(?:才|再)|若后续|if (?:tissue|a sample) (?:is|becomes) available|once tissue|after (?:a |the )?(?:future |planned )?(?:biopsy|surgery)/i
const notApplicable=/本次(?:暂时?|目前|现阶段)?(?:不涉及|不适用|无需进行|不需要做)|目前不适用|无此项目|does not apply (?:here|to (?:this|the present) visit)|not applicable (?:to this visit|at present|in this case)/i
const secondRead=/原片重读|影像(?:原片)?(?:复读|重新解读|重读)|(?:formal )?(?:image|scan|radiology) re[- ]?read/i
const written=/书面第二(?:诊疗)?意见|written second opinion/i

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

export function alignVisitRecords(report:GeneratedReport,lang:'zh'|'en',request:string){
  const {budget:b,team:t}=report.aning
  if(visitStage(b)!=='consultation'&&visitStage(b)!=='planning')return
  const facts=caseFacts(request),zh=lang==='zh'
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

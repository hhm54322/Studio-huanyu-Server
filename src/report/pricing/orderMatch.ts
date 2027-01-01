import { specifiesSite } from '../archiveStage.js'
import { stageOneNpc } from '../clinicalIntent.js'
import { caseFacts } from '../caseFacts.js'
import { assessmentRequested, separateVisitAndTreatment, treatmentBudgetRequested } from '../serviceScope.js'
import { namesProvider, quotedService, statedFractions } from './episodeMatch.js'
import { outsideGeneralClinic, insuredAmount } from './selfPay.js'
import { paediatricRequest, oropharyngealCancer } from './serviceTopics.js'
import { unsupportedRange } from './rangeBasis.js'
import { withoutRateComparison } from './courseBudget.js'
import { unassignedDrugAmount } from './stageBudget.js'
import type { Episode } from './episode.js'

// A coverage gap alone cannot establish a plan. Select a service from
// stage, actual request and the structured course. A line of an estimate
// is never used to identify a patient's variant or to infer a prescription.
export const orderKinds=['paediatricReview','recordsVisit','stagingReview','thoracicAssessment','concurrentPlatinum',
  'consolidation','cranialAndOral','inductionResection','breastPerioperative',
  'breastAdjuvant'] as const
export type OrderKind=typeof orderKinds[number]
export type OrderMatch={kind:OrderKind;fractions?:number}
const prefix='visit-order/'
export const orderId=(id:OrderKind)=>prefix+id
export const orderKind=(source?:string)=>orderKinds.find(k=>orderId(k)===source)
const consultation=/初诊|门诊|就诊|问诊|面诊|看诊|首诊|咨询|初次评估|\b(?:first |initial |specialist )?(?:visit|consultation|appointment|consult)\b/i
const records=/资料|检查结果|报告|病历|化验单|\b(?:reports?|records?|results?|test findings|notes)\b/iu
const review=/看|阅读|查阅|核对|复核|讨论|解读|带|查看|审阅|\b(?:review\w*|discuss\w*|bring|go over|look at)\b/iu
const history=/已(?:经)?(?:接受|做|完成)(?:了|过)?(?:乳腺|乳房|胸部|肺叶|全脑|新辅助|辅助)?(?:手术|切除|放疗|化疗|免疫治疗)|术后复发|放疗后复发|二次放疗|再照射|耐药|previously treated|already (?:had|received)|after (?:a |my )?(?:mastectomy|lobectomy|surgery|radiation|resection)|re-irradiation|resistant to/i
const restrict=/住院部报价|给的报价|收费单|发票|已付款|自备药|临床试验|赠药|援助价|医保后|进口药|单人间|特需|仅限|只接受|不考虑|拒绝|不做|不要|不想|转院|二次手术|补救手术|远程会诊|报价比较|指定|自带药|\b(?:quote from|invoice|bill from|already paid|trial|private room|insurance|VIP|refuse|decline|do not want|don't want|revision surgery|not considering|exclude treatment|teleconsultation|video consultation|drug only)\b/iu
const datedSite=/(?:大学|省立|附属|市第[一二三四五六七八九十\d]+|人民|肿瘤)医院|门诊部|院区|分院|合同价|套餐价|协和|瑞金|华西|嘉会|中山|鼎植|浙大|上海|广州|深圳|\b(?:PUMCH|Fudan|Ruijin|Jiahui|SinoUnited|[A-Z][A-Za-z]+ University Hospital|Beijing|Shanghai|Hangzhou|partner package|private quote)\b/u
const cost=/价钱|花费|费用|预算|多少钱|自费|收费|单价|报价|价格|\b(?:budget|costs?|prices?|pricing|fees?|charges?|quote|estimate|how much)\b/iu
const specialistReview=/正式(?:重读|会诊|复阅|解读)|多学科|书面|重新判读|重阅|读片|切片|病理会诊|影像会诊|重新读|复诊|门诊外|病理复核|\b(?:written|formal|slides?|reread|re-read|second reading|independent interpretation|multidisciplinary|panel|MDT|repeat pathology|pathology consultation|image review|scan review|follow[- ]up|translation)\b/iu
function recordVisit(q:string,service:string){
  if(!consultation.test(q)||!records.test(q)||!review.test(q)||!cost.test(q)||!consultation.test(service)||
      /口译|陪诊|翻译|病例摘要|书面意见|\b(?:interpreter|interpreting|report preparation|written opinion|case summary)\b/iu.test(q))return false
  // “List new tests and repeat pathology separately” is a boundary on
  // the consultation, not a request to perform those inside the visit.
  const single=q.split(/[。；！？;!?]|[.](?=\s|$)/u)
    .filter(s=>!/(?:另列|分开列|单独列|不含|不包括|不需要|\b(?:exclude|without|list|separately|not including)\b)/iu.test(s)||
      !/切片|复查|检查|病理|tests?|repeat pathology|slides?|scans?/iu.test(s)).join(' ')
  return !specialistReview.test(single)&&!/复诊|加做|补查|加检查|外院会诊|翻译|申请报告|\b(?:new tests?|repeat tests?|plus (?:a |an )?(?:scan|test|workup|biopsy)|new (?:imaging|scans?))\b/iu.test(single)
}
const blood=/淋巴瘤|骨髓瘤|白血病|血液(?:病|内科|科)|lymphoma|myeloma|ha?ematolog|leuk[ae]+mia|\b(?:B-ALL|DLBCL|MCL)\b/i
// A consultation and a discussion of reports already in hand are one
// visit. A separately commissioned reading or written report is not.
export function recordsOffice(q:string,birth?:string|null) {
  if(!blood.test(q)||!assessmentRequested(q)||treatmentBudgetRequested(q)||
    separateVisitAndTreatment(q)||!recordVisit(q,q)||paediatricRequest(birth,q)||
    outsideGeneralClinic(q)||specifiesSite(q)||datedSite.test(q)||quotedService(q)||restrict.test(q)||
    /国际部|转诊费|会诊费|重新检查|指定医生|远程|线上|影像复核|查体套餐|second visit|international department|virtual|online|remotely|telehealth|consultation package|second reading/i.test(q))return false
  const facts=caseFacts(q)
  return !facts.conflictingHistory&&!facts.familyOnly.length
}
function preciseCourse(q:string) {
  return /(?:指定|只用|不用|拒绝|已使用|换用|过敏|不耐受|按处方|药品单价|药品价格|每盒|每瓶|每支)|\d\s*(?:mg\b|毫克|支药|盒药|个周期|cycles?\b)|\b(?:allerg\w+|intoleran\w+|already taking|per box|per vial|different doses|prescribed|as prescribed)\b/iu.test(q)
}
export function orderMatch(b:Episode,q:string,birth?:string|null,source?:string):OrderMatch|undefined {
  q=q.normalize('NFKC').replace(/[‐‑‒–—]/gu,'-').replace(/\s+/gu,' ').trim()
  const previous=orderKind(source)
  if(!q.trim()||source&&!previous&&source!=='bj')return
  if(!b.medical?.length||outsideGeneralClinic(q)||restrict.test(q)||
     specifiesSite(q)||quotedService(q)||datedSite.test(q))return
  if(!previous){
    const detail=[b.standard,b.standardNote,...b.medical.map(r=>r.item+' '+withoutRateComparison(r.note||''))].join(' ')
    if(namesProvider(detail)||datedSite.test(detail)||quotedService(detail)||
       b.medical.some(r=>r.billing==='replacement'||r.billing==='upgrade'))return
  }
  const std=b.standard||'',names=b.medical.map(r=>r.item).join(' '),service=std+' '+names
  const facts=caseFacts(q)
  if(facts.conflictingHistory||facts.reported.length>1||facts.familyOnly.length&&!facts.reported.length)return
  const subject=[q,b.disease].join(' ')
  const visitOnly=assessmentRequested(q)&&!separateVisitAndTreatment(q)
  if(paediatricRequest(birth,q)){
    // No adult treatment bundle is eligible. For a newly diagnosed
    // presentation without a confirmed procedure, price a paediatric
    // assessment only. Do not infer that the child can have surgery.
    if((previous==='paediatricReview'||priceGap(b))&&cost.test(q)&&
       /刚确诊|新确诊|初次确诊|初诊|新诊断|newly diagnosed|just diagnosed|first consultation/i.test(q)&&
       /乳腺|乳房|软组织肿瘤|实体瘤|breast|solid tumou?r/i.test(subject)&&
       !/手术|切除|化疗|放疗|surgery|resection|chemo|radiation|mastectomy/i.test(q))return {kind:'paediatricReview'}
    return
  }
  const splitRecords=b.medical.some(r=>records.test(r.item)&&review.test(r.item)&&
    (!r.cny||r.billing==='bundlable'||/另收|可能并入|may be bundled|charged separately|when bundled/i.test(r.note||'')))
  if((previous==='recordsVisit'||splitRecords||recordsOffice(q,birth))&&blood.test(subject)&&
    recordVisit(q,service)&&!treatmentBudgetRequested(q)&&!separateVisitAndTreatment(q)&&
    !/线上|远程|书面会诊|影像复核|remote|online|virtual|telehealth/i.test(q))
    return {kind:'recordsVisit'}
  if(!previous&&!priceGap(b))return
  if(oropharyngealCancer.test(subject)&&/质子|重离子|proton|carbon[ -]ion/i.test(q)&&
    /评估|会诊|第二意见|assess|evaluat|opinion|consultation/i.test(std)&&
    /分期|影像|磁共振|staging|MRI|imaging|scan/i.test(service)&&
    !/再放疗|复发|recurrent|re-irradiation/i.test(q))return {kind:'stagingReview'}
  const lung=/肺(?:鳞状细胞|鳞|腺|部)?癌|非小细胞肺|NSCLC|lung (?:cancer|carcinoma|adenocarcinoma)|squamous cell carcinoma of the lung/i.test(subject)
  const breast=/乳腺(?:浸润性|导管)?癌|乳房恶性肿瘤|breast (?:cancer|carcinoma)|TNBC/i.test(subject)
  const radiation=/放疗|调强|照射|放化疗|IMRT|radiation|radiotherapy|chemoradiation/i.test(service)
  const chemo=/化疗|放化疗|化放疗|chemo/i.test(service)
  const surgery=/手术|切除|mastectomy|resection|surgery|lobectomy/i.test(service)
  if(!lung&&!breast&&!/鼻咽|nasopharyn|\bNPC\b/i.test(subject))return
  const unknown=/未(?:分期|确诊|确立)|尚未(?:提供|明确)|分期(?:未|待)|类型与分期|分型分期|unconfirmed|stage (?:is )?(?:unknown|not|pending|unclear)|not yet staged/i.test(subject)
  const chest=/咳嗽|气短|胸闷|喘息|气喘|呼吸不畅|咳痰|胸部不适|胸痛|咯血|呼吸困难|cough|wheez|short of breath|shortness of breath|breathless|chest (?:pain|tightness|symptoms)/iu.test(q)
  // A form category or an old form-generated title alone cannot diagnose cancer.
  if(chest&&(lung&&unknown||previous==='thoracicAssessment')&&!treatmentBudgetRequested(q)&&!history.test(q)&&
     !/确诊为?|活检提示|病理证实|biopsy.confirmed|confirmed (?:diagnosis|cancer)|diagnosed with/iu.test(q)&&
     !/仅.{0,4}门诊|只.{0,4}初诊|consultation only|no (?:new )?(?:tests|scans)/iu.test(q)&&
     !/化疗|手术|免疫治疗|靶向|放疗|chemo|surgery|immunotherapy|targeted|radiation/i.test(q))return {kind:'thoracicAssessment'}
  if(visitOnly||history.test(q)||preciseCourse(q)||facts.suspected.length&&!facts.reported.length||
     /不(?:需要|含|要算|想要|用|需|建议|宜|适合)(?:手术|化疗|放疗|同步|靶向|免疫)|过敏|肾衰|禁忌|不耐受|不能用|denies (?:a |having )?|ineligible|not (?:suitable|eligible)|contraindicated|(?:without|excluding|no) (?:any )?(?:surgery|chemotherapy|radiation|immunotherapy|targeted therapy)\b/iu.test(q)||
     /(?:只|仅)(?:做|想|需|咨询|想了解|了解|问)|\bonly\b|质子|重离子|粒子|SBRT|IMPT|大分割|立体定向|proton|carbon[ -]ion|stereotactic|hypofraction|复发|recurrent|relapse/i.test(q))return
  const requestedFractions=statedFractions(q)
  if(requestedFractions===null)return
  const validCount=(n:number)=>requestedFractions==null||requestedFractions===n
  if(lung){
    // The dose window and regimen must match. A historical illustrative bill is
    // not evidence that the patient was prescribed a particular course.
    if(/安罗替尼|吉非替尼|厄洛替尼|阿美替尼|伏美替尼|阿法替尼|gefitinib|erlotinib|almonertinib|afatinib|furmonertinib/i.test(q))return
    const variant=/(?:exon\s*19\s*(?:del(?:etion)?|缺失)|19(?:号|第)?外显子(?:缺失|del)|19\s*del(?:etion)?|L858R)/iu
    const egfr=variant.test(q)
    if(!egfr&&variant.test(b.disease||''))return
    if(egfr&&/EGFR.{0,15}(?:阴性|野生|wild.type|negative|尚未|待确认)|T790M|20ins|ALK阳性|无EGFR|未查EGFR|未检出.{0,12}(?:L858R|19外显子)|without (?:an? )?EGFR|not detected|negative for|if (?:I have |the test shows )?(?:EGFR|L858R)|如果.{0,8}(?:EGFR|19外显子|L858R)/i.test(subject))return
    if(egfr&&radiation&&validCount(10)&&/脑转移|脑、肝转移|脑部转移|brain meta/i.test(subject)&&
       /全脑|whole.brain|WBRT/i.test(service)&&/靶向|targeted|osimertinib/i.test(service)&&
       !/脑膜转移|leptomeningeal|first month|首月|全年度?|一年|半年|(?:\d+|[一二两四五六七八九十]+)个?月|(?:\d+|one|two|four|six|twelve)\s*months?|year/i.test(q.replace(/(?<!\d)3\s*(?:个月|月|months?)/gi,'')))return {kind:'cranialAndOral'}
    if(egfr&&surgery&&/新辅助|neoadjuvant|induction|术前靶向/i.test(service)&&
       !/不可切|不能手术|全肺切除|机器人|复合肺叶|袖式|不能耐受|unresectable|inoperable|pneumonectomy|robotic|sleeve|IV期|stage (?:IV|4)/i.test(subject)&&
       !/联合化疗|同步放化疗|combined with|plus chemotherapy|platinum/i.test(q))return {kind:'inductionResection'}
    if(!egfr&&radiation&&chemo&&validCount(30)&&
       /(?:III|三|3)[ABC]?\s*期|N[23]M0|局部晚期|对侧纵隔|不可切除|stage\s*(?:III|3)[ABC]?\b|locally advanced|unresectable|contralateral mediastinal/i.test(subject)&&
       !/帕博利珠|替雷利珠|卡瑞利珠|信迪利|纳武利尤|EGFR阳性|ALK阳性|pembrolizumab|nivolumab|tislelizumab|sintilimab|atezolizumab|first month|首月|半年|每两周|every two weeks/i.test(q)&&
       /免疫巩固|巩固免疫|免疫治疗|immunotherapy|durvalumab|consolidation/i.test(service)&&
       /鳞癌|鳞状细胞|squamous|非小细胞肺癌|NSCLC/i.test(subject)&&
       !/脑转移|肝转移|骨转移|IV[AB]?期|小细胞肺癌(?![^。]*非)|SCLC\b|stage (?:IV|4)|metastatic disease|surgery|手术切除/i.test(subject.replace(/非小细胞肺癌|NSCLC/ig,'')))return {kind:'consolidation',fractions:30}
  }
  const induction=/诱导|先化疗|induction/i.test(q)
  const comparingInduction=induction&&/(?:同步放化疗|concurrent chemoradiation)/i.test(q)&&
    /还是|或是?|比较|对比|选哪|versus|\bor\b|compare/i.test(q)
  if(/鼻咽(?:部)?癌|鼻咽.{0,7}癌|nasopharyngeal (?:carcinoma|cancer)|\bNPC\b/i.test(subject)&&radiation&&chemo&&
     !stageOneNpc(subject)&&(!induction||comparingInduction)&&
     /同步|联合|concurrent|chemoradiation/i.test(service)&&!/carboplatin|卡铂|weekly|每周|复发|M1\b|转移性鼻咽|IVB/i.test(q)){
    const fractions=requestedFractions??b.imrtSessions??33
    if(fractions>=33&&fractions<=35)return {kind:'concurrentPlatinum',fractions}
  }
  if(breast&&surgery&&!/保乳|重建|双侧|两侧|扩大全切|机器人|复发|IV[AB]?期|转移性乳|stage (?:IV|4)|bilateral|reconstruct|lumpectomy|conserving|metastatic breast/i.test(subject)){
    if(/三阴|triple.negative|TNBC/i.test(q)&&chemo&&
      !/并非三阴|不是三阴|排除三阴|not triple|TNBC excluded|early stage I\b|^I[AB]?期|[^\wI]I[AB]?期|stage (?:I|1)[AB]?\b/i.test(subject)&&
      !/术后放疗|放疗预算|术后化疗|辐射治疗|adjuvant radiation|radiation after surgery|postoperative chemotherapy|术前免疫费|只估术前/i.test(q)&&/术前|新辅助|preoperative|neoadjuvant/i.test(service)&&
      /免疫|immunotherapy|pembrolizumab/i.test(service)&&!/HER2.?阳性|HER2.positive|禁忌|免疫病/.test(subject))return {kind:'breastPerioperative'}
    if(chemo&&radiation&&!/新辅助|靶向|免疫治疗|neoadjuvant|targeted|immunotherapy/i.test(subject+' '+std)&&validCount(25))
      return {kind:'breastAdjuvant',fractions:25}
  }
}
function priceGap(b:Episode) {
  return b.medical.some(row=>!row.cny&&row.billing!=='included'&&row.billing!=='conditional'||
    unassignedDrugAmount(row,b)||insuredAmount(row.item,row.note))||
    unsupportedRange(b).rows.length>0||
    /IMRT|调强|intensity.modulated/i.test(b.standard)&&b.medical.some(r=>/封顶|上限|最高收费|地区指导价|cap on|ceiling/i.test(r.note)||withoutRateComparison(r.note)!==r.note.trim())||
    /(?:同步放化疗|同步化疗|concurrent chemo)/i.test(b.standard)&&!b.medical.some(r=>r.cny&&/化疗|chemo/i.test(r.item))
}

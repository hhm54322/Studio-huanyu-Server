import { specifiesSite } from '../archiveStage.js'
import { caseFacts } from '../caseFacts.js'
import { mixedLine } from '../includedServices.js'
import { withoutRateComparison } from './courseBudget.js'
import { positiveRequests, treatmentBudgetRequested } from '../serviceScope.js'
import { imrt, primary, whippleProcedure, vatsResection } from './clinicalResources.js'
import { outsideGeneralClinic } from './selfPay.js'
import { paediatricRequest, patientAge, statedAges } from './serviceTopics.js'
import type { Episode } from './episode.js'
import type { episodeSources, EpisodeSource } from './episodeSources.js'

type BillSource={ [K in EpisodeSource]:typeof episodeSources[K]['basis'] extends 'tariff'|'inpatient-mean'|'inpatient-iqr'?K:never }[EpisodeSource]
export type Match={source:BillSource; fractions?:number}
const named=/(?:大学|省立|附属|肿瘤|市第[一二三四五六七八九十\d]+|[一二三四五六七八九十\d]+人民)医院|院区|分院|[\p{Script=Han}]{2,10}(?:医院|诊所)(?:报价|价格|收费)|\b(?:at|by|from)\s+(?:the\s+)?[A-Z][\w.'-]+(?:\s+[\w.'-]+){0,6}\s+(?:Hospital|Clinic|Medical Cent(?:er|re))\b/u
const quoted=/报价单|按院方|凭证|发票|已缴|已付|书面报价|结算单|医院公示|收费清单|医院的?报价|院方报价|协议价|已确认的?收费|账单显示|个案账单|\b(?:invoiced?|receipts?|actual bill|(?:hospital|provider|written|accepted) (?:quote|quotation|tariff)|amount paid|price list)\b/i
const partial=/只(?:做|问|看|需|要|想)(?:先|了解|知道|做)?(?:门诊|会诊|评估|复核|初诊|检查|问诊|手术费|照射费)|仅咨询费用|(?:仅|单独)(?:估|问|核算|包含|要)?(?:挂号|手术操作|手术费|门诊|住院床位|放疗计划|检查|照射|会诊|初诊|评估|复核)|(?:只算|不包括|不算|排除|不含)住院|只算手术|暂不(?:手术|治疗|考虑)|(?:consultation|evaluation|assessment|review|planning|surgeon.?s? fee|operation fee|delivery) only|(?:only|just) (?:the |a |an )?(?:consultation|visit|opinion|assessment|review|planning|procedure fee|operation itself)|(?:excluding|without) (?:the )?(?:hospital stay|admission|hospitali[sz]ation)/i
const decline=/(?:拒绝|不做|不考虑|不想|不能|不适合|不愿|无法|不接受|暂不|不需要)[^，。,；;!?！？]{0,14}(?:手术|切除|放疗|照射|调强|保乳|whipple|imrt)|不能切除|不可切除|放疗禁忌|(?:not (?:a candidate for|eligible for|considering|having)|declin\w*|avoid|refuse|do not (?:want|need)|no plans for) (?:an? |any )?(?:surgery|radiation|radiotherapy|imrt|a whipple|resection|treatment)|inoperable|unresectable/i
const history=/(?:已经?|曾|刚|既往|做过|完成)(?:经|做|接受|进行|行|完成|过|接受过)?(?:[右左]?[上中下]?肺[叶]?|胰十二指肠|保乳|前哨|根治性|调强)?(?:手术|切除|放疗|照射)|术后(?:复发|辅助治疗费用|复查记录)|已术后|接受过|手术后复查|术后已|术后[一二三四五六七八九十\d]+[天周月年]|再次手术|复发|再照射|姑息|(?<![a-z])(?:i|he|she|we) (?:have |has |already )?(?:had|underwent|completed|received) (?:an? |the )?(?:surgery|radiotherapy|imrt|whipple|lobectomy|lumpectomy)|prior (?:resection|surgery|whipple)|palliative|recurrent|recurrence|re-?irradiation|repeat (?:surgery|treatment)/i
const outside=/机器人|微创胰|腹腔镜|翻修|全胰|胰体尾|胰尾|联合(?:血管|脏器)?切除|血管(?:切除|重建)|新辅助(?:化疗|治疗)|袖式|肺段切除|楔形切除|全肺切除|双侧|多部位|联合脏器|robot(?:ic)?|laparoscop|total pancreatectomy|multivisceral|vascular (?:resection|reconstruction)|neoadjuvant|segmentectomy|bilateral|pneumonectomy|sleeve resection/i
const beamOther=/混合|联合化疗|同步放化疗|同步化疗|质子|重离子|术中放疗|追加照射|低分割|大分割|立体定向|运动管理|自适应|超长靶区|断层调强|旋转调强|影像引导|图像引导|图像导航|\b(?:SRS|IGRT|SBRT|IMPT|VMAT|TOMO)\b|proton|carbon ion|brachytherapy|hypofraction|chemoradi|concurrent chemo|boost|stereotactic|image.guided|multiple courses/i
const radiating=/放疗|放射治疗|照射|调强|IMRT|radiotherapy|radiation/i
const surgical=/手术|切除|保乳|前哨活检|\bsurger(?:y|ies)|resection|lobectomy|lumpectomy|pancrea(?:tic)?oduodenectomy|whipple/i
const noSpread=/(?:未见|未发现|没有|无|未提示)(?:明显|明确)?(?:颈(?:部)?淋巴结(?:转移)?(?:、|和|及|或|与))?(?:远处|肝肺|肺|肝|脑|骨)(?:有)?转移(?:灶|征象|证据)?(?!待排|不能排除)|\b(?:no|without)(?: evidence of)? (?:distant )?metastases\b|non[- ]metastatic/gi
const distant=/远处转移|转移性|肝转移|肺转移|骨转移|脑转移|肝肺转移|IV[AB]?期|四期|M1(?:[abc])?(?!\d)|stage\s*(?:IV|4)\b|metastatic|distant metastas/i
const lobe=/右(?:肺)?上(?:肺)?叶|right upper (?:lung )?lob(?:e|ectomy)|\bRUL\b/i
const conserving=/保乳|保留乳房|breast[- ]conserv|lumpectomy|\bBCS\b/i
const sentinel=/前哨(?:淋巴结|淋巴)?(?:活检|取样)|sentinel (?:lymph )?node biopsy|\bSLNB\b/i
const listedCharge=/普通部|普通病房|普诊|常规门诊|普通门诊|general (?:care|clinic|service)|standard ward/gi

function incompatibleStage(text:string){
  const facts=caseFacts(text)
  if(facts.conflictingHistory||facts.distantMetastases==='reported'||facts.stage.some(s=>/^IV/.test(s))||
     /不排除|不能排除|无法排除|cannot (?:rule out|exclude)/iu.test(text)&&distant.test(text))return true
  if(facts.distantMetastases==='denied')return false
  return distant.test(text.replace(noSpread,' '))
}

export function statedFractions(text:string):number|null|undefined {
  const s=text.normalize('NFKC')
    .replace(/([二三四])十([一二三四五六七八九])?(?=\s*次)/gu,(_,t:string,u:string|undefined)=>
      String('零一二三四'.indexOf(t)*10+(u?'零一二三四五六七八九'.indexOf(u):0)))
  if(/(?:\d+(?:\.\d+)?\s*(?:c?Gy\b|格雷)|[一二三四五六七八九十百]+\s*次(?:调强|放疗|照射|分割)|\d+\s*(?:至|到|或|or|to|[-–~])\s*\d+\s*(?:次|fractions?|sessions?))/i.test(s))return null
  const counts=new Set<number>()
  for(const segment of s.split(/[，。；、,;!?\n]/)){
    if(!radiating.test(segment)&&!/分割|fractions?/i.test(segment) &&
       !(/^\s*(?:一共|共|计划|共计|约|共需|about|total of|a total of)?\s*\d+\s*(?:次(?!门诊|手术|化疗|来华|复查)|sessions?\b)/i.test(segment)&&radiating.test(s)))continue
    const all=segment.matchAll(/(?<![.\d])(\d+)\s*(?:次(?!门诊|手术|化疗|来华|复查)|(?:sessions?|fractions?)\b)/gi)
    for(const m of all){
      if(/上限|封顶|收费|计费|每周|每月|每天|已完成|已经|还剩|already|remaining|bill(?:able|ed)|per week|weekly/i.test(segment))return null
      counts.add(Number(m[1]))
    }
  }
  if(!counts.size)return
  const [n]=counts
  return counts.size===1&&n>=1&&n<=365?n:null
}

export function namesProvider(text:string) {
  return named.test(text)||/(?:院方套餐|合作机构|已结算|保险直付|有偿合同|confirmed (?:hospital )?package)/i.test(text)
}
export function quotedService(text:string){
  return quoted.test(text.replace(/(?:不是|并非|没有|未取得|尚无|非|不代表)(?:医院|院方|接诊医院)?(?:书面|正式)?报价|not (?:a |the )?(?:formal )?hospital (?:quotation|quote)/gi,''))
}

// Use only patient intent to select the channel. A suggested hospital is not
// an order. Conversely a request tied to a clinic, quote or specific package
// must never be redirected to an example at another institution.
export function eligibleEpisode(request:string,birth?:string|null) {
  if(!request||paediatricRequest(birth,request)||specifiesSite(request)||outsideGeneralClinic(request)||
    quotedService(request)||partial.test(request)||decline.test(request)||/保险直付|用医保|指定|单人间|套房|private room|insured rate|\bVIP\b/i.test(request))return false
  const clinical=request.normalize('NFKC').replace(noSpread,' ')
    .replace(/(?:从未|还没|没有|尚未|未曾?|没)(?:接受|做|进行|行)?(?:过)?(?:手术|放疗|化疗|治疗|切除|照射)|\b(?:no|without) prior (?:surgery|radiotherapy|treatment)|(?:未见|没有|无)复发/gi,' ')
  return !history.test(clinical)&&!incompatibleStage(request)
}

// The procedure has to be requested by the patient, not inferred from the
// location of a lesion. Unspecified operations continue to clinical planning.
export function directMatch(request:string,birth?:string|null):Match|undefined {
  if(!eligibleEpisode(request,birth)||!treatmentBudgetRequested(request))return
  const facts=caseFacts(request)
  if(facts.prior.some(x=>x==='surgery'||x==='radiation')||facts.familyOnly.length||
    facts.reported.length!==1||/对比|比较|两种|术式选择|不同方案|评估费|检查费|另计|报价|compare|comparison|versus|\bvs\.?|alternative|\bincluding tests\b/i.test(request))return
  const asks=positiveRequests(request).join(' ')
  if(facts.reported.includes('nasopharyngeal_cancer')&&primary(request)&&imrt.test(asks)&&
    !beamOther.test(request)&&!/(?:病理|评估|分期|检查).?(?:费|合计)|tests? (?:and|plus)|including (?:the )?(?:workup|scans|biopsy)/i.test(asks)&&
    facts.requested.every(k=>k==='radiation')){
    const n=statedFractions(request)
    if(n===null||n!==undefined&&(n<30||n>35))return
    return {source:'xhImrt',fractions:n}
  }
  if(!surgical.test(asks)||outside.test(request)||
    !/住院|入院|inpatient|hospitali[sz]ation|hospital (?:stay|bill)|admission/i.test(request))return
  if(facts.reported.includes('pancreatic_cancer')&&whippleProcedure(asks)&&
    !/胰尾|胰体|腹腔镜|远端切除|distal|pancreatic tail/i.test(request)&&
    facts.requested.every(k=>k==='surgery'))return {source:'pdAdmission'}
  if(facts.reported.includes('breast_cancer')&&conserving.test(asks)&&sentinel.test(asks)&&
    facts.stage.length===1&&/^I(?:[AB]|I[AB]?)?$/.test(facts.stage[0])&&
    !/重建|腋窝清扫|内镜|保留乳头|腔镜|axillary dissection|endoscopic|reconstruction/i.test(asks)&&
    facts.requested.every(k=>k==='surgery'))return {source:'conservingAdmission'}
}

export function episodeMatch(b:Episode, request:string,birth?:string|null):Match|undefined {
  if(!b.standard||!b.medical?.length || !/放疗|调强|IMRT|intensity.modulated|保乳|保留乳房|breast[- ]conserv|lumpectomy|\bBCS\b|胸腔镜|VATS|thoracoscopic|Whipple|胰十二指肠|pancrea(?:tic)?oduodenectomy/i.test(b.standard))return
  if(!eligibleEpisode(request,birth))return
  const terms=b.medical.map(r=>r.item).join(' ')
  const scope=b.standard+' '+terms
  const detail=[scope,b.standardNote,...b.medical.map(r=>withoutRateComparison(r.note||''))].join(' ')
    .replace(/(?:非|不是|并非|不代表|不构成|尚无|没有|未取得|未获)(?:接诊)?(?:医院|院方)?(?:书面|正式)?报价|not (?:a |the )?(?:formal )?hospital (?:quote|quotation)/gi,'')
  if(quotedService(detail)||namesProvider(detail)||/私人医院/.test(detail))return
  const included=(s:string)=>s.replace(/^费用描述涉及不同收费渠道，未取得同一渠道报价，请分别向普通部和国际门诊询价。/,'')
    .replace(/(?:排除|除外|不含|不包括|不涉及|不适用|(?:excludes?|excluding|without|not including)\b)[^\n。；;.]*/gi,'')
  if(outsideGeneralClinic(b.standard,included(b.standardNote??'')) || /院区|医院|诊所|\b(?:clinic|hospital|center|centre)\b/iu.test(
    b.standard.replace(/公立(?:三级|三甲)?医院|\b(?:public|tertiary|general|teaching) hospital\b|\bhospital (?:admission|stay)\b/ig,'')))return
  const subject=[b.disease,request].join(' ').normalize('NFKC')
  const facts=caseFacts(request)
  if(facts.reported.length>1 || facts.familyOnly.length && !facts.reported.length ||
    facts.prior.some(k=>k==='surgery'||k==='radiation') ||
    [...facts.denied,...facts.suspected].some(k=>k.endsWith('_cancer') &&
      !facts.reported.includes(k)))return
  const requested=positiveRequests(request).join(' ')||request
  if(b.disease && incompatibleStage(b.disease))return
  const initialBeam=primary(subject)&&imrt.test(b.standard)&&/照射|全疗程|根治性放疗|delivery|irradiation|full (?:IMRT )?course/i.test(terms)
  // A question about assessment for another modality does not change the
  // billed treatment. A possible later drug is never a radiation charge.
  const intent=request.replace(/(?:是否|要不要|能否)(?:需要)?(?:进一步)?评估(?:质子|重离子)(?:或(?:重离子|质子))?(?:治疗)?|(?:also |whether to )?(?:assess|consider|evaluate) (?:the )?(?:suitability of )?(?:proton|carbon ion) therapy/gi,'')
  const separateDrug=/化疗|chemotherapy/i.test(scope)&&initialBeam&&
    !/同步放化疗|联合化疗|同步化疗|chemoradi|concurrent chemo/i.test(requested)&&
    b.medical.every(r=>!/化疗|chemotherapy/i.test(r.item)||!r.cny||
      /增量|可能的|按需|增补|increment|conditional|possible|if indicated/i.test(r.item)||r.billing==='conditional')
  const technique=separateDrug?scope.replace(/同步放化疗|(?:同步|联合)?化疗|chemotherapy/gi,''):scope
  if(imrt.test(b.standard)&&(radiating.test(requested)||initialBeam)&&
    (!facts.reported.length || !primary(subject) || facts.reported.includes('nasopharyngeal_cancer'))&&
    !beamOther.test(intent+' '+technique)&&!/化疗|手术|靶向治疗|免疫治疗|免疫药物|chemotherapy|resection|surgery|immunotherapy/i.test(included(technique))&&
    !outsideGeneralClinic(terms,...b.medical.map(r=>included(r.note||'')))&&
    !/\d+(?:\.\d+)?\s*c?Gy\b|(?:放疗|照射)\s*(?:[1-9]|1\d|2\d)\s*次|\b(?:[1-9]|[12]\d) fractions\b/i.test(detail)&&
    !/仅准备|只定位|只计划|仅定位|仅评估|评估费|定位准备|planning only|assessment only/i.test(b.standard)&&
    /照射|根治|疗程|delivery|irradiation|course|radiation sessions|fractions/i.test(scope)){
    if(!b.medical.some(x=>x.cny)&&b.medical.some(r=>/^(?:不含|未包括|排除|excludes?|without )/i.test(r.note||'')))return
    const n=statedFractions(request)
    if(n===null)return
    if(n!==undefined){
      if(!/常规分割|传统分割|conventional fractionation|standard fractionation/i.test(request) &&
        !(primary(subject)&&n>=30&&n<=35))return
      return {source:'xhImrt',fractions:n}
    }
    if(!primary(subject)||b.imrtSessions!=null&&(b.imrtSessions<30||b.imrtSessions>35))return
    return {source:'xhImrt'}
  }
  const episodeOnly=request.trim()===b.disease?.trim()
  if((!surgical.test(requested)&&!episodeOnly)||outside.test(scope+' '+request))return
  const stay=/住院|病床|床位|术后监护|围手术|入院|admission|hospital[ -](?:stay|care)|inpatient|hospitali[zs]ation/i
  if(!stay.test(scope+' '+b.standardNote)&&!b.medical.some(mixedLine))return
  if(b.medical.some(r=>outsideGeneralClinic(r.item.replace(listedCharge,'')) &&
    !/初诊|门诊|outpatient|consultation/i.test(r.item)&&!mixedLine(r)))return
  const onlyOperation=!(b.medical.some(r=>/化疗|系统治疗|靶向|免疫治疗|放射治疗|放疗|chemotherapy|radiation|radiotherapy|immunotherapy|targeted/i.test(r.item)))
  if(whippleProcedure(b.standard)&&whippleProcedure(terms)&&onlyOperation&&
    (!facts.reported.length||facts.reported.includes('pancreatic_cancer'))&&
    /胰头|胰腺|胰管|pancrea|\bPDAC\b/i.test(subject)&&!/十二指肠癌|良性|胰腺炎|囊腺瘤|duodenal cancer|benign|pancreatitis/i.test(subject))
    return {source:'pdAdmission'}
  if(vatsResection(scope)&&lobe.test(subject+' '+scope)&&
    (!facts.reported.length||facts.reported.includes('lung_cancer'))&&
    /肺叶切除|上叶切除|lobectomy/i.test(scope)&&/淋巴结清扫|淋巴结系统清扫|(?:nodal|lymph[- ]node) dissection|lymphadenectomy/i.test(scope)&&
    /肺腺癌|非小细胞肺癌|肺癌|NSCLC|lung (?:adeno)?carcinoma|lung cancer/i.test(subject)&&onlyOperation&&
    !/左肺|左上叶|下叶|中叶|完整水平裂|多站|纵隔血管侵犯|胸壁重建|left (?:lung|lobe|upper)|lower lobe|middle lobe|multistation|complete horizontal fissure/i.test(subject+' '+scope)&&
    !(patientAge(request,birth)>75) && statedAges(request).every(x=>x>=18&&x<=75))return {source:'vatsAdmission'}
  if(conserving.test(b.standard)&&sentinel.test(scope)&&/乳腺|乳房|breast/i.test(subject)&&
    (!facts.reported.length||facts.reported.includes('breast_cancer'))&&
    !/重建术|腋窝清扫|新辅助|乳房切除|局部晚期|III[ABC]?期|三期|stage\s*(?:3|III)|mastectomy|endoscopic|axillary dissection|reconstruction|palliative/i.test(subject+' '+scope))
    return {source:'conservingAdmission'}
}

// When a systemic regimen has not been selected and the entire draft is
// unpriced, cover only named investigations. The lab fee must never price
// chemotherapy, immunotherapy, a new biopsy or additional staining.
export function investigationMatch(b:Episode,request:string,birth?:string|null):Match|undefined {
  if(!request||paediatricRequest(birth,request)||specifiesSite(request)||quotedService(request)||
    outsideGeneralClinic(request,b.standard,b.standardNote)||b.medical.some(x=>x.cny)||
    ![b.standard,request].every(s=>/化疗|chemotherapy/i.test(s)&&/免疫|immunotherapy/i.test(s))||
    /不(?:做|要|考虑|愿|打算|接受)|拒绝|^仅|no (?:chemo|immuno)|declin|private/i.test(request))return
  const titles=b.medical.map(r=>r.item)
  if(![/病理|pathology|slide review/i,/头颈.*MRI|MRI.*头颈|head.*neck.*MRI|MRI.*head.*neck/i,/EBV[ -]?DNA/i,
     /(?:化疗.*免疫|免疫.*化疗).*药物|chemo.*immunotherap.*(?:medicines?|medication|drugs?)/i]
    .every(test=>titles.some(s=>test.test(s))))return
  const testLabels=titles.filter(item=>/病理|pathology|slide|MRI|EBV/i.test(item)).join(' ')
  if(/增强|疑难|免疫组化|enhanced|immunohistochemistry|complex review|再取材/i.test(testLabels+' '+request))return
  return {source:'bjWorkup'}
}

import type { GeneratedReport } from './types.js'
import type { Budget, PatientLanguage } from './patientContext.js'
import { outsideGeneralClinic } from './pricing/selfPay.js'
import { mixedLine } from './includedServices.js'
import { paediatricRequest } from './pricing/serviceTopics.js'
import { caseFacts, partnerInquiry } from './caseFacts.js'
import { npcLedger, withoutIllustrativeLimit } from './pricing/courseBudget.js'
import { clearUnsupportedOffer } from './patientComparison.js'
import { specifiesSite } from './archiveStage.js'

// A new draft and a re-opened report share a single eligibility check.
// Each example is a complete de-identified self-pay estimate. No price
// is transplanted into another list or attributed to a named hospital.
type Lines=readonly [string,number,number,string][]
type Example={key:string,service:string,note:string,items:Lines,decision:string,alternative?:[string,string]}
const pancreatic:Example={
  key:'ordinary-pancreaticoduodenectomy-v1',
  service:'胰十二指肠切除术及围手术期照护',
  note:'按公立三级医院普通部自费估算。包括术前评估、一次手术与住院、术后病理和早期复查。术后辅助治疗、并发症救治和国际部服务另计。',
  decision:'先让胰腺外科医生结合增强影像和病理判断能否切除。选定术式后，可再核对住院和监护费用。',
  items:[
    ['专科门诊与多学科第二意见',3000,12000,'含一次影像、病理复核和多学科讨论。'],
    ['术前增强影像与肿瘤标志物',3500,9000,'按胰腺增强CT或MRI和肿瘤标志物检查估算，已有结果可先交给医生。'],
    ['术前心肺、麻醉和输血前评估',2500,6000,'按一次术前评估计算，如需进一步检查，费用另计。'],
    ['胰十二指肠切除与麻醉',60000,120000,'含常规手术、麻醉、术中耗材及输血。腹腔镜或机器人手术需另行估算。'],
    ['术后住院与监护',40000,90000,'按普通病房为主、必要时接受重症监护估算。住院时间会影响费用。'],
    ['术后病理与免疫组化',4000,12000,'常规病理和免疫组化，另做的分子检测单独收费。'],
    ['术后早期复查',3500,9000,'按出院前后的影像、血检和一至三次门诊复查估算。'],
  ],
}
// One complete, de-identified estimate for a standard initial nasopharyngeal
// episode. No prices migrate across episodes. This is NOT a hospital tariff.
const initialNpc:Lines=[
  ['病理复核',800,2500,'活检切片会诊及免疫组化一次，完整的外院资料可先交接诊医生复核。'],
  ['头颈部增强MRI',900,2200,'鼻咽和颈部增强扫描一次，已有影像先交医生复核。'],
  ['血浆EBV DNA及化验',400,1200,'一次基线检查，含血常规、肝肾功能和电解质。'],
  ['放疗定位与固定',1500,3500,'按一次体位固定、CT模拟定位和热塑膜估算。'],
  ['放疗计划设计',4000,9000,'一套靶区勾画、剂量设计和计划验证。'],
  ['调强放疗照射',45000,90000,'按一个完整常规疗程估算，具体分次由医生根据分期和放疗计划确定。'],
  ['必要支持治疗',3000,9000,'疗程内的口腔护理、营养指导和黏膜反应处理，不含并发症救治。'],
]
const radiation:Example={
  key:npcLedger,service:'鼻咽癌评估与常规调强放疗（IMRT）',
  note:'按公立医院普通部全额自费估算。含治疗前复核、定位和计划、一个常规照射疗程及必要支持。不含化疗、住院、额外复查和粒子治疗。',
  items:initialNpc,decision:'可以先请放疗科看病理和近期影像，再确认具体分次、计划设计和治疗期间的复查安排。',
}
const investigation:Example={
  key:'npc-pathology-mri-ebv-v1',service:'鼻咽癌病理复核、头颈部MRI和血浆EBV DNA检查',
  note:'按公立三级医院普通部自费估算，仅含列出的三项。其他分期检查、给药前评估和后续治疗另计。',
  items:[
    ['病理会诊与切片复核',1500,4000,'按现有切片复核估算，不含重新取样。'],
    ['鼻咽及头颈部MRI',1200,3000,'取决于检查部位和扫描序列。可先请医生判断原片能否沿用。'],
    ['血浆EBV DNA定量',500,1500,'按一次检查估算，后续复查另计。'],
  ],
  decision:'先请肿瘤科结合病理、分期影像和既往用药判断是否适合化疗联合免疫治疗。确定药名、用量和周期后，我们可以帮你向接诊医院了解每周期的药费和给药费。',
  alternative:['化疗联合免疫治疗评估','带上既往用药、疗效和不良反应记录。药物选择、治疗周期和是否需要住院都会影响费用。'],
}
const special=/特需|国际部|国际门诊|私立|报销|保险直付|指定|儿童|小儿|仅(?:想|咨询|考虑|需|问|要)|只(?:想|考虑|问|需|要)|\b(?:vip|insured|private|only)\b/i
const past=/复发|姑息|再照射|二次放疗|再次手术|二次手术|追加照射|放疗后|已(?:做过?|接受过?|完成|经)(?:放疗|手术)|术后|无法切除|不能切除|不可切除|机器人|腹腔镜|微创|复治|大分割|短程|立体定向|既往放疗|(?:\d+|[一二三四五六七八九十]+)\s*(?:次照射|次放疗|次分割)|SBRT|VMAT|TOMO/i
const provider=/医院|诊所|医学中心|分院|院区|协和|复旦|北大|华西|瑞金|和睦家|嘉会|私立|国际门诊|国际部|特需|出具的报价|hospital|clinic|medical cent(?:er|re)/i
const declinedProcedure=/(?:不想|不接受|不愿|不考虑|拒绝|不适合|不能|暂不|不要|不做|不希望)[^，。,；;!?！？]{0,12}(?:手术|切除|Whipple|放疗|照射)|(?:手术|切除|放疗)(?:禁忌|不可行)/i
// Only the full unpriced draft can be replaced. A line that might be
// bundled is never added to the replacement. A confirmed inclusion, an
// optional service or any existing price keeps the original episode intact.
function conflictsWithPrimary(text:string) {
  // Remove only a complete negative finding. "Cannot rule out", a second
  // positive finding or a later change of stage must still stop the match.
  const findings=text.normalize('NFKC').replace(
    /(?:未见|未发现|没有|无)(?:明显|明确)?(?:[局部区域邻近]*淋巴结(?:转移)?(?:、|和|及|或|与))?(?:远处|肺|肝|脑|骨)转移(?:灶|征象|证据)?(?=[\s，,。；;、或和及与]|$)/g,' ')
  return /(?:转移性|(?:远处|肺|肝|脑|骨)转移|局部晚期|IV[AB]?期|四期|M1(?:[abc])?(?=\W|$)|stage\s*IV\b|distant metastas)/i.test(findings)
}
type Draft=Omit<Budget,'score'>
function eligibleLedger(b:Draft,request:string,birth?:string|null) {
  if(!request || paediatricRequest(birth,request) || !b.medical?.length || b.medical.some(x=>x.cny || x.billing==='included' || x.billing==='conditional') ||
    b.alternativeCny || b.extras?.some(r=>r.cny) || b.screeningOffers ||
    specifiesSite(request) || special.test(request) || past.test(request) || declinedProcedure.test(request) ||
    provider.test([b.standard,b.standardNote,...b.medical.map(x=>x.item+x.note)].join(' ').replace(/公立(?:三甲|三级)?医院普通部/g,'')))return
  if(outsideGeneralClinic(request,b.standard,b.standardNote,...b.medical.flatMap(m=>[m.item,m.note])) || /(?:指定|特需|国际部|国际门诊|私立)/u.test(b.standard)) return
  return true
}

function match(b:Draft,request:string) {
  const services=b.medical.map(x=>x.item)
  const has=(...patterns:RegExp[])=>patterns.every(pattern=>services.some(s=>pattern.test(s)))
  if(/胰[腺头]/.test(request) && /胰[腺头]/.test(b.disease) && /胰十二指肠切除|Whipple/i.test(b.standard) &&
      /手术|切除|Whipple/i.test(request) && !/全胰|胰体尾/.test(b.disease+request) && !conflictsWithPrimary(b.disease+' '+request) &&
      !/机器人|腹腔镜|微创|胰体尾|全胰|化疗|辅助放疗|靶向治疗|联合切除/.test([b.standard,...services].join(' ')) &&
      has(/胰十二指肠切除|Whipple/i,/麻醉/,/住院/,/复查/,/病理/,/CT|MRI/))return pancreatic
  if(!/鼻咽癌/.test(request) || !/鼻咽癌/.test(b.disease))return
  // A row title may identify the exam group, with the precise test in
  // an inclusion clause. A test listed as an exclusion cannot qualify.
  const tests=b.medical.map(r=>r.item+' '+(/^(?:含|包括|包含)/.test(r.note)
    ? r.note.split(/另计|除外|不含|未含|不包括|另付|[；;。]/)[0] : ''))
  if(![/病理/,/头颈.*MRI|MRI.*头颈/i,/EBV[ -]?DNA/i].every(test=>tests.some(s=>test.test(s))))return
  const history=caseFacts(request)
  const radiationQuestion=history.requested.includes('radiation') || /放疗|调强|IMRT/i.test(partnerInquiry(request)) ||
    (history.reported.includes('nasopharyngeal_cancer') && /想了解|希望|咨询/.test(request) && /来华治疗/.test(request))
  if(/调强放疗|IMRT/i.test(b.standard) && radiationQuestion &&
    !history.requested.some(t=>t!=='radiation') &&
    !/转移|复发|化疗|联合|免疫|粒子|辅助|姑息/.test(b.standard+b.disease) &&
    !/同步放化疗|联合化疗|姑息/.test(request) && !conflictsWithPrimary(request) &&
    has(/定位/,/计划/,/照射/,/支持/) && !services.some(s=>/化疗|手术|粒子|靶向/.test(s)))return radiation
  if(/化疗联合免疫/.test(b.standard) && /化疗/.test(request) && /免疫/.test(request) &&
    has(/化疗.*免疫.*药物/) && !/不(?:愿|要|考虑|想|接受).{0,10}(?:化疗|免疫)/.test(request))return investigation
}

// One self-pay scenario, in one language, with no prices from the draft.
// Where a treatment is still undecided, show only the expressly named
// initial work-up. The later therapy has its own scope and no inherited fee.
export function useSelfPayEpisode(b:Draft,lang:PatientLanguage,request:string,birth?:string|null) {
  return applySelfPayEpisode(b,b,lang,request,birth)
}

function applySelfPayEpisode(b:Draft,original:Draft,lang:PatientLanguage,request:string,birth?:string|null) {
  if(lang!=='zh' && lang!=='en')return
  if(!eligibleLedger(original,request,birth))return
  const source=lang==='zh'?match(original,request):englishEpisode(original,request)
  if(!source)return
  // This estimate is for a conventional initial course, never a reader's
  // prescribed dose or a specified fraction count. A structured guess
  // outside the conventional example cannot select this estimate either.
  if(source===radiation) {
    const sessions=b.imrtSessions
    const text=[request,original.standard,original.standardNote,...original.medical.map(r=>r.item+' '+r.note)].join(' ').normalize('NFKC')
    if((sessions!=null && (!Number.isInteger(sessions) || sessions<33 || sessions>35)) ||
      /\d+(?:\.\d+)?\s*(?:c?Gy\b|次\s*(?:IMRT|照射|放疗|分割)|(?:fractions?|sessions?)\b)|(?:分割|照射|放疗|IMRT)\s*(?:约|共)?\s*\d+\s*次|短程|低分割|大分割|再照射|追加剂量|hypofraction|re[- ]irradiation|boost only/i.test(text))return
  }
  const plan=lang==='zh'?source:englishCopy(source)
  b.standard=plan.service
  b.medical=plan.items.map(([item,lo,hi,note])=>({item,cny:[lo,hi],note,billing:'separate'}))
  b.standardNote=plan.note
  b.extras=[]
  if(plan.alternative) {
    b.alternative=plan.alternative[0]
    b.alternativeNote=plan.alternative[1]
    b.schedule={trips:[],arrival:null,treatmentDays:null,continuous:false,dailyLiving:true}
    delete b.alternativeDescription
    b.alternativeBasis='variable'
  }
  b.message=b.costAdvice=plan.decision
  b.next=lang==='zh'
    ? source===pancreatic?'付费专业评估可请肝胆胰外科医生复核手术条件，并帮你核对住院与监护费用。':
      source===radiation?'付费专业评估可匹配放疗科医生，帮你核对定位、计划和全程照射的费用。':
      '付费专业评估可匹配肿瘤内科医生，结合具体用药方案核对每周期费用。'
    : source===pancreatic?'An optional paid review can help match a pancreatic surgeon and check admission and monitoring costs.':
      source===radiation?'An optional paid review can help find a radiation oncologist and check the cost of simulation, planning and treatment.':
      'An optional paid review can help find a medical oncologist and check the cost per cycle of the proposed drug regimen.'
  b.uncertainty=plan.note
  const extra=lang==='en' ? (source===radiation ? 'The number of treatment sessions depends on review of the scans and stage.'
      :source===pancreatic?'The approach, length of stay and monitoring needs can change this amount.'
      :'Drug treatment is a separate stage. Ask about drug, administration and follow-up costs per cycle once a regimen is proposed.')
    :plan===radiation ? '定位和照射按本次常规疗程估算，具体次数由放疗科根据影像和分期决定。'
    :plan===pancreatic ? '手术方式、住院天数和监护安排会影响费用。'
    :'检查后再根据病理和分期讨论用药，按每周期的药物、给药和复查费用另行估算。'
  b.reminders=[plan.note,extra,plan.decision]
  b.patientReminders=[...b.reminders]
  b.planComparison=plan.alternative?.[1]||plan.note
  delete b.imrtSessions
  delete b.standardDescription
  delete b.guide
  return plan
}

export function restoreEmptyEstimate(a:GeneratedReport['aning'],locale:PatientLanguage,request:string,birth?:string|null) {
  const {budget:b,pricing:p,world:w}=a
  if(!p?.flags?.includes('no_matched_episode_quotes') || p.budgetBasis?.source ||
     p.consultationPair || p.screeningExample || p.visitExample || a.alert ||
     (b.scoreBasis && 'status' in b.scoreBasis && b.scoreBasis.status==='urgent'))return
  const old=b.standard
  const plan=applySelfPayEpisode(b,withoutIllustrativeLimit(b),locale,request,birth)
  if(!plan)return
  delete p.optionalPrices
  delete p.scenarios
  p.budgetBasis={kind:'self-pay',source:plan.key}
  for(const [index,r] of w.routes.entries()){
    clearUnsupportedOffer(r)
    if(index<2 && /^(?:中国|China|🇨🇳)/i.test(r.country)){
      r.method=index?b.alternative:plan.service
      r.tech=index?b.alternativeNote:plan.note
    }else if(r.method===old || plan.alternative)r.method=''
  }
  w.interpretation=[]
  w.waitSummary=''
}

// An open operation and a preoperative review are not independent add-ons.
// This is the same de-identified ordinary self-pay example in both languages.
// The clinic-specific branch must never receive any number from this example.
const openEpisodeEnglish=[
  ['Specialist consultation and multidisciplinary second opinion','One review of imaging and pathology by the team.'],
  ['Contrast scan and tumour markers','One pancreatic CT or MRI with tumour markers. Bring prior results for review.'],
  ['Preoperative checks','One heart, lung, anaesthesia and transfusion assessment.'],
  ['Open Whipple procedure and anaesthesia','Includes routine surgical supplies and transfusion. Minimally invasive and robotic approaches have different costs.'],
  ['Inpatient care and monitoring','Based on a standard ward with intensive monitoring if needed. The length of stay affects this amount.'],
  ['Surgical pathology and immunohistochemistry','Routine testing after surgery. Molecular tests are separate.'],
  ['Early follow-up','Imaging, blood tests and one to three visits around discharge.'],
] as const

export function isolateMixedCharges(a:GeneratedReport['aning'],lang:PatientLanguage,request:string,birth?:string|null) {
  if(lang!=='en'&&lang!=='zh')return
  const b=a.budget,p=a.pricing
  const mixed=b.medical.filter(mixedLine)
  if(!mixed.length)return
  const zh=lang==='zh'
  const named=specifiesSite(request)||special.test(request)||
    /(?:international|private) (?:clinic|service|department)|[a-z]+ (?:cancer cent(?:re|er)|hospital)|指定医院/i.test(request)
  const target=[b.standard,request].join(' ')
  const eligible=!!p && !p.budgetBasis?.source && !a.alert && !named && !paediatricRequest(birth,request) &&
    /whipple|胰十二指肠切除|pancreaticoduodenectomy/i.test(request) &&
    /whipple|胰十二指肠切除|pancreaticoduodenectomy/i.test(b.standard) &&
    /open (?:approach|surgery|whipple|pancreaticoduodenectomy)|开腹/i.test(b.standard) &&
    /surgery|住院|入院|admission|inpatient/i.test(request) &&
    /pancrea|胰头|胰腺/i.test(target) && !/机器人|腹腔镜|复发|再手术|拒绝手术|既往切除|姑息|robotic|laparoscop|palliative|recurrent|reoperation|vascular resection|no surgery|declined surgery|prior whipple/i.test(target) &&
    !conflictsWithPrimary(target.replace(/\bno (?:evidence of )?distant metastas(?:is|es)\b/gi,'')) &&
    b.medical.every(r=>mixed.includes(r)||/multidisciplinary|\bMDT\b|多学科/i.test(r.item)) &&
    /multidisciplinary|\bMDT\b|多学科/i.test(b.alternative) && !b.extras?.some(r=>r.cny)
  if(!eligible){
    for(const r of mixed){
      r.cny=null
      r.note=zh?'普通部和国际部收费不同，需要按实际接诊渠道单独询价。':
        'The general and international services have different fees. Ask for the price for the clinic you plan to attend.'
    }
    if(p)delete p.budgetBasis
  }else{
    const items=pancreatic.items.map(([item,lo,hi,note],i)=>({
      item:zh?item:openEpisodeEnglish[i][0],cny:[lo,hi] as [number,number],
      note:zh?note:openEpisodeEnglish[i][1],billing:'separate' as const}))
    // Replace the entire invalid episode, not one line. No numeric field
    // from the mixed-channel proposal survives in this example.
    b.medical=items
    b.extras=[]
    b.standard=zh?pancreatic.service:'Open Whipple procedure and perioperative care'
    b.standardNote=zh?pancreatic.note:'Self-pay example for the general service of a public tertiary hospital. Includes preoperative assessment, one operation and admission, pathology and early follow-up. International services, adjuvant treatment and major complications are separate.'
    b.alternative=items[0].item
    b.alternativeCny=[...items[0].cny]
    b.alternativeNote=items[0].note
    b.alternativeBasis='independent'
    delete b.alternativeDescription
    delete b.standardDescription
    b.planComparison=zh?'只做评估可先看会诊费用。手术预算已经包含这次会诊。':
      'For a review alone, use the consultation figure. That visit is already included in the surgical budget.'
    b.costAdvice=zh?pancreatic.decision:'The length of admission and monitoring can change costs. Ask whether your existing scans can be used.'
    b.patientReminders=b.reminders=[b.standardNote,b.costAdvice,b.planComparison]
    if(b.guide){
      b.guide.captions[0]=zh?'含会诊、手术住院及早期复查':'Includes review, surgery, admission and early follow-up'
      for(const [i,[q]] of b.guide.faq.entries()){
        if(/cost extra|额外|另收/i.test(q))b.guide.faq[i][1]=zh?'额外分子检测、术后辅助治疗和并发症救治可能增加费用。':'Additional molecular testing, postoperative therapy and treatment of complications may increase costs.'
        else if(/budget|medical cost|费用/i.test(q))b.guide.faq[i][1]=b.standardNote
      }
    }
    p.budgetBasis={kind:'self-pay',source:pancreatic.key}
  }
  for(const [i,r] of a.world.routes.entries()){
    clearUnsupportedOffer(r)
    if(eligible)r.method=i%2?b.alternative:b.standard
    if(i<2)r.tech=i?b.alternativeNote:b.standardNote
  }
  a.world.interpretation=[]
  a.world.waitSummary=''
}
function englishEpisode(b:Draft,request:string) {
  const items=b.medical.map(r=>r.item)
  const has=(...patterns:RegExp[])=>patterns.every(pattern=>items.some(item=>pattern.test(item)))
  const bill=[b.standard,...items].join(' ')
  if (/\p{Script=Han}/u.test(bill) ||
      /\b(?:previously treated|after (?:surgery|radiotherapy)|recurrent|palliative|relapse|re[- ]irradiation|repeat surgery|unresectable|inoperable|previous irradiation|children|child|paediatric|pediatric|hypofractionated|short course|external quote|specific hospital|not interested in|decline|declined|refuse|not a candidate)\b|\d+\s*(?:fractions?|sessions?)\b/i.test(request) ||
      /\b(?:no|without|avoid|do not want|not planning|do not plan) (?:an? |any )?(?:surgery|radiotherapy|chemotherapy|radiation|treatment)\b/i.test(request) ||
      /robotic|laparoscop|minimally invasive|combined resection|total pancreatectomy|stereotactic|VMAT|TOMO|SBRT|proton|carbon ion|brachytherapy/i.test(request+' '+bill))return
  const pancreas=/pancrea(?:s|tic)|\bPDAC\b/i, surgery=/pancrea(?:tic)?oduodenectomy|\bwhipple\b/i
  if(pancreas.test(request) && pancreas.test(b.disease) && surgery.test(b.standard) &&
     /surgery|resection|whipple|pancrea(?:tic)?oduodenectomy/i.test(request) &&
     !/metastas|stage IV|M1\b|body or tail|tail of|multivisceral/i.test(b.disease+' '+request) &&
     !/chemotherapy|immunotherapy|radiotherapy|targeted therapy/i.test(bill) &&
     has(surgery,/an[ae]+sthe/i,/inpatient|admission|hospital stay/i,/follow[- ]?up/i,/patholog/i,/\b(?:CT|MRI)\b/i))return pancreatic
  const npc=/nasopharyn|\bNPC\b/i
  if(!npc.test(request) || !npc.test(b.disease) || !has(/patholog|slide review/i,/head.*neck.*MRI|MRI.*head.*neck/i,/EBV[ -]?DNA/i))return
  if(/IMRT|intensity[- ]modulated/i.test(b.standard) && /IMRT|radiotherapy|radiation/i.test(request) &&
     !/metastas|stage IV|M1\b|chemo|immuno|adjuvant|induction|surgery|targeted therapy/i.test(bill+' '+request+' '+b.disease) &&
     has(/simulation/i,/planning/i,/delivery|irradiation|radiation sessions/i,/support/i))return radiation
  if([request,b.standard].every(s=>/chemo/i.test(s)&&/immunotherap/i.test(s)) &&
     has(/chemo.*immunotherap.*(?:medication|drug)|(?:medication|drug).*chemo.*immunotherap/i))return investigation
}

function englishCopy(source:Example):Example {
  const isSurgery=source===pancreatic, isBeam=source===radiation
  const labels=isSurgery?openEpisodeEnglish:isBeam?[
    ['Pathology review','One slide review with immunohistochemistry. Bring any previous reports for review.'],
    ['Contrast-enhanced head and neck MRI','One scan. Ask if the team can use an existing study.'],
    ['Plasma EBV DNA and laboratory tests','One baseline assessment, including a blood count and liver and kidney tests.'],
    ['Simulation and immobilisation','One CT simulation, positioning and a thermoplastic mask.'],
    ['Radiation treatment planning','One plan, including target delineation, dose planning and verification.'],
    ['IMRT delivery','One conventional course. The radiation oncologist determines the number of sessions.'],
    ['Supportive care during treatment','Oral care, nutritional guidance and mucosal care. Complications are separate.']
  ]:[
    ['Pathology review','One review of existing biopsy slides and immunohistochemistry.'],
    ['Contrast-enhanced head and neck MRI','The area and sequences affect the cost. Ask if previous scans can be used.'],
    ['Plasma EBV DNA test','One test. Follow-up testing is separate.']
  ]
  return {
    key:source.key,
    service:isSurgery?'Open Whipple procedure and perioperative care':isBeam?'Nasopharyngeal assessment and conventional IMRT':'Pathology review, head and neck MRI and plasma EBV DNA testing',
    decision:isSurgery?'Ask a pancreatic surgeon to check the scans and pathology for resectability before planning admission and monitoring.':
      isBeam?'A radiation oncologist can review the pathology and scans before discussing the number of sessions, planning and follow-up.':
      'Ask the oncologist to review pathology, scans and prior treatment before choosing a drug regimen. We can help check the cost of each cycle.',
    note:isSurgery?'Self-pay estimate for general care at a public tertiary hospital. Includes assessment, a single surgical admission, pathology and early follow-up. Adjuvant care, complications and international services are separate.':
      isBeam?'Self-pay estimate for a public general department. Includes assessment, simulation, planning, conventional IMRT and routine support. Excludes chemotherapy, hospital admission, additional follow-up and particle therapy.':
      'Self-pay estimate for these three initial tests at a public general department. Additional tests, medicines, administration and subsequent treatment are separate.',
    items:source.items.map(([,low,high],i)=>[labels[i][0],low,high,labels[i][1]]),
    ...(source.alternative?{alternative:['Assessment for chemotherapy and immunotherapy','The medicines, doses and possible admission determine the cost of each cycle.'] as [string,string]}:{})
  }
}

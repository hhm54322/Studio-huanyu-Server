import type { GeneratedReport } from './types.js'
import type { Budget, PatientLanguage } from './patientContext.js'
import { initialNpc } from './pricing/courseBudget.js'
import { clearUnsupportedOffer } from './patientComparison.js'
import { specifiesSite } from './archiveStage.js'

// A small part of the archive kept a proposed service list but dropped
// every amount when no provider issued a formal quote. The amounts below
// are intact de-identified, single-scenario self-pay estimates. No item is
// transplanted into the old list. There is no named hospital, and changing
// scope invalidates the old comparisons, totals, exclusions and suggestions.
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
const radiation:Example={
  key:'initial-npc-workup-imrt-v1',service:'鼻咽癌评估与常规调强放疗（IMRT）',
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
function match(b:Budget,request:string) {
  if(!request || !b.medical?.length || b.medical.some(x=>x.cny || x.billing==='included' || x.billing==='conditional') ||
    b.alternativeCny || b.extras?.some(r=>r.cny) || b.screeningOffers ||
    specifiesSite(request) || special.test(request) || past.test(request) || declinedProcedure.test(request) ||
    provider.test([b.standard,b.standardNote,...b.medical.map(x=>x.item+x.note)].join(' ').replace(/公立(?:三甲|三级)?医院普通部/g,'')))return
  const services=b.medical.map(x=>x.item)
  const has=(...patterns:RegExp[])=>patterns.every(pattern=>services.some(s=>pattern.test(s)))
  if(/胰[腺头]/.test(request) && /胰[腺头]/.test(b.disease) && /胰十二指肠切除|Whipple/i.test(b.standard) &&
      /手术|切除|Whipple/i.test(request) && !/全胰|胰体尾/.test(b.disease+request) && !conflictsWithPrimary(b.disease+' '+request) &&
      has(/胰十二指肠切除|Whipple/i,/麻醉/,/住院/,/复查/,/病理/,/CT|MRI/))return pancreatic
  if(!/鼻咽癌/.test(request) || !/鼻咽癌/.test(b.disease) || !has(/病理/,/头颈.*MRI|MRI.*头颈/i,/EBV[ -]?DNA/i))return
  if(/调强放疗|IMRT/i.test(b.standard) && /调强|放疗|IMRT/i.test(request) &&
    !/转移|复发|化疗|联合|免疫|粒子|辅助|姑息/.test(b.standard+b.disease) &&
    !/同步放化疗|联合化疗|姑息/.test(request) && !conflictsWithPrimary(request) &&
    has(/定位/,/计划/,/照射/,/支持/) && !services.some(s=>/化疗|手术|粒子|靶向/.test(s)))return radiation
  if(/化疗联合免疫/.test(b.standard) && /化疗/.test(request) && /免疫/.test(request) &&
    has(/化疗.*免疫.*药物/) && !/不(?:愿|要|考虑|想|接受).{0,10}(?:化疗|免疫)/.test(request))return investigation
}

export function restoreEmptyEstimate(a:GeneratedReport['aning'],locale:PatientLanguage,request:string) {
  const {budget:b,pricing:p,world:w}=a
  if(locale!=='zh'||!p?.flags?.includes('no_matched_episode_quotes') || p.budgetBasis?.source ||
     p.consultationPair || p.screeningExample || p.visitExample || a.alert ||
     (b.scoreBasis?.version===4 && b.scoreBasis.status==='urgent'))return
  const plan=match(b,request)
  if(!plan)return
  const old=b.standard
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
  b.message=b.next=b.costAdvice=plan.decision
  b.uncertainty=plan.note
  b.patientReminders=b.reminders=[plan.note,plan.decision]
  b.planComparison=plan.alternative?.[1]||plan.note
  delete b.imrtSessions
  delete b.standardDescription
  delete b.guide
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

import { extendedCharge } from './quantity.js'
import { localEpisode, radiationRows, assessmentRows, type EpisodeSource } from './episodeSources.js'
import type { Match } from './episodeMatch.js'
import type { Evidence } from './catalog.js'
import type { Episode } from './episode.js'

type Pair=[number,number]
type Basis=NonNullable<Evidence['budgetBasis']>
type Line=Episode['medical'][number]
type Care = {
  basis:Basis
  standard:string
  standardNote:string
  medical:Line[]
  caption:string
  advice:string
  limits:string
  action:string
  decision:string
  quantity?:Pair
}

function receipt(id:EpisodeSource, x:NonNullable<ReturnType<typeof localEpisode>>):Basis {
  const {url,basis,checkedAt,digest,period,sample}=x
  if(basis==='interval'||basis==='ceiling'||basis==='terms') throw Error('Not a charge')
  return {kind:basis==='tariff'?'posted':'self-pay',basis,source:id,url,checkedAt,digest,period,sample,
    ...(basis==='inpatient-iqr'?{median:x.amounts[2]}:{})}
}

// One hospital, one tariff table. No ceiling, insurance amount, clinical
// trial outcome or treatment frequency may supply the price of a session.
export function beamCharges(match:Match,zh:boolean):Care|undefined {
  const sheet=localEpisode('xhImrt')
  if(!sheet)return
  const frequency=match.fractions==null?localEpisode('ordinaryNpcFractions'):null
  const quantity:Pair|undefined=match.fractions!=null ? [match.fractions,match.fractions] :
    frequency ? [frequency.amounts[0],frequency.amounts[1]] : undefined
  if(!quantity)return
  const basis=receipt('xhImrt',sheet)
  if(frequency)basis.quantitySource={url:frequency.url,checkedAt:frequency.checkedAt,digest:frequency.digest}
  const [position,plan,supplement,verification,delivery]=sheet.amounts
  const irradiation=extendedCharge([delivery,delivery],quantity)
  if(!irradiation)return
  // The base planning code and its IMRT supplement form one patient line.
  const simulation=zh?'放疗模拟定位':'CT simulation'
  const planning=zh?'调强放疗计划制定':'IMRT planning'
  const quality=zh?'放疗计划验证':'Plan verification'
  const treatment=zh?'光子调强放疗照射':'IMRT delivery'
  const items=[simulation,planning,planning,quality,treatment]
  basis.lines=radiationRows.map(([code,,unit],i)=>({code,item:items[i],unit,url:sheet.url,
    checkedAt:sheet.checkedAt,digest:sheet.digest,rate:sheet.amounts[i],quantity:i===4?quantity:[1,1]}))
  const n=[...new Set(quantity)].join('–')
  const priced=(item:string,value:number|Pair,note:string):Line=>({item,note,billing:'separate',
    cny:typeof value==='number'?[value,value]:value})
  const design=(Math.round(plan*100)+Math.round(supplement*100))/100
  return {
    basis,quantity,
    standard:zh?'常规调强放疗（IMRT）':'Conventional intensity-modulated radiotherapy (IMRT)',
    caption:zh?'定位、计划、验证和'+n+'次照射':'Simulation, planning, verification and '+n+' sessions',
    standardNote:zh?'以上海新华医院普通部为例，计入一次模拟定位、一套调强计划、一次验证和'+n+'次基础照射。':
      'At the standard rates of Xinhua Hospital in Shanghai, this includes one simulation, one IMRT plan, one verification and '+n+' radiation sessions.',
    medical:[
      priced(simulation,position,zh?'一次常规定位，含体位固定。':'One standard simulation, including positioning.'),
      priced(planning,design,zh?'一套计划，已含调强计划加收。':'One treatment plan, including the IMRT supplement.'),
      priced(quality,verification,zh?'按一次计划验证计算。':'One check of the treatment plan.'),
      priced(treatment,irradiation,zh?'按'+n+'次照射估算，实际次数由放疗科医生确定。':
        'Based on '+n+' sessions. Your radiation oncologist will confirm your schedule.'),
    ],
    limits:zh?'门诊、分期检查、影像引导等加收项目、治疗期间的支持和住院费另计。':
      'Visits, staging tests, image guidance, supportive care and hospital admission are separate.',
    advice:zh?'照射次数、计划调整和是否需要影像引导会影响费用。':
      'The number of sessions, changes to the plan and image guidance affect your bill.',
    decision:zh?'放疗科医生会复核病理和影像，再确定照射范围和次数。':
      'A radiation oncologist can review the pathology and scans to decide which areas to treat and how many sessions to schedule.',
    action:zh?'把病理报告、影像和已有的放疗建议发给我们，可以先核对治疗次数、额外检查和在华安排。':
      'Send your pathology report, scans and any proposed radiation plan. We can check session counts, additional tests and travel dates with the team.',
  }
}

// These figures describe a single observed hospital admission. They must
// stay indivisible. Never add a device, bed night or anaesthetic to them.
function admission(id:'pdAdmission'|'vatsAdmission'|'conservingAdmission',zh:boolean):Care|undefined {
  const data=localEpisode(id)
  if(!data)return
  const pancreatic=id==='pdAdmission', lung=id==='vatsAdmission'
  const standard=pancreatic
    ? zh?'胰十二指肠切除术（一次住院）':'Whipple procedure (one admission)'
    :lung
      ? zh?'胸腔镜右上肺叶切除及淋巴结清扫（一次住院）':'Thoracoscopic right upper lobectomy and lymph node dissection (one admission)'
      : zh?'保乳手术及前哨淋巴结活检（一次住院）':'Lumpectomy and sentinel lymph node biopsy (one admission)'
  const hospital=pancreatic
    ? zh?'中国医学科学院肿瘤医院':'Cancer Hospital, Chinese Academy of Medical Sciences'
    :lung?zh?'福建医科大学附属第一医院':'First Affiliated Hospital of Fujian Medical University'
    :zh?'北京友谊医院':'Beijing Friendship Hospital'
  const {amounts,period,sample}=data
  // Keep fen in the audit record. Display a single exact mean for a
  // mean-only series. A confidence interval is not a patient price range.
  const amount:Pair=[amounts[0],amounts[1]??amounts[0]]
  const descriptor=lung
    ? zh?'这是常规胸腔镜组的平均住院总费用。研究仅纳入右肺水平裂发育不全或缺如的患者。':
      'Mean total for conventional thoracoscopy. The patients had an incomplete or absent horizontal fissure.'
    :zh?'一半患者的住院总费用落在这个区间。'+(pancreatic?'研究组包括胰腺和邻近部位恶性肿瘤患者。':'其中部分患者还做了腋窝淋巴结清扫。'):
      'The middle half of hospital bills fell in this range.'+(pancreatic?' The group included cancers of the pancreas and nearby structures.':
        ' Some patients also had axillary lymph node dissection.')
  const note=zh?hospital+' '+period+' 年 '+sample+' 例，'+descriptor:
    hospital+', '+period+', '+sample+' patients. '+descriptor
  const action=zh?'我们可以先把现有病理和影像交给专科团队，帮你核对手术住院、术后治疗和复查分别要准备多少钱。':
    'Share your pathology and imaging reports so we can ask the specialist team for separate estimates for admission, later treatment and follow-up.'
  const advice=zh?'手术范围、实际住院天数和术后监护需求会影响总费用。':
    'The extent of surgery, length of stay and level of monitoring affect the hospital bill.'
  const later=pancreatic?zh?'术后化疗':'chemotherapy after surgery':lung?zh?'术后靶向等用药':'targeted drugs after surgery':
    zh?'术后放疗和内分泌治疗':'radiotherapy and endocrine therapy after surgery'
  const decision=pancreatic
    ? zh?'先由肝胆胰外科结合增强影像和病理评估能否切除，再根据术后病理和恢复情况讨论辅助治疗。':
      'A pancreatic surgeon can review the contrast scans and pathology for resectability. The final pathology and recovery guide decisions on further treatment.'
    :lung
      ? zh?'胸外科先复核影像、淋巴结和心肺功能，再结合术后病理及分子检测讨论后续治疗。':
        'The thoracic team can first review the scans, lymph nodes and fitness for surgery. Final pathology and molecular testing inform later treatment.'
      : zh?'乳腺外科先评估能否保乳，再根据切缘、淋巴结和受体结果讨论放疗及后续用药。':
        'A breast surgeon can assess breast conservation. Margins, lymph nodes and receptor results guide discussions about radiation and further medication.'
  const reference=zh?'历史住院费参考':'historical inpatient costs'
  const title=standard.replace(/（一次住院）|\(one admission\)/,zh?'（'+reference+'）':'('+reference+')')
  return {basis:receipt(id,data),standard:title,medical:[{item:title,cny:amount,billing:'separate',note}],
    caption:zh?period+' 年'+(lung?'平均住院费':'住院费中间 50% 的范围'):period+(lung?' mean hospital bill':' middle 50% of hospital bills'),
    standardNote:zh?'参考'+hospital+' '+period+' 年同类手术的一次住院总费用。门诊、出院后复查及'+later+'另计。':
      'This reference covers one admission at '+hospital+' in '+period+'. Outpatient visits, follow-up and '+later+' are separate.',
    limits:zh?'实际自费金额取决于接诊医院和病房类型，国际部收费可能不同。':
      'Your self-pay bill depends on the hospital and ward. International services may charge different rates.',
    decision,action,advice}
}
function assessment(zh:boolean):Care|undefined {
  const sheet=localEpisode('bjWorkup')
  if(!sheet)return
  const basis=receipt('bjWorkup',sheet)
  const [reading,scan,dna]=sheet.amounts
  const twoSites=extendedCharge([scan,scan],[2,2])
  if(!twoSites)return
  basis.lines=assessmentRows.slice(0,3).map(([code],i)=>({code,rate:sheet.amounts[i],quantity:i===1?[2,2]:[1,1]}))
  return {basis,
    standard:zh?'病理复核、头颈部磁共振和 EB 病毒检测':'Slide review, head and neck MRI and EBV testing',
    caption:zh?'三项检查费用，治疗另计':'Three tests only, treatment separate',
    standardNote:zh?'以北京一家公立医院普通收费为例，三项检查包括普通病理读片、头颈部磁共振平扫和一次 EB 病毒核酸定量。':
      'These three initial tests at standard rates from one Beijing public hospital cover a slide review, non-contrast head and neck MRI and one quantitative EBV DNA test.',
    medical:[
      {item:zh?'普通病理读片会诊':'Standard pathology slide review',cny:[reading,reading],billing:'separate',
        note:zh?'按一次普通会诊、不超过5张切片估算。':'One standard review of up to five slides.'},
      {item:zh?'头颈部磁共振平扫':'Non-contrast MRI of the head and neck',cny:twoSites,billing:'separate',
        note:zh?'按头部、颈部两个部位计费。增强扫描另计。':'Two regions, head and neck. Contrast imaging is separate.'},
      {item:zh?'EB 病毒核酸定量检测':'Quantitative EBV DNA test',cny:[dna,dna],billing:'separate',
        note:zh?'按一次核酸定量检测计费。':'One quantitative DNA test.'},
    ],
    advice:zh?'已有切片和磁共振原片可先交医生，能否沿用会影响补查费用。':
      'Send existing slides and MRI images first. Your specialist can tell you which tests need repeating.',
    limits:zh?'预算不含门诊、额外检查、药物和给药费。':
      'Visits, additional tests, medicines and administration charges are separate.',
    action:zh?'把病理和既往用药记录发给我们，便于向肿瘤科核对后续药物、给药和复查的费用。':
      'Send your pathology and treatment history so we can ask the oncology team about medication, administration and follow-up costs.',
    decision:zh?'先请肿瘤科复核分期和既往治疗。化疗联合免疫治疗的费用取决于具体药物、剂量和周期数。':
      'An oncologist can review staging and prior treatment. The cost of chemotherapy and immunotherapy depends on drugs, doses and cycle count.',
  }
}
export function episodeLedger(match:Match,zh:boolean){
  if(match.source==='xhImrt')return beamCharges(match,zh)
  if(match.source==='bjWorkup')return assessment(zh)
  return admission(match.source,zh)
}

// Municipality-wide maximum guidance is useful for a separate budget
// question. It never enters medical[], alternativeCny, charts or totals.
// 25 conventional whole-breast fractions are an example, not a prescription.
// Source: section 4, Radiation dose and segmentation, PMC9273574.
export function postoperativeLimit(zh:boolean) {
  const doc=localEpisode('bjBeamLimit')
  if(!doc)return
  const [simulation,plan,modulated,verification,rate,cap]=doc.amounts
  const treatment=extendedCharge([rate,rate],[25,25],cap)
  if(!treatment)return
  const top=(simulation+plan+modulated+verification+treatment[1]).toLocaleString('en-US')
  return zh?'若医生选择常规分割全乳调强放疗，以北京公立医院普通部照射25次为例，一次定位、一套计划、一次验证和基础照射合计最高'+top+'元。瘤床加量和影像引导等另计。':
    'If your team chooses 25 conventional whole-breast IMRT sessions, the Beijing public general-service ceiling for one simulation, plan, verification and basic delivery is CNY '+top+'. A boost and image guidance cost extra.'
}

export type EpisodeBill=Care
export function applyBill(b:Episode,plan:Care,zh:boolean) {
  b.standard=plan.standard
  b.standardNote=plan.standardNote
  b.medical=plan.medical
  b.costAdvice=plan.advice
  b.standardDescription=plan.decision
  b.next=plan.action
  b.reminders=[plan.standardNote,plan.advice,plan.limits]
  b.patientReminders=[...b.reminders]
  if(plan.quantity?.[0]&&plan.quantity[0]===plan.quantity[1])b.imrtSessions=plan.quantity[0]
  else delete b.imrtSessions
  if(!b.alternative || !b.alternativeCny) {
    b.alternativeCny=null
    if(!b.alternative){
      b.alternative=zh?'评估后再决定治疗方案':'Decide on treatment after assessment'
      b.alternativeNote=plan.decision
    }
  }
}

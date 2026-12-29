import type { ArchiveIntake } from '../archiveReadiness.js'
import type { GeneratedReport } from '../types.js'
import { patientCopy, triageOnly, type PatientLanguage } from '../patientContext.js'
import type { Evidence } from './catalog.js'
import { convertUsd, reportExchange } from './exchange.js'
import { paediatricRequest, peripheralVaricosities } from './serviceTopics.js'
import { recordsVisit } from '../visitGuidance.js'
import { visible } from './projects.js'

type Ref=NonNullable<Evidence['references']>[number]
const base='https://www.sgh.com.sg/'
const service=(slug:string,name:string,terms:string[])=>({
  url:base+'our-specialties/'+slug,
  match:()=>false, verify:terms, zh:'新加坡中央医院 · '+name, en:'Singapore General Hospital · '+slug,
})

// This evidence belongs only to an expressly named overseas comparator.
// It is never a resource for ranking China, a domestic fee or a treatment.
export const comparisonSources={
  sgSpecialist:{
    url:base+'clinic-visit/charges-and-payments/outpatient-charges',
    match:()=>false, verify:['SpecialistConsultationCharges','Non-Resident'],
    zh:'新加坡中央医院非居民首次专科门诊', en:'SGH non-resident specialist first consultation',
  },
  sgHaematology:service('haematology/blood-cancer','血液科',['Lymphoma','Multiple Myeloma','Acute Leukemias']),
  sgRespiratory:service('respiratory-and-critical-care-medicine','呼吸科',['Respiratory and Critical Care Medicine','Lung Cancer']),
  sgUrology:service('urology-centre','泌尿科',['Urology Centre','Prostate Diseases','Genitourinary Cancers']),
  sgBreast:service('breast-surgery','乳腺外科',['Breast Surgery','breast cancer']),
  sgVascular:service('vascular-surgery','血管外科',['Vascular Surgery','Varicose Vein']),
  sgGastro:service('gastroenterology-and-hepatology','消化科',['Gastroenterology','Liver cancer','Pancreatic cancer']),
}
type ComparisonSource=keyof typeof comparisonSources
export type ComparisonClinic=Exclude<ComparisonSource,'sgSpecialist'>
export function comparisonSource(id:string):id is ComparisonSource {
  return Object.hasOwn(comparisonSources,id)
}

// Rows are first visit / repeat visit. Verify the complete reviewed table,
// including all three professional grades. A moved header, changed price,
// new exception or revised effective date requires a fresh source review.
const grades=[['SeniorConsultant',288.78,207.31],['Consultant',252.23,182.65],
  ['AssociateConsultant/Registrar',221.62,154.17]] as const
const range=grades.map(([,first])=>first)
function checkedFees(text:string){
  const section=text.split('SpecialistConsultationCharges')
  if(section.length!==2)return false
  const table=section[1].split('EmergencyDepartmentAttendanceFee')[0]
  const headers=table.split('Non-ResidentConsultationBy:FirstConsultationRepeatConsultation')
  if(headers.length!==2 || !headers[0].includes('PrivatePatient'))return false
  const expected=grades.map(([title,first,repeat])=>title+'$'+first.toFixed(2)+'$'+repeat.toFixed(2)).join('')
  return headers[1].startsWith(expected+'Updatedasof1Oct2026Note') &&
    headers[1].includes('Forprivate&non-residents,chargesareinclusiveofGST') &&
    !/surcharge|superseded|withdra(?:wn|wal)|no longer valid|pricesrevised|additionalcharge|exclud(?:es|ing)GST/i.test(headers[1])
}
export function verifyComparisonSource(id:ComparisonSource,html:string) {
  const page=visible(html).replace(/[\s\u200b\uFEFF]/gu,'')
  if(!/SingaporeGeneralHospital/i.test(page))return false
  return id==='sgSpecialist'? checkedFees(page)
    : comparisonSources[id].verify.every(t=>page.toLowerCase().includes(t.replace(/\s/g,'').toLowerCase()))
}
const indications:[ComparisonClinic,RegExp][]=[
  ['sgHaematology',/淋巴瘤|骨髓瘤|白血病|lymphoma|DLBCL|leuk[ae]+mia|myeloma|linfoma|limfoma|leucemia|mieloma/i],
  ['sgRespiratory',/肺癌|肺部肿瘤|肺结节|肺部结节|肺腺癌|lung (?:cancer|lesion|nodule|tumou?r)|NSCLC|SCLC|câncer (?:de|do) pulmão|kan[ks]er paru/i],
  ['sgBreast',/乳腺癌|乳癌|breast cancer|câncer (?:de|da) mama|kan[ks]er payudara/i],
  ['sgUrology',/前列腺癌|prostate cancer|câncer (?:de|da) próstata|kan[ks]er prostat/i],
  ['sgVascular',peripheralVaricosities],
  ['sgGastro',/肝癌|胰腺癌|(?:pancreatic|liver) cancer|hepatocellular carcinoma|câncer (?:de|do) (?:pâncreas|fígado)|kan[ks]er (?:pankreas|hati)/i],
]
const sg=/^(?:Singapore|Singapura|Cingapura|新加坡)$/iu
const singapore=(r:{currency:string;country:string})=>r.currency==='SGD' &&
  sg.test((r.country||'').replace(/\p{Regional_Indicator}/gu,'').trim())
const differentProvider=/Mount Elizabeth|Raffles Hospital|NCCS|\bNCIS\b|\bNUH\b|National University Hospital|Parkway|Gleneagles|新加坡国立大学医院|莱佛士|伊丽莎白医院|新加坡国家癌症中心/i
export function comparisonClinic(raw:unknown,input?:ArchiveIntake):ComparisonClinic|undefined {
  const r=raw as GeneratedReport|undefined
  if(!r?.aning?.world?.routes?.some(singapore) || !r.aning.budget || triageOnly(r.aning.budget))return
  const request=[input?.chiefComplaint||r.need,input?.careNeedOther].filter(Boolean).join(' ')
  if(!request || paediatricRequest(input?.dateOfBirth,request) || differentProvider.test(request))return
  const matches=indications.filter(([,pattern])=>pattern.test(request))
  if(matches.length!==1)return
  const [clinic,pattern]=matches[0]
  return pattern.test([r.disease,r.aning.budget.disease].join(' ')) ? clinic : undefined
}

export function currentComparison(id:ComparisonSource,sources:Ref[],now=Date.now()){
  const applicable=sources.filter(x=>x.id===id)
  if(applicable.length!==1)return false
  const [ref]=applicable
  const elapsed=now-Date.parse(ref.checkedAt)
  return ref.url===comparisonSources[id].url && /^[a-f0-9]{64}$/i.test(ref.digest) &&
    ref.summary===comparisonSources[id].zh && elapsed>=0 && elapsed<=6*3600000
}

// Admit one first visit only. "Assessment" on its own is not enough: the
// charge might include new imaging, sampling, a panel or case preparation.
const firstLabels=[
  /^(?:国际|普通|专科|血液科|非居民专科)?(?:门诊)?(?:初诊|首次门诊|首诊)(?:评估)?(?:与已有(?:资料|报告|病历)复核)?$/,
  /^(?:international )?first (?:(?:general |specialist |outpatient |medical ){0,2})(?:consultation|assessment|visit|appointment)(?: and (?:existing )?(?:records?|report) review)?(?: for non-residents)?$/i,
  /^(?:primeira consulta|consulta inicial)(?: de não residentes)?(?: com especialista)?$/i,
  /^(?:konsultasi (?:spesialis |pakar )?(?:pertama|awal)|lawatan (?:pakar )?pertama)(?: (?:spesialis|pakar))?(?: untuk nonresiden| bagi bukan pemastautin)?$/i,
]
const lineItem=/^(?:普通门诊诊查费|国际初诊门诊费|国际门诊初诊费|专科初诊费|general outpatient consultation|international specialist first (?:visit|consultation))$/i
function oneConsultation(label:string){
  const service=label?.normalize('NFKC').replace(/^(?:Singapore General Hospital|新加坡中央医院)\s*·\s*/i,'').trim()
  return !!service && firstLabels.some(p=>p.test(service))
}
const reports=/资料|记录|报告|病历|原片|复核|review|rekod|rekam medis|prontuário|laudos?/i
const existingOnly=/不含(?:新|检查)|不包括(?:新|检查)|仅计一次|仅含一次|excludes? new|without (?:any )?(?:new |extra )?tests|not include (?:new|tests)|não inclui novos|tidak termasuk (?:ujian|pemeriksaan)/i
function singleVisit(r:GeneratedReport,index:number) {
  const {budget:b,world:w}=r.aning
  const row=w.routes[index]
  if(!row || !singapore(row) || !oneConsultation(row.method) ||
      differentProvider.test(row.method+' '+row.tech) || row.local || row.usd)return false
  if(index%2===1 && w.routes[index-1]?.country===row.country){
    return !b.singlePlan && b.alternativeBasis==='independent' && recordsVisit(b) &&
      oneConsultation(b.alternative)
  }
  const item=b.medical?.[0]?.item||''
  return b.medical?.length===1 && oneConsultation(b.standard?.replace(/^北京公立三级医院| in Beijing$/gi,'')) &&
    (oneConsultation(item)||lineItem.test(item)) &&
    (!reports.test(row.method+' '+item) || existingOnly.test(b.standardNote||''))
}
export function addComparisonVisit(r:GeneratedReport,lang:PatientLanguage,sources:Ref[],input?:ArchiveIntake){
  const w=r.aning?.world
  if(!w?.routes?.length||!r.aning.budget||triageOnly(r.aning.budget))return
  const tx=patientCopy(lang)
  const method=tx('新加坡中央医院 · 非居民专科初诊','Singapore General Hospital · First specialist visit for non-residents',
    'Singapore General Hospital · Primeira consulta de não residentes com especialista',
    'Singapore General Hospital · Konsultasi awal spesialis untuk nonresiden',
    'Singapore General Hospital · Lawatan pertama pakar bagi bukan pemastautin')
  // A previously displayed reference is not evidence on the next read.
  for(const [i,row] of w.routes.entries()){
    if(i<2||!singapore(row)||row.method!==method)continue
    row.local=row.usd=null
    row.priceComparable=false
    const country=r.countries?.[i]
    if(country?.name===row.country)country.fee='—'
  }
  const clinic=comparisonClinic(r,input)
  if(!clinic || !currentComparison('sgSpecialist',sources) || !currentComparison(clinic,sources))return
  const slots=w.routes.map((_,index)=>index).filter(i=>i>=2 && singleVisit(r,i))
  if(slots.length!==1 || w.routes.some(v=>singapore(v) && oneConsultation(v.method) && v.local))return
  const i=slots[0], row=w.routes[i]
  row.method=method
  row.local=[Math.min(...range),Math.max(...range)]
  row.usd=convertUsd(row.local,'SGD',reportExchange(r.aning.pricing?.exchange))
  row.priceComparable=false
  row.scores=[null,null,null,null,null]
  row.tech=tx('仅一次专科问诊，按医生级别收费。另做检查或病理会诊另计。',
    'One consultation, with fees by specialist grade. New tests and separate pathology reviews are extra.',
    'Uma consulta, com valor conforme a categoria do especialista. Exames e pareceres de patologia são cobrados à parte.',
    'Satu konsultasi sesuai jenjang dokter. Pemeriksaan baru dan tinjauan patologi terpisah dikenai biaya tambahan.',
    'Satu konsultasi mengikut gred pakar. Ujian baharu dan semakan patologi berasingan dikenakan caj tambahan.')
  const c=r.countries?.[i]
  if(c?.name===row.country){
    c.fee='SGD '+row.local.join('–')
    c.tech=row.tech
  }
}

import type { ArchiveIntake } from '../archiveReadiness.js'
import type { GeneratedReport } from '../types.js'
import { patientCopy, triageOnly, type PatientLanguage } from '../patientContext.js'
import type { Evidence } from './catalog.js'
import { convertUsd, reportExchange } from './exchange.js'
import { paediatricRequest, peripheralVaricosities } from './serviceTopics.js'
import { recordsVisit } from '../visitGuidance.js'
import { visible } from './projects.js'
import { isPublishedGuide } from './clinicPublication.js'
import { accessMarkets, describeMarket, guideFor, type Guide } from './marketAccess.js'
import { marketCurrency, unpricedMarket } from '../routeReview.js'
import { singleVisitBudget, simpleVisitLabel, submittedVisit } from './visitExample.js'
import { foreignVisitSource, foreignVisitSources, verifiedVisitPage, visitMarkets, hasVisitMarket, visitOffer } from './overseasVisits.js'

type Ref=NonNullable<Evidence['references']>[number]
const base='https://www.sgh.com.sg/'
const service=(slug:string,name:string,terms:string[])=>({
  url:base+'our-specialties/'+slug,
  match:()=>false, verify:terms, zh:'新加坡中央医院 · '+name, en:'Singapore General Hospital · '+slug,
})

// This evidence belongs only to an expressly named overseas comparator.
// It is never a resource for ranking China, a domestic fee or a treatment.
const singaporeSources={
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
export const comparisonSources={...singaporeSources,...foreignVisitSources}
export type ComparisonSource=keyof typeof comparisonSources
export type ComparisonClinic=Exclude<keyof typeof singaporeSources,'sgSpecialist'>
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
  if(foreignVisitSource(id))return verifiedVisitPage(id,page)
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
  if(!r?.aning?.world?.routes?.length || !r.aning.budget || triageOnly(r.aning.budget))return
  const {text:request,request:detail,selected}=submittedVisit(r,input)
  if((r.aning.budget.scoreBasis && 'status' in r.aning.budget.scoreBasis && r.aning.budget.scoreBasis.status==='urgent') ||
    provider.test(detail) || /指定|只考虑|第二意见|远程|复诊|second opinion|telehealth|follow.up|remote|segunda opinião|pendapat kedua|opini kedua|susulan/iu.test(detail))return
  if(/家族史|否认|排除|阴性病史|family history|negative for|ruled out|histórico familiar|riwayat keluarga|sejarah keluarga/i.test(request))return
  if(!request || paediatricRequest(input?.dateOfBirth,request) || differentProvider.test(request))return
  const matches=indications.filter(([,pattern])=>pattern.test(request))
  if(matches.length!==1)return
  const [clinic,pattern]=matches[0]
  const subject=[r.disease,r.aning.budget.disease].join(' ')
  if(indications.some(([other,topic])=>other!==clinic && topic.test(subject)))return
  // A disease selection without a complaint can produce a symptom-oriented
  // title. It still needs independent agreement with the proposed specialty.
  return pattern.test(subject) || (selected && pattern.test(selected) &&
    clinic==='sgBreast' && /乳腺|breast|payudara|mama\b/i.test(r.aning.budget.standard)) ? clinic : undefined
}

// A stored comparison row alone cannot establish the issuer, effective
// period, units or payer. Rebind prices only from current scope-checked sources.
// Matching the currency or having the same method name is insufficient.
export function resetForeignQuotes(r:GeneratedReport){
  const rows=r?.aning?.world?.routes
  if(!Array.isArray(rows))return
  for(const [i,row] of rows.entries()){
    if(!row || marketCurrency(row.country || '')==='CNY' || /^(中国|China|Tiongkok|Cina|🇨🇳)/i.test(row.country || ''))continue
    row.local=row.usd=null
    row.priceComparable=false
    if(row.scores?.length)row.scores[0]=null
    if(r.countries?.[i])r.countries[i].fee='—'
  }
}

export function requestedComparisons(raw:unknown,input?:ArchiveIntake):(ComparisonSource|Guide)[] {
  const clinic=comparisonClinic(raw,input)
  const r=raw as GeneratedReport
  const ids=new Set<ComparisonSource|Guide>()
  if(!r?.aning?.world?.routes || !r.aning.budget || triageOnly(r.aning.budget))return []
  for(const row of r.aning.world.routes.slice(2)){
    const guide=guideFor(unpricedMarket(row))
    if(guide)ids.add(guide)
  }
  if(!clinic)return [...ids]
  if(r.aning.world.routes.some((row,i)=>i>=2 && singapore(unpricedMarket(row)) && singleVisit(r,i))) {
    ids.add('sgSpecialist')
    ids.add(clinic)
  }
  if(clinic==='sgBreast' && singleVisitBudget(r.aning.budget)) {
    for(const rawRow of r.aning.world.routes.slice(2)) {
      const row=unpricedMarket(rawRow)
      if(hasVisitMarket(row.currency) && marketCurrency(row.country)===row.currency && !row.local && !row.usd &&
        simpleVisitLabel(row.method))for(const id of visitMarkets[row.currency])ids.add(id)
    }
  }
  return [...ids]
}

export function currentComparison(id:ComparisonSource,sources:Ref[],now=Date.now()){
  const applicable=sources.filter(x=>x.id===id)
  if(applicable.length!==1)return false
  const [ref]=applicable
  const elapsed=now-Date.parse(ref.checkedAt)
  return ref.url===comparisonSources[id].url && /^[a-f0-9]{64}$/i.test(ref.digest) &&
    ref.summary===comparisonSources[id].zh && elapsed>=0
}

// Admit one first visit only. "Assessment" on its own is not enough: the
// charge might include new imaging, sampling, a panel or case preparation.
const provider=/医院|诊所|医疗中心|hospital|clinic(?!al)|centre|center|klinik|clínica|rumah sakit|医院集团|\bNHS\b/iu
function singleVisit(r:GeneratedReport,index:number) {
  const {budget:b,world:w}=r.aning
  const row=w.routes[index] && unpricedMarket(w.routes[index])
  if(!row || row.local || row.usd || marketCurrency(row.country)!==row.currency)return false
  const method=row.method.replace(/^(?:Singapore General Hospital|新加坡中央医院)\s*·\s*/i,'')
  if(!simpleVisitLabel(method) || provider.test(method) ||
    differentProvider.test(method+' '+row.tech) ||
    /(?:\b[A-Z][a-z]+\s(?:Hospital|Clinic|Centre|Center)\b|[\u4e00-\u9fa5]{2,8}(?:大学附属|人民)医院)/u.test(row.tech))return false
  if(index%2===1 && w.routes[index-1]?.country===row.country){
    return !b.singlePlan && b.alternativeBasis==='independent' && recordsVisit(b) && simpleVisitLabel(b.alternative)
  }
  return !!r.aning.pricing?.visitExample || singleVisitBudget(b)
}
function diagnosticIntake(r:GeneratedReport,input?:ArchiveIntake){
  const {request}=submittedVisit(r,input)
  const context=[request,r.disease,r.aning.budget.disease].join(' ')
    .replace(/(?:未|待|尚未)(?:病理)?确诊|(?:not (?:yet )?|un)confirmed|not diagnosed|未分期|待分期|分期.{0,2}待确认/giu,'')
  return input?.gender!=='male' &&
    !/确诊|转移|复发|术后|男性|[零一二三四0-4ⅠⅡⅢⅣ]期|(?:stage|staging|estádio|estadiamento|stadium|peringkat)\s*(?:[0-4]|[iv]+)\b|\bmale\b|confirmed|diagnosed|metasta|recurrent|masculino|diagnosticad|kambuh|lelaki|pria|telah disahkan|sudah didiagnosis/iu.test(context)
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
    delete row.accessExample
    if(i>=2)row.currency=unpricedMarket(row).currency
    const guide=i>=2 && guideFor(row)
    if(guide){
      const matches=sources.filter(s=>s.id===guide)
      if(matches.length===1 && matches[0].url===accessMarkets[guide].url &&
        matches[0].summary===accessMarkets[guide].zh && isPublishedGuide(guide,matches[0]))
        row.accessExample=describeMarket(guide,lang)
    }
    if(i<2 || (!row.visitQuote && (!singapore(row)||row.method!==method)))continue
    if(row.visitQuote || row.method===method)row.method=i%2===1 ? r.aning.budget.alternative : r.aning.budget.standard
    delete row.visitQuote
    row.local=row.usd=null
    row.priceComparable=false
    const country=r.countries?.[i]
    if(country?.name===row.country)country.fee='—'
  }
  const clinic=comparisonClinic(r,input)
  if(!clinic)return
  if(clinic==='sgBreast')addClinicExamples(r,lang,sources,input)
  if(!currentComparison('sgSpecialist',sources) || !currentComparison(clinic,sources))return
  const slots=w.routes.map((_,index)=>index).filter(i=>i>=2 && singapore(w.routes[i]) && singleVisit(r,i))
  if(slots.length!==1 || w.routes.some(v=>singapore(v) && simpleVisitLabel(v.method) && v.local))return
  const i=slots[0], row=w.routes[i]
  row.method=method
  row.visitQuote={facility:tx('新加坡中央医院','Singapore General Hospital','Singapore General Hospital',
    'Singapore General Hospital','Singapore General Hospital'),scope:'consultation'}
  row.wait=tx('按非居民身份预约专科初诊。','Book as a non-resident for the first visit.',
    'Agende como não residente.','Daftar untuk konsultasi awal sebagai nonresiden.','Tempah sebagai bukan pemastautin.')
  row.experience=tx('含消费税，医生级别决定诊查费。','Includes GST. Fees vary by specialist grade.',
    'Inclui imposto. O valor depende da categoria do especialista.',
    'Termasuk pajak. Tarif tergantung jenjang dokter.','Termasuk cukai. Caj bergantung pada gred pakar.')
  row.outcome=tx('先讨论现有资料能否解答你的问题，新检查另计。','Review what existing results can answer. New tests are extra.',
    'Discuta o que os resultados já mostram. Novos exames à parte.',
    'Bahas informasi yang sudah ada. Tes baru dikenakan biaya terpisah.',
    'Bincangkan hasil yang ada. Ujian baharu dicaj berasingan.')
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

// Each clinic supplies an independent first-visit example, never a fee for the
// patient's requested hospital, a different specialty or a conditional work-up.
function addClinicExamples(r:GeneratedReport,lang:PatientLanguage,sources:Ref[],input?:ArchiveIntake){
  const {budget:b,world:w}=r.aning
  if(!r.aning.pricing?.visitExample && !singleVisitBudget(b))return
  const {request}=submittedVisit(r,input)
  if(/指定|只考虑|医院|诊所|医疗中心|第二意见|远程|会诊|复诊|术后|乳腺内科|肿瘤内科|放疗|化疗|hospital|clinic|center|centre|second opinion|remote|post.op|follow.up|radiotherap|chemotherap|onkologi medis|oncologia clínica|segunda opinião|pendapat kedua/iu.test(request))return
  for(const [i,row] of w.routes.entries()){
    const currency=row.currency
    if(i<2 || i%2===1 || !hasVisitMarket(currency) || marketCurrency(row.country)!==currency ||
        !singleVisit(r,i) ||
        !visitMarkets[currency].every(id=>currentComparison(id,sources)))continue
    if(currency==='JPY' && !diagnosticIntake(r,input))continue
    const {value,...offer}=visitOffer(currency,lang)
    Object.assign(row,offer)
    row.local=[value,value]
    row.usd=convertUsd(row.local,currency,reportExchange(r.aning.pricing?.exchange))
    row.priceComparable=false
    row.days=null
    row.scores=[null,null,null,null,null]
    const c=r.countries?.[i]
    if(c?.name===row.country){
      c.fee=currency+' '+value+(row.visitQuote?.from?'+':'')
      c.tech=row.tech
      c.wait=row.wait
      c.service=row.experience
      c.prognosis=row.outcome
    }
  }
}

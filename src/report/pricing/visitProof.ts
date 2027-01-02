import {createHash} from 'node:crypto'
import {visible} from './projects.js'
import type {Evidence} from './catalog.js'

type Ref=NonNullable<Evidence['references']>[number]
const clinicPage=(url:string,zh:string,en:string,verify:string[])=>({url,zh,en,verify,match:()=>false})

// Verify both the billing page and the provider's specialty. A first-visit
// floor, a consultation with planning, and a diagnostic intake are distinct.
export const foreignVisitSources = {
  elginVisit:clinicPage('https://advancedsurgerywellness.com/flat-fee-pricing-self-pay-services/',
    '美国埃尔金外科新患者自费评估，含查看影像及拟订计划','Elgin new patient surgical evaluation, imaging review and planning',
    ['AdvancedSurgery&Wellness','flat-feecashprices','professionalservicerenderedinouroffice']),
  elginBreast:clinicPage('https://advancedsurgerywellness.com/services/elgin-breast-disorders-treatment-surgeon/',
    '美国埃尔金乳腺外科服务','Elgin breast surgery service',
    ['ElginBreast','BreastCancerSurgerySurgeon','breastdisordersincludingbreastcancer','AdvancedSurgeryWellness']),
  welbeckBreast:clinicPage('https://welbeck.com/find-a-specialist/miss-christina-choy',
    '伦敦维尔贝克成人乳腺外科初诊起价，30 分钟','Welbeck adult breast surgery appointment, initial 30-minute self-pay minimum',
    ['ChristinaChoy','ReconstructiveBreastSurgeon','breastcancersurgery','1WelbeckStreet,London']),
  rireVisit:clinicPage('https://www.rire-womensclinic.com/price/',
    '东京东新宿女性门诊，含税自费初诊，不含检查或第二意见','Tokyo Rire initial self-pay visit including tax, excluding tests and second opinions',
    ['東新宿Rire乳腺・婦人科','本ページの料金内容は、全て自費診療の価格になります',
      'セカンドオピニオン/30分ごと']),
  rireBreast:clinicPage('https://www.rire-womensclinic.com/information/',
    '东京东新宿乳腺外科初步检查及转诊','Tokyo Rire breast assessment and onward referral',
    ['東新宿Rire乳腺・婦人科','当院の乳腺外科','乳がん検診・人間ドックで異常','治療が必要な場合は適切な連携医療機関へ速やかにご紹介']),
}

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


// These expressions identify the payer, purchase, column order and units.
// Numerical values come exclusively from the issuer's current publication.
// Neither a document title nor a plausible price can stand in for the row.
const selectors={
  elginVisit:/OfficeConsultations:NewPatientEvaluation\$([1-9]\d{0,5}(?:\.\d{2})?)Comprehensivesurgicalconsultation,reviewofimaging,andtreatmentplanningEstablishedPatientFollow-up\$[1-9]\d{0,5}(?:\.\d{2})?(?![\d.,])/i,
  welbeckBreast:/InitialConsultation\(18\+\)Self-payavailablefrom£([1-9]\d{0,5}(?:\.\d{2})?)Healthinsurance30minsconsultationFollow-upConsultation/i,
  rireVisit:/診察料項目料金（税込）初診料（自費）([1-9]\d{0,2}(?:,\d{3}){1,2}|[1-9]\d{0,6})円再診料（自費）(?:[1-9]\d{0,2}(?:,\d{3}){1,2}|[1-9]\d{0,6})円/u,
  sgSpecialist:/Non-ResidentConsultationBy:FirstConsultationRepeatConsultationSeniorConsultant\$([1-9]\d{0,5}\.\d{2})\$([1-9]\d{0,5}\.\d{2})Consultant\$([1-9]\d{0,5}\.\d{2})\$([1-9]\d{0,5}\.\d{2})AssociateConsultant\/Registrar\$([1-9]\d{0,5}\.\d{2})\$([1-9]\d{0,5}\.\d{2})Updatedasof(\d{1,2})([a-z]{3})(20\d\d)NoteForprivate&non-residents,chargesareinclusiveofGST/i,
}
type Table=keyof typeof selectors
const labels:Record<Table,string>={
  elginVisit:'newpatientevaluation$',welbeckBreast:'initialconsultation(18+)self-pay',
  rireVisit:'初診料（自費）',sgSpecialist:'non-residentconsultationby:',
}
export const isVisitTable=(id:string):id is Table=>Object.hasOwn(selectors,id)
type Cost=[number,number]
function amount(id:Table,statement:string,checkedAt:string):Cost|undefined{
  const m=statement.match(selectors[id])
  if(!m||m[0]!==statement)return
  if(id!=='sgSpecialist'){
    const v=Number(m[1].replace(/,/g,''))
    return [v,v]
  }
  // The table is for three specified grades. Reject moved/missing columns,
  // an inconsistent ordering, malformed dates and future fee revisions.
  const month='jan feb mar apr may jun jul aug sep oct nov dec'.split(' ').indexOf(m[8].toLowerCase())
  const start=Date.UTC(Number(m[9]),month,Number(m[7]))
  if(month<0||new Date(start).getUTCMonth()!==month||start>Date.parse(checkedAt)+28800000)return
  const [a,x,b,y,c,z]=m.slice(1,7).map(Number)
  if(!(a>=b&&b>=c&&x>=y&&y>=z&&a>x&&b>y&&c>z))return
  return [c,a]
}
const sha=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
const signature=(id:Table,s:string)=>sha(['first-visit-v1',id,comparisonSources[id].url,s])
export function readVisitEvidence(id:ComparisonSource,html:string,checkedAt:string,sourceDigest:string){
  if(!/^[a-f0-9]{64}$/i.test(sourceDigest)||!Number.isFinite(Date.parse(checkedAt)))return
  const page=visible(html).replace(/[\s\u200b\uFEFF]/gu,'')
  const body=page.toLowerCase()
  if(/pricesrevised|newpricing|feeswillchange|surcharge|superseded|withdra(?:wn|wal)|nolongervalid|additionalcharge|exclud(?:es|ing)gst|料金改定|価格改定|料金変更|料金が変更|外国人加算/iu.test(body)&&id!=='sgSpecialist')return
  const sg=id.startsWith('sg')
  if(sg&&!body.includes('singaporegeneralhospital'))return
  const {verify,url,zh:summary,en:summaryEn}=comparisonSources[id]
  if(!verify.every(v=>body.includes(v.replace(/\s/g,'').toLowerCase())))return
  const base={id,url,summary,summaryEn,checkedAt}
  if(!isVisitTable(id))return {...base,digest:sourceDigest}
  let rates=page
  if(id==='sgSpecialist'){
    const parts=page.split('SpecialistConsultationCharges')
    if(parts.length!==2)return
    rates=parts[1].split('EmergencyDepartmentAttendanceFee')[0]
    if(!rates.split('Non-ResidentConsultation')[0].includes('PrivatePatient')||
      /surcharge|superseded|withdra(?:wn|wal)|nolongervalid|pricesrevised|additionalcharge|exclud(?:es|ing)gst/i.test(rates))return
  }
  if(body.split(labels[id]).length!==2)return
  const raw=rates.match(selectors[id])?.[0]
  if(!raw||!amount(id,raw,checkedAt))return
  const priceStatement=JSON.stringify([sourceDigest,raw])
  return {...base,priceStatement,digest:signature(id,priceStatement)}
}
export function verifyComparisonSource(id:ComparisonSource,html:string){
  return !!readVisitEvidence(id,html,new Date().toISOString(),sha(html))
}
// The collector binds the exact visible row and original page fingerprint
// to its source. Reparse this evidence on every read, including old reports.
export function reportedRate(ref:Ref|undefined):Cost|undefined{
  if(!ref||!isVisitTable(ref.id)||!ref.priceStatement)return
  const {id,priceStatement,checkedAt}=ref
  if(ref.url!==comparisonSources[id].url||ref.summary!==comparisonSources[id].zh||
    ref.summaryEn!==comparisonSources[id].en||!Number.isFinite(Date.parse(checkedAt))||
    Date.parse(checkedAt)>Date.now()||signature(id,priceStatement)!==ref.digest)return
  try{
    const v=JSON.parse(priceStatement)
    if(Array.isArray(v)&&v.length===2&&/^[a-f0-9]{64}$/i.test(v[0])&&typeof v[1]==='string')
      return amount(id,v[1],checkedAt)
  }catch{return}
}

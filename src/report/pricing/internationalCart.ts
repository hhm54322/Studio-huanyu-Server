import { createHash } from 'node:crypto'
import { publicDocument } from './publicDocument.js'
import { visible } from './projects.js'
import type { Evidence } from './catalog.js'

// The centre uses a separate web origin. Establish that relationship from
// the hospital itself on every refresh, without following arbitrary links.
export const referringPage = 'https://www.suhhealth.com/featureDetail/2223/'
const centre = 'https://cartcelltherapychina.com/'
export const internationalCourse = {
  url:centre+'costs',
  // Selected by indication, institution and episode, never by drug name
  // alone. The general term matcher cannot attach a price to another centre.
  match:(_text:string)=>false,
  verify:['SinoUnitedHealth','2+21','Packagetotal','Pricesasof'],
  zh:'上海曜影医院国际患者 CAR-T 套餐。含制剂和两次住院医疗服务，须经个案评估。',
  en:'Shanghai SinoUnited Hospital, international CAR-T package. Product and medical services for two admissions, subject to assessment.',
}
const sha=(s:string)=>createHash('sha256').update(s).digest('hex')
const review={
  // Freeze scope, eligibility, inclusions, exclusions and payment terms.
  // Monetary amounts and issue month are read afresh, never defaulted.
  scope:'c949ca2e40cb6312938917a6475ad50bbef0555630dd3a90d4fb96673eae9d6b',
  itinerary:'736879a8312f8478a537e3762c3fb2b77e7566658d2770844f9aa600d6f42e94',
}
type Source=NonNullable<Evidence['references']>[number]
export type CourseOffer=NonNullable<Source['courseOffer']>
const months='January February March April May June July August September October November December'.split(' ')
// Changes to the centre's intake rules require a new review. A successful
// lookup of the price page alone must never qualify a clinical indication.
export const criteriaPage=centre+'eligibility'
const criteria=[
  'ConfirmedrelapsedorrefractoryB-cellmalignancy,orrelapsedorrefractorymultiplemyeloma.',
  'lymphoma&leukemiaAtleasttwopriorlinesofsystemictherapy.',
  'multiplemyelomaThreeormorepriorlines,includingaproteasomeinhibitorandanimmunomodulatoryagent.',
  'ECOG0–1generallyrequiredAge16andover.',
  'Refractoryfollicularlymphoma,orfollicularlymphomathathasrelapsedwithin24months,afteratleasttwopriorlinesofsystemictherapy.',
  "MantlecelllymphomaAtleasttwopriorlinesofsystemictherapy,includingaBruton'styrosinekinase(BTK)inhibitor",
  'DLBCL','B-ALL','PMBCL','Freeremoteassessment',
]
// Each treatment needs a clinical page pointing to this centre's cost
// page. A site-wide menu link, or a match on "lymphoma", is insufficient.
const routes={
  ball:['b-all','TherapieshereCNCT19·Puzo-cel','foradultswithrelapsedorrefractoryB-cellacutelymphoblasticleukemia.'],
  dlbcl:['dlbcl','TherapieshereFourCD19CAR-T','ConfirmedrelapsedorrefractorylargeB-celllymphoma,includingDLBCL.',
    'Atleasttwopriorlinesofsystemictherapy.'],
  fl:['follicular-lymphoma','Confirmedrelapsedorrefractoryfollicularlymphoma.',
    'Refractoryfollicularlymphoma,orfollicularlymphomathathasrelapsedwithin24months,afteratleasttwopriorlinesofsystemictherapy.'],
  mcl:['mantle-cell-lymphoma','Confirmedrelapsedorrefractorymantlecelllymphoma.',
    "Atleasttwopriorlinesofsystemictherapy,includingaBruton'styrosinekinase(BTK)inhibitor."],
  myeloma:['multiple-myeloma','TherapieshereEqu-cel·Zevor-cel','Confirmedrelapsedorrefractorymultiplemyeloma.'],
} as const
type Route=keyof typeof routes
type Proof=NonNullable<CourseOffer['pathways']>[number]
const conditions=Object.keys(routes) as Route[]
const routeUrl=(k:Route)=>centre+'conditions/'+routes[k][0]
const priceLink='pricing,livesontheCostspageasasinglesourceoftruth.'
const stages='SinoUnitedoffersCAR-Tasanall-inclusive“2+21”package'
const quoteTerms='Throughafreeremoteassessment,eligiblepatientsreceiveawritten,itemizedquotebeforetheytravel.'
export const criteriaVersion=sha(JSON.stringify([criteriaPage,...criteria,quoteTerms,stages,priceLink]))
const routeDigest=(k:Route)=>sha(JSON.stringify([criteriaVersion,routeUrl(k),routes[k],internationalCourse.url]))
export function validatePathway(k:Route,doc:string,checkedAt:string):Proof|undefined{
  const html=doc.replace(/<!--[\s\S]*?-->|<(script|style|template)\b[^>]*>[\s\S]*?<\/\1>/gi,' ')
  const text=visible(html).replace(/\s/g,'').replaceAll('’',"'")
  if(![...routes[k].slice(1),stages,priceLink].every(s=>text.includes(s))||
    /(?:nolonger(?:available|applies|offered)|withdrawn|package(?:is)?suspended)/i.test(text))return
  const link=[...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)].some(([,attrs,body])=>
    ['/costs',internationalCourse.url].includes(attrs.match(/\shref\s*=\s*["']([^"']+)["']/i)?.[1]??'')&&
      /see what[’']s included/i.test(visible(body)))
  if(!link||!(Date.parse(checkedAt)<=Date.now()))return
  return {disease:k,url:routeUrl(k),checkedAt,digest:routeDigest(k)}
}
export function coversPathway(offer:CourseOffer,disease:string){
  const rows=offer.pathways?.filter(r=>r.disease===disease)
  if(rows?.length!==1)return false
  const r=rows[0]
  return conditions.includes(r.disease)&&r.url===routeUrl(r.disease)&&r.digest===routeDigest(r.disease)&&
    Date.parse(r.checkedAt)<=Date.now()
}

export function verifiedCriteria(doc:string){
  const page=visible(doc).replace(/\s/g,'').replaceAll('’',"'")
  return criteria.every(s=>page.includes(s))
}
export function offerDigest(o:CourseOffer){
  return sha(JSON.stringify([referringPage,internationalCourse.url,review.scope,o.eligibility,
    o.reviewDays,o.pathways?.map(p=>[p.disease,p.url,p.digest]),o.published,o.total,o.product,o.admissions,o.deposit,
    o.journey ? [centre+'journey',review.itinerary] : null,...(o.payment?[[o.payment.url,o.payment.digest]]:[])]))
}
function validOffer(o:CourseOffer,checkedAt:string){
  const checked=Date.parse(checkedAt)
  if(!Number.isFinite(checked) || checked>Date.now() || typeof o.journey!=='boolean' ||
     !/^\d{4}-(0[1-9]|1[0-2])$/.test(o.published) || o.published<'2026-11' ||
     o.published>new Date(checked+8*3600000).toISOString().slice(0,7))return false
  if(o.reviewDays&&(!Array.isArray(o.reviewDays)||o.reviewDays.length!==2||
    o.reviewDays.some(v=>!Number.isSafeInteger(v)||v<1)||o.reviewDays[1]<o.reviewDays[0]))return false
  if(o.pathways&&(!Array.isArray(o.pathways)||o.pathways.some(r=>!r||!coversPathway(o,r.disease))))return false
  if(!Array.isArray(o.total) || !Array.isArray(o.product) || o.total.length!==2 || o.product.length!==2 ||
     ![...o.total,...o.product,o.admissions,o.deposit].every(x=>Number.isSafeInteger(x)&&x>0))return false
  // The deposit is credited towards the bill. It is never an extra component.
  return o.product[0]<=o.product[1] && o.deposit<=o.total[0] &&
    o.total.every((amount,i)=>amount===o.product[i]+o.admissions)
}
export function reviewedPackage(record:Source){
  const offer=record.courseOffer
  if(record.id==='shSinoCourse' && record.url===internationalCourse.url && offer && offer.eligibility===criteriaVersion &&
     record.summary===internationalCourse.zh && record.summaryEn===internationalCourse.en &&
     validOffer(offer,record.checkedAt) && record.digest===offerDigest(offer))return offer
}

// A published package is indivisible. Match the original institution,
// currency, both items and both endpoints again before exempting the
// product from the unverified-drug check. A partial or tampered match
// cannot be used to price even one component at a different hospital.
export const courseSource='shSinoCourse'
export function courseLabels(locale:'zh'|'en'){
  return locale==='zh' ? {
    centre:'上海曜影医院',
    service:'上海曜影医院国际患者 CAR-T 治疗套餐',
    product:'CAR-T 细胞制剂（一人份）',
    admission:'细胞采集、回输及观察（两次住院医疗服务）',
  } : {
    centre:'Shanghai SinoUnited Hospital',
    service:'Shanghai SinoUnited Hospital CAR-T package for international patients',
    product:'CAR-T cell product for one patient',
    admission:'Collection, infusion and monitoring across both hospital stays',
  }
}
export function hasCourseReceipt(
  b:{standard:string;medical:{item:string;cny:readonly number[]|null;billing?:string}[]},
  e:Pick<Evidence,'references'|'budgetBasis'>|undefined,
  locale?:string,
){
  if(!locale)locale=b.standard===courseLabels('zh').service?'zh':'en'
  if(locale!=='zh'&&locale!=='en')return false
  if(e?.budgetBasis?.kind!=='posted'||e.budgetBasis.source!==courseSource)return false
  const [ref,duplicate]=(e.references||[]).filter(x=>x.id===courseSource)
  if(!ref||duplicate||ref.digest!==e.budgetBasis.digest)return false
  const quote=reviewedPackage(ref)
  const names=courseLabels(locale)
  if(!quote||b.standard!==names.service||b.medical.length!==2||b.medical.some(r=>r.billing!=='separate'))return false
  const product=b.medical.find(r=>r.item===names.product)?.cny
  const visits=b.medical.find(r=>r.item===names.admission)?.cny
  return !!(product&&visits&&product.length===2&&visits.length===2&&
    quote.total.every((v,i)=>product[i]===quote.product[i]&&visits[i]===quote.admissions&&
      v===product[i]+visits[i]))
}
// Parse amounts in document order. They are usable only after the caller
// validates the entire surrounding text, including all five field labels.
export function courseFields(terms:string,checkedAt:string,journey:boolean){
  const slots:number[][]=[]
  const dates:string[]=[]
  const scope=terms
    .replace(/RMB([1-9]\d{0,2}(?:,\d{3})+(?:to[1-9]\d{0,2}(?:,\d{3})+)?)/g,(_,amounts:string)=>{
      slots.push(amounts.split('to').map(n=>Number(n.replaceAll(',',''))))
      return 'RMB{price}'
    })
    .replace(/Pricesasof([A-Za-z]+)(\d{4})\./g,(_,month:string,year:string)=>{
      dates.push(year+'-'+String(months.indexOf(month)+1).padStart(2,'0'))
      return 'Pricesasof{month}.'
    })
    .replace(/©20\d{2}SinoUnited/,'©{year}SinoUnited')
  if(slots.map(s=>s.length).join()!=='2,2,1,2,1' || dates.length!==1)return
  const [display,product,admissions,total,deposit]=slots
  if(!total.every((v,i)=>v===display[i]))return
  const offer:CourseOffer={published:dates[0],product:[product[0],product[1]],admissions:admissions[0],
    total:[total[0],total[1]],deposit:deposit[0],journey}
  if(validOffer(offer,checkedAt))return {offer,scope:sha(scope)}
}
export function linkedByHospital(doc:string){
  const source=doc.replace(/<!--[\s\S]*?-->|<(script|style|template)\b[^>]*>[\s\S]*?<\/\1>/gi,' ')
  return /CAR-T Cell Therapy Center/i.test(visible(source)) &&
    [...source.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)].some(([,attrs,body])=>
      attrs.match(/\shref\s*=\s*["']([^"']+)["']/i)?.[1]===centre &&
      /^SinoUnited Health['’]s CAR-T Cell Therapy Center$/i.test(visible(body)))
}
export async function readInternationalCourse(get=publicDocument):Promise<Source|null>{
  const {url,zh,en}=internationalCourse
  const [hospital,price,eligibility,journey,payment,paths]=await Promise.all([
    get(referringPage),get(url),get(criteriaPage),get(centre+'journey').catch(()=>null),
    get(paymentPage).catch(()=>null),
    Promise.all(conditions.map(async k=>{
      const row=await get(routeUrl(k)).catch(()=>null)
      return row&&validatePathway(k,row.doc,row.checkedAt)
    })),
  ])
  if(!linkedByHospital(hospital.doc)||!verifiedCriteria(eligibility.doc))return null
  const terms=visible(price.doc).replace(/\s/g,'')
  if(!terms.includes(quoteTerms)||!internationalCourse.verify.every(term=>terms.includes(term)))return null
  const matches=!!journey && sha(visible(journey.doc).replace(/\s/g,''))===review.itinerary
  const dates=[hospital.checkedAt,price.checkedAt,eligibility.checkedAt,...(matches?[journey.checkedAt]:[])]
  if(dates.some(t=>!Number.isFinite(Date.parse(t)) || Date.parse(t)>Date.now()))return null
  const checkedAt=dates.sort()[0],fields=courseFields(terms,checkedAt,matches)
  if(!fields || fields.scope!==review.scope)return null
  fields.offer.eligibility=criteriaVersion
  if(payment)fields.offer.payment=paymentProof(payment,terms)
  fields.offer.pathways=paths.filter((row):row is Proof=>!!row)
  const timing=/Recordsreviewtakes(\d+)[–-](\d+)days\.Remote·free/i.exec(visible(eligibility.doc).replace(/\s/g,''))
  if(timing&&Number(timing[1])>0&&Number(timing[2])>=Number(timing[1]))
    fields.offer.reviewDays=[Number(timing[1]),Number(timing[2])]
  return {id:'shSinoCourse',url,checkedAt,digest:offerDigest(fields.offer),courseOffer:fields.offer,summary:zh,summaryEn:en}
}

const paymentPage=centre+'refund-policy'
const installments=[
  'ThispolicyappliestoCART-celltherapyatSinoUnitedHealth.',
  'Paymentismadeintwoinstallments,',
  'DepositReceivedinfullbeforecellcollection.',
  'RemainingbalanceSettledbeforeadmissionforcellinfusion.',
  'Ifcellcollectiondoesnotproceed,yourdepositisfullyrefundable—lessthecostofanytestsalreadycompleted',
]
const paymentDigest=sha(JSON.stringify([paymentPage,installments,review.scope]))
export function paymentProof(page:{doc:string;checkedAt:string},terms:string){
  const text=visible(page.doc).replace(/\s/g,'')
  if(!installments.every(s=>text.includes(s))||/withdrawn|superseded|nonrefundable|non-refundable/i.test(text)||
    !terms.includes('Itcountstowardyourpackagetotal.')||
    !(Date.parse(page.checkedAt)<=Date.now()))return
  return {url:paymentPage,checkedAt:page.checkedAt,digest:paymentDigest}
}

// A payment milestone is a credit, not a second medical line. Only the
// same institution's dated, reconciled package may support a balance.
export function paymentExample(ref:Source) {
  const offer=reviewedPackage(ref)
  const proof=offer?.payment
  if(!offer||!proof||proof.url!==paymentPage||proof.digest!==paymentDigest||
    !(Date.parse(proof.checkedAt)<=Date.now())||
    offer.deposit>=offer.total[0])return
  const balance=offer.total.map(v=>v-offer.deposit) as [number,number]
  return {offer,balance}
}

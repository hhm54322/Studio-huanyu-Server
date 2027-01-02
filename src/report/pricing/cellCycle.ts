import {createHash} from 'node:crypto'
import type {Evidence} from './catalog.js'
import {visible} from './projects.js'
import {appliesToInfusion,relmaRate} from './relmaNotice.js'

type Ref=NonNullable<Evidence['references']>[number]
type Scenario=NonNullable<Ref['cycleEstimate']>
export const cycleSource = 'relmaCycle'
export const cycleGuide = {
  url:'https://www.chinamedical.care/guide/car-t-treatment-cost-china',
  // Never hand a planning range to the item price matcher, a hospital
  // cost card, the score or the model as a billable component.
  match:(_text:string)=>false,
  verify:['Carteyva','internationalself-paybillingpolicy','fullmedicalcycle'],
  zh:'国际患者自费规划，成人 B 细胞淋巴瘤采用瑞基奥仑赛时的一次医疗疗程估算。非医院报价。',
  en:'One self-pay medical cycle with relma-cel for adult B-cell lymphoma. Planning only, no hospital quote.',
}
const stages=['Work-up,imaging&apheresis','Lymphodepletion&infusion','Inpatientstay&routinelabs',
  'CRS/ICANS&supportivecare','Pre-departurefollow-up','Non-medicaltravel&lodging']
const signature=(c:Scenario)=>createHash('sha256').update(JSON.stringify([
  cycleGuide.url,stages,c.product,c.scope,c.published,c.effective,c.listedCny,c.total,
])).digest('hex')
const valid=(date:string)=>/^\d{4}-\d\d-\d\d$/.test(date)&&Number.isFinite(Date.parse(date))&&
  new Date(date).toISOString().slice(0,10)===date

export function verifiedCycle(r:Ref){
  const c=r.cycleEstimate
  if(r.id!==cycleSource||r.url!==cycleGuide.url||!c||c.scope!=='international-self-pay-medical-cycle'||
     c.product!=='relma-cel'||!valid(c.published)||!valid(c.effective)||
     !(Date.parse(r.checkedAt)<=Date.now())||Date.parse(c.published)>Date.parse(r.checkedAt)||
     !Array.isArray(c.total)||c.total.length!==2||
     ![c.listedCny,...c.total].every(n=>Number.isSafeInteger(n)&&n>0)||
     c.total[0]<=c.listedCny||c.total[1]<c.total[0]||signature(c)!==r.digest)return
  return c
}

// Both the lead and the product-specific section must describe the same
// complete cycle. Never sum the stage table: ranges there mix products
// and some rows are contingent, overlapping or non-medical.
export function readCycleGuide(doc:string,checkedAt:string):Ref|null{
  const page=visible(doc).replace(/[\s\u00ad]/g,'').replace(/[–—‑]/g,'-').replaceAll('’',"'")
  if(!cycleGuide.verify.every(v=>page.includes(v))||
    !stages.every(v=>page.includes(v))||!page.includes('CAR-Tcellproduct')||
    /(?:withdrawn|superseded|no(?:t|longer)valid|drugonlyestimate|excluding(?:the)?(?:drug|cellproduct|hospitalisation))/i.test(page))return null
  const publication=[...page.matchAll(/Updated(20\d\d-\d\d-\d\d)/g)]
  if(publication.length!==1)return null
  const primary=[...page.matchAll(/effective(\d{1,2}[A-Za-z]+20\d\d)\),relmacabtageneautoleucel\(Carteyva\)lowereditslisteddrugpricetoRMB(\d{1,3}(?:,\d{3})+);foreligibleself-paycases,anillustrativefullmedicalcourseisroughlyRMB(\d{1,3}(?:,\d{3})+)-(\d{1,3}(?:,\d{3})+)\(approx\.USD[^)]{1,36}\),subjecttohospitalconfirmation\./gi)]
  const detail=[...page.matchAll(/Relmacabtageneautoleucel\(Carteyva,CD19B-celllymphomas\):Following[^()]{1,92}\(effective(\d{1,2}[A-Za-z]+20\d\d)\),thelisteddrugpricedroppedtoRMB(\d{1,3}(?:,\d{3})+)\(approx\.USD[^)]{1,36}\)\.Keepinghospitalcareestimatesconstant,anillustrativefullmedicalcycleisroughlyRMB(\d{1,3}(?:,\d{3})+)-(\d{1,3}(?:,\d{3})+)\(approx\.USD[^)]{1,36}\),subjecttoeachhospital'sinternationalself-paybillingpolicy\./gi)]
  if(primary.length!==1||detail.length!==1||primary[0].slice(1).some((v,i)=>v!==detail[0][i+1]))return null
  const date=/^(\d{1,2})([A-Za-z]+)(20\d\d)$/.exec(primary[0][1])
  if(!date)return null
  const month='January February March April May June July August September October November December'.split(' ').indexOf(date[2])+1
  const effective=date[3]+'-'+String(month).padStart(2,'0')+'-'+date[1].padStart(2,'0')
  const [listedCny,low,high]=primary[0].slice(2).map(x=>Number(x.replaceAll(',','')))
  const cycleEstimate:Scenario={product:'relma-cel',scope:'international-self-pay-medical-cycle',
    published:publication[0][1],effective,listedCny,total:[low,high]}
  const row:Ref={id:cycleSource,url:cycleGuide.url,checkedAt,digest:signature(cycleEstimate),
    summary:cycleGuide.zh,summaryEn:cycleGuide.en,cycleEstimate}
  return verifiedCycle(row)?row:null
}

// A hospital bulletin verifies international access and the effective
// infusion date only. Its approximate drug fee is never a summand.
export function internationalCycle(refs:Ref[],question:string){
  const guides=refs.filter(r=>r.id===cycleSource)
  const notices=refs.filter(r=>r.id==='shRelmaIntl')
  if(guides.length!==1||notices.length!==1)return
  const c=verifiedCycle(guides[0]),drug=relmaRate(notices[0])
  if(!c||!drug||drug.product!==c.product||drug.effective!==c.effective||
    drug.cny>=c.total[0]||!appliesToInfusion(question,c.effective))return
  // Accept a rounded bulletin only when its stated precision matches
  // the listed product amount in the same period.
  const unit=10**(String(drug.cny).match(/0+$/)?.[0].length??0)
  if(Math.round(c.listedCny/unit)*unit!==drug.cny)return
  return c
}

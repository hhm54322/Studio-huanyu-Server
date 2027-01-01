import {caseFacts} from './caseFacts.js'
import {briefTopic} from './briefCatalogue.js'
import {departmental} from './pricing/departmentProfiles.js'
import type {Evidence} from './pricing/catalog.js'
import type { GeneratedReport } from './types.js'
import type { ArchiveIntake } from './archiveReadiness.js'
import { archiveCaption, archiveSites } from './archiveLocale.js'
import { archiveStage, archiveVisit, clinicTopic, specifiesSite } from './archiveStage.js'
import { cnyPerUsd, reportExchange } from './pricing/exchange.js'
import { shortVisitAllowance } from './pricing/living.js'
import { selectedTopic } from './knowledgeScope.js'
import { marketName } from './clinicalNames.js'
import { marketCurrency } from './routeReview.js'
import { patientLanguage, patientCopy, type PatientLanguage } from './patientContext.js'

function isFlat(r: GeneratedReport) {
  return r && typeof r==='object' && !Object.hasOwn(r,'aning') && Array.isArray(r.plan?.breakdown) &&
    Array.isArray(r.countries) && r.countries.length && Array.isArray(r.hospitals) &&
    Array.isArray(r.concerns) && typeof r.plan.direction==='string'
}

const markets:Record<string,string>={CNY:'中国',USD:'美国',GBP:'英国',SGD:'新加坡',JPY:'日本',AUD:'澳大利亚',AED:'阿联酋'}

// Early links had a single, often unrelated, package per country. Retain
// destinations that can be identified, never import their package fees,
// rankings, lengths of stay, outcome claims or currency conversions.
function destinations(r:GeneratedReport,lang:PatientLanguage){
  const codes=new Set(['CNY'])
  for (const row of r.countries){
    const unit=marketCurrency((row?.name||'').replace(/（推荐）|\(recommended\)/gi,''))
    if(unit && Object.hasOwn(markets,unit)) codes.add(unit)
  }
  return [...codes].map(currency=>({currency,country:marketName(markets[currency],lang)}))
}

// This is a read adapter, not an additional report generator. The same
// pricing, safety, comparison, guidance and provider checks run after it.
// The lookup pass also uses the adapted shape so the source collector sees
// the actual service, clinics and itinerary before resolving any prices.
export function lookupArchive(raw:unknown,locale:string,input?:ArchiveIntake) {
  if(!isFlat(raw as GeneratedReport) || !patientLanguage(locale))return raw
  const copy=structuredClone(raw) as GeneratedReport
  importArchiveItems(copy,locale,input)
  return copy
}

export function importArchiveItems(r:GeneratedReport,locale='zh',input?:ArchiveIntake) {
  if(!isFlat(r) || !patientLanguage(locale))return
  const tx=patientCopy(locale)
  const rows=r.plan.costBreakdown?.coreMedical?.items ?? r.plan.breakdown
  const items=rows.filter(x=>x && typeof x.item==='string' && x.item.trim()).map(line=>({
    item:line.item.trim(), cny:archivedCny(line.cost), note:'note' in line && typeof line.note==='string' && line.note || line.item,
  }))
  if (!items.length)return
  const purpose=[input?.chiefComplaint||r.need,input?.careNeedOther].filter(Boolean).join(' ')
  const unknown=/^待医生确认的就医方向|^暂未明确|^其他$/.test(r.disease)
  const selected=unknown && selectedTopic(input?.visitPurpose,locale)
  const disease=r.disease=archiveCaption(selected?selected.label:r.disease,locale,purpose)
  const plan:ReturnType<typeof archiveStage>=disease?archiveStage(r,items,locale,input):{name:r.plan.direction,lines:items,scope:''}
  const hospitals=archiveSites(r.hospitals,disease,locale)
  if(!hospitals.length && !specifiesSite(purpose) && clinicTopic(disease)==='imsProstate'){
    // https://www.pumch.cn/detail/13285.html
    hospitals.push(...archiveSites([{name:'北京协和医院',city:'北京',department:'泌尿外科',reason:''}],disease,locale))
  }
  if(!hospitals.length && !specifiesSite(purpose) && /结直肠癌|colon cancer|colorectal cancer|rectal cancer/i.test(disease)){
    // Beijing Cancer Hospital, Department 1207. Referral scope only, no transfer of prices.
    hospitals.push(...archiveSites([{name:locale==='en'?'Peking University Cancer Hospital':'北京大学肿瘤医院',
      city:locale==='en'?'Beijing':'北京',department:locale==='en'?'Colorectal oncology':'胃肠肿瘤中心',reason:''}],disease,locale))
  }
  if(!hospitals.length && !specifiesSite(purpose) && selected){
    const linked:Record<string,[string,string]>={
      breast_cancer:['北京大学肿瘤医院','乳腺外科'],
      lung_cancer:['北京大学肿瘤医院','肺癌内科'],
      dental:['北京协和医院','口腔科'],
    }
    const site=linked[input?.visitPurpose||'']
    if(site)hospitals.push(...archiveSites([{name:site[0],city:'北京',department:site[1],reason:''}],disease,locale))
  }
  const exchange=reportExchange()
  const standard=plan.name,alternative=plan.alternative?.name||''
  const countries=destinations(r,locale)
  const routes=countries.flatMap(({currency,country})=>[standard,alternative].map(method=>({
    country,method,currency,local:null,usd:null,tech:'',wait:'',days:null,outcome:'',experience:'',scores:[null,null,null,null,null],
  })))
  const costs=plan.scope
  r.score=null
  r.aning={
    rate:cnyPerUsd(exchange),
    pricing:{exchange,records:[],references:[],missing:[],status:'no_match',flags:plan.clinic?[archiveVisit]:[],
      budgetBasis:{kind:plan.lines.every(x=>x.cny)?'self-pay':'partial'}},
    budget:{
      disease,message:'',score:null,next:'',uncertainty:'',stay:'',firstVisit:'',course:'',
      standard,standardNote:costs,alternative,alternativeNote:plan.alternative?.note||'',
      alternativeCny:plan.alternative?.amount??null,medical:plan.lines,extras:[],living:shortVisitAllowance(locale),
      schedule:{trips:[],arrival:null,treatmentDays:null,continuous:false,dailyLiving:true},
      costAdvice:costs,reminders:costs?[costs]:[],
    },
    world:{routes,warning:'',interpretation:[]},
    team:{
      hospitals,selection:'',roles:[],support:[],duration:'',
      timeline:Array.from({length:4},()=>({title:'',description:'',time:''})),preparation:[],
      optional:'',background:'',upgrade:'',advancedQuestion:'',advancedAnswer:'',family:'',
    },
  }
  r.countries=routes.map(row=>({flag:'',name:row.country,fee:'—',tech:'',wait:'',prognosis:'',service:'',visa:'',follow:''}))
  r.plan={direction:standard,duration:'',timeline:[],preparation:[],totalCost:'',breakdown:[]}
  r.advantages=[]
  r.concerns=[]
  r.highlights=[]
  r.treatment=disease
  r.subtitle=disease
  r.disclaimer=tx('本报告仅供就医参考，诊疗方案请与接诊医生共同决定。',
    'This report is for planning care. Discuss treatment decisions with your doctor.',
    'Este relatório orienta o planejamento da consulta. Discuta o tratamento com o médico.',
    'Laporan ini untuk perencanaan kunjungan. Diskusikan pilihan perawatan dengan dokter.',
    'Laporan ini untuk perancangan rawatan. Bincangkan rawatan dengan doktor anda.')
  if(locale==='en' && typeof r.date==='string')r.date=r.date.replace(/^(\d{4})年(\d{1,2})月$/,(_,y:string,m:string)=>y+'-'+m.padStart(2,'0'))
  delete r.advancedCare
  delete r.layoutSections
  delete r.paymentAndInsurance
}

// Use an active department record for an otherwise empty referral. Do not
// attach a fee or turn a family history, an enquiry or a symptom into a diagnosis.
export function restoreReferral(r:GeneratedReport,lang:PatientLanguage,refs:NonNullable<Evidence['references']>,request:string) {
  const a=r.aning
  if(!a || a.team.hospitals.length || !['zh','en'].includes(lang) || specifiesSite(request))return
  const facts=caseFacts(request)
  if(facts.reported.length!==1 || facts.conflictingHistory || facts.suspected.length)return
  const condition=facts.reported[0]
  const subject=condition==='colorectal_cancer'?'结直肠癌':condition==='lung_cancer'?'肺癌':
    condition==='lymphoma'?'淋巴瘤':briefTopic(condition)?.[0]
  if(!subject)return
  const locale=lang==='zh'?'zh':'en'
  const seen=new Set<string>()
  for(const ref of refs){
    if(!Object.hasOwn(departmental,ref.id) || ref.id==='btGeneral')continue
    const profile=departmental[ref.id as keyof typeof departmental]
    if(!profile.match(subject) || !profile.match(request) || ref.url!==profile.url ||
      ref.summary!==profile.zh || ref.summaryEn!==profile.en || !/^[a-f0-9]{64}$/i.test(ref.digest))continue
    const age=Date.now()-Date.parse(ref.checkedAt)
    if(!(age>=0) || seen.has(profile.org[0]))continue
    const department=locale==='zh'?profile.subject:profile.enSubject
    const added=archiveSites([{name:profile.org[0],city:profile.org[1],department,reason:''}],subject,lang)
    if(!added.length)continue
    seen.add(profile.org[0])
    a.team.hospitals.push(...added)
    if(a.team.hospitals.length===3)break
  }
}

function archivedCny(value: string): [number, number] | null {
  if (typeof value !== 'string') return null
  const match = /^(?:CNY|￥|¥)\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\s*[-–]\s*(?:CNY|￥|¥)?\s*(\d{1,3}(?:,\d{3})+|\d+))?(?:\s*[（(]\s*(?:约|~|≈|approx\.?)?\s*\$\s*[\d,]+(?:\s*[-–]\s*\$?\s*[\d,]+)?\s*[）)])?$/i.exec(value.trim())
  if (!match) return null
  const lo = Number(match[1]!.replace(/,/g, ''))
  const hi = Number((match[2] || match[1]!).replace(/,/g, ''))
  return lo > 0 && hi >= lo && hi <= 1e10 ? [lo, hi] : null
}

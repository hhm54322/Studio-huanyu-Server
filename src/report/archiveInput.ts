import type { GeneratedReport } from './types.js'
import type { ArchiveIntake } from './archiveReadiness.js'
import { archiveCaption, archiveSites } from './archiveLocale.js'
import { archiveStage, archiveVisit, clinicTopic, specifiesSite } from './archiveStage.js'
import { cnyPerUsd, reportExchange } from './pricing/exchange.js'
import { shortVisitAllowance } from './pricing/living.js'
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
  const disease=r.disease=archiveCaption(r.disease,locale,purpose)
  const plan:ReturnType<typeof archiveStage>=disease?archiveStage(r,items,locale,input):{name:r.plan.direction,lines:items,scope:''}
  const hospitals=archiveSites(r.hospitals,disease,locale)
  if(!hospitals.length && !specifiesSite(purpose) && clinicTopic(disease)==='imsProstate'){
    // https://www.pumch.cn/detail/13285.html
    hospitals.push(...archiveSites([{name:'北京协和医院',city:'北京',department:'泌尿外科',reason:''}],disease,locale))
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

function archivedCny(value: string): [number, number] | null {
  if (typeof value !== 'string') return null
  const match = /^(?:CNY|￥|¥)\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\s*[-–]\s*(?:CNY|￥|¥)?\s*(\d{1,3}(?:,\d{3})+|\d+))?(?:\s*[（(]\s*(?:约|~|≈|approx\.?)?\s*\$\s*[\d,]+(?:\s*[-–]\s*\$?\s*[\d,]+)?\s*[）)])?$/i.exec(value.trim())
  if (!match) return null
  const lo = Number(match[1]!.replace(/,/g, ''))
  const hi = Number((match[2] || match[1]!).replace(/,/g, ''))
  return lo > 0 && hi >= lo && hi <= 1e10 ? [lo, hi] : null
}

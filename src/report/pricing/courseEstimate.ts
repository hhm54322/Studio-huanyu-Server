import {z} from 'zod'
import {feeAccounting} from '../reportKnowledge.js'
import type {Intent} from './planScope.js'
import {chargeChanges} from './chargeContext.js'
import {feeHash,illustration,readReview,saveReview,type Illustration} from './feeLedger.js'
import {termsFor} from './planningSources.js'
import {episodeCase} from './episodeSource.js'

// Each key is one mutually exclusive charge group. Treatment scenarios do
// not change the actual visit, a hospital's invoice, or clinical eligibility.
const scope={
  cell:{
    application:'one commercial autologous CAR-T course if the disease subtype, target and history qualify; one unnamed product throughout',
    ward:'standard',parts:{
      preparation:'treatment workup after eligibility and one collection including access',
      product:'one complete self-funded cell product including production, production storage and release testing',
      conditioning:'lymphodepleting medicines and administration only',
      infusion:'one infusion with its immediate vital-sign monitoring',
      support:'all standard bed days, nursing, routine inpatient medicines, labs and subsequent observation, excluding items above',
    },excluded:['bridging','complications','intensive care','prolonged admission','later follow-up'],
  },
  operation:{
    application:'one indicated standard operation on a single site, same technique and materials throughout',
    ward:'standard',parts:{
      preparation:'preoperative workup after the consultation',procedure:'one operation including anaesthesia and operating theatre',
      supplies:'standard materials, consumables and any required implant',support:'ward, nursing, routine inpatient tests and medication until discharge',
    },excluded:['bilateral or repeat surgery','premium devices','complications','intensive care','prolonged admission','later follow-up'],
  },
  radiation:{
    application:'one outpatient radiotherapy course using one modality and the same number of fractions throughout',
    ward:'outpatient',parts:{
      preparation:'simulation, immobilisation and imaging for planning',planning:'dose planning and plan verification',
      delivery:'all prescribed fractions including routine on-treatment guidance and checks',
    },excluded:['additional boost','systemic therapy','surgery','admission','later follow-up'],
  },
} as const
// A price bound can vary only for an identified resource within the
// SAME group. Unit-priced products, supplies of a given specification and
// a prescribed set of fractions cannot switch tiers within a scenario.
const variation:Record<string,readonly string[]>={
  preparation:['routine-tests','access-materials'],conditioning:['weight-based-dose'],
  support:['routine-labs','routine-medicines','nursing-intensity'],
  procedure:['operating-time'],supplies:['consumables-used'],planning:['planning-time'],
}
const chargeDriver=(key:string)=>['fixed',...(variation[key]??[])]
const procedures=new Set(['hip','knee','robotHip','robotKnee','decompression','fusion','heartMass','bypass',
  'cranial','cranialComplex','whipple','liverSegment','stomachPartial','colonPartial','breastOp','lungOp'])
const beams=new Set(['imrt','proton','carbon'])
function service(i:Intent){
  if(i.treatment==='CAR-T'&&i.clinical?.course==='relapsed-or-refractory')return 'cell'
  if(procedures.has(i.treatment))return 'operation'
  if(beams.has(i.treatment))return 'radiation'
}
export function courseContract(i:Intent){
  const c=i.context
  if(!i.illustration||i.restriction!=='unspecified'||i.population==='child'||i.quantity!==1||i.unit!=='course'||
    i.history?.conflict||i.history?.suspected.length||i.constraints.some(k=>/excluded|eligibility-limited|not-confirmed|unconfirmed|product/.test(k))||
    !['course','specified'].includes(i.purpose)||c.ward.some(k=>k!=='general')||
    chargeChanges({...c,ward:[]})||c.visits||c.period||c.payer!=='self-pay')return
  const group=service(i)
  if(!group)return
  const plan=scope[group]
  if(plan.ward==='outpatient'&&(c.ward.length||c.stages.admission==='include'))return
  if(Object.entries(c.stages).some(([key,status])=>status==='include'&&
    (['followup','bridging','intensive','complications','extraStay'].includes(key)||
      ['implant','surgery'].includes(key)&&group!=='operation')))return
  const excluded=['initial consultation','diagnostic work-up before eligibility','travel','accommodation','translation',...plan.excluded]
  const linked=i.programme
  if(linked&&group!=='cell')return
  const parts=linked?{
    preparation:scope.cell.parts.preparation,conditioning:scope.cell.parts.conditioning,infusion:scope.cell.parts.infusion,
    support:'All routine inpatient monitoring after infusion, nursing, lab testing and support medicines. EXCLUDE the room or bed itself.',
    bed:'Only the daily charge for one dedicated single-occupancy CAR-T inpatient room at this private international hospital. No nursing or labs.',
  }:plan.parts
  if(linked)excluded.push('cell product including production, production storage and release testing')
  const drivers=Object.fromEntries(Object.keys(parts).map(k=>[k,chargeDriver(k)]))
  const contract={drivers,...(i.duration&&{requiredDuration:i.duration}),application:linked?'Only non-product services for one eligible patient in the reference programme':plan.application,
    ...(linked&&{programme:linked}),ward:linked?.ward??plan.ward,parts,excluded,
    country:'CN',currency:'CNY',payer:'self-pay',unit:'course',quantity:1,setting:linked?'one specified centre':'one unnamed centre',population:'adult',
    duration:linked?'number of dedicated inpatient days':group==='radiation'?'number of fractions':'total standard inpatient days'}
  // No free text, member identity, language, appointment or provider inferred
  // from a recommendation. Material constraints remain part of the key.
  const key=feeHash(['planning-only-v3',contract,i.treatment,i.condition,i.clinical,i.history,i.constraints])
  return {group,contract,key}
}

export function estimateFormat(s:NonNullable<ReturnType<typeof courseContract>>){
  const {country,currency,payer,ward,setting,unit,quantity}=s.contract
  const fixedCny:Record<string,string>={}
  const resources:Record<string,object>={}
  for(const [key,drivers] of Object.entries(s.contract.drivers)){
    if(key==='bed')continue
    if(drivers.length===1)fixedCny[key]='one integer in yuan, NOT an array'
    else resources[key]={driver:drivers.slice(1).join(' OR '),low:'integer CNY',high:'integer CNY'}
  }
  return {country,currency,payer,ward,setting,unit,quantity,duration:'integer',fixedCny,resources,
    ...(ward==='dedicated'&&{bedDayCny:'one integer, room only for ONE dedicated inpatient day, no insurance'}),
    basis:'one short sentence on resources that change, in English'}
}
// Authority here is for the boundaries of the episode only. A changed
// source reopens the boundary check. No external amount verifies a draft.
function boundary(i:Intent,scenario:NonNullable<ReturnType<typeof courseContract>>){
  const contract=feeHash(scenario.contract)
  if(scenario.group!=='cell')return {authority:contract,contract}
  const facts=termsFor(i).find(r=>r.id==='cellBillingTerms')?.sections
  if(!facts?.pathway||!facts.storage||!facts.evaluation||!facts.monitoring)return
  return {authority:feeHash([facts.pathway,facts.storage,facts.evaluation,facts.monitoring]),contract}
}
const integer=z.preprocess(n=>typeof n==='string'&&/^\d+(?:,\d{3})*$/.test(n.trim())?
  Number(n.replaceAll(',','')):n,z.number().int().positive().max(1e9))
const range=z.tuple([integer,integer]).refine(([a,b])=>a<=b)
// A fixed fee is a scalar on the wire. Equal endpoints are an
// unambiguous spelling of a scalar, unlike a range or a midpoint.
const fixed=z.union([integer,range.refine(x=>x[0]===x[1]).transform(x=>x[0])])
const driver=z.string().trim().toLowerCase().transform(s=>s.replace(/[ _]+/g,'-'))
const proposed=z.object({
  currency:z.literal('CNY'),payer:z.literal('self-pay'),country:z.literal('CN'),ward:z.enum(['standard','outpatient','dedicated']),bedDayCny:integer.optional(),
  setting:z.enum(['one unnamed centre','one specified centre']),unit:z.literal('course'),quantity:z.literal(1),duration:integer,
  fixedCny:z.record(z.string(),fixed),
  resources:z.record(z.string(),z.object({low:integer,high:integer,driver}).strict()),
  basis:z.string().trim().min(10).max(1200),
  total:range.optional(),
}).strict()
const incompatible=/https?:|www\.|insurance|reimbursement|reimbursed|copay|Medicare|NRDL|subsid|donated|assistance program|list price|deposit|discount|pooled|different (?:hospital|provider|regimen|product)|across (?:hospitals|providers|centres|regimens)|(?:hospital|clinic) quote|医保|报销|跨院|援助价|押金|目录价|援助后|不同制剂|多家医院|\b(?:USD|EUR|GBP|HKD)\b|\$/i
// A structured declaration cannot rescue a contradictory explanation.
// Exclusion statements are not interchangeable with included services.
function mixedBasis(basis:string){
  const shift=/(?:var(?:y|ies|ying|iation|iations|iability)|differ(?:s|ences?)?|choice|mix|depending|depend[es]? on|range|low end|high end)|变动|浮动|取决|差异|不同|选择/iu
  const dimension=/cent(?:re|er)s?|hospitals?|clinics?|sites?|brands?|products?|providers?|manufacturers?|wards?|admission length|length of stay|regions?|institutions?|centres?|geograph\w*|城市|医院|机构|院区|制剂|品牌|厂家|病房|住院天数/iu
  const clauses=basis.normalize('NFKC').split(/[;。\n；.!?]/u)
  return incompatible.test(basis)||clauses.some(line=>{
    const affirmative=line.replace(/\b(?:without|no|not (?:due to|from|by)|excluding)\b.{0,80}$/ig,'')
      .replace(/(?:不因|不含|不包括|不涉及|不随).{0,55}$/g,'')
      .replace(/\b(?:the )?(?:one|single|same|fixed|unchanged|standard|constant)(?: unnamed| commercial| shared)? (?:product|ward|clinic|hospital|cent(?:re|er)|brand)\b/ig,'')
    return dimension.test(affirmative)&&shift.test(affirmative)
  })
}
const same=(a:number[],b:number[])=>a.length===b.length&&a.every((v,k)=>v===b[k])
function sum(parts:Illustration['parts']):[number,number]{
  const end=(k:number)=>parts.reduce((v,p)=>v+p.cny[k],0)
  return [end(0),end(1)]
}
function coherent(x:Illustration,i:Intent){
  const s=courseContract(i)
  if(!s||s.key!==x.scope||x.ward!==s.contract.ward||!x.days)return false
  if(x.kind!==(i.programme?'services-only':'conditional-self-pay')||i.duration&&x.days!==i.duration)return false
  const proof=boundary(i,s)
  if(!proof||x.contract!==proof.contract||x.authority!==proof.authority)return false
  const names=Object.keys(s.contract.parts)
  if(x.parts.length!==names.length||x.parts.some((p,k)=>p.code!==names[k]||!range.safeParse(p.cny).success))return false
  if(x.parts.some(p=>p.code==='bed'?x.ward!=='dedicated'||!p.perDay||p.quantity!==x.days||
    p.perDay*x.days!==p.cny[0]||p.cny[0]!==p.cny[1]:p.perDay!=null||p.quantity!=null))return false
  if(x.parts.some(p=>!chargeDriver(p.code).includes(p.driver)||
    (p.driver==='fixed')!==(p.cny[0]===p.cny[1])))return false
  const total=sum(x.parts)
  return same(total,x.cny)&&total[0]<=total[1]
}
export function assessIllustration(raw:unknown,i:Intent,response:string){
  const s=courseContract(i)
  if(!s)return
  const proof=boundary(i,s),parsed=proposed.safeParse(raw)
  if(!proof||!parsed.success)return
  const p=parsed.data
  const keys=Object.keys(s.contract.parts)
  if(!!p.bedDayCny!==(p.ward==='dedicated'))return
  const included=[...Object.keys(p.fixedCny),...Object.keys(p.resources),...(p.bedDayCny?['bed']:[])]
  if(p.setting!==s.contract.setting||mixedBasis(p.basis)||included.length!==keys.length||keys.some(k=>!included.includes(k)))return
  const parts:Illustration['parts']=[]
  for(const code of keys){
    if(code==='bed'&&p.bedDayCny){
      const amount=p.bedDayCny*p.duration
      parts.push({code,cny:[amount,amount],perDay:p.bedDayCny,quantity:p.duration,driver:'fixed'})
    }else if(Object.hasOwn(p.fixedCny,code)){
      const amount=p.fixedCny[code]
      parts.push({code,cny:[amount,amount],driver:'fixed'})
    }else{
      const r=p.resources[code]
      if(!r||chargeDriver(code).length===1||r.low>r.high)return
      parts.push({code,cny:[r.low,r.high],driver:r.low===r.high?'fixed':r.driver})
    }
  }
  const cny=sum(parts)
  if(p.total&&!same(p.total,cny))return
  const result=illustration.safeParse({kind:i.programme?'services-only':'conditional-self-pay',scope:s.key,...proof,response,
    unit:p.unit,quantity:p.quantity,currency:p.currency,ward:p.ward,days:p.duration,parts,cny})
  if(result.success&&coherent(result.data,i))return result.data
}
const staged=new WeakMap<object,Map<string,Illustration>>()
export function stageIllustration(value:Illustration){
  const session=feeAccounting()?.fees
  if(!session)return
  const charges=staged.get(session)??new Map<string,Illustration>()
  charges.set(value.scope,value)
  staged.set(session,charges)
}
export function readIllustration(i:Intent,committedOnly=false){
  if(process.env.REPORT_PRICE_LOOKUP==='false')return
  const s=courseContract(i)
  if(!s)return
  const fees=feeAccounting()?.fees
  const current=!committedOnly&&fees?staged.get(fees)?.get(s.key):undefined
  if(current&&coherent(current,i))return current
  if(process.env.REPORT_PRIVATE_KNOWLEDGE==='false')return
  const row=readReview(s.key)
  if(row&&!row.missing.length&&row.illustration&&row.revision===feeHash(row.illustration)&&
    coherent(row.illustration,i))return row.illustration
}
export async function commitIllustration(i:Intent,value:Illustration,prior?:Illustration){
  if(!coherent(value,i)||process.env.REPORT_PRIVATE_KNOWLEDGE==='false')return false
  const key=value.scope
  const old=readReview(key)
  if(feeHash(old?.illustration??null)!==feeHash(prior??null)||readIllustration(i,true))return false
  const wrote=await saveReview({key,version:5,checked:new Date().toISOString(),revision:feeHash(value),
    missing:[],rules:[],leads:[],candidateDigests:[],corroborated:[],illustration:value},feeHash(old??null))
  return wrote&&feeHash(readIllustration(i,true)??null)===feeHash(value)
}

export function historicalExample(i:Intent){
  const s=courseContract(i)
  // Anonymous case lacks the product, ward class or disease subtype.
  if(i.programme||s?.group!=='cell'||i.knownSubtype||i.context.ward.length||i.context.stages.complications==='exclude'||
    i.clinical?.disease!=='lymphoma')return
  return episodeCase()
}

import {planningIntent} from './planScope.js'
import {treatmentExample} from './estimateWording.js'
import {publicVisitLine} from './officeVisit.js'
import type {Evidence,Tariff} from './catalog.js'
import type {GeneratedReport} from '../types.js'
import {budgetScope} from '../comparisonScope.js'
import {candidateMethod,channelOf,compareTariff,fingerprint} from './estimateScope.js'
import {currentTariff} from './retrieve.js'
import {partnerLine} from './estimateNarrative.js'
import {labelKey} from './planningTypes.js'

type Assessment=NonNullable<Evidence['assessment']>
type Bill=GeneratedReport['aning']['budget']
type Role=Assessment['rows'][number]['role']
type Line=Bill['medical'][number]
type Check=Assessment['checks'][number]
type Basis=NonNullable<Evidence['budgetBasis']>
const retired=/^(?:public_component_compared|component_difference|imrt_difference|scoped_price_change|scoped_component|historical_drug_only):/
const price=(value:unknown)=>Array.isArray(value)&&value.length===2&&value.every(n=>
  Number.isFinite(n)&&n>0&&Math.round(n*100)/100===n)&&value[0]<=value[1]
const matches=(v:Line['cny'],pair:number[])=>!!v&&v.length===2&&pair.length===2&&v.every((n,i)=>n===pair[i])
const receipt=(row:{digest?:string;checkedAt?:string})=>!!row.digest&&/^[0-9a-f]{64}$/i.test(row.digest)&&
  !!row.checkedAt&&Date.parse(row.checkedAt)<=Date.now()
const currentLine=(f:Line)=>fingerprint([labelKey(f.item),labelKey(f.note??''),f.billing??null,f.cny])
const provenance=(role:Role,source?:string,digest?:string)=>({role,...source&&{source},...digest&&{digest}})
const sourceOf=(row:Basis)=>provenance('published-reference',row.source,row.digest)
function exactLines(b:Bill,basis:Basis){
  if(!basis.lines?.length||basis.basis!=='tariff'||!receipt(basis))return false
  const units=basis.lines
  if(units.some(u=>!u.item||!u.unit||!receipt(u))||units.some(u=>b.medical.filter(r=>r.item===u.item).length!==1))return false
  return b.medical.every(row=>{
    const parts=units.filter(x=>x.item===row.item)
    return parts.length>0&&matches(row.cny,[0,1].map(i=>parts.reduce((n,x)=>
      n+Math.round(x.rate*100*x.quantity[i]*(x.factor??1)),0)/100))
  })
}

function attributes(b:Bill,e:Evidence){
  const basis=e.budgetBasis
  const byOrder=!!basis&&exactLines(b,basis)
  const location=e.visitExample?.listing??e.consultationPair?.listing
  const listing=location??basis?.source
  const listed=listing&&e.references?.find(t=>t.id===listing&&receipt(t)&&
    (!basis?.digest||basis.digest===t.digest))
  const offering=partnerLine(b)
  return b.medical.map((row,index)=>{
    let result=provenance('illustration')
    const visit=publicVisitLine(e,row)
    const order=e.primaryReceipts?.find(q=>q.index===index&&q.item===row.item&&matches(row.cny,q.cny)&&receipt(q))
    if(!price(row.cny))result=provenance('unpriced')
    else if(order)result=provenance('order',order.id,order.digest)
    else if(visit)result=provenance('ceiling',visit.id,visit.digest)
    else if(basis&&byOrder)result=provenance('tariff',basis.source,basis.digest)
    else if(basis?.basis==='inpatient-iqr'||basis?.basis==='inpatient-mean'){
      if(receipt(basis)&&basis.sample&&basis.period)result=provenance('observed',basis.source,basis.digest)
    }else if(basis?.source==='nhsaProton'){
      // A reference for irradiation supports only the irradiation line.
      if(listed&&candidateMethod('proton',row.item)&&!/计划|定位|评估|planning|simulation|assessment/iu.test(row.item))
        result=sourceOf(basis)
    }else if(listed&&b.medical.length===1&&(e.visitExample||e.consultationPair||listed.visitRates?.length)){
      result=provenance('schedule',listing,listed.digest)
    }else if(basis?.source==='bjVisit'){
      // No other service is authorised by an outpatient ceiling.
      result=provenance('illustration')
    }else if(basis?.source==='univadocFixedArch'&&receipt(basis))result=sourceOf(basis)
    else if(basis?.kind==='posted'&&basis.source&&receipt(basis)){
      if(listed||basis.basis==='tariff')result=sourceOf(basis)
    }else if(basis?.kind==='self-pay'&&basis.source){
      result=provenance('illustration',basis.source,basis.digest)
    }else if(offering){
      result=provenance('published-reference','partner-catalogue',fingerprint(offering))
    }
    return {index,identity:currentLine(row),...result}
  })
}

export function evaluateRate(b:Bill,index:number,t:Tariff,digest?:string):Check{
  const result=compareTariff(t,b,b.medical[index])
  return {index,source:t.source,method:t.method,unit:t.unit,reason:result.reason,
    ...digest&&{digest},...result.finding&&{count:result.units,finding:result.finding}}
}

// Past flags belong to the historical draft. Keep each disposition in the
// private audit, never shift an old array index onto a different procedure.
export function olderComparisons(e:Evidence,bill?:Bill){
  const prior:Assessment['historic']=(e.assessment?.historic??[]).map(r=>({...r}))
  for(const f of e.flags??[]){
    const [kind,items]=f.split(':')
    if(kind!=='component_difference'&&kind!=='imrt_difference')continue
    const sources=[...new Set((items??'').split(',').map(a=>a.split('.')[0]).filter(Boolean))]
    const candidates=bill?.medical.flatMap((row,index)=>{
      // The IMRT flag applied to the treatment method, not an old
      // fraction-count caption. The caption can be corrected on read.
      const matches=kind!=='imrt_difference'&&e.flags.includes('public_component_compared:'+index+':'+items)
      return matches?[fingerprint(labelKey(row.item))]:[]
    })
    prior.push({kind,sources,resolution:'recheck',...(candidates?.length&&{candidates})})
  }
  return prior
}
function resolveHistoric(sources:string[],checks:Check[],kind:string,rows:Assessment['rows']){
  const list=checks.filter(c=>sources.includes(c.source)&&(kind==='imrt_difference'?c.method==='imrt':c.method!=='imrt'))
  if(!list.length)return 'not-in-current-scope'
  if(list.some(c=>c.finding==='different-unit'||c.finding==='above-ceiling'))return 'same-scope-review'
  if(list.some(c=>c.finding))return 'same-scope-checked'
  if(list.every(c=>rows[c.index]?.role==='published-reference'&&rows[c.index].source!==c.source))return 'different-basis'
  return [...new Set(list.map(c=>c.reason))].sort().join(',')
}

// Only exact copy rebuilt from the fixed service vocabulary and validated
// numbers is independent of clinician names. No marker from a saved JSON
// object can bypass the name filter. Free text is never placed in this map.
const calculatedCopy=new WeakMap<Bill,ReadonlySet<string>>()
export function isCalculatedCopy(bill:Bill,value:string){
  return calculatedCopy.get(bill)?.has(value)??false
}

// Derive the private assessment afresh on generation and on every read.
// A price-table hit, a score or one receipt never endorses the entire bill.
export function reviewEstimate(b:Bill,e:Evidence,prior=olderComparisons(e,b),context?:{request:string;locale:string;birth?:string|null}){
  calculatedCopy.delete(b)
  const checks:Check[]=[]
  const rows=attributes(b,e)
  const sources=new Set([...(e.records??[]).map(r=>r.id),...prior.flatMap(h=>h.sources)] as Tariff['source'][])
  for(const id of sources){
    const record=currentTariff(id)
    if(!record)continue
    for(const t of record.items){
      if(t.source!==id||t.currency!=='CNY')continue
      b.medical.forEach((row,i)=>{
        if(candidateMethod(t.method,row.item))checks.push(evaluateRate(b,i,t,record.digest))
      })
    }
  }
  const historic=prior.map(h=>{
    const relevant=h.candidates?checks.filter(c=>h.candidates!.includes(fingerprint(labelKey(b.medical[c.index].item)))):checks
    return {...h,resolution:resolveHistoric(h.sources,relevant,h.kind,rows)}
  })
  const service=budgetScope(b)
  const channel=channelOf([b.standard,b.standardNote,...b.medical.map(m=>m.item)].join(' '))
  const roles=new Set(rows.map(v=>v.role))
  const kind=rows[0]?.role??'unpriced'
  const disposition:Assessment['basis']=roles.has('unpriced')||kind==='unpriced'?'subtotal':roles.size>1?'mixed':kind
  const assessment:Assessment={version:1,basis:disposition,service:service==='treatment'?'treatment':service==='consultation'?'visit':'assessment',
    channel,rows,checks,historic,fingerprint:fingerprint([b.standard,b.standardNote,service,channel,rows])}
  // Link only the exact extra scenario actually displayed. An estimate
  // cannot upgrade the provenance of the visit or enter its total.
  if(context&&(context.locale==='zh'||context.locale==='en')&&b.planComparison&&b.costAdvice&&!b.alternativeCny){
    const intent=planningIntent(context.request,context.birth)
    const example=intent&&treatmentExample(intent,context.locale,b.medical.length===1)
    if(example&&example.preview===b.planComparison&&example.coverage===b.costAdvice){
      assessment.planning=example.proof
      calculatedCopy.set(b,new Set([example.preview,example.coverage]))
    }
  }
  e.assessment=assessment
  const retained=(e.flags??[]).filter(f=>!retired.test(f))
  for(const c of checks)if(c.finding==='different-unit'||c.finding==='above-ceiling')
    retained.push('scoped_price_change:'+c.index+':'+c.source+'.'+c.method)
  e.flags=Array.from(new Set(retained))
  return assessment
}

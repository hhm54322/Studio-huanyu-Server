import {programmeKey,programmeCharge,type ChargeScope} from './wholeQuotes.js'
import {createHash,randomUUID} from 'node:crypto'
import {lstatSync,readFileSync} from 'node:fs'
import {mkdir,readdir,rename,writeFile,unlink} from 'node:fs/promises'
import {join} from 'node:path'
import {z} from 'zod'
import {dataDir} from './refresh.js'
import {relmaRate,readRelmaNotice} from './relmaNotice.js'
import type {Evidence} from './catalog.js'

// The only persistent payloads are public charge identities, independently
// reproduced amounts and anonymous leads. A provider price and its application
// to a particular order are separate decisions.
export const feeHash=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex')
const stamp=z.string().regex(/^[a-f0-9]{64}$/)
const code=z.string().regex(/^[a-zA-Z0-9_.:/-]{1,90}$/)
const count=z.number().int().positive().max(10000)
const value=z.number().positive().finite().max(1e9)
const pair=z.tuple([value,value]).refine(x=>x[0]<=x[1])
export const units=z.enum(['course','admission','visit','session','case','piece','medicine','other'])
const line=z.object({
  source:code, service:code, unit:units, quantity:count, cny:pair, version:stamp, scope:stamp,
  effective:z.string().date().optional(), groups:z.array(code).max(32).optional(),
}).strict()
const lead=z.object({
  service:stamp,gap:z.enum(['source','clinical','quantity','scope']),source:code.nullable(),
  unit:units,quantity:count.nullable(),cny:pair.nullable(),
  // A claim with no provider contract can be researched but never promoted.
  contract:stamp.optional(),
}).strict()
export type FeeLead=z.infer<typeof lead>
export type Fact=z.infer<typeof line>
const review=z.object({
  version:z.literal(2),key:stamp,checked:z.string().datetime(),
  leads:z.array(lead).max(9),facts:z.array(line).max(32),
  missing:z.array(code).max(32),revision:stamp,
}).strict()
export type Review=z.infer<typeof review>
type Ref=NonNullable<Evidence['references']>[number]
const root=()=>join(process.env.REPORT_KNOWLEDGE_DIR||join(dataDir(),'free-knowledge'),'price-reviews')
const path=(key:string)=>join(root(),stamp.parse(key)+'.json')
export function readReview(key:string): Review|undefined{
  try{
    const f=path(key),dir=lstatSync(root()),info=lstatSync(f)
    if(!dir.isDirectory()||!info.isFile()||info.nlink!==1||info.size>65536||
      [info,dir].some(v=>(v.mode&0o077)!==0||process.getuid&&v.uid!==process.getuid()))return
    const {item,seal}=JSON.parse(readFileSync(f,'utf8'))
    if(item?.key===key&&seal===feeHash(item))return review.parse(item)
  }catch{}
}
const writes=new Map<string,Promise<void>>()
export async function saveReview(data:Review,expected?:string){
  const item=review.parse(data)
  const f=path(item.key),temp=f+'.'+randomUUID()+'.tmp'
  const run=(writes.get(f)??Promise.resolve()).catch(()=>{}).then(async()=>{
    await mkdir(root(),{recursive:true,mode:0o700})
    const dir=lstatSync(root())
    if(!dir.isDirectory()||(dir.mode&0o077)!==0||process.getuid&&dir.uid!==process.getuid())throw Error('Invalid price directory')
    const prev=readReview(item.key)
    if(expected&&feeHash(prev??null)!==expected)return
    if(prev&&prev.checked>item.checked)return
    try{
      await writeFile(temp,JSON.stringify({item,seal:feeHash(item)}),{flag:'wx',mode:0o600})
      await rename(temp,f)
    }finally{await unlink(temp).catch(()=>{})}
  })
  writes.set(f,run)
  try{await run}finally{if(writes.get(f)===run)writes.delete(f)}
}
const drugGroups=['LBCL','FL','MCL']
export function drugFact(ref:Ref){
  const drug=relmaRate(ref)
  const text=ref.priceStatement
  if(!drug||!text)return
  const check=readRelmaNotice(text.replace(/\s/g,''),ref.checkedAt)
  if(!check||check.digest!==ref.digest||!/Carteyva.*three indications in adult patients:/i.test(text)||
    !drugGroups.every(id=>text.includes('(r/r '+id+')')))return
  const scope=feeHash([ref.id,ref.url,drug.product,drug.scope,'medicine',1,'CNY',drug.effective,drugGroups,'adult','r/r'])
  return line.parse({source:ref.id,service:drug.product,unit:'medicine',quantity:1,cny:[drug.cny,drug.cny],
    version:feeHash([ref.digest,text]),scope,effective:drug.effective,groups:drugGroups})
}
// Includes are an indivisible order, not a list of rates to add up.
export function treatmentScope(fact:Fact):ChargeScope{
  return {institution:fact.source,branch:'international-cancer-centre',channel:'international-self-pay',
    service:fact.service,unit:'course',quantity:1,charge:'standalone',package:null,
    inclusions:['medicine','collection','infusion','inpatient-monitoring'],
    exclusions:['bridging','complications','extra-hospital-days','follow-up']}
}
export function courseFact(fact:Fact){
  if(fact.unit!=='medicine'||!fact.effective)return
  const coverage=treatmentScope(fact)
  const price=programmeCharge(coverage,fact.effective)
  if(!price||price.cny[0]<fact.cny[0])return
  return line.parse({...fact,cny:price.cny,unit:'course',version:feeHash([price.digest,price.cny]),
    effective:price.effective,scope:programmeKey(coverage)})
}
export function treatmentLead(fact:Fact):FeeLead{
  const contract=programmeKey(treatmentScope(fact))
  return {service:contract,contract,source:fact.source,unit:'course',quantity:1,cny:null,gap:'scope'}
}
export const treatmentGaps=['collection','infusion','monitoring','course']
// A reusable public fact is permitted only while the exact publisher,
// covered product, effective event and current charge still agree.
export function activeFact(fact:Fact){
  if(process.env.REPORT_PRIVATE_KNOWLEDGE==='false')return fact
  const stored=readReview(noticeKey(fact))
  return stored?.facts.find(v=>feeHash(v)===feeHash(fact))??fact
}
export const noticeKey=(fact:Fact)=>feeHash(['international-notice-v2',fact.scope])
export function tariffFacts(rows:Evidence['records']):Fact[]{
  return rows.flatMap(r=>r.items.flatMap(t=>{
    if(t.currency!=='CNY'||t.source!==r.id||t.next||t.cap||t.maxUnits)return []
    const scope=feeHash([r.id,r.url,r.issuer,r.scope,t.method,t.code,t.currency,t.unit,1,r.date,r.validThrough])
    const v=line.safeParse({source:r.id,service:t.method,unit:t.unit,quantity:1,cny:[t.amount,t.amount],
      version:feeHash([r.digest,t]),scope})
    return v.success?[v.data]:[]
  }))
}
export function agree(candidate:FeeLead,publicFacts:Fact[]){
  if(!candidate.contract||!['source','scope'].includes(candidate.gap))return
  const matches=publicFacts.filter(f=>f.scope===candidate.contract&&f.source===candidate.source&&
    f.quantity===candidate.quantity&&f.unit===candidate.unit&&(candidate.cny?f.cny.every((v,i)=>v===candidate.cny![i]):
      candidate.gap==='scope'&&candidate.service===candidate.contract&&candidate.unit==='course'))
  if(matches.length===1)return matches[0]
}

// Revisit the actual pending charge after a registered source is collected.
// Do not clear a course gap when a product, consultation or historical tariff matches.
export async function reconcileReviews(rows:Evidence['records'],refs:Ref[]){
  if(process.env.REPORT_PRIVATE_KNOWLEDGE==='false')return
  const names=await readdir(root()).catch(()=>[] as string[])
  if(!names.length)return
  const facts=tariffFacts(rows)
  for(const r of refs){
    const fact=drugFact(r)
    if(fact){
      facts.push(fact)
      const complete=courseFact(fact)
      if(complete)facts.push(complete)
    }
  }
  const seen=new Set([...rows,...refs].map(r=>r.id))
  for(const name of names){
    if(!/^[a-f0-9]{64}\.json$/.test(name))continue
    const old=readReview(name.slice(0,-5))
    if(!old)continue
    const remaining:FeeLead[]=[], verified=old.facts.filter(v=>!seen.has(v.source))
    for(const f of old.facts.filter(v=>seen.has(v.source))){
      const same=facts.filter(r=>r.scope===f.scope&&r.source===f.source)
      if(same.length===1)verified.push(same[0])
    }
    for(const pending of old.leads){
      const match=agree(pending,facts)
      if(!match)remaining.push(pending)
      else if(!verified.some(v=>v.scope===match.scope))verified.push(match)
    }
    if(feeHash([old.facts,old.leads])===feeHash([verified,remaining]))continue
    let missing=old.missing.filter(k=>!old.leads.some(v=>v.service===k&&!remaining.includes(v)))
    const medicine=verified.find(v=>v.unit==='medicine')
    if(medicine&&old.key===noticeKey(medicine)){
      const next=treatmentLead(medicine)
      const complete=verified.some(f=>f.scope===next.contract&&f.unit==='course')
      if(!complete&&!remaining.some(f=>f.contract===next.contract))remaining.push(next)
      missing=complete?[]:treatmentGaps
    }
    await saveReview({...old,facts:verified,leads:remaining,missing,checked:new Date().toISOString()},feeHash(old))
  }
}

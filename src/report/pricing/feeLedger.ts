import {createHash,randomUUID} from 'node:crypto'
import {lstatSync,readFileSync} from 'node:fs'
import {mkdir,rename,writeFile,unlink} from 'node:fs/promises'
import {join} from 'node:path'
import {z} from 'zod'
import {dataDir} from './refresh.js'
import type {Evidence} from './catalog.js'

// Source-backed charges and anonymous planning scenarios have different
// schemas. An estimate has no issuer and cannot satisfy an order or tariff.
export const feeHash=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex')
const stamp=z.string().regex(/^[a-f0-9]{64}$/)
const code=z.string().regex(/^[a-zA-Z0-9_.:/-]{1,90}$/)
const count=z.number().int().positive().max(10000)
const value=z.number().positive().finite().max(1e9)
const pair=z.tuple([value,value]).refine(x=>x[0]<=x[1])
export const units=z.enum(['course','admission','visit','session','case','piece','medicine','other'])
const line=z.object({
  source:code, service:code, unit:units, quantity:count, cny:pair, version:stamp, scope:stamp,
}).strict()
const lead=z.object({
  service:stamp,gap:z.enum(['source','clinical','quantity','scope']),source:code.nullable(),
  unit:units,quantity:count.nullable(),cny:z.null(),
  // A claim with no provider contract can be researched but never promoted.
  contract:stamp.optional(),
}).strict()
export type FeeLead=z.infer<typeof lead>
export type Fact=z.infer<typeof line>
// A proposal may queue research but cannot become a public fee. The bytes
// of the model response stay in the private audit, not in reusable content.
export const rule=z.object({
  stage:code,source:code,section:code,digest:stamp,passage:stamp,
}).strict()
export type Rule=z.infer<typeof rule>
const verifiedReference=z.object({
  claim:stamp,source:stamp,digest:stamp,scope:stamp,
}).strict()
export type VerifiedReference=z.infer<typeof verifiedReference>
export const illustration=z.object({
  kind:z.enum(['conditional-self-pay','services-only']),scope:stamp,contract:stamp,response:stamp,authority:stamp,
  currency:z.literal('CNY'),unit:z.literal('course'),quantity:z.literal(1),ward:z.enum(['standard','outpatient','dedicated']),
  days:z.number().int().nonnegative().max(365),parts:z.array(z.object({
    code,cny:pair,driver:code,perDay:value.optional(),quantity:count.optional(),
  }).strict()).min(2).max(15),
  cny:pair,
}).strict()
export type Illustration=z.infer<typeof illustration>
const review=z.object({
  version:z.literal(5),key:stamp,checked:z.string().datetime(),
  leads:z.array(lead).max(9),
  missing:z.array(code).max(32),revision:stamp,
  rules:z.array(rule).max(24),
  candidateDigests:z.array(stamp).max(24),
  corroborated:z.array(verifiedReference).max(12),
  illustration:illustration.optional(),
}).strict()
export type Review=z.infer<typeof review>
export const canonicalReview=(value:Review)=>review.parse(value)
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
const writes=new Map<string,Promise<boolean>>()
export async function saveReview(data:Review,expected?:string){
  const item=review.parse(data)
  const f=path(item.key),temp=f+'.'+randomUUID()+'.tmp'
  const run=(writes.get(f)??Promise.resolve()).catch(()=>{}).then(async()=>{
    await mkdir(root(),{recursive:true,mode:0o700})
    const dir=lstatSync(root())
    if(!dir.isDirectory()||(dir.mode&0o077)!==0||process.getuid&&dir.uid!==process.getuid())throw Error('Invalid price directory')
    const prev=readReview(item.key)
    if(expected&&feeHash(prev??null)!==expected)return false
    if(prev&&prev.checked>item.checked)return false
    try{
      await writeFile(temp,JSON.stringify({item,seal:feeHash(item)}),{flag:'wx',mode:0o600})
      await rename(temp,f)
      return true
    }finally{await unlink(temp).catch(()=>{})}
  })
  writes.set(f,run)
  try{return await run}finally{if(writes.get(f)===run)writes.delete(f)}
}
export function tariffFacts(rows:Evidence['records']):Fact[]{
  return rows.flatMap(r=>r.items.flatMap(t=>{
    if(t.currency!=='CNY'||t.source!==r.id||t.next||t.cap||t.maxUnits)return []
    const scope=feeHash([r.id,r.url,r.issuer,r.scope,t.method,t.code,t.currency,t.unit,1,r.date,r.validThrough])
    const v=line.safeParse({source:r.id,service:t.method,unit:t.unit,quantity:1,cny:[t.amount,t.amount],
      version:feeHash([r.digest,t]),scope})
    return v.success?[v.data]:[]
  }))
}

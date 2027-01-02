import {z} from 'zod'
import {createHash} from 'node:crypto'
import type {ChargeContext} from './planScope.js'

const token=z.string().trim().min(1).max(160)
const items=z.array(token).max(64)
// Typography cannot turn the same service into two independent charges.
// Preserve the actual label in the ledger, including quantities and units.
export const labelKey=(s:string)=>s.normalize('NFKC').toLowerCase()
  .replace(/[‐‑‒–—]/gu,'-').replace(/\s+/gu,' ').trim()
const money=z.number().positive().finite().max(1e9)
  .refine(v=>Number.isSafeInteger(Math.round(v*100))&&Math.round(v*100)/100===v)
export const amountPair=z.tuple([money,money]).refine(v=>v[0]<=v[1])
export type Pair=z.infer<typeof amountPair>
const owner={
  institution:token,branch:token,channel:token,currency:z.literal('CNY'),
  service:token,product:token.nullable(),unit:token,quantity:z.number().int().positive(),
  ward:token,episode:token,indication:token,
}
export const scopeSchema=z.object({...owner,inclusions:items.min(1),exclusions:items}).strict()
  .refine(s=>new Set([...s.inclusions,...s.exclusions].map(labelKey)).size===s.inclusions.length+s.exclusions.length)
export type BillingScope=z.infer<typeof scopeSchema>
const sha=z.string().regex(/^[a-f0-9]{64}$/)
const component=z.object({name:token,covered:items.min(1),amount:amountPair,locator:token}).strict()
export const priceDocument=z.object({
  source:token,url:z.string().url().startsWith('https://'),digest:sha,checkedAt:z.string().datetime(),
  locator:token,scope:scopeSchema,amount:amountPair,parts:z.array(component).max(32),
  published:z.string().regex(/^\d{4}-(?:0[1-9]|1[0-2])$/),effective:z.string().date().nullable(),
  through:z.string().date().nullable(),
  kind:z.enum(['provider-quote','provider-programme','provider-item']),
}).strict()
export type PriceDocument=z.infer<typeof priceDocument>

const sorted=(a:string[])=>[...a].sort()
export function billingKey(scope:BillingScope){
  // Schema parsing stabilises property order; labels in an untrusted answer
  // are not evidence. Only the source adapter may create a PriceDocument.
  const canonical=scopeSchema.parse({...scope,inclusions:sorted(scope.inclusions),exclusions:sorted(scope.exclusions)})
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex')
}
const fen=(value:number)=>Math.round(value*100)
export function equalMoney(a:Pair,b:Pair){
  return a.every((n,i)=>n===b[i])
}
export function validDocument(raw:unknown,now:Date=new Date()):PriceDocument|undefined{
  const result=priceDocument.safeParse(raw)
  if(!result.success)return
  const doc=result.data,checked=Date.parse(doc.checkedAt)
  if(!Number.isFinite(checked)||!Number.isFinite(now.getTime()))return
  const date=new Date(checked+28800000).toISOString().slice(0,10)
  if(checked>now.getTime()||doc.published>date.slice(0,7)||
     doc.effective&&doc.through&&doc.effective>doc.through)return
  if(doc.kind==='provider-quote'&&(!doc.effective||!doc.through||doc.through<date||
    !['international-self-pay','self-pay'].includes(doc.scope.channel)))return
  if(doc.kind==='provider-item'&&doc.scope.unit==='course')return
  if(doc.kind==='provider-programme'&&doc.scope.unit!=='course')return
  if(doc.parts.length){
    // A subtotal may never be filled with the difference to a guessed
    // total. Each non-overlapping line needs an independent table location.
    const covered=doc.parts.flatMap(v=>v.covered)
    if(new Set(doc.parts.map(x=>labelKey(x.locator))).size!==doc.parts.length||
      new Set(doc.parts.map(x=>labelKey(x.name))).size!==doc.parts.length||
      JSON.stringify(sorted(covered))!==JSON.stringify(sorted(doc.scope.inclusions))||
      !doc.amount.every((n,i)=>fen(n)===doc.parts.reduce((s,row)=>s+fen(row.amount[i]),0)))return
  }
  return doc
}

// A claim and its components must come from the very same document. A
// component-only or historical statement can be informative but it can
// never validate a current full charge. No currency conversion or rounding.
export function confirmCharge(requested:BillingScope,context:ChargeContext,claim:{
  source:string;digest:string;scope:BillingScope;amount:Pair;parts:PriceDocument['parts']
},sources:readonly PriceDocument[],now=new Date()){
  if(!claim||!context||!Array.isArray(sources)||!Number.isFinite(now.getTime()))return
  const scope=scopeSchema.safeParse(requested),proposed=scopeSchema.safeParse(claim.scope)
  if(!scope.success||!proposed.success||billingKey(scope.data)!==billingKey(proposed.data))return
  const today=new Date(now.getTime()+28800000).toISOString().slice(0,10)
  const matches=sources.map(x=>validDocument(x,now)).filter((x):x is PriceDocument=>
    !!x&&x.kind==='provider-quote'&&billingKey(x.scope)===billingKey(scope.data)&&
    !!x.effective&&!!x.through&&x.effective<=today&&x.through>=today&&coversPeriod(x,context.period,today))
  if(matches.length!==1)return
  const [doc]=matches
  if(doc.source!==claim.source||doc.digest!==claim.digest||
    context.historical||context.payer!=='self-pay'||!matchesContext(doc.scope,context)||
    !amountPair.safeParse(claim.amount).success||!equalMoney(doc.amount,claim.amount))return
  if(!Array.isArray(claim.parts)||claim.parts.length!==doc.parts.length)return
  for(const row of doc.parts){
    const candidate=claim.parts.find(part=>part?.name===row.name)
    const p=component.safeParse(candidate)
    if(!p.success||row.locator!==p.data.locator||!equalMoney(row.amount,p.data.amount)||
      JSON.stringify(sorted(row.covered))!==JSON.stringify(sorted(p.data.covered)))return
  }
  return doc
}

// Explicit future plans must be covered through the end of the stated
// period. Never substitute the check date or publication date for care.
export function coversPeriod(doc:Pick<PriceDocument,'effective'|'through'>,period:string|null,today:string){
  if(!period)return true
  if(!doc.effective||!doc.through)return false
  const [year,month,day]=period.split('-').map(Number)
  if(!/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(period))return false
  const start=period+(day?'':month?'-01':'-01-01')
  if(!Number.isFinite(Date.parse(start))||new Date(start).toISOString().slice(0,10)!==start)return false
  const end=day?start:new Date(Date.UTC(year,month||12,0)).toISOString().slice(0,10)
  return today<=end&&doc.effective<=(start<today?today:start)&&end<=doc.through
}

export function matchesContext(scope:BillingScope,c:ChargeContext){
  if(c.historical||c.payer!=='self-pay'||c.excludedB||c.targetConflict||c.unconfirmedB)return false
  if(c.visits&&scope.unit==='course'||c.late&&scope.episode!=='remaining')return false
  if(scope.episode==='remaining'&&!c.late&&!Object.values(c.stages).includes('completed'))return false
  if(c.internationalWard&&!['international','international-single','international-suite'].includes(scope.ward))return false
  if(c.ward.some(w=>w==='international'?!scope.channel.includes('international'):
    w==='single'?!['single','international-single'].includes(scope.ward):w!==scope.ward))return false
  if(c.units.length&&c.units.some(x=>!['one','一','1'].includes(x.replace(/(?:个)?(?:疗程|courses?|次回输|infusions?)$/i,''))))return false
  for(const [stage,status] of Object.entries(c.stages)){
    const covers=scope.inclusions.includes(stage)
    if(status==='conflict'||status==='completed'&&(covers||scope.episode!=='remaining')||
       status==='exclude'&&covers||status==='include'&&!covers)return false
  }
  return true
}

import { isDeepStrictEqual } from 'node:util'
import { createHash } from 'node:crypto'
import { dirname, join } from 'node:path'
import { readFileSync } from 'node:fs'
import { z } from 'zod'
import {amountPair,confirmCharge,validDocument,coversPeriod,labelKey} from './planningTypes.js'
import {chargeContext} from './chargeContext.js'
import {planningIntent} from './planScope.js'
import type { GeneratedReport } from '../types.js'
import type { Languages } from './unitLabels.js'
import { wholeSources } from './wholeSources.js'

type Budget = GeneratedReport['aning']['budget']
export type Base = Pick<Budget,'standard'|'medical'|'extras'> & Partial<Pick<Budget,'standardNote'|'disease'>>
type Line = Budget['medical'][number]
const word=z.string().trim().min(1)
const digest=z.string().regex(/^[0-9a-f]{64}$/)
const date=z.string().date()
const identity=z.object({
  institution:word, branch:word, channel:word, service:word, unit:word,
  quantity:z.number().int().positive(), inclusions:z.array(word).nonempty(), exclusions:z.array(word),
  product:word.nullable().optional(),episode:word.optional(),ward:word.optional(),indication:word.optional(),
  package:word.nullable(), charge:z.enum(['standalone','excluded','upgrade']),
}).strict().superRefine((s,ctx)=>{
  const all=[...s.inclusions,...s.exclusions]
  if(new Set(all.map(labelKey)).size!==all.length || (s.charge==='excluded' && !s.package) || (s.charge==='standalone' && s.package))
    ctx.addIssue({code:'custom',message:'Conflicting coverage or package'})
})
const tariff=z.object({
  scope:identity, document:z.string().url(), digest, checked:date, issued:date.optional(),
  effective:date.nullable(), expires:date.nullable(), locator:word,
  // Both bounds refer to the entire named service. No mixing tariffs,
  // multiplying a unit by an assumed count, or subtracting an unrelated base.
  cny:amountPair, kind:z.enum(['published-self-pay','provider-quotation']),
  exclusionLocator:word.optional(), baselineLocator:word.optional(),
}).strict().superRefine((t,ctx)=>{
  const bad=t.issued&&t.issued>t.checked || t.cny[0]>t.cny[1] || (t.expires && t.expires<t.checked) ||
    (t.kind==='provider-quotation' && (!t.effective || !t.expires)) ||
    (t.effective&&t.expires&&t.effective>t.expires) ||
    (t.scope.package && !t.exclusionLocator) || (t.scope.charge==='upgrade' && !t.baselineLocator)
  if(bad)ctx.addIssue({code:'custom',message:'Incomplete or inconsistent provider evidence'})
})
const approval=z.object({
  request:digest, scope:identity, tariff:word, review:word, validThrough:date,
}).strict()
const bookSchema=z.object({tariffs:z.record(word,tariff),approvals:z.array(approval)}).strict()
type Book=z.infer<typeof bookSchema>
export type ChargeScope=z.infer<typeof identity>
const publicTariffs:Book['tariffs']={}
const pkuph={
  document:wholeSources.pkuph.url, digest:'25f01d43d357159a50b41286bb9f466de9752bfee7395840df57eb12215a208d',
  kind:'published-self-pay' as const,checked:'2026-12-29',effective:null,expires:null,
}
const site={institution:'pkuph',branch:'xizhimen',channel:'international',quantity:1,
  package:null,charge:'standalone' as const,exclusions:['examination','treatment']}
publicTariffs['pkuph-expert']={...pkuph,locator:'FAQ 4 · Expert consultation',cny:[1000,4000],
  scope:{...site,service:'expert-consultation',unit:'visit',inclusions:['one-in-person-expert-consultation']}}
publicTariffs['pkuph-ward']={...pkuph,locator:'FAQ 4 · Inpatient ward',cny:[1000,1500],
  scope:{...site,service:'ward-only',unit:'day',inclusions:['ward']}}
export function parseBook(data:unknown):Book {
  const raw=bookSchema.parse(data)
  for(const [id,t] of Object.entries(raw.tariffs)){
    if(Object.hasOwn(publicTariffs,id) || t.kind!=='provider-quotation' || !t.document.startsWith('https://') ||
        Object.values(wholeSources).some(s=>s.url===t.document))
      throw Error('Private records require a distinct provider quotation')
  }
  const tariffs={...publicTariffs,...raw.tariffs}
  for(const a of raw.approvals){
    if(!Object.hasOwn(tariffs,a.tariff) || !isDeepStrictEqual(tariffs[a.tariff].scope,a.scope))
      throw Error('Inconsistent site, service or package approval')
  }
  return {tariffs,approvals:raw.approvals}
}
// Deliberately separate from model output, saved report data and recommendations.
// Private URLs, reviewers, and document excerpts never enter a patient report.
export function readBook(file:string){
  const book=parseBook(JSON.parse(readFileSync(file,'utf8')))
  for(const [id,t] of Object.entries(book.tariffs)){
    if(t.kind!=='provider-quotation')continue
    const doc=readFileSync(join(dirname(file),'evidence',t.digest))
    if(!doc.length || createHash('sha256').update(doc).digest('hex')!==t.digest)
      throw Error('Evidence does not match provider document for '+id)
  }
  return book
}
function loadBook(){
  try {
    const file=process.env.REPORT_WHOLE_QUOTES_FILE
    return file ? readBook(file) : parseBook({tariffs:{},approvals:[]})
  } catch {
    console.error('Invalid provider quote book. Optional prices disabled.')
    return {tariffs:{},approvals:[]} as Book
  }
}
const empty=parseBook({tariffs:{},approvals:[]})
// A published replacement (including withdrawal) applies to the next read.
// Never keep an approved price alive just because the worker has not restarted.
function current(){return process.env.REPORT_WHOLE_QUOTES_FILE ? loadBook() : empty}
const hash=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
// A reviewer binds the ORIGINAL clinical request plus the actual treatment,
// package and line to a provider. The digest is not itself proof of a quote.
export function requestKey(b:Base,row:Line,lang:keyof Languages,need:string) {
  return hash([lang,need,b.disease,b.standard,b.standardNote,
    b.medical.map(m=>[m.item,m.note,m.billing,m.cny]),row.item,row.note,row.billing])
}
export function wholeQuote(b:Base,row:Line,lang:keyof Languages,need:string,book=current()) {
  if(!need.trim() || !b.medical.length || (row.billing && !['conditional','separate','upgrade'].includes(row.billing)))return
  const today=new Date(Date.now()+28800000).toISOString().slice(0,10)
  const key=requestKey(b,row,lang,need)
  const choices=book.approvals.filter(a=>a.request===key && a.validThrough>=today)
  if(choices.length!==1)return
  const {tariff:id,scope}=choices[0]
  const t=book.tariffs[id]
  const bundle=/套餐|包价|打包|即刻负重|all[- ]?on[- ]?6|package|pacote|paket|pakej|bundled/i
  if(!scope.package && [b.standard,...b.medical.map(r=>r.item),row.note].some(s=>bundle.test(s)))return
  if(!t || !isDeepStrictEqual(t.scope,scope) || t.checked>today ||
      (t.effective && t.effective>today) || (t.expires && t.expires<today) ||
      (row.billing==='upgrade')!==(scope.charge==='upgrade'))return
  const context=chargeContext(need)
  if(!['international','international-self-pay','self-pay'].includes(scope.channel)||
     context.payer!=='self-pay'||context.historical||
     !coversPeriod({effective:t.effective,through:t.expires},context.period,today))return
  const result={id,unit:scope.unit,checkedAt:t.checked,digest:t.digest,cny:t.cny,
    url:t.kind==='published-self-pay'?t.document:'urn:sha256:'+t.digest}
  // Two aliases for one source line must not be charged twice. Keep the
  // provenance local: it may contain a private evidence locator.
  Object.defineProperties(result,{
    lineIdentity:{value:hash([t.digest,labelKey(t.locator)])},
    issuerIdentity:{value:hash([scope.institution,scope.branch,scope.channel].map(labelKey))},
    serviceIdentity:{value:hash([scope.institution,scope.branch,scope.channel,scope.service,
      scope.product??'',scope.episode??'',scope.package??'',scope.charge].map(labelKey))},
  })
  return result as typeof result & {lineIdentity?:string;issuerIdentity?:string;serviceIdentity?:string}
}

type Receipt=NonNullable<ReturnType<typeof wholeQuote>>
// Test the complete set before accepting even its first row. A renamed
// locator or a second tariff identifier is not a second purchase.
export function consistentReceipt(q:Receipt,all:readonly Receipt[]){
  return all.every(v=>!q.issuerIdentity||v.issuerIdentity===q.issuerIdentity)&&
    all.filter(v=>v.id===q.id||q.lineIdentity&&q.lineIdentity===v.lineIdentity||
      q.serviceIdentity&&q.serviceIdentity===v.serviceIdentity).length===1
}

function providerDocument(id:string,tariff:Book['tariffs'][string]){
  if(tariff.kind!=='provider-quotation')return
  const scope=tariff.scope
  return validDocument({
    source:id,url:tariff.document,digest:tariff.digest,
    checkedAt:new Date(tariff.checked+'T00:00:00+08:00').toISOString(),published:(tariff.issued??tariff.checked).slice(0,7),
    effective:tariff.effective,through:tariff.expires,kind:'provider-quote',locator:tariff.locator,
    scope:{institution:scope.institution,branch:scope.branch,channel:scope.channel,service:scope.service,
      unit:scope.unit,quantity:scope.quantity,currency:'CNY',indication:scope.indication??scope.service,
      ward:scope.ward??'not-stated',episode:scope.episode??'course',product:scope.product??null,
      inclusions:scope.inclusions,exclusions:scope.exclusions},
    amount:tariff.cny,parts:[],
  })
}
// A document may exist before a clinician has bound it to a specific order.
// The catalogue can corroborate a research finding only. It cannot grant a
// service or mark the patient eligible. Never disclose URLs or source text.
export function independentDocuments(){
  const today=new Date(Date.now()+28800000).toISOString().slice(0,10)
  return Object.entries(current().tariffs).flatMap(([id,tariff])=>{
    const {scope}=tariff
    if(!tariff.issued||tariff.issued>today||scope.charge!=='standalone'||
      scope.channel!=='international-self-pay'||scope.unit!=='course'||
      !scope.inclusions.includes('complete-course')||!scope.indication||!scope.ward||!scope.episode)return []
    const document=providerDocument(id,tariff)
    return document?[{document,issued:tariff.issued}]:[]
  })
}

// An assessment can be fully priced while a separately requested course
// remains unpriced. Resolve only an approval for this very order, with the
// treatment quantity and scope bound by the signed provider record.
export function treatmentLine(service:string):Line{
  return {item:service,cny:null,note:'Conditional treatment budget, separate from assessment',billing:'conditional'}
}
export function separateTreatment(b:Base,lang:'zh'|'en',need:string,book=current()){
  if(!b.disease||!need.trim()||!book.approvals.length||process.env.REPORT_PRICE_LOOKUP==='false')return
  const row=treatmentLine(b.disease)
  const receipt=wholeQuote(b,row,lang,need,book)
  if(!receipt)return
  const tariff=book.tariffs[receipt.id]
  const {scope}=tariff
  if(tariff.kind!=='provider-quotation'||scope.unit!=='course'||scope.quantity!==1||
     scope.charge!=='standalone'||scope.channel!=='international-self-pay'||
     scope.service!==row.item||!scope.inclusions.includes('complete-course'))return
  const context=chargeContext(need)
  const intent=planningIntent(need)
  if(intent?.treatment==='CAR-T'){
    const necessary=['cell-product','collection','conditioning','infusion','admission','monitoring']
    if(!intent.knownSubtype||intent.restriction==='excluded'||!scope.product||
       scope.indication!==intent.condition||intent.constraints.includes('eligibility-limited')||
       !necessary.every(stage=>scope.inclusions.includes(stage)))return
  }
  const document=providerDocument(receipt.id,tariff)
  if(!document||!confirmCharge(document.scope,context,{
    source:receipt.id,digest:receipt.digest,scope:document.scope,amount:receipt.cny,parts:[],
  },[document]))return
  return receipt
}

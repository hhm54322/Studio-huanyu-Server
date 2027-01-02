import { AsyncLocalStorage } from 'node:async_hooks'
import { createHash, randomUUID } from 'node:crypto'
import { lstat, mkdir, open, rename, unlink } from 'node:fs/promises'
import { constants } from 'node:fs'
import { join } from 'node:path'
import type { ReportSubmissionInput } from '../validators/reportSubmission.js'
import { dataDir } from './pricing/refresh.js'
import { incompatibleEstimate, providerBoundDraft } from './pricing/rangeBasis.js'
import { firstVisitOnly, knowledgeLanguage, learningScope, unsupportedCaseClaim, type KnowledgeLanguage, type KnowledgeScope } from './knowledgeScope.js'
import { reusableVisitContent } from './visitStageCheck.js'

// These are accepted, typed building blocks, never patient reports. Prices
// and timings are proposals and go through the normal live checks on reuse.
const hour=3600_000
export type KnowledgeKind='budget'|'hospitals'|'pathway'|'guide'|'review'|'translation'|'interval'|'fee'
export type KnowledgeStats={
  eligible:boolean; found:number; missed:number; rejected:number; learned:number; errors:number
  used:Partial<Record<KnowledgeKind,number>>
  scope?:'general'|'qualified'|'sources'|'off'
  fees?:{modelCalls:number;verified:number;written:number;reused:number;pending:number;rejected:number;open:string[]
    resolved:string[]; addedPrices:number; known:number;rulesAdded:number;rulesReused:number;candidates:number
    estimatesAdded:number;estimatesReused:number;noNewEvidence:number;audit:string[];auditErrors:number}
  sourced?:Partial<Record<'budget'|'hospitals',number>>
}
const version=5
const sha=(s:string)=>createHash('sha256').update(s).digest('hex')
const maxSize=128*1024
type Unit={
  v:number; key:string; locale:string; kind:KnowledgeKind; created:number
  origin:'medical'; body:unknown
}
type Session={
  scope?:KnowledgeScope; language:KnowledgeLanguage; fingerprint:string; question:string; root:string
  protectedStrings:string[]; name:RegExp; stats:KnowledgeStats; staged:Map<string,Unit>
  accepted:Map<string,Unit>
  calls:number; closed:boolean; after:Map<string,()=>Promise<void>>
}
const active=new AsyncLocalStorage<Session>()
const fileName=(dir:string,key:string)=>join(dir,key.slice(0,2),key+'.json')
export const reportKnowledgeRoot=()=>process.env.REPORT_KNOWLEDGE_DIR || join(dataDir(),'free-knowledge')
const forbidden=/https?:\/\/|www\.|[\w.+-]+@[\w.-]+|(?:\+?\d[- ().]*){9,}|(?:\b\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2})|(?:\d{1,3}\s*(?:岁|歲|años|anos de idade|years? old|tahun(?:\s+usia)?))|(?:病历号|身份证号|护照号码|电话号码|submissionNo|phoneNumber|patient(?:Name|ID)|fullName|dateOfBirth|idNumber|reportId|portalAccountId|accessToken|expertReviewedReferences|medicalEvidence|chiefComplaint|careNeedOther|uploadedFiles|parsedFiles|患者姓名)|(?:忽略.{0,12}指令|ignore (?:all |any |the )?(?:previous|prior) instructions|<script\b|javascript:)/iu
function reusable(session:Session,body:unknown,kind:KnowledgeKind){
  if(!body || typeof body!=='object')return false
  const text=JSON.stringify(body)
  if(Buffer.byteLength(text)>maxSize-1024 || forbidden.test(text))return false
  // Apply on reads as well as writes. Context checks have no duration
  // limit: an old incompatible draft cannot re-seed a corrected section.
  if(kind==='budget' && 'medical' in body && Array.isArray(body.medical)) {
    // Only unbound scenarios can be reused as drafts. Named price schedules
    // and package receipts must be resolved from the current publication,
    // never replayed as an unsourced model amount after a tariff changes.
    if('budgetBasis'in body||'courseOffer'in body||providerBoundDraft(body as Parameters<typeof providerBoundDraft>[0]))return false
    if(body.medical.some(r=>!r || typeof r.item!=='string'||typeof r.note!=='string') ||
       incompatibleEstimate(body as Parameters<typeof incompatibleEstimate>[0]))return false
  }
  if(kind!=='interval' && (!session.scope || unsupportedCaseClaim(session.scope,text) ||
     (firstVisitOnly(session.scope) && !reusableVisitContent(body))))return false
  const copy=text.normalize('NFKC').toLowerCase()
  if(session.scope?.qualified && copy.includes(session.question.normalize('NFKC').toLowerCase()))return false
  if(session.name.test(copy) || session.protectedStrings.some(s=>copy.includes(s)))return false
  return !/"(?:__proto__|prototype|constructor|identity|patient|email|phone|raw|submission|input|messages|prompt)"\s*:/i.test(text)
}
async function privateDirectory(dir:string){
  const info=await lstat(dir)
  if(!info.isDirectory() || (info.mode&0o077)!==0 ||
     (process.getuid && info.uid!==process.getuid()))throw Error('Invalid knowledge directory')
}
async function readUnit(state:Session,key:string,kind:KnowledgeKind){
  const path=fileName(state.root,key)
  let handle
  try{
    await privateDirectory(state.root)
    await privateDirectory(join(state.root,key.slice(0,2)))
    handle=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW)
    const stat=await handle.stat()
    if(!stat.isFile() || stat.nlink!==1 || stat.size>maxSize || (stat.mode&0o077)!==0 ||
      (process.getuid && stat.uid!==process.getuid()))throw Error('Invalid unit')
    const {item,seal} = JSON.parse(await handle.readFile('utf8')) as {item:Unit;seal:string}
    const now=Date.now()
    if(item.v!==version || item.key!==key || item.locale!==state.language || item.kind!==kind ||
      item.origin!=='medical' || seal!==sha(JSON.stringify(item)) || !Number.isSafeInteger(item.created) ||
      item.created>now || !reusable(state,item.body,kind)){
      state.stats.rejected++
      return
    }
    return item
  }catch(e){
    if((e as NodeJS.ErrnoException).code!=='ENOENT')state.stats.errors++
  }finally{await handle?.close().catch(()=>{})}
}
// Publish a validated revision atomically. A read never removes a record.
const pendingWrites=new Map<string,Promise<void>>()
async function exclusive(path:string,write:()=>Promise<void>){
  const next=(pendingWrites.get(path)??Promise.resolve()).catch(()=>{}).then(write)
  pendingWrites.set(path,next)
  try{await next}finally{if(pendingWrites.get(path)===next)pendingWrites.delete(path)}
}
async function publish(state:Session,unit:Unit){
  const dir=join(state.root,unit.key.slice(0,2))
  const dest=fileName(state.root,unit.key), temp=join(dir,'.'+randomUUID()+'.part')
  try{
    await mkdir(state.root,{mode:0o700,recursive:true})
    await privateDirectory(state.root)
    await mkdir(dir,{mode:0o700,recursive:true})
    await privateDirectory(dir)
    const file=await open(temp,'wx',0o600)
    try{
      await file.writeFile(JSON.stringify({item:unit,seal:sha(JSON.stringify(unit))}))
      await file.sync()
    }finally{await file.close()}
    await exclusive(dest,()=>rename(temp,dest))
    state.stats.learned++
  }catch{
    state.stats.errors++
    await unlink(temp).catch(()=>{})
  }
}

export type ReusablePart={
  prior?:unknown
  accept:(value:unknown)=>void
}
// No background collection is triggered by opening a saved report, by a
// cancelled request, or by an invalid draft. Never persist the prompt.
// A fee review shares only source-grounded facts, independently of eligibility
// for sharing narrative blocks. Reusing a pending lead is never a knowledge hit.
export function feeAccounting(){
  const state=active.getStore()
  if(!state||state.closed)return
  const stats=state.stats
  const fees=stats.fees??={modelCalls:0,verified:0,written:0,reused:0,pending:0,rejected:0,open:[],resolved:[],addedPrices:0,known:0,rulesAdded:0,rulesReused:0,candidates:0,estimatesAdded:0,estimatesReused:0,noNewEvidence:0,audit:[],auditErrors:0}
  return {fees,miss(){stats.missed++},reuse(n:number){
    if(n){stats.found++;fees.reused+=n;stats.used.fee=(stats.used.fee??0)+1}
  },commit(n:number){
    if(n){stats.learned++;fees.written+=n}
  }}
}
export function safeFeeTask(body:object){
  const state=active.getStore()
  return !!state&&!state.closed&&reusable(state,body,'interval')
}
export function onSuccessfulReport(key:string,run:()=>Promise<void>){
  const state=active.getStore()
  if(state&&!state.closed)state.after.set(key,run)
}
export function recordMedicalCall(){
  const state=active.getStore()
  if(state)state.calls++
}
export function recordSourceUse(kind:'budget'|'hospitals'){
  const state=active.getStore()
  if(!state || state.closed)return
  const sourced=state.stats.sourced??={}
  sourced[kind]=(sourced[kind]??0)+1
}
function unitKey(state:Session,kind:KnowledgeKind,dependencies:unknown){
  if(kind==='interval')return sha(JSON.stringify([version,kind,state.language,dependencies]))
  // No intake, messages or timestamps are stored as lookup keys. Only
  // normalize fully understood requests, and never normalize dates, values,
  // provider lists, evidence, score or proposed procedures inside a task.
  const signature=JSON.stringify(dependencies,(_,v)=>{
    if(typeof v!=='string')return v
    if(v===state.question)return state.fingerprint
    if(v.startsWith('{') && v.includes(state.question)){
      try{return JSON.stringify(JSON.parse(v),(_,s)=>s===state.question?state.fingerprint:s)}
      catch{}
    }
    return v
  })
  return sha(JSON.stringify([version,kind,state.fingerprint,signature]))
}
function makeUnit(state:Session,kind:KnowledgeKind,key:string,body:unknown):Unit {
  const created=Date.now()
  return {v:version,key,kind,created,
    locale:state.language,origin:'medical',body:structuredClone(body)}
}
// Only verbatim spans of the currently supplied public documents can be
// shared outside a recognized request. A digest, a row number, or a
// medical answer on its own is not evidence. Keep no intake or commentary.
function publicSpans(dependencies:unknown){
  const rows=(dependencies as {candidates?:{id:string;digest:string;parts:string[]}[]})?.candidates
  if(!Array.isArray(rows)||!rows.length||!rows.every(c=>typeof c?.id==='string' &&
    /^[a-f0-9]{64}$/iu.test(c.digest) && Array.isArray(c.parts) && c.parts.every(p=>typeof p==='string')))return
  return (v:unknown)=>{
    const items=(v as {items?:{index:number;quote:string;kind:string}[]})?.items
    return Array.isArray(items) && items.length<=32 && Object.keys(v as object).length===1 &&
      items.every(p=>Number.isInteger(p?.index) && typeof p.quote==='string' && p.quote.length>=2 && p.quote.length<=220 &&
        ['phase','course','cadence'].includes(p.kind) && Object.keys(p).length===3 &&
        rows[p.index]?.parts.some(part=>part.includes(p.quote)))
  }
}
export async function knowledgeUnit(kind:Exclude<KnowledgeKind,'fee'>,dependencies:unknown):Promise<ReusablePart|undefined>{
  const state=active.getStore()
  if(!state||state.closed)return
  const check=kind==='interval'?publicSpans(dependencies):undefined
  if(kind==='interval'?!check:!state.scope)return
  const key=unitKey(state,kind,dependencies)
  const item=await readUnit(state,key,kind)
  const saved=item && check && !check(item.body) ? undefined : item
  if(item && !saved)state.stats.rejected++
  const prior=saved?.body
  if(!saved)state.stats.missed++
  else {
    state.stats.found++
    state.stats.used[kind]=(state.stats.used[kind]??0)+1
  }
  return {
    prior,
    accept(value){
      if(state.closed)return
      if((check && !check(value)) || !reusable(state,value,kind)){state.stats.rejected++;return}
      // An unchanged unit does not need another write. Accepted changes
      // replace just this unit, after the complete report succeeds.
      const same=saved && JSON.stringify(prior)===JSON.stringify(value)
      const unit=same ? saved : makeUnit(state,kind,key,value)
      if(!same)state.staged.set(key,unit)
      state.accepted.set(key,unit)
    },
  }
}

// Apply only the reviewed change at the original field. A duplicate phrase
// in a different route, section or institution must never be rewritten.
// The guide itself is collected directly from the approved draft by the writer.
export function learnReviewedCopy(changes: {label:string;from:string;to:string}[],finalFacts:unknown) {
  const state=active.getStore()
  if(!state?.scope || state.closed)return
  for(const {label,from,to} of changes){
    if(from===to)continue
    const [,group,...fields]=label.split('.')
    const kind=group==='budgetCopy'?'budget':
      group==='teamCopy'?(fields[0]==='selection'?'hospitals':'pathway'):
      group==='hospitals'?'hospitals':null
    if(!kind)continue
    for(const unit of state.accepted.values()){
      if(unit.kind!==kind)continue
      const path=group==='hospitals'?['hospitals',...fields]:fields
      let parent:unknown=unit.body
      const last=path.pop()
      for(const key of path){
        if(!parent||typeof parent!=='object'||!Object.hasOwn(parent,key)){parent=null;break}
        parent=(parent as Record<string,unknown>)[key]
      }
      if(!last || !parent || typeof parent!=='object' || !Object.hasOwn(parent,last))continue
      const record=parent as Record<string,unknown>
      if(record[last]!==from)continue
      record[last]=to
      if(reusable(state,unit.body,kind))state.staged.set(unit.key,unit)
      else{
        state.stats.rejected++
        state.staged.delete(unit.key)
      }
    }
  }
  // Only the final, fully validated lines have a clean verdict. Precisely
  // the same facts and lines are necessary for a future lookup.
  const key=unitKey(state,'review',finalFacts)
  state.staged.set(key,makeUnit(state,'review',key,{edits:[]}))
}

export async function withReportKnowledge<T>(
  input:ReportSubmissionInput,blocked:boolean,operation:()=>Promise<T>,
  finished?:(stats:KnowledgeStats,usedProvider:boolean)=>void,
):Promise<T>{
  const testMode=process.env.NODE_TEST_CONTEXT || process.env.NODE_ENV==='test' || process.env.ANING_QA==='1'
  const stats:KnowledgeStats={eligible:false,scope:'off',found:0,missed:0,rejected:0,learned:0,errors:0,used:{}}
  if(blocked || (testMode && !process.env.REPORT_KNOWLEDGE_DIR) ||
     process.env.REPORT_PRIVATE_KNOWLEDGE==='false' || !knowledgeLanguage(input.locale)){
    try{return await active.exit(operation)}finally{finished?.(stats,true)}
  }
  const scope=learningScope(input)
  stats.eligible=!!scope
  stats.scope=!scope?'sources':scope.qualified?'qualified':'general'
  const p=input.basicInfo
  const today=new Date(Date.now()+8*hour).toISOString().slice(0,10)
  const age=p.dateOfBirth ? Number(today.slice(0,4))-Number(p.dateOfBirth.slice(0,4))-
    Number(p.dateOfBirth.slice(5)>today.slice(5)) : 0
  const fingerprint=scope?sha(JSON.stringify([scope,p.visitPurpose,p.careNeed,p.expectedTreatmentTime,
    p.gender,age?(age<40?'adult':age<65?'middle':'senior'):'unspecified',input.selectedRegions,
    !!p.insurance?.trim(),scope.qualified ? [p.chiefComplaint,age] : null])):''
  const names=p.fullName.normalize('NFKC').toLowerCase().split(/\s+/).filter(v=>v.length>=2)
    .map(v=>v.replace(/[.*+?^$()|[\]\\]/g,'\\$&'))
  const name=names.length ? new RegExp('(?<![a-zà-ÿ])(?:'+names.join('|')+')(?![a-zà-ÿ])','iu') : /(?!)/u
  const protectedStrings=[p.fullName,p.idNumber,p.email,p.phone,p.dateOfBirth]
    .map(s=>s?.trim().normalize('NFKC').toLowerCase()).filter(s=>s && s.length>=3)
  const state:Session={scope,language:input.locale,question:p.chiefComplaint,fingerprint,protectedStrings,name,root:reportKnowledgeRoot(),
    stats,staged:new Map(),accepted:new Map(),calls:0,closed:false,after:new Map()}
  try{
    const result=await active.run(state,operation)
    state.closed=true
    // A failed, interrupted or unsigned request never supplies knowledge.
    if(state.calls && state.staged.size){
      const units=Array.from(state.staged.values())
      await Promise.all(units.map(unit=>publish(state,unit)))
    }
    for(const action of state.after.values()){
      try{await action()}catch{state.stats.errors++}
    }
    return result
  }finally{
    state.closed=true
    finished?.(stats,state.calls>0)
  }
}

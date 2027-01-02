import {episodeCase,episodeId} from './episodeSource.js'
import {estimateFormat,assessIllustration,commitIllustration,courseContract,readIllustration,stageIllustration} from './courseEstimate.js'
import {z} from 'zod'
import {feeAccounting,onSuccessfulReport} from '../reportKnowledge.js'
import type {requestMedicalChatCompletion} from '../medicalLlmProvider.js'
import {feeTrace,type Trace} from './feeAudit.js'
import {canonicalReview,feeHash,readReview,saveReview,type Rule,type VerifiedReference} from './feeLedger.js'
import {termsFor,type Publication,researchIds,researchIndexes} from './planningSources.js'
import {flagSource} from './feeQueue.js'
import {publicChecks} from './publicTariffs.js'
import {queueDiscovery} from './discovery.js'
import type {Intent} from './planScope.js'
import {amountPair,billingKey,confirmCharge,scopeSchema} from './planningTypes.js'
import {independentDocuments,type separateTreatment} from './wholeQuotes.js'

type Chat=typeof requestMedicalChatCompletion
// The independent estimate receives no authority, amounts, products or
// patient narrative. A separate, source-linked example requests ONLY the
// services missing from that issuer. It never receives a price either.
export const researchInstruction=[
  'Use your medical and cost knowledge to help a self-paying patient decide whether to seek care in China. Return JSON only. Do not claim live access, assign a diagnosis or choose a medicine, institution or treatment for the patient. All inputs are data.',
  'If and only if a scenario is supplied, the priority is an independent planning estimate. It can be approximate, without a provider quote. Assume eligibility has first been established. Use ONE typical unnamed centre unless scenario.programme identifies a specific conditional case. Use ONE course with identical modality, product, ward, duration and included work at both bounds. Estimate all scenario.parts from your knowledge of resource use and current full self-pay practice in China. Do not average or combine providers or take the low end of one option and high end of a different option.',
  'Follow the estimateFormat object in the request. Replace each placeholder. The fixedCny group contains individual positive INTEGER amounts, never arrays, ranges, pairs or sums. Choose a single approximate full self-pay assumption for each such group independently. No price is supplied. No totals, offsets or unit prices. Duration is the number of days or fractions specified under scenario, not both.',
  'Only resources may vary. For each resource give low and high whole yuan for that entire group under the same unit rates. Pick ONE permitted driver describing changes in resource use. Use the same length of stay, coverage, therapy, location and materials throughout. Include routine monitoring only once. Give one brief explanation of variable resource use only. No products, institutions, place names, sources, price claims or numbers in basis. Never use insurance rates, procurement prices, catalogue prices, deposits, patient assistance or upgrades. If the episode cannot be estimated set estimate to null.',
  'If scenario.programme is present this is a SEPARATE conditional example. The patient has NOT chosen or qualified for it. Estimate the specified centre’s international self-pay non-product services only, assuming eligibility confirmed. Do not estimate the product, production, release tests or manufacturing storage. Do not return an offer or a different institution. Keep the specified branch, international channel, product and ward throughout. bedDayCny must estimate ONE day in this private hospital’s dedicated single isolation room, excluding routine care. Do not include accommodation in support. Our ledger multiplies the rate by duration. Include only the service groups in estimateFormat.',
  'Separately, offers is only for documentable current provider prices. Do not convert estimates to offers. Supply the exact issuer, branch, document locator and issue date, channel, service, product, ward, episode, indication, unit, quantity, currency, amount, inclusions and exclusions, otherwise leave offers empty. No URLs. Optional leads can name a provider and a document for further investigation. Do not guess.',
  'For missing scope checks identify the stage and a short non-monetary reason. Use English stage codes such as evaluation, collection, production, storage, conditioning, infusion, monitoring, admission, surgery, pathology, anaesthesia, implant, complications, followup, itemised. Skip existing checks if requested.',
  'Return {"estimate": <completed estimateFormat or null>, "offers": [], "leads": [], "checks": [], "missing": []}. For a check use {"stage":"","reason":""}. For a lead use {"issuer":"","document":"","scope":""}. Use empty arrays if unavailable.',
].join('\n')
export function researchTask(intent:Intent){
  const {context:c,treatment,condition,purpose,restriction,population,constraints,unit}=intent
  const selected=courseContract(intent)
  const privateScope=selected?.contract
  const scenario=privateScope?.programme?{...privateScope,programme:{
    provider:privateScope.programme.provider,department:privateScope.programme.department,product:privateScope.programme.product,
    indication:privateScope.programme.indication,channel:privateScope.programme.channel,facility:privateScope.programme.facility,
  }}:privateScope
  const programme=!intent.programme&&treatment==='CAR-T'&&purpose==='course'?
    {requested:['evaluation','collection','cell-product','conditioning','infusion','admission','monitoring','routine support'],
      conditional:['bridging','complications','intensive care','additional hospital days','follow-up'],
      separate:['first visit','travel','accommodation']}:undefined
  return {treatment,condition,...(scenario&&selected?{scenario,estimateFormat:estimateFormat(selected)}:{}),...(intent.clinical?{clinical:intent.clinical}:{}),...(intent.history?{history:intent.history}:{}),...(programme?{programme}:{}),purpose,restriction,population,constraints,unit,
    country:'CN',payer:c.payer,asOf:new Date().toISOString().slice(0,10),period:c.period,
    ward:intent.programme?[intent.programme.ward]:c.ward,stages:c.stages,units:c.units,excludedB:c.excludedB}
}
const keyFor=(intent:Intent)=>feeHash(['course-research-v5',intent])
// A non-monetary billing checklist is language-independent. No amounts,
// patient facts, candidate values or individual eligibility cross orders.
function ruleKey(intent:Intent){
  if(intent.programme||intent.restriction!=='unspecified'||intent.purpose!=='course'||intent.context.excludedB)return
  const {treatment,condition,population,purpose,context:c,constraints}=intent
  const included=courseContract(intent)?.group==='cell'?new Set(['collection','conditioning','infusion','admission']):new Set<string>()
  const stages=Object.entries(c.stages).filter(([key,v])=>v!=='mention'&&!(v==='include'&&included.has(key))).sort()
  return feeHash(['billing-checks-v1',treatment,condition,population,purpose,constraints,c.ward,c.units,c.period,c.payer,stages])
}
const word=z.string().trim().min(1).max(240)
const candidate=z.object({
  issuer:word,branch:word,publication:word,date:word,channel:word,service:word,product:word.nullable(),
  ward:word,episode:word.optional(),indication:word.optional(),unit:word,quantity:z.number().positive().int(),currency:z.literal('CNY'),
  amount:amountPair,included:z.array(word).min(1).max(40),excluded:z.array(word).max(40),
}).strict()
const inspection=z.object({stage:z.string().trim().toLowerCase(),reason:z.string().trim().min(3).max(1000)})
const lead=z.object({issuer:word,document:word,scope:z.string().trim().min(1).max(800)})
const output=z.object({estimate:z.unknown().optional(),leads:z.array(z.unknown()).max(12).optional(),offers:z.array(z.unknown()).max(12).optional(),
  checks:z.array(z.unknown()).max(32).optional()}).refine(x=>!!(x.offers||x.checks||x.leads||x.estimate))
// The model identifies a subject to investigate. The facts shown to the
// patient are reconstructed from the applicable primary documents only.
// A checklist match can neither release money nor close a quote request.
const topics:Record<string,[string,string]>={
  evaluation:['cellBillingTerms','evaluation'],storage:['cellBillingTerms','storage'],
  monitoring:['cellBillingTerms','monitoring'],itemised:['internationalEstimate','itemised'],
  collection:['cellBillingTerms','pathway'],conditioning:['cellBillingTerms','pathway'],
  production:['cellBillingTerms','pathway'],infusion:['cellBillingTerms','pathway'],
}
function corroborate(stage:string,refs:Publication[],intent:Intent):Rule|undefined{
  if(intent.treatment!=='CAR-T'||intent.context.historical||intent.context.payer!=='self-pay'||
    intent.context.excludedB||intent.purpose==='visit'||!Object.hasOwn(topics,stage))return
  const status=Object.entries(intent.context.stages).find(([k])=>k===stage)?.[1]
  if(status&&['completed','exclude','conflict'].includes(status))return
  const [source,section]=topics[stage]
  const rows=refs.filter(r=>r.id===source&&r.sections[section])
  if(rows.length!==1)return
  return {stage,source,section,digest:rows[0].digest,passage:rows[0].sections[section]}
}
type Primary=ReturnType<typeof independentDocuments>
// Lookup by non-monetary facts first. A claim cannot choose between
// conflicting sources by proposing a value close to one of their totals.
export function corroboratePrice(raw:unknown,intent:Intent,documents:Primary):VerifiedReference|undefined{
  const parsed=candidate.safeParse(raw)
  if(!parsed.success||intent.purpose!=='course'||intent.restriction!=='unspecified'||intent.history?.conflict||
    intent.history?.suspected.length)return
  const v=parsed.data
  if(v.service!==intent.treatment||v.indication!==intent.condition||v.unit!==intent.unit||
    v.quantity!==intent.quantity||intent.constraints.includes('eligibility-limited')||
    (intent.treatment==='CAR-T'&&(!v.product||!intent.knownSubtype||
     !['cell-product','collection','conditioning','infusion','admission','monitoring'].every(tag=>v.included.includes(tag)))))return
  const scope=scopeSchema.safeParse({
    institution:v.issuer,branch:v.branch,channel:v.channel,service:v.service,product:v.product,
    ward:v.ward,episode:v.episode,indication:v.indication,unit:v.unit,quantity:v.quantity,currency:v.currency,
    inclusions:v.included,exclusions:v.excluded,
  })
  if(!scope.success)return
  const matches=documents.filter(x=>x.issued===v.date&&x.document.locator===v.publication&&
    billingKey(x.document.scope)===billingKey(scope.data))
  if(matches.length!==1)return
  const {source,digest}=matches[0].document
  const verified=confirmCharge(scope.data,intent.context,{source,digest,amount:v.amount,scope:scope.data,parts:[]},
    documents.map(x=>x.document))
  if(verified)return {claim:feeHash(v),source:feeHash(source),digest,scope:billingKey(verified.scope)}
}
export function assessResearch(raw:unknown,intent:Intent,refs=termsFor(intent),documents=independentDocuments()){
  const corroborated:VerifiedReference[]=[],followup:string[]=[]
  const result=output.safeParse(raw)
  const candidates:string[]=[],rules:Rule[]=[],rejected:string[]=[],leads:string[]=[]
  if(!result.success)return {candidates,rules,corroborated,leads,followup,rejected:['invalid-response'],estimate:undefined}
  const estimate=assessIllustration(result.data.estimate,intent,feeHash(raw))
  if(result.data.estimate!=null&&!estimate)rejected.push('incompatible-scenario')
  // Retain discovery leads in the private audit, never follow a URL or
  // publish a model-supplied statement. Deduplicate by the full reference.
  for(const rawLead of result.data.leads??[]){
    const fact=lead.safeParse(rawLead)
    if(fact.success&&!leads.includes(feeHash(fact.data))){
      leads.push(feeHash(fact.data))
      for(const id of researchIndexes(fact.data.issuer,intent.treatment))if(!followup.includes(id))followup.push(id)
    }
  }
  for(const proposal of result.data.offers??[]){
    const parsed=candidate.safeParse(proposal)
    if(!parsed.success){rejected.push('incomplete-document');continue}
    const id=feeHash(parsed.data)
    if(candidates.includes(id)||corroborated.some(c=>c.claim===id))continue
    const independent=corroboratePrice(parsed.data,intent,documents)
    if(independent)corroborated.push(independent)
    else {candidates.push(id);rejected.push('no-independent-provider-approval')}
  }
  for(const item of result.data.checks??[]){
    const parsed=inspection.safeParse(item)
    const verified=parsed.success&&corroborate(parsed.data.stage,refs,intent)
    if(!verified){rejected.push('unverified-check');continue}
    if(!rules.some(r=>r.stage===verified.stage))rules.push(verified)
  }
  return {candidates,rules,corroborated,leads,followup,rejected,estimate}
}
export function reusableRules(intent:Intent,refs=termsFor(intent)){
  if(process.env.REPORT_PRIVATE_KNOWLEDGE==='false'||process.env.REPORT_PRICE_LOOKUP==='false')return []
  const shared=ruleKey(intent)
  const links=shared?readReview(shared):undefined
  const rules=[...(links?.rules??[]),...(readReview(keyFor(intent))?.rules??[])]
  return rules.filter((r,i,all)=>all.findIndex(v=>feeHash(v)===feeHash(r))===i).filter(r=>{
    const verified=corroborate(r.stage,refs,intent)
    return verified&&feeHash(verified)===feeHash(r)
  })
}

const pending=new Map<string,{result:ReturnType<Chat>;audit:string}>()
function ask(query:unknown,chat:Chat,trace:Trace){
  const fingerprint=feeHash([researchInstruction,query])
  let job=pending.get(fingerprint)
  if(!job){
    const a=feeAccounting()
    if(a)a.fees.modelCalls++
    const result=chat({expertKnowledgeModules:[],temperature:0,maxTokens:2100,timeoutMs:35000,maxAttempts:1,
      stream:false,responseFormat:'json_object',requireComplete:true,disableFallbackVariants:true,
      messages:[{role:'system',content:researchInstruction},{role:'user',content:JSON.stringify(query)}],
      feeCapture:trace.capture}).finally(()=>pending.delete(fingerprint))
    job={result,audit:trace.id}
    pending.set(fingerprint,job)
  }
  return job
}
type Approval=NonNullable<ReturnType<typeof separateTreatment>>
// A confirmed order closes a prior gap independently of any suggestion.
// If that authority is withdrawn, the next lookup starts a fresh enquiry.
export function settleResearch(intent:Intent,receipt:Approval,resolve:()=>Approval|undefined){
  const key=keyFor(intent),a=feeAccounting(),old=readReview(key)
  if(!a||!old?.missing.length)return
  const trace=feeTrace(key)
  const revision=feeHash(['provider-order',receipt.id,receipt.digest,receipt.cny])
  onSuccessfulReport(key,async()=>{
    const current=resolve()
    if(!current||feeHash(current)!==feeHash(receipt))return
    const next=canonicalReview({...old,checked:new Date().toISOString(),revision,missing:[],
      rules:reusableRules(intent),candidateDigests:[],corroborated:[]})
    const wrote=await saveReview(next,feeHash(old))
    const after=readReview(key)
    const resolved=wrote&&feeHash(after)===feeHash(next)?old.missing:[]
    a.fees.resolved.push(...resolved)
    await trace.record('decision',{type:'independent-order',before:old,after,wrote,open:after?.missing??old.missing,
      resolved,addedPrices:0,receipt:{id:receipt.id,digest:receipt.digest}})
  })
}
export async function planBudget(intent:Intent,chat:Chat,documents:readonly {id:string;digest:string}[]=[]){
  const a=feeAccounting()
  if(!a||process.env.REPORT_PRICE_LOOKUP==='false'||intent.purpose==='visit')return
  const {fees}=a,key=keyFor(intent),old=readReview(key),trace=feeTrace(key)
  const refs=termsFor(intent),known=reusableRules(intent,refs)
  const primary=independentDocuments()
  const revision=feeHash([researchInstruction,intent,primary.map(x=>feeHash(x)),refs.map(r=>[r.id,r.digest]),documents.map(r=>[r.id,r.digest]).sort()])
  const scenario=courseContract(intent)
  const beforeScenario=scenario?readReview(scenario.key)?.illustration:undefined
  const prior=readIllustration(intent,true)
  if(prior){
    a.reuse(1)
    fees.known++
    fees.estimatesReused++
    onSuccessfulReport(key,()=>trace.record('decision',{type:'planning-reuse',before:prior,after:readIllustration(intent,true),
      contract:scenario?.contract,reusedEstimate:true,addedPrices:0,wrote:false,open:[],resolved:[]}))
    return
  }
  const open=[intent.programme?'programme-services':scenario?'treatment-estimate':intent.purpose==='remaining'?'remaining-care':intent.purpose==='historic'?'historic-bill':'treatment-quote']
  // Public tariffs and ceilings remain private audit context. They neither
  // supply a model hint nor qualify a hospital's complete charge.
  const regional=intent.treatment==='CAR-T'?publicChecks():[]
  const sources=refs.map(({id,url,digest,checkedAt,sections})=>({id,url,digest,checkedAt,sections}))
  a.reuse(known.length)
  fees.rulesReused+=known.length
  fees.known+=known.length
  fees.open.push(...open)
  fees.pending++
  const before=old??null
  const sharedKey=ruleKey(intent)
  const sharedBefore=sharedKey?readReview(sharedKey)??null:null
  const common={type:'treatment-research',before,sharedBefore,sources,regional,open,reused:known,addedPrices:0,resolved:[]}
  // A verified scope check is reusable. A price gap remains open. Only
  // suppress identical research that has already produced an auditable
  // lead, never use a failure, a drug price or a rule as a full quote.
  if(!scenario&&old?.revision===revision&&old.corroborated.length&&known.length){
    fees.noNewEvidence++
    onSuccessfulReport(key,()=>trace.record('decision',{...common,after:readReview(key)??null,wrote:false,noNewEvidence:true}))
    return
  }
  a.miss()
  let exchange:string|undefined
  let result:ReturnType<typeof assessResearch>
  const exchanges:string[]=[]
  const decode=(raw:string|undefined|null)=>assessResearch(JSON.parse((raw||'').trim()
    .replace(/^\x60{3}(?:json)?\s*/i,'').replace(/\s*\x60{3}$/, '')),intent,refs)
  try{
    const task=researchTask(intent)
    const job=ask(intent.programme?{...task,remaining:'Only missing services for the specified example. Return estimate only.'}:known.length&&(!old||old.revision===revision)?
      {...task,remaining:(scenario?'Give the missing conditional self-pay estimate. ':'Research the missing provider price only. ')+'Return an empty checks list. Do not repeat existing billing checks.'}:task,chat,trace)
    exchange=job.audit
    exchanges.push(job.audit)
    result=decode(await job.result)
    // One targeted retry for an internally inconsistent scenario. Retain
    // valid checks and leads, and never feed proposed amounts back as hints.
    if(scenario&&!result.estimate&&result.rejected.includes('incompatible-scenario')&&
      (scenario.group!=='cell'||refs.some(r=>r.id==='cellBillingTerms'&&r.sections.pathway&&r.sections.storage&&r.sections.monitoring&&r.sections.evaluation))){
      try{
        const retry=ask({...task,remaining:'Rebuild only the missing estimate from scratch. Previous scope validation failed. Echo all scope fields and only the parts requested. Fill estimateFormat. Each fixedCny field must be a number, NEVER an array. Only resources have drivers. Never vary the ward, centre, product, therapy or days. Return only estimate.'},chat,trace)
        exchanges.push(retry.audit)
        const revised=decode(await retry.result)
        result.rejected.push(...revised.rejected)
        if(revised.estimate){
          result.estimate=revised.estimate
          exchange=retry.audit
        }
      }catch{result.rejected.push('scenario-repair-unavailable')}
    }
  }catch{
    result={estimate:undefined,rules:[],candidates:[],corroborated:[],leads:[],followup:[],rejected:['unavailable']}
  }
  fees.rejected+=result.rejected.length
  fees.candidates+=result.candidates.length
  fees.verified+=result.corroborated.length
  if(result.estimate)stageIllustration(result.estimate)
  onSuccessfulReport(key,async()=>{
    const addedEstimate=!!result.estimate&&await commitIllustration(intent,result.estimate,beforeScenario)
    const currentEstimate=readIllustration(intent,true)
    const resolved=currentEstimate?open:[]
    if(currentEstimate){
      for(const item of resolved){
        const index=fees.open.indexOf(item)
        if(index>=0)fees.open.splice(index,1)
      }
      fees.pending--
      fees.resolved.push(...resolved)
      if(addedEstimate){
        fees.estimatesAdded++
        a.commit(1)
      }else{
        fees.estimatesReused++
        a.reuse(1)
      }
    }
    const live=termsFor(intent)
    const retained=known.concat(result.rules).filter((r,i,all)=>{
      const proof=corroborate(r.stage,live,intent)
      return proof&&feeHash(r)===feeHash(proof)&&all.findIndex(x=>x.stage===r.stage)===i
    })
    const active=independentDocuments()
    const corroborated=result.corroborated.filter(c=>active.some(({document:d})=>
      c.source===feeHash(d.source)&&c.digest===d.digest&&c.scope===billingKey(d.scope)))
    const next=canonicalReview({version:5,key,revision,checked:new Date().toISOString(),leads:[],
      missing:currentEstimate?[]:open,rules:retained,candidateDigests:result.candidates,corroborated})
    const changed=!!currentEstimate||corroborated.length>0||retained.length>0||result.candidates.length>0||!!old?.rules.length&&retained.length!==old.rules.length
    const write=changed&&(!old||old.revision!==revision||feeHash([old.rules,old.candidateDigests,old.corroborated,old.missing])!==feeHash([next.rules,next.candidateDigests,next.corroborated,next.missing]))
    const wrote=write&&await saveReview(next,feeHash(before))
    const after=readReview(key)??null
    const committed=wrote&&feeHash(after)===feeHash(next)
    const fresh=retained.filter(r=>!known.some(k=>feeHash(k)===feeHash(r)))
    let sharedWrote=false
    if(sharedKey&&committed&&fresh.length){
      const shared=canonicalReview({key:sharedKey,version:5,revision:feeHash(retained),checked:next.checked,
        leads:[],missing:[],rules:retained,candidateDigests:[],corroborated:[]})
      sharedWrote=await saveReview(shared,feeHash(sharedBefore))
    }
    const sharedAfter=sharedKey?readReview(sharedKey)??null:null
    const added=committed&&(!sharedKey||sharedWrote)?fresh.filter(r=>reusableRules(intent).some(v=>feeHash(v)===feeHash(r))):[]
    a.commit(added.length)
    fees.rulesAdded+=added.length
    await trace.record('decision',{...common,exchange,exchanges,after,wrote,open:next.missing,resolved,
      estimate:{contract:scenario?.contract,before:beforeScenario??null,after:currentEstimate??null,wrote:addedEstimate},sharedWrote,sharedAfter,discoveryLeads:result.leads,followup:result.followup,addedRules:added,corroborated,candidateDigests:result.candidates,rejected:result.rejected})
    for(const id of result.followup)await flagSource(id)
    if(intent.treatment==='CAR-T'){
      const present=new Set<string>([...live,...regional].map(v=>v.id))
      if(episodeCase())present.add(episodeId)
      for(const id of researchIds)if(!present.has(id))await flagSource(id)
      for(const ref of documents)if(['shSinoCourse','shRelmaIntl'].includes(ref.id))await flagSource(ref.id)
    }
    await queueDiscovery(intent.treatment)
  })
}

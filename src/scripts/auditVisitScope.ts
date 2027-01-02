// Inputs are anonymised reports after reconciliation, patient copies, and
// optionally the list of case/item pairs whose disposition must be proved.
// Do not log patient text, documents, prices or source credentials.
import { readFileSync } from 'node:fs'
import { isDeepStrictEqual as same } from 'node:util'
import { z } from 'zod'
import type { GeneratedReport } from '../report/types.js'
import { cleanReportCopy } from '../report/reportCopy.js'
import { total } from '../report/aningBudget.js'
import { wholeQuote } from '../report/pricing/wholeQuotes.js'
import { unitMismatch } from '../report/pricing/optionalServices.js'
import { hasInlineAmount, precisionClaim, unprovenPriceBasis } from '../report/pricing/feeText.js'
import { cnyPerUsd, convertUsd, reportExchange } from '../report/pricing/exchange.js'
import { finishComparison } from '../report/marketDecision.js'
import { belongsToAnotherStage } from '../report/episodeAdvice.js'
import { patientWording } from '../report/patientWording.js'
import { patientCostText } from '../report/patientCostText.js'
import { clinicOrder } from '../report/pricing/clinicOrders.js'
import { orderKind } from '../report/pricing/orderMatch.js'
import { reportedRate } from '../report/pricing/visitProof.js'
import { storedComparison } from '../report/pricing/references.js'
import { hasVisitMarket, visitMarkets, visitOffer } from '../report/pricing/overseasVisits.js'
import { planningIntent } from '../report/pricing/planScope.js'
import { treatmentExample } from '../report/pricing/estimateWording.js'
import { matchedSelfPay } from '../report/routeReview.js'

const id = z.string().min(1)
const lang = z.enum(['zh','en','id','ms','pt'])
const pair = z.tuple([z.number().nonnegative().finite(),z.number().nonnegative().finite()]).refine(([lo,hi])=>hi>=lo)
const line = z.object({item:id,cny:pair.nullable()}).passthrough()
const valid = z.object({aning:z.object({budget:z.object({
  standard:id,medical:z.array(line).nonempty(),living:z.array(line).length(4),extras:z.array(line).optional(),
})})})
const rows = z.array(z.object({id,locale:lang,request:z.string().optional(),report:z.custom<GeneratedReport>(x=>valid.safeParse(x).success)})).nonempty()
const load = (name:string)=>JSON.parse(readFileSync(name,'utf8'))
const inputs = rows.parse(load(process.argv[2]))
const publicRows = rows.parse(load(process.argv[3]))
const targets = process.argv[4] ? z.array(z.object({id,item:id})).nonempty().parse(load(process.argv[4])) : []
const key = (id:string,item:string)=>JSON.stringify([id,item])
const open = new Set(targets.map(t=>key(t.id,t.item)))
const views = new Map(publicRows.map(r=>[r.id,r]))
if (views.size!==publicRows.length || inputs.length!==views.size ||
    inputs.length!==new Set(inputs.map(v=>v.id)).size || open.size!==targets.length)
  throw Error('Expected one matching patient copy for each case and a unique target list')
const norm = (v:string)=>v.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
// Independent evidence check for the projected fee. The country/currency,
// service, issuer and source row must survive the public-copy step.
type Row=GeneratedReport['aning']['world']['routes'][number]
type Locale=z.infer<typeof lang>
function matchesIssuer(route:Row,locale:Locale){
  if(!route.visitQuote)return false
  if(route.currency==='SGD'){
    const site=locale==='zh'?'新加坡中央医院':'Singapore General Hospital'
    return route.visitQuote.scope==='consultation'&&!route.visitQuote.from&&route.visitQuote.facility===site&&
      same(reportedRate(storedComparison('sgSpecialist')),route.local)
  }
  if(!hasVisitMarket(route.currency))return false
  const issuer=visitMarkets[route.currency]
  const offer=visitOffer(route.currency,locale)
  return issuer.every(key=>!!storedComparison(key))&&same(offer.visitQuote,route.visitQuote)&&
    offer.method===route.method&&!route.priceComparable&&same(reportedRate(storedComparison(issuer[0])),route.local)
}
// Only exact reproductions of a bill or of an independently linked,
// non-billed line are allowed. Blank the price text before reconstruction.
function narrativePrices(request:string|undefined,internal:GeneratedReport,visible:GeneratedReport['aning'],locale:Locale){
  const raw=internal.aning,b=visible.budget
  const bad:string[]=[]
  const fields=[b.standardNote,visible.world.warning,...visible.world.interpretation.slice(1),
    ...(visible.team?.hospitals??[]).map(h=>h.profile)]
  if(fields.some(s=>s&&hasInlineAmount(s)))bad.push('unreconciled narrative price')
  const first=visible.world.interpretation[0]
  if(first&&hasInlineAmount(first)){
    const a=structuredClone(raw)
    const amount=total(b.medical)
    const home=a.world.routes[0]
    if(a.budget.standard!==b.standard){
      const projected=structuredClone(internal)
      patientWording(projected,locale)
      if(projected.aning.budget.standard!==b.standard)bad.push('inconsistent comparison service')
      a.budget.standard=projected.aning.budget.standard
    }
    a.world.interpretation[0]=''
    finishComparison(a,locale)
    if(!amount||!home||!same(amount,home.local)||hasInlineAmount(b.standard)||
        hasInlineAmount(home.visitQuote?.facility??'')||a.world.interpretation[0]!==first||
        !same(raw.world.routes.map(r=>[r.local,r.usd,r.currency,r.visitQuote]),
          visible.world.routes.map(r=>[r.local,r.usd,r.currency,r.visitQuote])))bad.push('unreconciled comparison price')
  }
  const proof=raw.pricing?.assessment?.planning
  if(proof){
    const intent=planningIntent(request||internal.need||'')
    const text=intent&&(locale==='en'||locale==='zh')&&treatmentExample(intent,locale,b.medical.length===1)
    if(!text||!same(proof,text.proof)||b.planComparison!==text.preview||b.costAdvice!==text.coverage||
       b.alternativeCny||!(b.schedule?.reviewOnly||raw.pricing?.assessment?.service==='visit'))bad.push('unreconciled conditional estimate')
  }else if(b.costAdvice&&hasInlineAmount(b.costAdvice)){
    const basis=raw.pricing?.budgetBasis
    const kind=orderKind(basis?.source)
    const order=kind&&clinicOrder({kind},locale==='zh')
    if(!basis||!order||!order.basis.related?.length||basis.digest!==order.basis.digest||
      !same(basis.related,order.basis.related)||!same(order.medical.map(v=>v.cny),b.medical.map(v=>v.cny))||
      order.advice!==b.costAdvice)bad.push('unreconciled related charge')
  }
  return bad
}
const summary = {reports:inputs.length,complete:0,partial:0,confirmed:0,conditional:0,outsideStage:0,disclosed:0,foreign:0,targets:targets.length,errors:0}
for (const {id,locale,report,request} of inputs) {
  const result=views.get(id)
  if(!result || result.locale!==locale)throw Error('Language or case mismatch')
  const errors = new Set<string>()
  const internal=report.aning.budget
  const expected=cleanReportCopy(report,locale).aning.budget
  const a=result.report.aning
  const b=a.budget
  const fx=reportExchange(report.aning.pricing?.exchange)
  if(a.rate!==cnyPerUsd(fx) || a.rateDate!==fx.day)errors.add('inconsistent exchange reference')
  for(const [i,route] of a.world.routes.entries()){
    if(i<2)continue
    if(!route.local && !route.usd)continue
    summary.foreign++
    if(!matchesIssuer(route,locale)||!matchedSelfPay(route) || !route.local?.[0] || route.local[0]>route.local[1] ||
       !same(route.usd,convertUsd(route.local,route.currency,fx)))errors.add('foreign amount '+i)
  }
  const narrative=[b.costAdvice,b.standardNote,a.world?.warning,...(a.world?.interpretation??[]),
    ...(a.team?.hospitals??[]).map(h=>h.profile)]
  for(const label of narrativePrices(request,report,a,locale))errors.add(label)
  if([...narrative,...(b.reminders??[]),a.team?.quoteNote,a.team?.costFactors,b.next,...(b.guide?.faq??[]).map(pair=>pair[1])]
    .some(s=>s && (precisionClaim.test(s) || unprovenPriceBasis.test(s))))errors.add('unsupported price claim')
  const receipts=report.aning.pricing?.optionalPrices ?? []
  const notes=norm((b.patientReminders ?? []).join(' '))
  if(!same(internal.medical.map(r=>r.cny),b.medical.map(r=>r.cny)) ||
     !same(internal.living.map(r=>r.cny),b.living.map(r=>r.cny)) ||
     !same(internal.alternativeCny,b.alternativeCny))errors.add('altered ledger')
  if(!b.schedule?.dailyLiving || b.living.some(r=>!r.cny))errors.add('incomplete daily costs')
  if(b.patientReminders?.length!==3 || !same(b.reminders,b.patientReminders))errors.add('notes')
  if(a.pricing?.assessment || a.pricing?.records || a.pricing?.optionalPrices || a.pricing?.scenarios)errors.add('private ledger exposed')
  if(!total(b.medical)){
    summary.partial++
    if(!b.medical.some(r=>r.cny) || report.aning.pricing?.budgetBasis?.kind!=='partial' ||
       b.medical.some(r=>!r.cny && !r.note?.trim()))errors.add('unexplained subtotal')
  }else summary.complete++
  for(const [n,amount] of [total(b.medical),b.alternativeCny].entries()){
    const route=a.world.routes[n]
    if(!route || route.currency!=='CNY' || (!route.local && !route.usd))continue
    if(!amount || !same(route.local,amount) || !same(route.usd,amount.map(x=>Math.round(x/a.rate))))
      errors.add('route amount '+n)
  }
  const published=b.extras ?? []
  let conditional=0,confirmed=0
  for(const [i,row] of (internal.extras ?? []).entries()){
    const item=expected.extras![i].item
    const target=key(id,row.item)
    if(!row.cny){
      conditional++
      const elsewhere=(locale==='zh'||locale==='en')&&belongsToAnotherStage(internal,
        [internal.disease,report.need].filter(Boolean).join(' '),row.item)
      // Wording such as the bookkeeping suffix 增量 may change. Require
      // the complete service and all of its quantity/coverage qualifiers.
      const label=norm(patientCostText(item,'patientReminders',locale))
      const described=!!label&&(notes.includes(norm(item))||notes.includes(label))
      if(elsewhere)summary.outsideStage++
      else if(described)summary.disclosed++
      if(elsewhere===described || published.some(r=>norm(r.item)===norm(item)||norm(r.item)===label))
        errors.add('condition '+i)
    }else{
      const q=wholeQuote(internal,row,locale,report.need)
      const proofs=receipts.filter(v=>v.item===row.item)
      const ref=proofs[0]
      if(!q || proofs.length!==1 || ref.digest!==q.digest || ref.source!==q.id || ref.url!==q.url ||
         ref.checkedAt!==q.checkedAt || ref.unit!==q.unit || !same(q.cny,row.cny) ||
         unitMismatch(row) || published.filter(r=>r.item===item && same(r.cny,row.cny)).length!==1)
        errors.add('unverified charge '+i)
      else confirmed++
    }
    open.delete(target)
  }
  if(published.length!==confirmed || confirmed!==receipts.length)errors.add('receipt count')
  summary.confirmed+=confirmed;summary.conditional+=conditional;summary.errors+=errors.size
  console.log(JSON.stringify({id,locale,confirmed,conditional,complete:!!total(b.medical),errors:[...errors]}))
}
summary.errors+=open.size
console.error(JSON.stringify({...summary,missing:open.size}))
if(summary.errors)process.exitCode=2

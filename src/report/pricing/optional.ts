import { coveredOption, scopeNote, unitMismatch } from './optionalServices.js'
import { wholeQuote, consistentReceipt, type Base } from './wholeQuotes.js'
import type { Evidence } from './catalog.js'
import type { Languages } from './unitLabels.js'

type Sources=Pick<Evidence,'scenarios'|'optionalPrices'>
type Row=Base['medical'][number]

// Re-evaluate every read, including legacy numeric rows. Only recover the
// original service from old display projections. Never trust a saved amount,
// a tariff selected by a model, or the list of recommended hospitals.
export function applyOptionalRates(b:Base,lang:keyof Languages,evidence?:Sources,need='') {
  const previous=evidence?.optionalPrices ?? []
  const inputs=b.extras ?? []
  const rows:Row[]=[]
  const refs:typeof previous=[]
  const oldSlides=evidence?.scenarios?.filter(s=>s.unit==='slide-review') ?? []
  const restored=new Set<string>()
  const candidates=new Map<Row,NonNullable<ReturnType<typeof wholeQuote>>>()
  for (const raw of inputs) {
    const prior=previous.find(x=>x.item===raw.item)
    const original=prior?.original
    // Early receipts may lack the source wording. Withdraw the amount and
    // its unit, but retain the patient's condition for a fresh scope review.
    if(original) {
      // Previous versions split a compound service into several display rows.
      const key=JSON.stringify([original.item,original.note,original.billing])
      if(restored.has(key))continue
      restored.add(key)
    }
    const row:Row={...(original ?? raw),cny:null}
    if(coveredOption(row,b.medical,inputs))continue
    if((prior && !original) || oldSlides.some(s=>s.item===row.item))row.note='—'
    if(/[¥￥$]|\b(?:CNY|RMB|USD)\b|\d\s*元/i.test(row.note))row.note='—'
    row.note=scopeNote(row,lang)
    const quote=evidence && !unitMismatch(row) && wholeQuote(b,row,lang,need)
    if(quote && !b.medical.some(m=>m.item===row.item))candidates.set(row,quote)
    rows.push(row)
  }
  const claims=[...candidates.values()]
  for(const [row,quote] of candidates){
    if(consistentReceipt(quote,claims)){
      row.cny=[...quote.cny]
      const {id,...receipt}=quote
      const {item,note,billing}=row
      refs.push({...receipt,source:id,item,original:{item,note,
        ...(billing==='conditional'||billing==='separate'||billing==='upgrade'?{billing}:{})}})
    }
  }
  if(b.extras)b.extras=rows
  if(evidence) {
    if(refs.length)evidence.optionalPrices=refs
    else delete evidence.optionalPrices
    if(oldSlides.length)evidence.scenarios=evidence.scenarios?.filter(r=>r.unit!=='slide-review')
  }
  return inputs.length!==rows.length || inputs.some((v,i)=>v.cny?.join()!==rows[i]?.cny?.join())
}

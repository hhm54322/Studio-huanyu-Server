import { type Base, wholeQuote, consistentReceipt } from './wholeQuotes.js'
import type { Evidence } from './catalog.js'
import { unitMismatch } from './optionalServices.js'

type Language='zh'|'en'
type Quote=typeof wholeQuote

// Check the entire original order before changing any line. One receipt
// cannot be spent twice. This function is also safe on read-only replay.
export function confirmedCharges(b:Base,lang:Language,need:string,quote:Quote=wholeQuote){
  const missing=b.medical.filter(m=>m.cny===null&&(!m.billing||m.billing==='separate')&&!unitMismatch(m))
  const checked=missing.map(row=>({row,receipt:quote(b,row,lang,need)}))
  const receipts=checked.flatMap(({receipt})=>receipt?[receipt]:[])
  const priced=checked.filter(({receipt})=>receipt&&consistentReceipt(receipt,receipts))
  return {priced,missing:missing.filter(row=>!priced.some(c=>c.row===row))}
}

// Restore a gap before every price check. Saved amounts, cached decisions
// and model proposals have no authority to reinstate a withdrawn tariff.
export function applyVerifiedCharges(b:Base,lang:Language,need:string,e:Pick<Evidence,'primaryReceipts'|'budgetBasis'>,quote:Quote=wholeQuote){
  const previous=e.primaryReceipts
  for(const entry of previous??[]){
    const original=b.medical[entry.index]
    const row=original?.item===entry.item?original:b.medical.find(m=>m.item===entry.item)
    if(row)row.cny=null
  }
  delete e.primaryReceipts
  if(!e.budgetBasis?.source&&need){
    const {priced}=confirmedCharges(b,lang,need,quote)
    for(const {row,receipt} of priced){
      if(!receipt)continue
      row.cny=[...receipt.cny]
      ;(e.primaryReceipts??=[]).push({index:b.medical.indexOf(row),item:row.item,...receipt})
    }
  }
  return JSON.stringify(previous)!==JSON.stringify(e.primaryReceipts)
}

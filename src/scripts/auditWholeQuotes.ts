// Usage: reports:audit-whole reports.json requests.json
// Both inputs stay local. requests.json is [{id,item}] with a unique case/item.
// Exit 2 for insufficient evidence, even if every report rendered correctly.
import { readFileSync } from 'node:fs'
import { z } from 'zod'
import { requestKey,wholeQuote,type Base } from '../report/pricing/wholeQuotes.js'
import { unitMismatch } from '../report/pricing/optionalServices.js'
import type { Evidence } from '../report/pricing/catalog.js'
const read=(file:string)=>JSON.parse(readFileSync(file,'utf8'))
const id=z.string().min(1)
const locale=z.enum(['zh','en','id','ms','pt'])
const cases=z.array(z.object({id,locale,report:z.object({need:z.string(),aning:z.object({
  budget:z.custom<Base>(b=>!!b && typeof b==='object' && 'medical' in b),
  pricing:z.custom<Evidence>().optional(),
})})})).parse(read(process.argv[2]))
const requests=z.array(z.object({id,item:id})).nonempty().parse(read(process.argv[3]))
const byID=new Map(cases.map(c=>[c.id,c]))
if(byID.size!==cases.length || new Set(requests.map(r=>JSON.stringify([r.id,r.item]))).size!==requests.length)
  throw Error('Duplicate report or target')
let passed=0
for(const {id,item} of requests) {
  const subject=byID.get(id)
  const budget=subject?.report.aning.budget
  const rows=budget?.extras?.filter(x=>x.item===item)
  if(!subject || !budget || rows?.length!==1){
    console.log(JSON.stringify({id,item,status:rows?.length?'ambiguous':'missing'}))
    continue
  }
  const {locale,report:{need,aning}}=subject
  const row=rows[0]
  const request=requestKey(budget,row,locale,need)
  const q=wholeQuote(budget,row,locale,need)
  const references=aning.pricing?.optionalPrices?.filter(x=>x.item===item)??[]
  const ref=references[0]
  const ok=q && !unitMismatch(row) && references.length===1 && q.digest===ref.digest &&
    q.id===ref.source && q.url===ref.url && q.unit===ref.unit && q.checkedAt===ref.checkedAt &&
    row.cny?.length===2 && q.cny.every((v,i)=>v===row.cny?.[i] && v===ref.cny[i])
  if(ok)passed++
  console.log(JSON.stringify({id,item,locale,request,status:ok?'verified':row.cny?'unproven':'unpriced'}))
}
console.error(JSON.stringify({requested:requests.length,passed,blocked:requests.length-passed}))
if(passed!==requests.length)process.exitCode=2

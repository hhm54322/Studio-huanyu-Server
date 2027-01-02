import {createHash} from 'node:crypto'
import {publicDocument} from './publicDocument.js'
import {visible} from './projects.js'
import {SourceStore} from './refresh.js'
import {sameScope,type Reference,type Request} from './planningTypes.js'

// An indication-level planning guide can corroborate an illustrative budget.
// It cannot verify any hospital charge or the applicability of a product.
// Source-specific terms belong only to this collector.
const guide='https://www.chinamedical.care/guide/car-t-treatment-cost-china'
const hash=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex')
const pair=(a:string,b:string):[number,number]=>[Number(a.replaceAll(',','')),Number(b.replaceAll(',',''))]
export function readCycleGuide(doc:string,checkedAt:string):Reference|null{
  const t=visible(doc)
  if(!/international self-pay patient/i.test(t)||!/illustrative planning model/i.test(t)||
    !/single commercial CAR-T treatment episode in China/i.test(t)||!/Self-Pay Planning Model/i.test(t)||
    !/Work-up, imaging & apheresis.*Bridging therapy \(if required\).*Lymphodepletion & infusion.*Inpatient stay & routine labs.*supportive care.*Non-medical travel & lodging/i.test(t)||
    /withdrawn|no longer valid|superseded|outdated guide/i.test(t))return null
  const standard=[...t.matchAll(/commercial CAR-T products \(RMB ([\d,]+)–([\d,]+) drug list price\): Illustrative full medical cycle typically totals RMB ([\d,]+)–([\d,]+)[^.]{0,40}.*?including hospitalisation, pre-conditioning, monitoring and routine supportive care\./gi)]
  const revised=[...t.matchAll(/CD19 B-cell lymphomas\): [^.]{0,130}\(effective (\d{1,2} [a-z]+ 20\d\d)\), the listed drug price dropped to RMB ([\d,]+) \(.{1,70}?\)\. Keeping hospital care estimates constant, an illustrative full medical cycle is roughly RMB ([\d,]+)–([\d,]+) .{1,80}?subject to each hospital.s international self-pay billing policy/gi)]
  if(standard.length!==1||revised.length!==1)return null
  const [,min,max,lower,upper]=standard[0], [,from,drug,low,high]=revised[0]
  const since=Date.parse(from+' UTC')
  if(!Number.isFinite(since)||since>Date.parse(checkedAt)+8*3600000)return null
  const bands=[
    {id:'commercial',anchor:pair(min,max),total:pair(lower,upper)},
    {id:'revised',anchor:pair(drug,drug),total:pair(low,high)},
  ]
  if(bands.some(({anchor:[a,b],total:[x,y]})=>![a,b,x,y].every(v=>Number.isSafeInteger(v)&&v>0)||
      a>b||x>y||x<=a||y<=b)||bands[0].anchor[0]<=bands[1].anchor[1])return null
  const content={
    id:'cnCellCycle',url:guide,treatment:'CAR-T',scope:'commercial-adult-lymphoma',
    unit:'course',quantity:1,
    included:['workup','collection','cell-product','conditioning','infusion','inpatient-monitoring','routine-support'],
    excluded:['bridging','major-complications','extended-stay','travel'],
    precision:10000,bands,
  }
  return {...content,checkedAt,digest:hash(content)}
}
type Collector={url:string;parse:(doc:string,checkedAt:string)=>Reference|null}
const registry:Record<string,Collector>={
  cnCellCycle:{url:guide,parse:readCycleGuide},
}
export const researchIds=Object.keys(registry)
const store=new SourceStore<Reference>(undefined,undefined,undefined,(id,ref)=>{
  const {checkedAt,digest,...content}=ref
  return Number.isSafeInteger(ref.precision)&&ref.precision>0&&Object.hasOwn(registry,id)&&ref.id===id&&registry[id].url===ref.url&&digest===hash(content)
})
export function referencesFor(intent:Request){
  if(process.env.REPORT_PRICE_LOOKUP==='false')return []
  return researchIds.flatMap(id=>{
    const ref=store.local(id)
    return ref&&sameScope(intent,ref)?[ref]:[]
  })
}
export async function collectResearch(ids:readonly string[]=researchIds,get=publicDocument){
  const updated:string[]=[]
  for(const id of researchIds.filter(v=>ids.includes(v))){
    const {url,parse}=registry[id]
    const result=await store.refresh(id,async()=>{
      const page=await get(url)
      return parse(page.doc,page.checkedAt)
    },v=>v.digest)
    if(result)updated.push(id)
  }
  return updated
}

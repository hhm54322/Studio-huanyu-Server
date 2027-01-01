import { SourceStore } from './refresh.js'
import { publicDocument } from './publicDocument.js'

// An advertised planning range is not a tariff of any clinic on the
// shortlist. Keep procedure, unit, inclusions and exclusions indivisible.
export const singleArch = {
  id:'univadocFixedArch',url:'https://www.univadoc.com/en/dental/implants',
  channel:'self-pay',procedure:'All-on-4',unit:'one-arch',currency:'CNY',
  included:['scan','consultation','surgery','fixtures','abutments','provisional','definitive bridge',
    'laboratory work','medication','follow-up imaging'],
  excluded:['graft','sinus lift','extra implant'],
} as const
type Scope = typeof singleArch
export type GuidePrice = {scope:Scope; cny:[number,number]; checkedAt:string; digest:string}
const observation:GuidePrice={
  scope:singleArch,cny:[68000,128000],checkedAt:'2027-01-01T14:30:33Z',
  digest:'1a838b608b4c746cdead583e38cdb99357fab6498ff1912e4564b3b029a38202',
}

const store=new SourceStore<GuidePrice>(undefined,undefined,undefined,(id,row)=>
  id===singleArch.id&&JSON.stringify(row.scope)===JSON.stringify(singleArch)&&
  row.cny.length===2&&row.cny.every(x=>Number.isSafeInteger(x)&&x>0)&&row.cny[0]<=row.cny[1])
export const archGuide=()=>store.local(singleArch.id,observation)

// Read the structured FAQ, not the first currency symbol on a campaign
// page. A revised range can be published without a code change. A changed
// billing basis must not inherit the last price under a different meaning.
export function extractGuide(doc:string):GuidePrice['cny']|undefined {
  const [blob,duplicate]=doc.matchAll(/<script\b[^>]*\bid=["']patient-faq-schema["'][^>]*>([\s\S]*?)<\/script>/giu)
  if(!blob||duplicate)return
  let rows:unknown
  try {rows=JSON.parse(blob[1]).mainEntity} catch {return}
  if(!Array.isArray(rows))return
  const texts=rows.map(x=>x?.acceptedAnswer?.text).filter((s):s is string=>typeof s==='string')
    .map(s=>s.normalize('NFKC').replace(/\s+/gu,' ').trim())
  const unique=(pattern:RegExp)=>{
    const hits=texts.filter(s=>pattern.test(s))
    return hits.length===1?hits[0]:undefined
  }
  const price=unique(/\bsingle All-on-4 arch\b/i)
  const cover=unique(/^One figure covers\b/i)
  const trip=unique(/first trip is .{1,22} days for consultation/i)
  if(!price||!cover||!trip)return
  const [bill,adjustment]=cover.toLowerCase().split(/\.\s/)
  if(!singleArch.included.every(x=>bill.includes(x))||!singleArch.excluded.every(x=>adjustment?.includes(x))||
    !/re-quoted/i.test(adjustment)||/\b(?:except|excluding|excludes?|without|not|only|extra|optional|or)\b/iu.test(bill)||
    !/both jaws, All-on-6, grafting or zygomatic implants change the figure/i.test(price)||
    !/first trip is 10[-–]14 days.+provisional.+six months.+second trip is another 10[-–]14 days for the definitive bridge/i.test(trip))return
  const range=price.match(/^A single All-on-4 arch [^¥.]{0,40}(?:¥|CNY\s*)(\d+(?:,\d{3})*)\s*[-–—]\s*(\d+(?:,\d{3})*) guide range, depending on the fixture system and whether the definitive bridge/i)
  if(!range||/\b(?:deposit|discount|excludes?|without|only|not included|additional charge)\b/i.test(price))return
  const [low,high]=range.slice(1).map(x=>Number(x.replaceAll(',','')))
  if(low>0&&low<=high&&Number.isSafeInteger(high))return [low,high]
}

export function refreshServiceGuides(get=publicDocument) {
  return store.refresh(singleArch.id,async()=>{
    const {doc,digest,checkedAt}=await get(singleArch.url)
    const cny=extractGuide(doc)
    return cny?{scope:singleArch,cny,digest,checkedAt}:null
  },row=>JSON.stringify([row.scope,row.cny]))
}

import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { mkdir, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { accessSource, accessSources, verifyAccess, type AccessId } from './clinicGuideSources.js'
import { reviewedGuides } from './clinicReview.js'
import { publicDocument, PublicSourceError } from './publicDocument.js'
import { dataDir } from './refresh.js'

// Only hospital identities and how a clinic works. This register has no
// charges, availability, waiting times, personal data or eligibility scores.
// Verify before release, then recheck during source refresh. A removed page
// or a changed instruction immediately withdraws the affected entry.
type Review = { revision:string; checkedAt:string; digest:string|null }
type Register = Partial<Record<AccessId,Review>>
type Stamp = { digest:string; checkedAt:string }
const period = 30 * 86400000
const revision = (id:AccessId) => createHash('sha256').update(JSON.stringify(accessSources[id])).digest('hex')
export const guideIds=Object.keys(accessSources) as AccessId[]
const file = () => join(dataDir(),'clinic-guides.json')
const shape = (id:AccessId,r?:Review,now=Date.now()) =>
  !!r && r.revision===revision(id) && typeof r.checkedAt==='string' && Date.parse(r.checkedAt)<=now &&
    (r.digest===null || (typeof r.digest==='string' && /^[a-f0-9]{64}$/i.test(r.digest)))

export function mergeReviews(current:Register, incoming:Register, now=Date.now()) {
  const result:Register={}
  for(const id of guideIds) {
    const rows=[incoming[id],current[id]].filter((r):r is Review=>shape(id,r,now))
    result[id]=rows.sort((a,b)=>Date.parse(b.checkedAt)-Date.parse(a.checkedAt) ||
      Number(a.digest!==null)-Number(b.digest!==null))[0]
  }
  return result
}

function load():Register {
  try {
    const saved=JSON.parse(readFileSync(file(),'utf8'))
    return mergeReviews(reviewedGuides,saved)
  } catch(e) {
    if((e as NodeJS.ErrnoException).code==='ENOENT')return mergeReviews({},reviewedGuides)
    console.warn('Unreadable clinic review register')
    return {}
  }
}
let current:Register | undefined
export function publishedGuides(requested:string[],register?:Register,now=Date.now()){
  if(!requested.length)return []
  const entries=register ?? (current??=load())
  return [...new Set(requested)].filter(accessSource).flatMap(id=>{
    const entry=entries[id]
    if(!entry?.digest || !shape(id,entry,now) || now-Date.parse(entry.checkedAt)>period)return []
    const {url,zh,en}=accessSources[id]
    return [{id,url,checkedAt:entry.checkedAt,digest:entry.digest,summary:zh,summaryEn:en}]
  })
}

export function isPublishedGuide(id:AccessId,stamp:Stamp) {
  const [entry]=publishedGuides([id])
  return entry?.digest===stamp.digest && entry?.checkedAt===stamp.checkedAt
}

export async function reviewGuide(id:AccessId, get=publicDocument):Promise<Review|undefined>{
  const rev=revision(id)
  try {
    const {doc,digest,checkedAt}=await get(accessSources[id].url)
    return {revision:rev,checkedAt,digest:verifyAccess(id,doc)?digest:null}
  } catch(error) {
    if(error instanceof PublicSourceError && /^http_(404|410)$/.test(error.reason))
      return {revision:rev,checkedAt:new Date().toISOString(),digest:null}
    // An interrupted connection is neither a new publication nor a recheck.
    return undefined
  }
}

export async function inspectGuides(ids=guideIds,get=publicDocument) {
  const queue=ids.slice()
  const checked:Register={}
  await Promise.all(Array.from({length:4},async()=>{
    let id:AccessId|undefined
    while((id=queue.shift()))checked[id]=await reviewGuide(id,get)
  }))
  return checked
}

export async function refreshClinicGuides() {
  const updates=await inspectGuides()
  current=mergeReviews(current??load(),updates)
  const missing=guideIds.filter(id=>!updates[id]?.digest)
  if(missing.length)console.warn('Clinic guide review incomplete',missing.join(','))
  await mkdir(dataDir(),{recursive:true,mode:0o700})
  const dest=file(),tmp=dest+'.'+process.pid+'.tmp'
  await writeFile(tmp,JSON.stringify(current),{mode:0o600})
  await rename(tmp,dest)
}

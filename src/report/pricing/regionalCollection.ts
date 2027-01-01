import { createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { importOrderPage, orderIds, orderUrl, type TableId } from './orderCatalog.js'
import { sources } from './catalog.js'
import { publicDocument } from './publicDocument.js'
import { importReference, regionalPages } from './references.js'
import { importShenzhenFees } from './retrieve.js'

// Maintenance CLI, never loaded by a patient endpoint. Run "collect" on
// another trusted host and pipe stdout over the project's SSH connection
// into "publish". Only public HTML crosses the pipe. The publication path
// accepts neither parsed amounts nor URLs outside the reviewed catalogue.
const primary={...regionalPages,sz:sources.sz.url}
const pages={...primary,...Object.fromEntries(orderIds.map(id=>[id,orderUrl(id)])) as Record<TableId,string>}
type Id=keyof typeof pages
type Copy=Awaited<ReturnType<typeof publicDocument>>
const validId=(k:string):k is Id=>Object.hasOwn(pages,k)
const fingerprint=(text:string)=>createHash('sha256').update(text).digest('hex')
export async function capture(id:string,get=publicDocument){
  if(!validId(id))throw Error('Unknown public page')
  const url=pages[id]
  const first=await get(url)
  const second=await get(url)
  return {id,url,copies:[first,second]}
}
export async function publishCopies(packet:Awaited<ReturnType<typeof capture>>) {
  const {id,url,copies}=packet
  if(!validId(id)||url!==pages[id]||!Array.isArray(copies)||copies.length!==2)return null
  function check(page:Copy):typeof publicDocument {
    if(typeof page?.doc!=='string'||!page.doc||page.doc.length>7_000_000||
       typeof page.checkedAt!=='string'||!Number.isFinite(Date.parse(page.checkedAt))||
       // TextDecoder removes the optional UTF-8 BOM. Keep the original digest.
       ![fingerprint(page.doc),fingerprint('\ufeff'+page.doc)].includes(page.digest))
      throw Error('Invalid public document')
    return async requested=>{
      if(requested!==url)throw Error('Unregistered source')
      return {doc:page.doc,digest:page.digest,checkedAt:page.checkedAt}
    }
  }
  const batch:[typeof publicDocument,typeof publicDocument]=[check(copies[0]),check(copies[1])]
  if(id==='sz')return importShenzhenFees(batch)
  if(id==='shReview'||id==='szHeadNeckImrt'||id==='qmuEndoscopy')return importReference(id,batch)
  return importOrderPage(id,batch)
}
async function main(){
  const [action,...ids]=process.argv.slice(2)
  if(action==='collect'){
    const selected=ids.length?ids:Object.keys(primary)
    if(!selected.every(validId))throw Error('Unknown public page')
    for(const id of new Set(selected)){
      try {process.stdout.write(JSON.stringify(await capture(id))+'\n')}
      catch { console.error('Unable to collect',id);process.exitCode=1 }
    }
  }else if(action==='publish'&&!ids.length){
    const {createInterface}=await import('node:readline')
    let count=0
    for await(const line of createInterface({input:process.stdin})){
      try {
        const item=await publishCopies(JSON.parse(line))
        if(!item)throw Error()
        console.log(item.id,item.checkedAt,item.digest)
        count++
      }catch{
        console.error('Unverified or superseded document')
        process.exitCode=1
      }
    }
    if(!count)throw Error('No verified public sources')
  }else throw Error('Usage: regionalCollection.js collect [source IDs] | regionalCollection.js publish')
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)
  main().catch(()=>{console.error('Regional collection incomplete');process.exitCode=1})


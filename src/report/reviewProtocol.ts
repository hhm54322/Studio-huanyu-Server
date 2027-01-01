import { z } from 'zod'
import { sectionObject, unwrapSection } from './sectionRecovery.js'

// A slot is addressed by its original zero-based id throughout this
// review. Batch boundaries must never re-number the lines.
type Line=readonly [number,string,unknown]
export type ReviewTask='review'|'retry'|'replace'
export type ReviewReason='incomplete'|'json'|'shape'|'missing-replacement'|'identified'
type Batch={lines:Line[];task:ReviewTask}
const id=z.union([z.number().int().nonnegative(),z.string().regex(/^(?:0|[1-9]\d{0,5})$/).transform(Number)])
export const editText=z.string().trim().min(1).max(450)
const edit=z.object({id,text:editText}).strict()
type Edit=z.infer<typeof edit>

// Normalise only unambiguous transport variants. Two values for one
// field, unexpected decisions and status flags remain schema errors.
function editFields(value:unknown){
  if(Array.isArray(value)&&value.length===2)return {id:value[0],text:value[1]}
  if(!value||typeof value!=='object'||Array.isArray(value))return value
  const keys=new Map([['id','id'],['lineid','id'],['text','text'],['replacement','text'],['newtext','text'],['reason','reason']])
  const row:Record<string,unknown>={}
  for(const [key,v] of Object.entries(value)){
    const target=keys.get(key.replace(/[-_\s]/g,'').toLowerCase())
    if(!target||Object.hasOwn(row,target))return null
    row[target]=v
  }
  if(Object.hasOwn(row,'reason')){
    if(typeof row.reason!=='string')return null
    delete row.reason
  }
  return row
}
function body(value:unknown){
  if(!value||typeof value!=='object'||Array.isArray(value))return value
  const object=unwrapSection(value as Record<string,unknown>,['data','result'])
  const entries=Object.entries(object)
  if(entries.length!==1||!/^edits$/i.test(entries[0][0]))return object
  const changes=entries[0][1]
  if(Array.isArray(changes))return {edits:changes.map(editFields)}
  if(changes&&typeof changes==='object'&&Object.keys(changes).length)
    return {edits:Object.entries(changes).map(([id,text])=>({id,text}))}
  return object
}
export const verdict=z.preprocess(body,z.object({edits:z.array(edit)}).strict())
// Some reviewers identify problems without supplying text. This is not
// approval. Retain these IDs and get an explicit disposition for each one.
const locations=z.object({flagged:z.array(id)}).strict()
const decisions=z.object({edits:z.unknown(),confirmed:z.array(id)}).strict()
export class ReviewRetry extends Error{
  constructor(readonly reason:ReviewReason,readonly lines:number,readonly groupsDone:number,readonly resolved=0){
    super(reason)
  }
}

function halves(lines:Line[],task:ReviewTask):Batch[]{
  // A heading can be a perfectly good noun phrase. Keep each FAQ, role,
  // hospital or route with its own explanation when splitting a long group.
  const owner=(line:Line)=>line[1].match(/^(.+?\.\d+)\./)?.[1]??line[1]
  const mid=Math.ceil(lines.length/2)
  let cut=mid
  for(let delta=0;delta<=Math.floor(lines.length/4);delta++){
    const boundary=[mid-delta,mid+delta].find(i=>i>0&&i<lines.length&&owner(lines[i-1])!==owner(lines[i]))
    if(boundary!==undefined){cut=boundary;break}
  }
  return [{lines:lines.slice(0,cut),task},{lines:lines.slice(cut),task}]
}

// Work is local to one immutable review pass. Accepted batches are held
// in memory, never applied, approved or cached separately. A failed batch
// cannot invalidate the work completed on other slots.
export class ReviewPass {
  private queue:Batch[]
  private edits:Edit[]=[]
  private done=0
  constructor(lines:Line[],divide:boolean) {
    this.queue=divide&&lines.length>64?halves(lines,'review'):[{lines,task:'review'}]
  }

  private retry(reason:ReviewReason,resolved=0):never{
    const batch=this.queue[0],{lines,task}=batch
    const next=task==='replace'?'replace':'retry'
    if(lines.length>(task==='review'?48:task==='replace'?6:24))
      this.queue.splice(0,1,...halves(lines,next))
    else batch.task=next
    throw new ReviewRetry(reason,lines.length,this.done,resolved)
  }

  async collect(read:(lines:Line[],task:ReviewTask)=>Promise<string|null|undefined>){
    while(this.queue.length){
      const {lines,task}=this.queue[0]
      let raw:string|null|undefined
      try{raw=await read(lines,task)}
      catch(e){
        if(e instanceof SyntaxError)this.retry('json')
        if(e instanceof Error&&/Incomplete medical response|did not include content/.test(e.message))this.retry('incomplete')
        throw e
      }
      const answer=sectionObject(raw)
      if(!answer)this.retry('json')
      const content=unwrapSection(answer,['data','result'])
      const explicit=task==='replace'?decisions.safeParse(content):undefined
      const result=verdict.safeParse(explicit?.success?{edits:explicit.data.edits}:content)
      const found=task==='retry'?locations.safeParse(content):undefined
      if(!result.success&&!found?.success)this.retry('shape')
      const updates=result.success?result.data.edits:[]
      const confirmed=explicit?.success?explicit.data.confirmed:[]
      const ids=found?.success?found.data.flagged:[...updates.map(e=>e.id),...confirmed]
      const distinct=new Set(ids),allowed=new Map(lines.map(line=>[line[0],line[2]]))
      if(distinct.size!==ids.length||ids.some(slot=>!allowed.has(slot)))
        throw Error('invalid edit outside reviewed group or duplicate id')
      // A well-formed partial reply can resolve some flagged IDs. Hold
      // those edits off-document until the *whole* pass has completed.
      // Omission, an empty patch or echoing the original is not clearance.
      if(task==='replace'){
        const changed=updates.filter(e=>e.text!==String(allowed.get(e.id)).trim())
        const resolved=new Set([...confirmed,...changed.map(e=>e.id)])
        const pending=lines.filter(([n])=>!resolved.has(n))
        this.edits.push(...changed)
        if(pending.length){
          this.queue[0].lines=pending
          this.retry('missing-replacement',resolved.size)
        }
      }
      this.queue.shift()
      if(found?.success&&distinct.size){
        const affected=lines.filter(([slot])=>distinct.has(slot))
        this.queue.unshift({lines:affected,task:'replace'})
        throw new ReviewRetry('identified',affected.length,this.done)
      }
      if(task!=='replace')this.edits.push(...updates)
      this.done++
    }
    return this.edits
  }
}

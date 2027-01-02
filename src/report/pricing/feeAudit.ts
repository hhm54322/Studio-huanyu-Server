import { randomUUID,createHash } from 'node:crypto'
import { lstat,mkdir,writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { dataDir } from './refresh.js'
import { feeAccounting } from '../reportKnowledge.js'

// Fee-only audit is kept outside the learning store. No API key, cookies,
// URL query, submission number, raw intake or patient identity belongs here.
// Input data must already be checked by safeFeeTask or public by design.
export function feeTrace(key:string) {
  const stats=feeAccounting()?.fees
  const id=randomUUID()
  const dir=process.env.REPORT_FEE_AUDIT_DIR||join(dataDir(),'fee-audit')
  async function record(kind:string,data:unknown){
    if(!stats)return
    try{
      await mkdir(dir,{recursive:true,mode:0o700})
      const info=await lstat(dir)
      if(!info.isDirectory()||(info.mode&0o077)!==0||process.getuid&&info.uid!==process.getuid())throw Error('unsafe audit directory')
      await writeFile(join(dir,id+'.'+kind+'.json'),JSON.stringify({id,key,at:new Date().toISOString(),data}),{flag:'wx',mode:0o600})
      if(!stats.audit.includes(id))stats.audit.push(id)
    }catch{stats.auditErrors++}
  }
  let n=0
  return {id,record,capture:async(body:string,status:number,raw:string)=>{
    const digest=(v:string)=>createHash('sha256').update(v).digest('hex')
    await record('exchange-'+(++n),{body,status,raw,bodyDigest:digest(body),responseDigest:digest(raw)})
  }}
}
export type Trace=ReturnType<typeof feeTrace>

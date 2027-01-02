import { mkdir, readdir, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { dataDir } from './refresh.js'

// A demand signal carries only a registry key. The scheduled collector, never
// the submission or the model, owns the URL and the publication decision.
const queue=()=>join(dataDir(),'fee-requests')
export async function flagSource(id:string){
  if(!/^[a-zA-Z0-9_-]+$/.test(id))return
  await mkdir(queue(),{mode:0o700,recursive:true})
  try{await writeFile(join(queue(),id),'1',{flag:'wx',mode:0o600})}
  catch(e){if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e}
}
export async function pendingSources(registered:readonly string[]){
  const files=new Set(await readdir(queue()).catch(()=>[]))
  return registered.filter(id=>files.has(id))
}
export async function collected(id:string){
  await unlink(join(queue(),id)).catch(()=>{})
}

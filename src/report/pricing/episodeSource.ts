import {createHash} from 'node:crypto'
import {SourceStore} from './refresh.js'
import {publicDocument} from './publicDocument.js'
import {visible} from './projects.js'

// A coordinator's account of one international estimate. The provider,
// indication, product and bed class aren't identified. Never expose this as
// a tariff, use it to derive component rates or approve a new amount.
export const episodeId='publishedCellEpisode'
const url='https://vitalbridgechina.com/store/car-t-cost-china-breakdown/'
const included=['Cell collection (leukapheresis)','Cell manufacturing','Lymphodepleting chemotherapy',
  'CAR-T infusion','Inpatient stay','Side-effect management reserve','Required testing panel']
const excluded=['Pre-admission evaluation','Travel and accommodation','Prolonged admission',
  'Post-discharge medications','Bridging therapy']
const hash=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
type Episode={id:string;url:string;checkedAt:string;published:string;usd:number;sections:string;digest:string}
const fingerprint=(row:Omit<Episode,'digest'>)=>hash(['case-only',episodeId,url,included,excluded,row.published,row.usd,row.sections])
function valid(id:string,row:Episode){
  return id===episodeId&&id===row.id&&row.url===url&&/^[a-f0-9]{64}$/.test(row.sections)&&
    Number.isSafeInteger(row.usd)&&row.usd>0&&Date.parse(row.published)<=Date.parse(row.checkedAt)&&
    row.digest===fingerprint(row)
}
const store=new SourceStore<Episode>(undefined,undefined,undefined,valid)
function ordered(text:string,labels:string[]){
  let pos=0
  for(const label of labels){
    const start=text.indexOf(label,pos)
    if(start===-1||/(?:except|not covered|removed|excluded|instead of|no longer|without|optional)\s*[:,-]?\s*$/i.test(text.slice(Math.max(0,start-55),start)))return false
    pos=start+label.length
  }
  return true
}
export function readEpisode(doc:string,checkedAt:string){
  const txt=visible(doc.replace(/<!--[\s\S]*?-->|<(?:template|noscript)\b[^>]*>[\s\S]*?<\/(?:template|noscript)>/gi,' ')).replace(/\s+/g,' ')
  const date=txt.match(/\b(\d{1,2} [A-Za-z]+ 20\d\d) \d+ min read VitalBridge China/)
  const amount=[...txt.matchAll(/headline figure on this written quote\s*:\s*\$(\d{1,3}(?:,\d{3})+) for the full treatment episode\./gi)]
  const rows=txt.match(/Line item What it covers (.{250,3200}?)The seven lines/i)?.[1]
  const outside=txt.match(/Families should budget separately for\s*:\s*(.{140,1800}?)This is exactly/i)?.[1]
  if(!date||!Number.isFinite(Date.parse(date[1]+' UTC'))||amount.length!==1||!rows||!outside||
    !txt.includes('Original written quote from a major Chinese hospital')||!txt.includes('All prices shown are in US dollars')||
    !ordered(rows,included)||!ordered(outside,excluded)||/withdrawn|retracted|superseded|corrected amount|illustrative fictional/i.test(txt)||
    /not included|no longer|does not include|charged separately|no reserve|not covered/i.test(rows))return null
  const usd=Number(amount[0][1].replaceAll(',',''))
  const also=txt.match(/\$(\d{1,3}(?:,\d{3})+) does not include\. The written quote/i)?.[1]
  if(!also||also!==amount[0][1])return null
  const item={id:episodeId,url,checkedAt,published:new Date(date[1]+' UTC').toISOString().slice(0,10),usd,sections:hash([rows,outside])}
  const record={...item,digest:fingerprint(item)}
  return valid(episodeId,record)?record:null
}
export const episodeCase=()=>process.env.REPORT_PRICE_LOOKUP==='false'?undefined:store.local(episodeId)
export async function collectEpisode(get=publicDocument){
  const saved=await store.refresh(episodeId,async()=>{
    const page=await get(url)
    return readEpisode(page.doc,page.checkedAt)
  },row=>row.digest)
  return saved?[episodeId]:[]
}

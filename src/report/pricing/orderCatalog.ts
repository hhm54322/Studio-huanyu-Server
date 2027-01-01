import { createHash } from 'node:crypto'
import { orderTables } from './orderTables.js'
import { visible } from './projects.js'
import { publicDocument, PublicSourceError } from './publicDocument.js'
import { SourceStore } from './refresh.js'

export type TableId=keyof typeof orderTables
type Column=typeof orderTables[TableId]
type Layout=Column['layout']
export type ItemCode={ [K in TableId]:keyof typeof orderTables[K]['items'] }[TableId]
export type Facility='pkufh'|'zhejiangCancer'
type PriceTable={url:string; checkedAt:string; digest:string; selection:string; prices:Partial<Record<ItemCode,number>>}
type Selector=readonly [string,string,string,string,string,number]
const header={
  bjService:'项目编码|项目名称|计价单位|价格|项目内涵|除外内容|收费依据|国家医保编码|北京医保编码|价格分类|计价说明|备注|服务产出|价格构成|可收费耗材',
  bjDrug:'名称|剂型|规格|计价单位|价格|生产厂家|国家医保编码',
  zService:'名称|计价单位|价格|类型',
  zDrug:'名称|规格|单位|产地|零售价|医保等级|类型',
}
const category={bjService:3,bjMaterial:4,bjDrug:1}
const itemData=(id:TableId)=>Object.entries(orderTables[id].items) as [ItemCode,Selector][]
const facility=(layout:Layout):Facility=>layout.startsWith('bj')?'pkufh':'zhejiangCancer'
export const orderIds=Object.keys(orderTables) as TableId[]
const index=new Map<ItemCode,TableId>()
for(const key of orderIds)for(const [code] of itemData(key))index.set(code,key)

export function orderUrl(id:TableId) {
  const {layout,term}=orderTables[id]
  const word=encodeURIComponent(term)
  if(layout==='zService'||layout==='zDrug'){
    const drugs=layout==='zDrug'
    return 'https://www.zchospital.com/cn/medical/yibaowujia?ylfwjg_keyworld='+(drugs?'':word)+
      '&ypjg_keyworld='+(drugs?word:'')+'&type='+(drugs?'1':'2')+'&leixing='
  }
  return 'https://www.pkufh.com/Interactions/HisInquiry/MedicalPrice?medicalPriceTypeId='+category[layout]+'&name='+word
}
const normal=(v:string)=>visible(v).replace(/&(?:middot|#183|#xb7);/gi,'·').normalize('NFKC').replace(/\s+/gu,'')
const stamp=(row:string[])=>createHash('sha256').update(JSON.stringify(row)).digest('hex')
// A cached price is valid only for the same selected codes, presentations,
// billing units and non-price terms. Local seed changes cannot relabel it.
const selection=(id:TableId)=>stamp(itemData(id).map(([code,row])=>code+'='+row[4]))
const valid=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)&&v>0&&v<1e9&&Number(v.toFixed(4))===v

// The Beijing material list has the same headers as the service list.
// Check the active channel as well as the national code. Read only the
// visible table, never a search suggestion, a script, or a neighbouring row.
export function parseOrderPage(id:TableId,page:Awaited<ReturnType<typeof publicDocument>>):PriceTable|null{
  const {layout}=orderTables[id]
  const clean=page.doc.replace(/<(script|style|template)\b[^>]*>[\s\S]*?<\/\1>|<!--[\s\S]*?-->/gi,'')
  const title=normal(clean.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]??'')
  if(facility(layout)==='pkufh'){
    if(!title.includes('药品及医疗服务项目价格查询-北京大学第一医院')||
      !/本界面所显示的药品/.test(clean))return null
    const tab=clean.match(/<li\s+class=["']?currentLetter["']?\s*>\s*<a\b[^>]*>([^<]+)<\/a>/i)?.[1]?.trim()
    if(tab!==(layout==='bjMaterial'?'医用材料':layout==='bjService'?'医疗服务项目':'药品'))return null
  }else if(!title.includes('浙江省肿瘤医院')||!clean.includes('价格查询'))return null
  if(/(本表|本目录|本价格|本公示)(已|现已|即日起)?(废止|作废|撤销|失效|停止执行)/u.test(normal(clean)))return null
  const expected=header[layout==='bjMaterial'?'bjService':layout]
  const tables=[...clean.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/giu)]
    .map(m=>m[1]).filter(t=>[...t.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/giu)].map(c=>normal(c[1])).join('|')===expected)
  if(tables.length!==1)return null
  const rows=[...tables[0].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/giu)]
    .map(r=>[...r[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/giu)].map(m=>normal(m[1])))
    .filter(row=>row.length===expected.split('|').length)
  const drug=layout.endsWith('Drug')
  const nameColumn=drug||layout==='zService'?0:1, price=drug?4:layout==='zService'?2:3
  const prices:PriceTable['prices']={}
  for(const [code,[name,spec,unit,identifier,scope]] of itemData(id)){
    const matches=rows.filter(r=>r[nameColumn]===name&&
      r[drug?(layout==='bjDrug'?3:2):price-1]===unit&&(!spec||r[layout==='bjDrug'?2:1]===spec)&&
      (!identifier||r[layout==='bjDrug'?6:layout==='bjMaterial'?7:0]===identifier))
    if(matches.length!==1)continue
    const cleanRow=[...matches[0]], amount=cleanRow[price]
    cleanRow[price]=''
    // Excluding just the price makes changes in package size, manufacturer,
    // counting rules, per-course caps, donation or study status detectable.
    if(stamp(cleanRow)!==scope||!/^\d+(?:\.\d{1,4})?$/.test(amount)||!valid(Number(amount)))continue
    prices[code]=Number(amount)
  }
  if(!Object.keys(prices).length)return null
  return {url:orderUrl(id),digest:page.digest,checkedAt:page.checkedAt,selection:selection(id),prices}
}

function initial(key:string):PriceTable|undefined {
  if(!Object.hasOwn(orderTables,key))return
  const id=key as TableId,{digest,checkedAt}=orderTables[id]
  return {url:orderUrl(id),digest,checkedAt,selection:selection(id),prices:Object.fromEntries(itemData(id).map(([k,r])=>[k,r[5]]))}
}
const store=new SourceStore<PriceTable>(undefined,undefined,undefined,(key,row)=>{
  const id=key as TableId
  return Object.hasOwn(orderTables,id)&&row.url===orderUrl(id)&&row.selection===selection(id)&&Object.keys(row.prices).length>0&&
    Object.entries(row.prices).every(([k,v])=>index.get(k as ItemCode)===id&&valid(v))
},initial)
export function orderRate(site:Facility,code:ItemCode){
  const id=index.get(code)
  if(!id||facility(orderTables[id].layout)!==site)return
  const sheet=store.local(id),rate=sheet?.prices[code]
  if(!sheet||rate==null)return
  const [name,strength,unit,identifier]=itemData(id).find(([c])=>c===code)![1]
  const {url,checkedAt,digest}=sheet
  return {id,site,code,rate,name,strength,unit,identifier,url,checkedAt,digest}
}
const revision=(doc:PriceTable)=>JSON.stringify([doc.selection,doc.prices])
export async function importOrderPage(id:TableId,read:[typeof publicDocument,typeof publicDocument]){
  const [a,b]=await Promise.all(read.map(async get=>parseOrderPage(id,await get(orderUrl(id)))))
  const v=a&&b&&await store.importPair(id,a,b,revision)
  return v&&{id,checkedAt:v.checkedAt,digest:v.digest}
}
export async function refreshOrders(get=publicDocument,keys:readonly string[]=orderIds) {
  const missing:string[]=[]
  // Serial requests per issuer, and no price lookup on the patient path.
  await Promise.all((['pkufh','zhejiangCancer'] as const).map(async site=>{
    // Each issuer has a single origin. Once its connection attempts have
    // all failed, leave the other records untouched until the next poll.
    // An individual format change or withdrawn page must not stop its peers.
    let unreachable=false
    for(const id of orderIds.filter(k=>keys.includes(k)&&facility(orderTables[k].layout)===site)){
      if(unreachable){missing.push(id);continue}
      const current=await store.refresh(id,async()=>{
        try{
          const page=await get(orderUrl(id),undefined,'utf8',undefined,0,9000)
          unreachable=false
          return parseOrderPage(id,page)
        }catch(error){
          const reason=error instanceof PublicSourceError?error.reason:(error as NodeJS.ErrnoException)?.code
          unreachable=/^(ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ECONNRESET|timeout|ABORT_ERR|ETIMEDOUT)$/.test(reason??'')
          throw error
        }
      },revision)
      if(!current||itemData(id).some(([k])=>!current.prices[k]))missing.push(id)
    }
  }))
  return missing
}

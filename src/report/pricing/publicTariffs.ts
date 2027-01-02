import {createHash} from 'node:crypto'
import {visible} from './projects.js'
import {SourceStore} from './refresh.js'
import {publicDocument} from './publicDocument.js'

// Regulatory unit prices can constrain a review. They are intentionally a
// different type and registry from an institution's international quote.
const schedules={
  suzhouCellUnits:{
    authority:'Suzhou',kind:'municipal-public-tariff',
    documents:['https://www.suzhou.gov.cn/szsrmzf/bmwj/202612/6c0de52d3ea5425bb82878474cb03ea6.shtml'],
  },
  wuhanCellLimits:{
    authority:'Hubei, designated Wuhan facilities',kind:'provincial-ceiling',
    documents:['https://ybj.hubei.gov.cn/zfxxgk/zc/qtzdgkwj/202612/t20261227_6154336.shtml',
      'https://www.wuhan.gov.cn/hdjl/rdhy/202701/t20270101_2906054.shtml'],
  },
} as const
type Id=keyof typeof schedules
export const scheduleIds=Object.keys(schedules) as Id[]
const codes=[
  ['13108000160000','细胞治疗评估和方案制定费（CAR-T）','care-planning'],
  ['13108000170000','自体T细胞回输治疗费（常规）','ordinary-infusion'],
  ['13108000180000','自体T细胞回输治疗费（特殊）','special-infusion'],
  ['13108000190000','血液样本冷冻存储费（CAR-T）','sample-storage'],
] as const
type Unit={service:string;unit:'occurrence';currency:'CNY';amount:number;locator:string;scope:string}
type Snapshot={id:Id;issuer:string;kind:string;documents:readonly string[];effective:string;checkedAt:string;digest:string;units:Unit[]}
const sum=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex')
function fingerprint(id:Id,units:Unit[],effective:string){
  return sum([schedules[id],units,effective])
}
function accepts(id:string,x:Snapshot){
  return scheduleIds.includes(id as Id)&&x.id===id&&x.issuer===schedules[x.id].authority&&
    x.kind===schedules[x.id].kind&&sum(x.documents)===sum(schedules[x.id].documents)&&
    x.units.length===codes.length&&x.units.every((u,i)=>u.unit==='occurrence'&&u.currency==='CNY'&&
      u.service===codes[i][2]&&Number.isSafeInteger(u.amount)&&u.amount>0&&
      u.locator===codes[i][1]&&/^[0-9a-f]{64}$/.test(u.scope))&&
    /^\d{4}-\d{2}-\d{2}$/.test(x.effective)&&x.effective<=new Date().toISOString().slice(0,10)&&
    x.digest===fingerprint(x.id,x.units,x.effective)
}
const store=new SourceStore<Snapshot>(undefined,undefined,v=>v.effective,accepts)
const clean=(text:string)=>visible(text).replace(/\s|&ensp;|&emsp;/g,'')
function parseRow(html:string){
  return Array.from(html.matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi),v=>clean(v[1]))
}
export function readSchedule(id:Id,pages:{doc:string;checkedAt:string}[]):Snapshot|null{
  const source=schedules[id]
  if(!source||pages.length!==source.documents.length)return null
  const html=pages.map(p=>p.doc.replace(/<!--[\s\S]*?-->|<(template|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi,' '))
  const [notice,detail]=html.map(clean)
  if(!notice||html.some(doc=>/废止|已失效|暂停实施|撤销|停止执行|另行调整/.test(clean(doc))))return null
  const dates=Array.from(notice.matchAll(/本通知自(\d{4})年(\d{1,2})月(\d{1,2})日起执行/g),
    m=>[m[1],m[2].padStart(2,'0'),m[3].padStart(2,'0')].join('-'))
  if(dates.length!==1||!Number.isFinite(Date.parse(dates[0]))||new Date(dates[0]).toISOString().slice(0,10)!==dates[0])return null
  const effective=dates[0],units:Unit[]=[]
  if(id==='suzhouCellUnits'){
    if(!['苏州市医疗保障局','苏州市CAR-T细胞治疗医疗服务价格项目表','各公立医疗机构',
       '计价单位价格（元）计价说明三类医院二类医院一类医院'].every(s=>notice.includes(s)))return null
    const table=Array.from(html[0].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi),m=>parseRow(m[1]))
    const rules=[['不与多学科诊疗费、会诊费同时收取','血细胞单采阶段据实收费'],
      ['多袋或多支分次输注按1次计费','体征监测','不与心电监测费'],
      ['多袋或多支分次输注按1次计费','体征监测','不与心电监测费','≥3级'],
      ['冷冻存储总费用不超过','不得按本项目重复收费']]
    for(const [i,[code,locator,service]] of codes.entries()){
      const rows=table.filter(r=>r[1]===code||r[2]===locator)
      if(rows.length!==1)return null
      const [r]=rows
      if(r.length!==12||r[1]!==code||r[2]!==locator||!r[3]||!r[4]||r[7]!=='次'||
         !/^\d+$/.test(r[8])||r[8]!==r[9]||r[9]!==r[10]||
         !rules[i].every(v=>r[11].includes(v)))return null
      units.push({service,locator,unit:'occurrence',currency:'CNY',amount:Number(r[8]),scope:sum([code,r[3],r[4],r[7],r[11]])})
    }
  }else{
    if(!['湖北省医疗保障局','效力状态有效','上述4项价格项目实行政府指导价','全省最高限价',
      '在汉部省属三级公立医疗机构、军队医疗机构执行省级最高限价'].every(v=>notice.includes(v))||
      !detail.includes('武汉市人民政府门户网站')||!detail.includes('发布日期：'+effective))return null
    const matches=[...detail.matchAll(/配套项目包括(细胞治疗评估和方案制定费[^。]{1,200})。/g)]
    if(matches.length!==1)return null
    const fields=matches[0][1].split('、')
    if(fields.length!==codes.length)return null
    for(const [i,[,locator,service]] of codes.entries()){
      const value=fields[i].match(/^(.+?)(\d+)元\/次$/)
      if(!value||value[1]!==locator.replace('（CAR-T）',''))return null
      const scope=sum([notice.slice(notice.indexOf('上述4项价格项目实行政府指导价'),notice.indexOf('上述4项价格项目实行政府指导价')+210),value[1]])
      units.push({service,locator,unit:'occurrence',currency:'CNY',amount:Number(value[2]),scope})
    }
  }
  const checkedAt=pages.map(p=>p.checkedAt).sort()[0]
  const value={id,issuer:source.authority,kind:source.kind,documents:source.documents,effective,checkedAt,units,digest:fingerprint(id,units,effective)}
  return accepts(id,value)?value:null
}
export async function collectSchedules(ids:readonly string[],get=publicDocument){
  const changes=await Promise.all(scheduleIds.filter(id=>ids.includes(id)).map(async id=>{
    const x=await store.refresh(id,async()=>readSchedule(id,await Promise.all(schedules[id].documents.map(u=>get(u)))),v=>v.digest)
    return x?[id]:[]
  }))
  return changes.flat()
}
export function publicChecks(){
  return scheduleIds.flatMap(id=>{
    const x=store.local(id)
    return x?[{id,role:x.kind,digest:x.digest,unitCount:x.units.length}]:[]
  })
}

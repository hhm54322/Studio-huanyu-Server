import {episodeId,collectEpisode} from './episodeSource.js'
import {createHash} from 'node:crypto'
import {collectSchedules,scheduleIds} from './publicTariffs.js'
import {wholeSources} from './wholeSources.js'
import {publicDocument} from './publicDocument.js'
import {visible} from './projects.js'
import {SourceStore} from './refresh.js'
import type {Evidence} from './catalog.js'
import {courseLabels,coversPathway,reviewedPackage} from './internationalCart.js'
import {validDocument,type PriceDocument} from './planningTypes.js'
import type {Intent} from './planScope.js'

const hash=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex')
type Ref=NonNullable<Evidence['references']>[number]
// Source adapters, rather than the model, own the identity and boundaries
// of a publication. Non-monetary terms can never supply a unit price.
const sources={
  cellBillingTerms:{
    url:wholeSources.nhsaCellScope.url,
    markers:['国家医疗保障局','CAR-T细胞治疗全流程诊疗、药品收费与支付政策进一步明确'],
    passages:{
      evaluation:['血细胞单采阶段据实收费','由开展T细胞回输治疗的医疗机构据实收费','避免多次收费'],
      monitoring:['回输治疗费将心电监护、血氧、血压体征监测纳入价格构成','常规和特殊两档价格项目'],
      storage:['以CAR-T药品生产制备为目的','作为相关药品生产成本','不得按该项目重复收费'],
      pathway:['治疗前综合评估','T细胞分离采集','CAR-T细胞制备','清除体内原有淋巴细胞','CAR-T细胞回输与体内扩增'],
    },
  },
  clinicBillingNotice:{
    url:'https://www.pumch.cn/detail/14945.html',
    markers:['北京协和医院','医疗服务价格公示查询和患者费用结算清单管理制度'],
    passages:{scope:['医疗服务项目公示内容','项目编码、项目名称、计价单位、收费标准','项目内涵及除外内容','药品公示内容']},
  },
  shInternationalCharges:{
    url:'https://www.zs-hospital.sh.cn/guoji/channel/5344.html',
    markers:['复旦大学附属中山医院','财务接受说明','国际医疗部'],
    passages:{billing:['财务人员在治疗方案确立后将为您估算费用','费用类型','医院费用是指','医生费用是指','初步评估后']},
  },
  jhInpatientScope:{
    url:'https://www.jiahui.com/en/service/19',
    markers:['Jiahui International Cancer Center','Jiahui International Hospital'],
    passages:{
      billing:['a dedicated CAR-T ward','drug expenses and non-drug expenses',
        'Payment for the CAR-T therapy program at Jiahui International Cancer Center','commercial insurance or self-pay'],
      inpatient:['Inpatient ward (all single rooms)','a dedicated isolation ward for CAR-T therapy (equipped with laminar flow beds)'],
    },
  },
  internationalEstimate:{
    url:'https://www.jiahui.com/en/service/36',
    markers:['Jiahui International Hospital','International Office','Cancer Center (including CAR-T)'],
    passages:{itemised:['Detailed and clear cost breakdowns for the entire course of treatment','detailed fee estimate','contact form']},
  },
} as const
const termsIds=Object.keys(sources)
export const researchIds=[...termsIds,...scheduleIds,episodeId]
type Source=keyof typeof sources
export type Publication={id:Source;url:string;digest:string;checkedAt:string;sections:Record<string,string>}
function digestOf(id:Source,sections:Record<string,string>){
  return hash([id,sources[id].url,sources[id].passages,sections])
}
function valid(id:string,record:Publication){
  if(!Object.hasOwn(sources,id)||record.id!==id||record.url!==sources[record.id].url)return false
  const keys=Object.keys(record.sections)
  return keys.length>0&&keys.every(k=>Object.hasOwn(sources[record.id].passages,k)&&/^[a-f0-9]{64}$/.test(record.sections[k]))&&
    record.digest===digestOf(record.id,record.sections)
}
const store=new SourceStore<Publication>(undefined,undefined,undefined,valid)
export function readTerms(id:Source,doc:string,checkedAt:string):Publication|null{
  const source=sources[id]
  const text=visible(doc.replace(/<!--[\s\S]*?-->|<(?:template|noscript)\b[^>]*>[\s\S]*?<\/(?:template|noscript)>/gi,' ')).replace(/\s+/g,' ')
  if(!source.markers.every(v=>text.includes(v))||/废止|已撤销|不再适用|withdrawn|no longer (?:available|valid)|discontinued/i.test(text))return null
  const sections:Record<string,string>={}
  for(const [key,conditions] of Object.entries(source.passages)){
    const matches=conditions.map((v:string)=>text.indexOf(v))
    if(matches.some((idx:number,i:number)=>idx<0||i>0&&idx<=matches[i-1]))continue
    const begin=matches[0],end=matches.at(-1)!+conditions.at(-1)!.length
    const span=text.slice(begin,end)
    if(span.length>2500||/暂停|不得纳入|已取消|no longer|not available/i.test(text.slice(Math.max(begin-20,0),end)))continue
    sections[key]=hash(span)
  }
  const record={id,url:source.url,digest:digestOf(id,sections),checkedAt,sections}
  return valid(id,record)?record:null
}
export function serviceTerms(id:Source){
  if(process.env.REPORT_PRICE_LOOKUP==='false')return
  return store.local(id)??undefined
}
export function termsFor(intent:Intent){
  if(process.env.REPORT_PRICE_LOOKUP==='false'||intent.treatment!=='CAR-T'||intent.context.historical)return []
  return termsIds.flatMap(id=>{
    const row=store.local(id)
    return row?[row]:[]
  })
}
export async function collectResearch(ids:readonly string[]=researchIds,get=publicDocument){
  const updated:string[]=[]
  const local=collectSchedules(ids,get)
  const cases=ids.includes(episodeId)?collectEpisode(get):[]
  for(const name of termsIds.filter(v=>ids.includes(v))){
    const id=name as Source
    const result=await store.refresh(id,async()=>{
      const page=await get(sources[id].url)
      return readTerms(id,page.doc,page.checkedAt)
    },v=>v.digest)
    if(result)updated.push(id)
  }
  return updated.concat(await local,await cases)
}

// A dated programme example is not a current quote. Its price table does
// not establish the price of a particular medicine or a private room.
export function programmeExample(refs:Ref[],condition:string):PriceDocument|undefined{
  const providers=refs.filter(r=>r.id==='shSinoCourse')
  if(providers.length!==1)return
  const ref=providers[0],offer=reviewedPackage(ref)
  if(!offer||!coversPathway(offer,condition))return
  const stays=['collection','infusion','monitoring','admission']
  return validDocument({
    source:ref.id,url:ref.url,digest:ref.digest,checkedAt:ref.checkedAt,locator:'Package total',
    kind:'provider-programme',published:offer.published,effective:null,through:null,
    scope:{institution:courseLabels('en').centre,branch:'Shanghai',channel:'international-self-pay',currency:'CNY',
      service:'CAR-T',product:null,unit:'course',quantity:1,ward:'not-stated',episode:'2+21',indication:condition,
      inclusions:['cell-product',...stays],exclusions:['complications','bridging','extraStay','followup','travel']},
    amount:offer.total,parts:[
      {name:'cell-product',amount:offer.product,covered:['cell-product'],locator:'CAR T-cell therapy'},
      {name:'two-stays',amount:[offer.admissions,offer.admissions],covered:stays,locator:'Medical service fee, both hospital stays'},
    ],
  })
}

// A model may suggest where to look. Route a lead to a registered index,
// never to a URL supplied by the model. Refreshing an index verifies only
// its own statement, not an alleged fee notice or a therapeutic indication.
const indexes:[RegExp,readonly string[]][]=[
  [/Peking Union Medical College Hospital|\bPUMCH\b|北京协和医院/i,['clinicBillingNotice']],
  [/Zhongshan Hospital|复旦大学附属中山医院/i,['shInternationalCharges']],
  [/Jiahui|嘉会国际/i,['internationalEstimate']],
  [/National Healthcare Security Administration|\bNHSA\b|国家医疗保障局/i,['cellBillingTerms']],
  [/municipal medical service price|provincial.{0,24}price catalog|省市医疗服务价格项目/i,scheduleIds],
]
export function researchIndexes(issuer:string,treatment:string){
  return [...new Set(indexes.flatMap(([pattern,ids])=>pattern.test(issuer)?ids.filter(id=>
    !['cellBillingTerms',...scheduleIds].includes(id)||treatment==='CAR-T'):[]))]
}

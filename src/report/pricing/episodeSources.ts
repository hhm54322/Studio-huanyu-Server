import { officeSheets, readTariffRows } from './providerSheet.js'
import { visible } from './projects.js'
import { publicDocument } from './publicDocument.js'
import { SourceStore } from './refresh.js'
import { courseSources } from './courseSources.js'
import { sources } from './catalog.js'

// Tariffs, clinical quantities and observed bills have distinct meanings.
// Never turn a study's SD into a range, use the other arm as an endpoint,
// or feed a whole admission back into the price of a single operation.
export const radiationRows = [
  ['013401020010000','放疗模拟定位','次'],
  ['013401010010000','放疗计划制定','次'],
  ['013401010010001','放疗计划制定-调强计划制定(加收)','次'],
  ['013401010020000','放疗计划验证','次'],
  ['013401030030000','外照射治疗(光子线-调强)','次'],
] as const

// Beijing's same-site public examination list. The fourth row defines
// the boundary for ordinary slide review, not another charge in the bill.
export const assessmentRows=[
  ['普通病理读片会诊','次'],['磁共振(MR)平扫','部位'],
  ['EB病毒脱氧核糖核酸扩增定量检测','次'],['普通病理读片会诊(超过5切片加收)','每切片'],
] as const
function examinationRates(doc:string){
  const clean=doc.replace(/<(?:script|style)\b[^>]*>[\s\S]*?<\/(?:script|style)>|<!--[\s\S]*?-->/gi,'')
  const table=canonical(visible(clean))
  if(!table.includes('北京市肛肠医院医疗诊疗、服务项目价格公示目录')||
      !table.includes('序号项目名称单价(元)单位医保类型'))return
  const rows=Array.from(clean.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi),m=>
    Array.from(m[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi),v=>canonical(visible(v[1]))))
  const rates:number[]=[]
  for(const [name,unit] of assessmentRows){
    const [r,duplicate]=rows.filter(row=>row[1]===name)
    if(!r||duplicate||r.length!==5||r[3]!==unit||!/^\d+(?:\.\d{1,2})?$/.test(r[2])||!(Number(r[2])>0))return
    rates.push(Number(r[2]))
  }
  return rates
}

type Definition = {
  url:string
  basis:'tariff'|'ceiling'|'interval'|'inpatient-iqr'|'inpatient-mean'|'terms'
  period:string
  service:string
  checkedAt:string
  sha:string
  amounts:readonly number[]
  sample?:number
  required?:readonly string[]
}

// Immutable articles are indexed by their actual observation years, not
// by the publication, access or crawl year. The hospital table is dynamic.
export const episodeSources = {
  bjOfficeTerms:{
    url:'https://ybj.beijing.gov.cn/zwgk/2024zcwj/202601/W020260123360093571399.pdf',
    basis:'terms',period:'2026',service:'outpatient-records-in-visit',
    checkedAt:'2027-01-01T19:48:48.913Z',sha:'eeb48cb7e9108aad6ab774aa14986fb22f890f13fa588a0395ab48eeb648c27c',
    amounts:[],required:['AAAA0005门诊诊查费(普通门诊)','查体、一般物理检查、阅读分析检查检验结果、评估病情',
      'AAAA0013多学科诊疗费','不与各类门诊诊查费同时收取','患者所就诊学科不计算在内'],
  },
  bjOperationTerms:{
    url:'https://ybj.beijing.gov.cn/zwgk/2024zcwj/202406/W020240613541861890896.pdf',
    basis:'terms',period:'',service:'same-incision-secondary-operation',
    checkedAt:'2027-01-01T19:48:48.660Z',sha:'c8d138884db79d426fe387799c875571ad128c99f8985a36ac1fa8ea7e301fd2',
    amounts:[70],required:['手术项目收费说明','经同一切口进行两种及以上手术的,从第二个手术起按各自手术项目价格的70%计价收费',
      '经两个及以上切口进行的不同手术,可分别计价收费','麻醉项目不按上述'],
  },
  // A dated provincial schedule specifically applicable to provincial
  // public hospitals in Hangzhou. This is a planning basis for general
  // service only. It cannot establish an international clinic's charges.
  zjGeneralBeam:{
    url:'https://www.zjszsyy.com.cn/upload/20260922/202609220828546059.pdf',
    basis:'terms',period:'2026-06-25',service:'hangzhou-provincial-imrt',
    checkedAt:'2027-01-01T19:48:48.075Z',sha:'ca40d0f67621760fb90bbda73aed118a9d862d540fab356d1623c539db0646d9',
    amounts:[984,339,61.4,170,1202,36060],
    required:['在杭省级公立医院按以上规定执行','本通知自2026年6月25日起执行','013401010010000放疗计划制定',
      '次339乙10%013401010010001放疗计划制定-调强计划制定(加收)次61.4乙10%013401010020000放疗计划验证',
      '次170乙10%340102放疗模拟定位','013401020010000放疗模拟定位','次9841.',
      '013401030030000外照射治疗(光子线-调强)','次1202每疗程最高不超过36060元'],
  },
  bjWorkup:{
    url:'https://www.ellhospital.cn/Html/News/Articles/2970.html',
    basis:'tariff',period:'',service:'ordinary-slide-mr-ebv',
    checkedAt:'2027-01-01T17:35:55.759Z',
    sha:'0c2ef5b680d29d843886909df46dce3cb360d002ba6784ee6db9d206555d06a6',
    amounts:[100,470,120,10],
  },
  bjBeamLimit:{
    url:sources.bj.url, basis:'ceiling', period:sources.bj.date,service:'bj-general-imrt-ceiling',
    checkedAt:'2027-01-01T17:24:37Z',
    sha:'90ebe1057d1c2490b5f1f205dff2c6c7e0f1eeb6f334ef12e052ef758dfd6e84',
    amounts:[1900,1500,1500,1340,1900,24],
    required:['LAFZ0001放疗模拟定位','基本物耗。次19001.“模具设计与制作”',
      'LAAZ0001放疗计划制定','基本物耗。次15001.同一疗程限收2次',
      'LAAZ0001JSX01放疗计划制定-调强计划制定(加收)次1500甲类',
      'LABZ0001放疗计划验证','基本物耗。次1340同一疗程,本项目收费次数不能高于“放疗计划制定”收费次数',
      'LADZ0003外照射治疗(光子线-调强)','基本物耗。次19001.每疗程最高收费24次,第25次及以上不再计费'],
  },
  xhImrt:{
    url:officeSheets.xhVision.url,basis:'tariff',period:'',service:'xh-standard-photon-imrt',
    checkedAt:'2027-01-01T17:07:20.817Z',
    sha:'f880a5edbe46ab753445afab0c21810a563cf3a87d72001c1a655bf9865bfa73',
    amounts:[880,430,86,108,1680],
  },
  ordinaryNpcFractions:{
    url:courseSources.npcStandardCourse.url,basis:'interval',period:'2026',service:'initial-npc-imrt',
    checkedAt:'2027-01-01T07:14:20.385Z',
    sha:'d62bfdec1352df3c55eac67cdb4c6072c82c811f44fb88609eb267dc97c32c43',
    amounts:[33,35],required:courseSources.npcStandardCourse.verify,
  },
  pdAdmission:{
    url:'https://zhlcyszz.cma-cmc.com.cn/EN/abstract/article/1674-0785/44949',
    basis:'inpatient-iqr',service:'pancreaticoduodenectomy-hb',period:'2021–2025',sample:432,
    checkedAt:'2027-01-01T18:21:58.883Z',
    sha:'cf657f53e6e1cce7a71b86f0e897403611cf472fb29572e337e8f49435c4536f',
    // Table 1 of the 2026 journal article. Values are in tens of thousands
    // of CNY. In particular 13.62 (all cases) and 13.93 (duodenum) are NOT
    // the median of this diagnostic group.
    amounts:[115000,162000,135400],
    required:['10.3877/cma.j.issn.1674-0785.2026.06.008','胰十二指肠切除术','中国医学科学院肿瘤医院',
      '2021年1月','2025年10月','胰腺恶性肿瘤','HB组(n=432)','GB组(n=73)',
      '住院费用[万元,M(IQR)]13.62(11.24~16.25)13.54(11.50~16.20)13.93(12.70~16.65)'],
  },
  vatsAdmission:{
    url:'https://jtd.amegroups.org/article/view/125802/html',
    basis:'inpatient-mean',service:'cvats-rul-nodal-dissection',period:'2021–2023',sample:50,
    checkedAt:'2027-01-01T17:19:20Z',
    sha:'c43ae5ec520f3d7e57c1cf275a6e65082b78738d5df8eb42aef1c2f7db63cb78',
    amounts:[36145],required:['10.21037/jtd-2026-1629','First Affiliated Hospital of Fujian Medical University',
      'thoracoscopic right upper lobectomy','incomplete or absent horizontal fissure','January 2021 and January 2023',
      'systematic lymph node dissection','SSDPVH (n=50) cVATS (n=50)',
      'Total hospitalization cost (CNY) 32,487±850 36,145±945'],
  },
  conservingAdmission:{
    url:'https://pmc-oa-opendata.s3.amazonaws.com/PMC9535932.1/PMC9535932.1.xml',
    basis:'inpatient-iqr',service:'conventional-bcs-sentinel',period:'2017–2019',sample:117,
    checkedAt:'2027-01-01T17:08:13.240Z',
    sha:'f57a3dbc6e8ffea0006951c55fbe1b446ad3764b157b16b2d73eca2d10266862',
    amounts:[35208.90,45860.30,41693.90],
    required:['10.1186/s12957-022-02798-6','Beijing Friendship Hospital','March 2017 and July 2019',
      'stage I or II invasive breast cancer','117 patients who underwent C-BCS',
      '85 patients underwent sentinel lymph node biopsy','32 patients underwent sentinel lymph node biopsy plus axillary dissection',
      'Hospitalization cost (yuan) Median 44,067.1 41,693.9','Q1–Q3 41,552.9–47,015.4 35,208.9–45,860.3'],
  },
} as const satisfies Record<string,Definition>
export type EpisodeSource=keyof typeof episodeSources
export const sourceIds=Object.keys(episodeSources) as EpisodeSource[]
type Observation = Pick<Definition,'url'|'period'|'basis'|'service'|'sample'> & {
  amounts:number[]
  digest:string
  checkedAt:string
}
const canonical=(value:string)=>value.normalize('NFKC').replace(/\s+/gu,'')
  .replace(/&plusmn;|&#177;|&#x0*b1;/ig,'±').replace(/&#x2013;|&#8211;|&ndash;/gi,'–')
function observed(entry:Definition,amounts:readonly number[],checkedAt:string,digest:string):Observation {
  const {url,period,basis,service,sample}=entry
  return {url,period,basis,service,sample,amounts:[...amounts],checkedAt,digest}
}
function seed(key:string) {
  if(!Object.hasOwn(episodeSources,key))return
  const entry:Definition=episodeSources[key as EpisodeSource]
  return observed(entry,entry.amounts,entry.checkedAt,entry.sha)
}
// The policy PDF is a table. A price in the next row (including an
// adjustment for a different technique) cannot validate this line.
function beamLimitRows(text:string) {
  const rows=text.split(/(?=L[A-Z]{3}\d{4})/g)
  const required=episodeSources.bjBeamLimit.required
  return [[0,1],[2,3],[4],[5,6],[7,8]].every(([title,term])=>{
    const candidates=rows.filter(r=>r.startsWith(canonical(required[title])))
    return candidates.length===1 && (term==null || candidates[0].includes(canonical(required[term])))
  })
}
export function readEpisodeSource(id:EpisodeSource,page:Awaited<ReturnType<typeof publicDocument>>) {
  const entry:Definition=episodeSources[id]
  if(id==='xhImrt'||id==='bjWorkup'){
    const values=id==='xhImrt'?readTariffRows(page.doc,radiationRows):examinationRates(page.doc)
    if(!values)return null
    return observed(entry,values,page.checkedAt,page.digest)
  }
  const text=canonical(visible(page.doc))
  if(id==='bjBeamLimit'&&!beamLimitRows(text)||
      !entry.required?.every(v=>text.includes(canonical(v)))||
      /(?:thisarticlehasbeenretracted|retractionnotice|撤稿声明|文章已撤回)/i.test(text))return null
  return observed(entry,entry.amounts,page.checkedAt,page.digest)
}
const store=new SourceStore<Observation>(undefined,undefined,undefined,(id,value)=>{
  const ref=seed(id)
  if(!ref||value.service!==ref.service||value.period!==ref.period||value.url!==ref.url||
    value.basis!==ref.basis||value.sample!==ref.sample||!Array.isArray(value.amounts))return false
  if(value.basis!=='tariff')return JSON.stringify(ref.amounts)===JSON.stringify(value.amounts)
  return value.amounts.length===ref.amounts.length&&value.amounts.every(n=>Number.isFinite(n)&&n>0&&
    Math.round(n*100)/100===n&&Number.isSafeInteger(Math.round(n*100)))
},seed)

export const localEpisode=(id:EpisodeSource)=>store.local(id)
export async function refreshEpisodeSources(get=publicDocument,keys:readonly string[]=sourceIds) {
  const missing:string[]=[]
  const queue=sourceIds.filter(k=>keys.includes(k))
  await Promise.all([0,1].map(async()=>{
    while(queue.length){
      const key=queue.shift()!
      const result=await store.refresh(key,async()=>{
        const pages=key==='bjBeamLimit'?[102,103,104]:key==='bjOperationTerms'?[1,2]:
          key==='bjOfficeTerms'?[114,115,118,119,120]:key==='zjGeneralBeam'?[1,2,3,4,5,6,7]:undefined
        const page=await get(episodeSources[key].url,pages)
        return readEpisodeSource(key,page)
      },data=>JSON.stringify([data.service,data.period,data.amounts]))
      if(!result)missing.push(key)
    }
  }))
  return missing
}

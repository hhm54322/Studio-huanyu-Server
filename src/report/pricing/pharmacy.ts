import { SourceStore } from './refresh.js'
import { publicDocument } from './publicDocument.js'
import { visible } from './projects.js'
import { extendedCharge } from './quantity.js'
import { outsideGeneralClinic } from './selfPay.js'
import { specifiesSite } from '../archiveStage.js'
import type { Episode } from './episode.js'
import type { Evidence } from './catalog.js'

// Product, strength, units per pack, manufacturer and site form a single
// price key. This is a price directory. It never selects a drug, dose or
// schedule from a diagnosis, a biomarker or a number of treatment months.
type Product=readonly [string,string,string,string,number,RegExp,string]
const sites={
  hxPharmacy:{
    url:'https://www.bjhxzlyy.com/Html/News/Articles/1000027.html',
    header:'序号|药品名称|规格|单位|厂家|价格(元)',
    title:'北京市朝阳区桓兴肿瘤医院',english:'Beijing Huanxing Cancer Hospital',
    name:/(?:北京市)?(?:朝阳区)?桓兴肿瘤医院|(?:Beijing )?Huanxing (?:Cancer|Tumor) Hospital/i,
    period:'2026-12-10',checkedAt:'2027-01-01T18:01:04.354Z',
    digest:'70b3e9714c649679fc5758ddb37e68f832879fde05465e8bb371ba628b8a8b3e',
    items:[
      ['甲磺酸奥希替尼片','80mg*30片','盒','阿斯利康',4966.20,/奥希替尼|osimertinib/i,'Osimertinib, 30 tablets of 80 mg'],
      ['度伐利尤单抗注射液','500mg/瓶','瓶','美国',18087.20,/度伐利尤单抗|durvalumab/i,'Durvalumab, 500 mg vial'],
      ['枸橼酸他莫昔芬片','10mg*60片','瓶','扬子江药业',64.50,/他莫昔芬|tamoxifen/i,'Tamoxifen, 60 tablets of 10 mg'],
      ['来曲唑片','2.5mg*30片','盒','浙江海正',52.68,/来曲唑|letrozole/i,'Letrozole, 30 tablets of 2.5 mg'],
      ['阿那曲唑片','1mg*28片','盒','浙江海正',25.77,/阿那曲唑|anastrozole/i,'Anastrozole, 28 tablets of 1 mg'],
    ] as Product[],
  },
  lyPharmacy:{
    url:'https://www.yantai.gov.cn/col/col43245/art/2026/art_7f5dd894d4984e4eaccff031b5047e40.html',
    header:'序号|常用药品名称|规格|价格',
    title:'烟台市莱阳中心医院',english:'Laiyang Central Hospital, Yantai',
    name:/(?:烟台市?)?莱阳中心医院|(?:Yantai )?Laiyang Central Hospital/i,
    period:'2026-08-06',checkedAt:'2027-01-01T18:01:04.968Z',
    digest:'8df38eaa458010a14269c1c8446a1a460e74e4bc5a699f46a90da971d88d3c34',
    items:[
      ['盐酸阿来替尼胶囊','150mgx224粒/盒','盒','',12299.84,/阿来替尼|alectinib/i,'Alectinib, 224 capsules of 150 mg'],
    ] as Product[],
  },
} as const
type Key=keyof typeof sites
const keys=Object.keys(sites) as Key[]
const identity=([name,spec,unit,maker]:Product)=>[name,spec,unit,maker].join('|')
type Sheet={url:string;checkedAt:string;digest:string;period:string;prices:Record<string,number>}
const valid=(v:number)=>v>0 && v<1e10 && Number.isFinite(v) && Math.round(v*100)/100===v
function initial(id:string):Sheet|undefined{
  if(!Object.hasOwn(sites,id))return
  const {url,checkedAt,digest,period,items}=sites[id as Key]
  return {url,checkedAt,digest,period,prices:Object.fromEntries(items.map(i=>[identity(i),i[4]]))}
}
const store=new SourceStore<Sheet>(undefined,undefined,s=>s.period,(id,s)=>{
  const base=initial(id)
  if(!base||s.url!==base.url||!/^\d{4}-\d\d-\d\d$/.test(s.period)||s.period<base.period||
    !Number.isFinite(Date.parse(s.period))||s.period>s.checkedAt.slice(0,10))return false
  return Object.entries(s.prices).every(([k,v])=>Object.hasOwn(base.prices,k)&&valid(v))
},initial)
const compact=(s:string)=>visible(s).normalize('NFKC').replace(/\s+/gu,'')
export function readPharmacy(id:Key,page:Awaited<ReturnType<typeof publicDocument>>):Sheet|null {
  const site=sites[id]
  const html=page.doc.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>|<!--[\s\S]*?-->/gi,'')
  const text=compact(html)
  const period=(id==='hxPharmacy'?/维护日期:(\d{4}-\d\d-\d\d)/:/日期:(\d{4}-\d\d-\d\d)/).exec(text)?.[1]
  if(!text.includes(site.title)||!text.includes('药品价格公示')||!period||/停止执行|已撤回|作废|失效公告/.test(text))return null
  const tables=Array.from(html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi),table=>
    Array.from(table[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi),r=>
      Array.from(r[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi),x=>compact(x[1]))))
    .filter(rows=>rows.some(r=>r.join('|')===site.header))
  if(tables.length!==1)return null
  const prices:Record<string,number>={}
  for(const item of site.items){
    const [name,spec,unit,maker]=item
    const signature=id==='hxPharmacy'?[name,spec,unit,maker]:[name,spec]
    const rows=tables[0].filter(row=>signature.every((s,k)=>row[k+1]===s))
    if(rows.length!==1||rows[0].length!==signature.length+2)continue
    const raw=rows[0].at(-1)!
    if(!/^\d+(?:\.\d{1,2})?$/.test(raw)||!valid(Number(raw)))continue
    prices[identity(item)]=Number(raw)
  }
  if(!Object.keys(prices).length)return null
  return {url:site.url,period,digest:page.digest,checkedAt:page.checkedAt,prices}
}
export async function refreshPharmacy(get=publicDocument,ids:readonly string[]=keys) {
  const missing:string[]=[]
  await Promise.all(keys.filter(k=>ids.includes(k)).map(async k=>{
    const value=await store.refresh(k,async()=>readPharmacy(k,await get(sites[k].url)),s=>JSON.stringify(s.prices))
    if(!value)missing.push(k)
  }))
  return missing
}

function numberPacks(text:string) {
  const digits='零一二三四五六七八九'
  const words=['zero','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve']
  return text.normalize('NFKC').replace(/(?<![零一二三四五六七八九十百千万几两半\d])([一二三四五六七八九两]|十)(?=\s*[盒瓶支])/g,
    (_,d)=>String(d==='两'?2:d==='十'?10:digits.indexOf(d)))
    .replace(/\b([a-z]+)\s+(?=(?:packs?|boxes?|box|vials?|bottles?)\b)/gi,
      (raw,word)=>{const i=words.indexOf(word.toLowerCase());return i>0?i+' ':raw})
}
function findProduct(request:string) {
  const s=numberPacks(request)
  const products=keys.flatMap(k=>sites[k].items.filter(i=>i[5].test(s)).map(item=>({k,item})))
  if(products.length!==1||outsideGeneralClinic(s)||
    /已购|停药|耐药|不用|不含|过敏|换药|曾用|使用过|拒绝|不考虑|只要进口|只用国产|赠药|报销|援助|仿制|原研|不要|[+＋]|联合|及其|另外|allerg|without|stopped|resistan|no longer|already|switched|insurance|generic|combined|together with/i.test(s))return
  const [{k,item}]=products, site=sites[k]
  const [,spec,unit,,,pattern]=item
  if(specifiesSite(s.replace(site.name,''))||
    /每(?:天|月|次|周期|周|年)|按月|每天|daily|per (?:day|month|year|cycle)|monthly|weekly|每盒\s*\d+\s*(?:元|美元)|约\d+盒|至少|至多|不超过|at least|up to/i.test(s))return
  const strength=Number(spec.split('mg')[0])
  const mg=Array.from(s.matchAll(/(?<![\d.])(\d+(?:\.\d+)?)\s*(mg|毫克|g\b|克|微克|mcg)/gi))
  if(!mg.length||mg.some(m=>Number(m[1])!==strength||!/^(mg|毫克)$/i.test(m[2])))return
  const size=Number(spec.match(/(?:\*|x)(\d+)/)?.[1]||1)
  const counts=Array.from(s.matchAll(/(\d+)\s*(片|粒|tablets?\b|capsules?\b)/gi))
  if(size!==1&&!counts.length||counts.some(m=>Number(m[1])!==size ||
    (spec.includes('粒')?!/粒|capsule/i.test(m[2]):!/片|tablet/i.test(m[2]))))return
  const packages=Array.from(s.matchAll(/(?<![\d.\-–~])(\d+)\s*(盒|瓶|支|packs?\b|boxes?\b|box\b|vials?\b|bottles?\b)/gi))
  if(packages.length!==1||/(?:\d+|[一二两三四五六七八九十])\s*(?:至|到|[-–~/]|或|or)\s*\d+\s*(?:盒|瓶|支|packs?|box|vials?|bottles?)/i.test(s))return
  const [p]=packages, n=Number(p[1])
  if(!Number.isSafeInteger(n)||n<1||!(unit==='盒'?/盒|pack|box/i:spec.includes('/瓶')?/瓶|vial/i:/瓶|bottle/i).test(p[2]))return
  return {k,site,item,n,pattern}
}

// Limit the numeric calculation to a single explicitly requested purchase.
// A price per package cannot fill a line for an entire regimen, infusion,
// monitoring visit, assessment, or hospital admission.
export function pharmacyBill(b:Episode,e:Pick<Evidence,'budgetBasis'>,request:string,lang:string) {
  if(lang!=='zh'&&lang!=='en')return false
  const key=e.budgetBasis?.source
  const previous=!!key&&keys.includes(key as Key)
  if(key&&!previous)return false
  if(applyQuote(b,e,request,lang))return true
  // A revoked listing, a changed package or a different request cannot
  // fall back to yesterday's numeric quote from the saved document.
  if(!previous)return false
  const why=lang==='zh'?'请药房按处方上的药名、规格和购买数量确认自费金额。':
    'Ask the pharmacy to price the exact medicine, strength and quantity on the prescription.'
  for(const row of b.medical){
    if(sites[key as Key].items.some(item=>item[5].test(row.item))){row.cny=null;row.note=why}
  }
  b.standardNote=why
  e.budgetBasis={kind:'partial'}
  return true
}
function applyQuote(b:Episode,e:Pick<Evidence,'budgetBasis'>,request:string,lang:string) {
  if(!request||b.medical.length!==1)return false
  const found=findProduct(request)
  const [row]=b.medical
  if(!found||!found.pattern.test(row.item)||!found.pattern.test(b.standard)||
     outsideGeneralClinic(b.standard,b.standardNote,row.item,row.note)||
     !/药价|费用|价格|预算|多少钱|自费|花费|cost|price|budget|how much|self.pay/i.test(request))return false
  const {k,site,item,n}=found
  if(e.budgetBasis?.source && e.budgetBasis.source!==k)return false
  const title=b.standard+' '+row.item
  const notes=(b.standardNote+' '+row.note).replace(new RegExp(site.name.source,'gi'),'')
  if(specifiesSite(title.replace(site.name,''))||specifiesSite(notes)||/治疗|用药方案|疗程|诊查|手术|复查|床位|配制|给药|输注|静滴|随访|化验|评估|监护|检查|联合|住院|service|course|treatment|admission|follow.up|infusion|administration|monitoring|tests?|consultation/i.test(title)||
    /(?:\+|联合|打包|及(?:其|配套)|加收|含配制|包括给药|加上|和另|bundle|plus|combination|including (?:infusion|testing))/i.test(title+' '+b.standardNote) ||
    [...numberPacks(title).matchAll(/(\d+)\s*(?:盒|瓶|支|packs?\b|boxes?\b|box\b|vials?\b|bottles?\b)/gi)].some(m=>Number(m[1])!==n)||
    [...title.matchAll(/(\d+(?:\.\d+)?)\s*(?:mg|毫克)/gi)].some(m=>Number(m[1])!==Number(item[1].split('mg')[0]))||
    /账单|收据|报价单|已付|发票|实际支付|invoice|receipt|quote from|already paid/i.test(request+' '+row.note))return false
  const sheet=store.local(k)
  const price=sheet?.prices[identity(item)]
  if(!price||!sheet)return false
  const zh=lang==='zh', [name,spec,unit]=item
  const total=extendedCharge([price,price],[n,n])
  if(!total)return false
  const count=zh?n+unit:n+' '+(unit==='盒'?'pack':spec.includes('/瓶')?'vial':'bottle')+(n===1?'':'s')
  row.item=zh?name+'（'+spec.replace(/[*x]/,'×')+'）'+count:item[6]+', '+count
  row.note=zh?site.title+' '+sheet.period+' 公示的药品价格。只计药品，诊查、给药及复查另计。':
    'Medicine only at '+site.english+' on '+sheet.period+'. Visits, administration and follow-up are separate.'
  row.cny=total
  b.standardNote=row.note
  e.budgetBasis={kind:'posted',source:k,url:sheet.url,checkedAt:sheet.checkedAt,digest:sheet.digest,basis:'tariff',
    period:sheet.period,lines:[{code:identity(item),rate:price,quantity:[n,n]}]}
  return true
}

import {createHash} from 'node:crypto'
import type {Evidence} from './catalog.js'

type Ref=NonNullable<Evidence['references']>[number]
type Drug=NonNullable<Ref['drugNotice']>
export const relmaPage='https://www.jiahui.com/en/news/235'
const months='January February March April May June July August September October November December'.split(' ')
const sha=(v:Drug)=>createHash('sha256').update(JSON.stringify([relmaPage,v.product,v.scope,v.effective,v.cny])).digest('hex')

// The effective event is infusion. Neither payment nor the publication date
// determines the amount. Only an explicit international drug-only notice counts.
export function readRelmaNotice(page:string,checkedAt:string,original?:string):Ref|null{
  const prices=[...page.matchAll(/themedicationcostisexpectedtodecreasetoapproximatelyRMB(\d{1,3}(?:,\d{3})+),/gi)]
  const dates=[...page.matchAll(/theadjustedpricewillapplytoinfusionsadministeredonorafter([A-Za-z]+)(\d{1,2}),(\d{4}),andisalsoavailabletointernationalpatients\./gi)]
  if(prices.length!==1 || dates.length!==1 || /withdrawn|revoked|superseded|cancelled|canceled|expired|no(?:t|longer)(?:valid|available|applicable)|(?:revised|corrected|updated)price/i.test(page))return null
  const [,month,day,year]=dates[0]
  const effective=year+'-'+String(months.indexOf(month)+1).padStart(2,'0')+'-'+day.padStart(2,'0')
  const cny=Number(prices[0][1].replaceAll(',',''))
  if(!Number.isFinite(Date.parse(effective)) || new Date(effective).toISOString().slice(0,10)!==effective ||
    !Number.isSafeInteger(cny)||cny<=0)return null
  const drugNotice:Drug={product:'relma-cel',scope:'international-infusion-drug',effective,cny}
  // Keep the bounded public evidence, not the page or its navigation. A
  // title, reimbursement figure or a search snippet cannot define scope.
  const excerpt=original?.replace(/\s+/g,' ').match(/Following its inclusion.{0,920}?mantle cell lymphoma\s*\(r\/r MCL\)\./i)?.[0]
  const priceStatement=excerpt&&excerpt.includes(cny.toLocaleString('en-US'))?excerpt:undefined
  return {...(priceStatement?{priceStatement}:{}),id:'shRelmaIntl',url:relmaPage,checkedAt,digest:sha(drugNotice),drugNotice,
    summary:'上海嘉会国际医院，瑞基奥仑赛预计药费约 '+cny+' 元。适用于 '+year+' 年 '+(months.indexOf(month)+1)+' 月 '+Number(day)+' 日起回输的国际患者。仅限该药。',
    summaryEn:'Jiahui estimates CNY '+cny.toLocaleString('en-US')+' for relma-cel for eligible international patients receiving infusion from '+effective+'. Drug only.'}
}
export function relmaRate(ref:Ref){
  const n=ref.drugNotice
  if(ref.id==='shRelmaIntl'&&ref.url===relmaPage&&n?.scope==='international-infusion-drug'&&n.product==='relma-cel'&&
     Date.parse(ref.checkedAt)<=Date.now()&&Number.isSafeInteger(n.cny)&&n.cny>0&&Number.isFinite(Date.parse(n.effective))&&
     ref.digest===sha(n))return n
}

// Do not use the issue date or an earlier diagnosis date as the date of infusion.
export function appliesToInfusion(request:string,effective:string){
  const text=request.normalize('NFKC')
  const event=/(?:回输|输注|\binfus(?:ion|ed)\b)/i
  for(const sentence of text.split(/[。;；!?\n]/)){
    if(!event.test(sentence))continue
    const dates=sentence.matchAll(/20\d\d(?:年|[-/.])\d{1,2}(?:(?:月|[-/.])\d{1,2}日?)?|\b(?:[a-z]{3,9} \d{1,2},? 20\d\d|(?:\d{1,2} )?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* 20\d\d)\b/ig)
    for(const m of dates){
      const local=sentence.slice(Math.max(0,m.index!-22),m.index!+m[0].length+22)
      if(!event.test(local))continue
      const nums=m[0].match(/\d+/g)!
      if(/^20/.test(m[0])&&nums[0].length===4){
        const date=nums[0]+'-'+nums[1].padStart(2,'0')+'-'+(nums[2]??'01').padStart(2,'0')
        if(date<effective||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)return false
      }else if(Date.parse(m[0]+' UTC')<Date.parse(effective))return false
    }
  }
  return true
}

// This adapter owns only what the international notice and the labelled
// population establish. It cannot quote an admission or assign eligibility.
export function publishedRelmaComponent(ref:Ref,day:string){
  const entry=relmaRate(ref)
  if(!entry||entry.effective>day||!ref.priceStatement)return
  const statement=ref.priceStatement
  if(!/manufacturer.{0,140}adjusted price.{0,160}available to international patients/i.test(statement)||
    !/autologous anti-CD19 CAR-T therapy/i.test(statement)||!/adult patients/i.test(statement)||
    !/relapsed or refractory large B-cell lymphoma/i.test(statement))return
  const parsed=readRelmaNotice(statement.replace(/\s+/g,''),ref.checkedAt,statement)
  if(!parsed||parsed.digest!==ref.digest)return
  return {id:ref.id,url:ref.url,digest:ref.digest,effective:entry.effective,cny:entry.cny,
    centre:'Jiahui International Hospital, Shanghai',centreZh:'上海嘉会国际医院',
    clinicalSource:'jhInpatientScope' as const,ward:'dedicated' as const,
    facility:'Private international hospital with single-occupancy inpatient rooms and a dedicated CAR-T isolation ward equipped with laminar flow beds',
    channel:'international self-pay',product:entry.product,productZh:'倍诺达',productEn:'Carteyva',
    department:'International Cell Therapy Center',treatment:'CAR-T',condition:'dlbcl',
    disease:'lymphoma',scope:'adult relapsed or refractory large B-cell lymphoma, eligibility confirmed for this CD19 product after at least two systemic lines',
    scopeZh:'成人复发或难治性大 B 细胞淋巴瘤',scopeEn:'relapsed or refractory large B-cell lymphoma'}
}

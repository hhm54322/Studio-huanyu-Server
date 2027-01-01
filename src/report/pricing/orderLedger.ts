import { createHash } from 'node:crypto'
import { orderRate, type Facility, type ItemCode } from './orderCatalog.js'
import { localEpisode } from './episodeSources.js'
import type { EpisodeBill } from './episodeLedger.js'

type Pair=[number,number]
type Basis=EpisodeBill['basis']
type Unit=NonNullable<Basis['lines']>[number]
type Terms='bjOperationTerms'|'bjOfficeTerms'|'zjGeneralBeam'
type QuoteLine=[item:ItemCode, quantity?:number|Pair]
type Group={name:string;note:string;lines:Unit[]}
type Text=Omit<EpisodeBill,'basis'|'medical'>
type Entry=NonNullable<ReturnType<typeof orderRate>>

// Quantities are billable units for one explicitly described example, never
// instructions to administer a drug. Both sides of a range use the same
// product, presentation, price, clinic and procedure. Round at line level.
export function chargeCents(unit:Unit,index:0|1) {
  const count=unit.quantity[index]
  const hundredths=Math.round(100*(unit.factor??1))
  const money=Math.round(unit.rate*10000)*count*hundredths
  if(!Number.isSafeInteger(money)||!Number.isSafeInteger(count)||count<=0||unit.quantity[1]<unit.quantity[0]||
    !Number.isFinite(unit.rate)||unit.rate<=0||unit.rate!==Number(unit.rate.toFixed(4))||
    (unit.factor!==undefined&&unit.factor!==0.7))return
  return Math.round(money/10000)
}
export class OrderLedger {
  private used=new Set<string>()
  private groups:Group[]=[]
  private terms=new Map<Terms,NonNullable<ReturnType<typeof localEpisode>>>()
  private missing=false
  private sources=new Set<string>()
  private related:NonNullable<Basis['related']>=[]
  constructor(readonly site:Facility){}
  reference(url:string) { this.sources.add(url) }
  separateRate(code:ItemCode) {
    const row=orderRate(this.site,code)
    if(!row)return
    const {rate,unit,url,checkedAt,digest,name,strength,identifier}=row
    this.related.push({code,rate,unit,url,checkedAt,digest,sku:[identifier,name,strength].filter(Boolean).join(' ')})
    return rate
  }
  rule(id:Terms) {
    const doc=localEpisode(id)
    if(!doc||doc.basis!=='terms'||(id==='zjGeneralBeam')!==(this.site==='zhejiangCancer')){
      this.missing=true
      return
    }
    this.terms.set(id,doc)
    return doc
  }
  private add(name:string,note:string,lines:Unit[]) {
    if(lines.length===0||!name||!note||this.groups.some(g=>g.name===name))this.missing=true
    for(const item of lines) {
      if(this.used.has(item.code))this.missing=true
      this.used.add(item.code)
      item.item=name
    }
    this.groups.push({name,note,lines})
  }
  private charge(doc:Entry,quantity:number|Pair):Unit {
    const {code,rate,unit,url,checkedAt,digest,identifier,name,strength}=doc
    return {code,rate,unit,url,checkedAt,digest,sku:[identifier,name,strength].filter(Boolean).join(' '),
      quantity:typeof quantity==='number'?[quantity,quantity]:quantity}
  }
  group(name:string,note:string,...items:QuoteLine[]) {
    const parts:Unit[]=[]
    for(const [code,count=1] of items){
      const row=orderRate(this.site,code)
      if(!row || code==='imrtLimit'||code==='imrt'||code==='chestNodes'||code==='axillary'||code==='sentinel'){
        this.missing=true
        continue
      }
      parts.push(this.charge(row,count))
    }
    this.add(name,note,parts)
  }
  // Beijing charges only 70% for a subsequent operation through the
  // same incision. A separate incision is a separate charge. Anaesthesia
  // and disposable instruments do not inherit a surgery discount.
  surgery(name:string,note:string,op:'lobectomy'|'mastectomy',node:'chestNodes'|'axillary'|'sentinel',sameIncision:boolean) {
    const a=orderRate(this.site,op),b=orderRate(this.site,node),rule=this.rule('bjOperationTerms')
    if(!a||!b||!rule||(op==='lobectomy')!==(node==='chestNodes')){this.missing=true;return}
    const second=this.charge(b,1)
    if(sameIncision)second.factor=rule.amounts[0]/100
    this.add(name,note,[this.charge(a,1),second])
  }
  conventionalImrt(planning:string,setup:string,delivery:string,course:string,sessions:Pair) {
    if(!sessions.every(n=>Number.isSafeInteger(n)&&n>0)||sessions[1]<sessions[0]){
      this.missing=true
      return
    }
    if(this.site==='pkufh'){
      const rate=orderRate(this.site,'imrt'),limit=orderRate(this.site,'imrtLimit')
      // The hospital row separately specifies a lower session cap and
      // another rate for moderate hypofractionation. Never use that option here.
      if(!rate||!limit||rate.digest!==limit.digest||limit.rate!==rate.rate*24){
        this.missing=true;return
      }
      this.group(planning,setup,['simulation'],['plan'],['modulation'],['verification'])
      this.add(delivery,course,[this.charge(rate,[Math.min(sessions[0],24),Math.min(sessions[1],24)])])
    }else{
      const rule=this.rule('zjGeneralBeam')
      if(!rule)return
      const {url,checkedAt,digest,amounts}=rule
      const [sim,plan,mod,verify,rate,cap]=amounts
      if(!rate||cap!==30*rate){this.missing=true;return}
      const line=(code:string,rate:number,n=1):Unit=>({code,rate,unit:'次',url,checkedAt,digest,quantity:[n,n]})
      this.add(planning,setup,[line('013401020010000',sim),line('013401010010000',plan),
        line('013401010010001',mod),line('013401010020000',verify)])
      this.add(delivery,course,[{...line('013401030030000',rate),
        quantity:[Math.min(30,sessions[0]),Math.min(30,sessions[1])]}])
    }
  }
  finish(source:string,text:Text):EpisodeBill|undefined{
    if(this.missing||!this.groups.length||this.groups.length>9||
       this.related.some(x=>this.used.has(x.code))||
       this.used.has('teamVisit')&&this.used.has('visit'))return
    const medical:EpisodeBill['medical']=[]
    for(const group of this.groups){
      const cny:Pair=[0,0]
      for(const l of group.lines) {
        const lo=chargeCents(l,0),hi=chargeCents(l,1)
        if(!lo||!hi||!Number.isSafeInteger(cny[1]+hi))return
        cny[0]+=lo;cny[1]+=hi
      }
      medical.push({item:group.name,note:group.note,cny:[cny[0]/100,cny[1]/100],billing:'separate'})
    }
    const terms=Array.from(this.terms.values(),({url,checkedAt,digest})=>({url,checkedAt,digest}))
    const lines=this.groups.flatMap(row=>row.lines)
    const clinicalSources=[...this.sources]
    const related=this.related
    const digest=createHash('sha256').update(JSON.stringify([this.site,source,lines,terms,related,clinicalSources])).digest('hex')
    return {...text,medical,basis:{kind:'self-pay',basis:'tariff',source,url:lines[0].url,digest,lines,terms,
      ...(related.length?{related}:{}),checkedAt:[...lines,...terms,...related].map(l=>l.checkedAt!).sort()[0],clinicalSources}}
  }
}

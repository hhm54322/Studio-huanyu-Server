import {createHash} from 'node:crypto'
import type {Evidence,Tariff} from './catalog.js'
import {eligible,serviceMethods} from './departmentFees.js'
import {applies,methods} from './projects.js'
import {insuredAmount,outsideGeneralClinic} from './selfPay.js'
import type {GeneratedReport} from '../types.js'

type Bill=GeneratedReport['aning']['budget']
export type Line=Pick<Bill['medical'][number],'item'|'note'|'cny'> & Partial<Pick<Bill['medical'][number],'billing'>>
export type Plan=Pick<Bill,'standard'> & Partial<Pick<Bill,'standardNote'|'imrtSessions'>>
type Target=Tariff['method']
export const fingerprint=(values:unknown)=>createHash('sha256').update(JSON.stringify(values)).digest('hex')

// The owner of a tariff is a billing condition, not a city inferred from
// recommended hospitals. Unspecified coverage stays an estimate.
const owner:Partial<Record<Tariff['source'],RegExp>>={
  bj:/北京|Beijing/iu,bjVisit:/北京|Beijing/iu,
  cd:/常德|Changde/iu,yy:/益阳|Yiyang/iu,
  ah:/安徽省立医院|Anhui Provincial Hospital/iu,
  nk:/在昌省直|南昌省直|Nanchang.{0,30}provincial/iu,
  nkOps:/在昌省直|南昌省直|Nanchang.{0,30}provincial/iu,
  linshu:/临沭县人民医院|Linshu County People/iu,
  sz:/深圳|Shenzhen/iu,sh:/上海|Shanghai/iu,
}
const publicChannel=/普通门诊|普通部|常规部|普通病区|普通病房|公立.{0,9}(?:常规|基本)|general (?:outpatient|department|ward|service)|ordinary (?:department|ward)|standard (?:public|ward)|consulta geral|rawat jalan umum|pesakit luar biasa/iu
const privateChannel=/私立|特需|国际(?:部|门诊|专科|病房|诊疗|医疗中心|初诊|医[院疗])|\b(?:VIP|IMC|private (?:clinic|care|hospital|ward|room)|international (?:department|service|ward|clinic|consultation)|premium (?:outpatient|clinic)|internasional|antarabangsa|internacional)\b/iu
const excluded=/\bnon[- ](?:VIP|private|premium|international)\b|(?:排除|不含|不包括|另计|excludes?|excluding|without|not including|não inclui|tidak termasuk)[^。；;.]*|非(?:常规)?(?:特需|国际部)/giu
const inclusive=/[+＋、]|联合|含其他|连同|组合|套餐|打包|住院|耗材|麻醉|综合|复查和|多学科|方案讨论|病理|第二(?:诊疗)?意见|(?:\band\b|\bor\b|\bou\b|\bdan\b|\batau\b|\bcom\b)|combined|multidisciplin|second opinion|pendapat kedua|opini kedua|segunda opinião|package|bundle|hospitali[sz]ation|inpatient|anaesthe|anesthe|\bpanel\b/iu
const supplement=/含(?:有)?(?:麻醉|药品|药物|耗材|手术|住院|其他)|加收|附加|同时|一并|多项|(?:includes?|plus|with) (?:anaesthe|anesthe|hospital|drugs?|supplement|additional|other|materials|supplies|medications)/iu
const assessmentOnly=/可行性|定位|计划|设计|会诊|模拟|检查|评估|准备|consultation|planning|simulation|verification|assessment|screening|work.up|evaluation|follow.up/iu
const imaging=/增强|造影|锥形束|三维|CBCT|contrast|cone.beam/iu
const several=/多次|多部位|双侧|(?:\d{2,}|[2-9二两三四五六七八九十])\s*(?:次|套|例|项|颗|枚|部位)|\b(?:several|bilateral|two|three|four|[2-9]\d*) (?:visits?|tests?|sites?|implants?|procedures?)/iu
const specialist=/专家|专科|特诊|主任|知名|复诊|预审|病历|治疗|会诊|specialist|consultant|senior|expert|records?|repeat|follow.up|review|specialty|especialista|pakar|tinjauan|semakan|ulang|segunda/iu
export function channelOf(text:string){
  const s=text.replace(excluded,' ')
  if(insuredAmount(text))return 'insurance'
  if(privateChannel.test(s))return 'premium'
  if(publicChannel.test(s))return 'ordinary'
  return 'unspecified'
}
export function candidateMethod(method:Target,name:string){
  if(Object.hasOwn(serviceMethods,method))return eligible(method as keyof typeof serviceMethods,name)
  if(method==='imrt')return /IMRT|调强(?:放射)?(?:治疗|放疗|照射)|intensity.modulated/iu.test(name)
  if(method==='proton')return /质子(?!泵)|pr[oó]ton/iu.test(name)
  if(method==='carbon')return /碳离子|重离子|carbon.ion|heavy.ion|ion berat|íons pesados/iu.test(name)
  if(method==='archPlacement')return /种植体?植入手术|种植手术|implant placement/iu.test(name)
  if(method==='fixedReconstruction')return /固定咬合重建|fixed reconstruction/iu.test(name)
  return Object.hasOwn(methods,method)&&applies(method as keyof typeof methods,name)
}
export const isRadiation=(method:Target)=>['imrt','proton','carbon'].includes(method)
export type Boundary='different-service'|'retired'|'drug-only'|'currency'|'bundle'|'channel'|'specialist'|'technique'|
  'quantity'|'site'|'unit'|'different-stage'|'excluded'|'unpriced'|'compatible'

// This decision never looks at the amount. A match is permission to
// compare an isolated charge only. It does not prove the estimate correct.
export function chargeBoundary(t:Tariff,plan:Plan,row:Line):Boundary {
  const item=(row.item||'').normalize('NFKC')
  if(t.currency!=='CNY')return 'currency'
  if(['qd','la','nice','spire','hustExam'].includes(t.source))return 'retired'
  if(t.method==='axi'||t.method==='relma'||t.source==='smc')return 'drug-only'
  if(!candidateMethod(t.method,item))return 'different-service'
  if(!row.cny)return 'unpriced'
  if(row.billing&&row.billing!=='separate')return 'excluded'
  const note=(row.note??'').normalize('NFKC').replace(excluded,' ')
  const full=[plan.standard,plan.standardNote,item,note].filter(Boolean).join(' ').replace(excluded,' ')
  if(insuredAmount(item,note,plan.standardNote)||privateChannel.test(full)||outsideGeneralClinic(full,item))return 'channel'
  if(inclusive.test(item)||supplement.test(note))return 'bundle'
  const visitScope=note.replace(/(?:查看已有结果|review of existing results|阅读已有检查结果|病历书写|medical record documentation)/giu,'')
  if(t.method==='visit'&&(specialist.test(item+' '+visitScope)||/MDT|报告解读|方案|阅片/iu.test(item)))return 'specialist'
  if(isRadiation(t.method)&&assessmentOnly.test(item))return 'different-stage'
  if(t.method==='imrt'&&/图像引导|加速器加收|验证|IGRT|SBRT|image.guid|boost|adaptive|stereotactic/iu.test(item+' '+note))return 'technique'
  if(t.method==='aOneC'&&!/色谱|chromatograph/iu.test(item+' '+note)||
     t.method==='tshLab'&&!/化学发光|chemiluminescen/iu.test(item+' '+note)||
     t.method==='cbcLab'&&!/五分类|5.part|five.part/iu.test(item+' '+note)||
     (t.method==='dentalFilm'||t.method==='dentalPano')&&imaging.test(item+' '+note))return 'technique'
  if(t.unit==='session'){
    if(!isRadiation(t.method)||!Number.isSafeInteger(plan.imrtSessions)||!plan.imrtSessions||
      plan.imrtSessions>365||plan.imrtSessions<1||t.method!=='imrt')return 'quantity'
    const n=Array.from((item+' '+note).matchAll(/(\d+)\s*(?:次|fractions?|sessions?|sesi|frações|fraksi)/giu),m=>Number(m[1]))
    if(n.some(num=>num!==plan.imrtSessions))return 'quantity'
  }else if(t.unit!=='case')return 'unit'
  else if(several.test(item+' '+note))return 'quantity'
  if(!owner[t.source]?.test(full))return 'site'
  if(!publicChannel.test(full))return 'channel'
  if((t.source==='cd'||t.source==='yy')&&!/一类|class I\b/i.test(full))return 'channel'
  if(t.source==='bjVisit'&&(!/三级|三甲|tertiary|level (?:3|III)\b/iu.test(full)||
    !/普通门诊|一般门诊|routine (?:outpatient|visit)|general outpatient/i.test(item+' '+note)))return 'specialist'
  return 'compatible'
}

export function compareTariff(t:Tariff,plan:Plan,row:Line){
  const reason=chargeBoundary(t,plan,row)
  if(reason!=='compatible'||!row.cny)return {reason}
  const units=t.unit==='session'?plan.imrtSessions!:1
  const count=Math.min(units,t.maxUnits??units)
  const rate=Math.round(t.amount*100)+(count-1)*Math.round((t.next??t.amount)*100)
  const value=Math.min(rate/100,t.cap??Infinity)
  if(!Number.isFinite(value)||value<=0)return {reason:'unit' as const}
  const ceiling=!!(t.cap||t.maxUnits||t.source==='bjVisit')
  const exact=row.cny.every(n=>n===value)
  // Overlap is not verification. A ceiling is only an upper bound, even
  // if the proposed amount happens to be exactly equal to it.
  const finding=ceiling?row.cny[1]>value?'above-ceiling':'within-ceiling':exact?'equal-unit':'different-unit'
  return {reason,units,value,finding} as const
}

export type RecordRow=Evidence['records'][number]

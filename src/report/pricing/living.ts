import type { GeneratedReport } from '../types.js'
import type { Language } from './episode.js'
import { hasOtherSite } from './providerSheet.js'
type Budget=GeneratedReport['aning']['budget']
type Rate=Budget['living'][number]
const language={
  zh:['住宿每晚','市内交通每天','餐饮每天','签证及保险单次','按一位患者在医院附近普通住宿估算。','按一位患者在市内往返医院估算。','按一位患者的普通三餐和日常开销估算。','按实际到院安排计算，境外等待不计入在华时间。'],
  en:['Accommodation per night','Local travel per day','Meals per day','Visa and insurance, once','Standard accommodation near the hospital for one patient.','Daily local trips to the hospital for one patient.','Daily meals and essentials for one patient.','Count only the time you need to spend in China.'],
  id:['Akomodasi per malam','Transportasi lokal per hari','Makan per hari','Visa dan asuransi sekali','Akomodasi standar di dekat rumah sakit untuk satu pasien.','Perjalanan harian ke rumah sakit untuk satu pasien.','Makan dan kebutuhan harian satu pasien.','Hitung hanya waktu yang perlu dihabiskan di Tiongkok.'],
  ms:['Penginapan semalam','Pengangkutan tempatan sehari','Makanan sehari','Visa dan insurans sekali','Penginapan biasa berdekatan hospital untuk seorang pesakit.','Perjalanan harian ke hospital untuk seorang pesakit.','Makanan dan keperluan harian seorang pesakit.','Kira masa yang perlu dihabiskan di China sahaja.'],
  pt:['Hospedagem por noite','Transporte local por dia','Alimentação por dia','Visto e seguro, uma vez','Hospedagem comum perto do hospital para um paciente.','Viagens locais diárias ao hospital para um paciente.','Refeições e itens diários para um paciente.','Conte apenas o período que precisa passar na China.'],
}
const legacy=/^CNY ([\d,.]+)\s*[–-]\s*([\d,.]+) × (\d+) (?:天|days|hari|dias) · (.+)$/u
const precomputed=/医疗与生活合计|medical and living costs|biaya medis dan hidup|kos perubatan dan sara hidup|tratamento e estadia|按\s*\d+\s*天计算生活预算/i
const direct=/按(?:1名患者.{0,18}约)?(\d+)天[，、]每[晚天](\d+)至(\d+)元计/
const number=(n:string)=>Number(n.replace(/,/g,''))
function recover(row:Rate){
  const m=row.note?.match(legacy)
  const stated=m ? null : row.note?.match(direct)
  if(!m && !stated)return
  const days=Number(m?m[3]:stated![1])
  const cny:[number,number]=m?[number(m[1]),number(m[2])]:[number(stated![2]),number(stated![3])]
  if(!Number.isSafeInteger(days)||days<1||days>730||!row.cny||cny[0]<0||cny[1]<cny[0]||
    !cny.every((v,i)=>Number.isFinite(v) && Math.round(days*v)===row.cny![i]))return
  return {days,cny,note:m?m[4]:row.note.replace(direct,'').replace(/^[，；。]/,'')}
}
const accommodation=/住宿|房费|酒店|accommodation|housing|lodging|hotel|penginapan|akomodasi|hospedagem|alojamento|acomodaç(?:ão|ões)/i
const transport=/市内交通|交通|往返医院|出行|车费|travel|transport|transit|taxi|pengangkutan/i
const meals=/餐饮|餐费|膳食|伙食|用餐|日常开销|饮食|food|meals?|dining|makan|alimentação|refeições/i
const once=/签证|保险|visa|insur|visto|seguro|asuransi/i

function rateType(name:string){
  const label=name.replace(/travel insurance/gi,'insurance')
  const matches=[accommodation,transport,meals,once].map(re=>re.test(label))
  return matches.filter(Boolean).length===1 ? matches.indexOf(true) : -1
}

// Preserve amount, note and service as one unit. A new model response in a
// different order is fine. Unknown, duplicated or combined items are not.
export function orderLiving(rows:unknown){
  if(!Array.isArray(rows) || rows.length!==4 || !rows.every(r=>typeof r?.item==='string'))return rows
  const positions=rows.map(r=>rateType(r.item))
  return [0,1,2,3].every(n=>positions.includes(n)) ? positions.map((_,i)=>rows[positions.indexOf(i)]) : rows
}

export function relevantLiving(rows:Pick<Rate,'item'|'note'>[]){
  return rows.length===4 && rows.every((row,i)=>{
    if(rateType(row.item)!==i)return false
    const text=(row.note||'').replace(/(?:不含|未含|另计|不包括|不包含|excluding|excludes?|not including|does not include|without)[^。.;；]*/gi,'')
    if(/(?:含|包括|涵盖|收取|按).{0,14}(?:初诊|资料解读|治疗费|手术费|问诊|检验|药品费用|住院费)|(?:includes?|covers?|for) (?:one |a |the )?(?:initial |specialist |medical )?(?:consultation|surgery|treatment|hospital bill|tests?)(?:\b|$)/i.test(text))return false
    if(i!==3 && /(?:按|共|合计)\s*(?:[2-9]|[1-9]\d+|[二两三四五六七八九十]+)\s*[天晚]|(?:total for|covers?) (?:[2-9]|[1-9]\d+) (?:days|nights)/i.test(text))return false
    return true
  })
}

// The intake contains no booked travel calendar. A historic stay length is
// never the multiplier for a new visit. This basket is a complete single-
// traveller self-pay example from a reviewed, itemised travel estimate.
// Use only when a patient has not specified a city, lodging, party size
// or an existing invoice. A requested local budget needs its own rates.
const dailyBasket: [number,number][]=[[300,800],[50,150],[100,250]]

// One traveller's allowance, separate from both the daily basket and any
// hospital charges. The two planning examples come from previously itemised
// single-trip budgets for a short review and for one ordinary admission.
const reserve={
  zh:['签证与旅行保险预留','按一人一次短期门诊行程预留。','按一人一次住院行程预留。','实际支出取决于入境要求和保单。'],
  en:['Visa and travel insurance reserve','Allowance for one short outpatient trip for one person. ','Allowance for one hospital trip for one person. ','Actual costs depend on entry requirements and insurance coverage.'],
  ms:['Peruntukan visa dan insurans perjalanan','Untuk satu lawatan singkat pesakit luar bagi seorang pesakit. ','Untuk satu perjalanan bagi seorang pesakit yang dimasukkan ke wad. ','Kos sebenar bergantung pada syarat kemasukan dan perlindungan insurans.'],
  id:['Cadangan visa dan asuransi perjalanan','Untuk satu perjalanan rawat jalan singkat bagi satu pasien. ','Untuk satu perjalanan rawat inap bagi satu pasien. ','Biaya bergantung pada syarat masuk dan pertanggungan asuransi.'],
  pt:['Reserva para visto e seguro de viagem','Para uma viagem curta de uma pessoa para consulta. ','Para uma viagem de uma pessoa com uma internação. ','O custo depende das regras de entrada e da cobertura do seguro.'],
}
// One traveller, never a guaranteed number of nights. Keep these planning
// allowances out of the institution's consultation bill.
export function shortVisitAllowance(lang:Language):Rate[]{
  const labels=language[lang],words=reserve[lang]
  const rows=dailyBasket.map((cny,i):Rate=>({item:labels[i],cny:[...cny],note:labels[i+4]}))
  rows.push({item:words[0],cny:[400,1200],note:words[1]+words[3]})
  return rows
}
// The single-trip travel reserve is separate from the daily estimate.
// A travel policy is not a quote for planned medical treatment.
function travelReserve(lang:'zh'|'en'):Rate {
  return {
    item:reserve[lang][0],cny:[400,1200],
    note:lang==='zh'
      ? '按一人单次出行预留，按实际入境要求和所选旅行保险调整。'
      : 'Allowance for one trip for one person. Adjust for entry requirements and your choice of travel insurance.',
  }
}

export function standardLiving(lang:string, request:string) {
  if ((lang !== 'zh' && lang !== 'en') || !request.trim() || hasOtherSite(request) ||
      /陪同|陪护|同行|家人|家属|双人|两人|多人|多次|签证|保险|免签|报销|住宿|酒店|宾馆|已订|发票|账单|机票|companion|caregiver|carer|family|accompany|travell?ing with|multiple (?:entries|trips)|visa|insur|hotel|lodg|accommodation|booked|invoice|luxury|airfare/i.test(request)) return
  const rows=shortVisitAllowance(lang)
  rows[3]=travelReserve(lang)
  return rows
}

// Do not relabel a two-person price as the cost for one person. Unless
// the intake specifies companions, substitute only the affected planning
// unit from the same one-traveller daily basket used for short visits.
export function alignTravelParty(b: Pick<Budget,'living'>,lang:Language,request:string) {
  if ((lang!=='zh' && lang!=='en') || b.living?.length!==4) return
  const trip=b.living[3]
  if (trip && once.test(trip.item) &&
      /(?:覆盖|保障|承担|赔付|报销|涵盖|包含)(?:本次|此次|计划的|在华)?(?:手术|住院|治疗|医疗)|(?:covers?|pays for|reimburses?) (?:the |your |this )?(?:planned |scheduled )?(?:treatment|operation|surgery|hospitali[sz]ation|hospital (?:stay|care|bill))/i.test(trip.item+' '+trip.note) &&
      !/不(?:含|覆盖|保障|涵盖|报销|承担)|does not cover|will not cover|excludes?/i.test(trip.note))
    b.living[3]=travelReserve(lang)
  if (!request ||
    /家人同行|陪同|陪护|家属|同行|两人|双人|多人|发票|账单|已订|豪华|companion|caregiver|carer|two (?:people|travell?ers)|family travelling|booked|invoice|luxury/i.test(request)) return
  const multiple = /(?:患者|病人|本人)(?:和|及|与|加|\+|＋)(?:一名|一位|一人|一|1名|1位)?(?:陪护|陪同|家人|家属)|(?:按|供|含|两位|共)(?:两|二|2)人|双人份|(?:patient|travell?er) (?:plus|with|and) (?:a |one )?(?:companion|caregiver|carer)|for two (?:people|persons|travell?ers)/iu
  const units=[accommodation,transport,meals]
  for (const [i,pattern] of units.entries()) {
    const row=b.living[i]
    if (!row?.cny || !pattern.test(row.item) || !multiple.test(row.item+' '+row.note) ||
        /发票|已订|实际支付|酒店账单|paid invoice|already booked|actual receipt/i.test(row.note)) continue
    const one=shortVisitAllowance(lang)[i]
    b.living[i]={...one,note: i===2
      ? (lang==='zh'?'按一位患者每天三餐估算。':'Estimated daily meals for one patient.') : one.note}
  }
}

export function tripAllowance(b:Budget,lang:Language,request:string){
  const r=b.living?.[3],s=b.schedule
  if(!request || !s?.dailyLiving || !Array.isArray(s.trips) || s.trips.length>1 || !r || r.cny ||
    !/签证|visa|visto/i.test(r.item) || !/保险|insur|asuransi|seguro/i.test(r.item) ||
    /(?:陪护|家属|同行|多次|续签|机票|儿童|未成年|已有保险|免签|免除|保险报销|签证费|multiple (?:trips|entries)|family|companion|child|visa.free|visa fee|airfare|annual policy|already insured|acompanhante|família|isenção|keluarga|pendamping|penjaga|tanpa visa)/i.test(request+' '+r.item))return
  const brief=s.reviewOnly && !s.planningOnly && !s.continuous && !s.trips.some(x=>x[1]>7)
  const admission=!s.reviewOnly && !s.planningOnly &&
    /(?:一次住院|一人一次住院|单次住院|one (?:hospital )?(?:stay|admission)|uma internação|sekali kemasukan|satu kali rawat inap)/i.test(b.standardNote+' '+request) &&
    /五晚|five nights|five standard[ -]ward nights|5[\s-]*(?:standard[ -]ward )?nights?|lima malam|cinco noites/i.test(b.medical.map(x=>x.note).join(' '))
  if(!brief && !admission)return
  const words=reserve[lang]
  r.item=words[0]
  r.cny=brief?[400,1200]:[1500,5000]
  r.note=words[brief?1:2]+words[3]
}
export function restoreDailyLiving(b:Budget,lang:Language,request:string){
  if(!b.schedule || b.schedule.dailyLiving || b.living?.length!==4)return
  const rows=b.living.slice(0,3)
  const units=rows.map(recover)
  const t=language[lang]
  const explicit=units.every(x=>!!x && x.days===units[0]?.days)
  const originalBasket=rows.every((row,i)=>[accommodation,transport,meals][i].test(row.item) && row.cny) &&
    once.test(b.living[3].item)
  if(!originalBasket || !explicit && (!request || hasOtherSite(request) ||
    units.some(Boolean) || rows.some(x=>legacy.test(x.note) || direct.test(x.note)) ||
    !/\d+\s*(?:至|到|–|‒|—|-)\s*\d+\s*(?:天|周|weeks?|days?|dias|hari|minggu|semanas)/i.test(b.stay+' '+rows[0].note) ||
    /陪同|陪护|家属|同行|双人|豪华|已订|发票|账单|免费住宿|companion|family|luxury|booked|invoice|acompanhante|keluarga|pendamping|penjaga/i.test(request)))return
  b.living=rows.map((row,i):Rate=>{
    const recovered=units[i]
    const cny:[number,number]=recovered?.cny ?? [...dailyBasket[i]]
    const note=recovered?.note
    return {...row,item:t[i],cny,note:note && !/\b\d+\s*(?:天|晚|周|days|weeks|hari|dias|nights)|×/.test(note)?note:t[i+4]}
  }).concat(b.living[3])
  b.schedule.dailyLiving=true
  if(precomputed.test(b.stay))b.stay=t[7]
  b.reminders=b.reminders?.filter(n=>!precomputed.test(n)) ?? []
  if(b.patientReminders?.some(n=>precomputed.test(n)))delete b.patientReminders
}

// Web and PDF append the translated unit themselves. Strip it from the
// label only for the corresponding position in a confirmed daily ledger.
export function livingNames(b:Budget,lang:Language){
  if(!b.schedule?.dailyLiving || b.living?.length!==4)return
  const ending={
    zh:[/每晚$/, /每[天日]$/, /单次$|一次性$/],
    en:[/\s+per night$/i, /\s+per day$/i, /,?\s+(?:once|one[- ]time|per trip)$/i],
    id:[/\s+per malam$/i, /\s+(?:per hari|harian)$/i, /\s+sekali(?: jalan)?$/i],
    ms:[/\s+semalam$/i, /\s+(?:sehari|harian)$/i, /\s+sekali$/i],
    pt:[/\s+por noite$/i, /\s+por dia$/i, /,?\s+(?:uma vez|por entrada)$/i],
  }[lang]
  for(const [i,row] of b.living.entries()){
    const item=row.item.replace(ending[i===0?0:i===3?2:1],'').trim()
    if(item)row.item=item
  }
}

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
const transport=/市内交通|交通|往返医院|travel|transport|pengangkutan/i
const meals=/餐饮|日常开销|food|meals|makan|alimentação|refeições/i
const once=/签证|保险|visa|insur|visto|seguro|asuransi/i

// The intake contains no booked travel calendar. A historic stay length is
// never the multiplier for a new visit. This basket is a complete single-
// traveller self-pay example from a reviewed, itemised travel estimate.
// Only apply it to old unbound, nonspecific full-stay projections lacking
// rates. Never treat an invoice, a specified city or a companion as one adult.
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

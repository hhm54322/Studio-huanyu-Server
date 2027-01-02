import { outsideGeneralClinic } from './selfPay.js'
import type { Evidence } from './catalog.js'
import type { Episode, EpisodeEvidence, Language } from './episode.js'
import { projects } from './projects.js'
import { currentReference, hasOtherSite, itemNames, officeSheets, singleEye } from './providerSheet.js'
import type { GeneratedReport } from '../types.js'

// Annex 1 to https://www.beijing.gov.cn/zhengce/zhengcefagui/202611/t20261106_4935827.html.
// Service maxima only, never a hospital offer. No paediatric supplement,
// rebound tonometry, special examination or multiple OCT regions.
export const eyeDigest = '4bc64267e7867fded1da0d2323fbffedb6009297f3383e413c800e4442fbcff0'
const fees = {
  acuity:['FEA01001','视力检查费（普通）','次',4],
  refraction:['FEA01004','显然验光费','次',22],
  pressure:['FEA01005','眼压检查费','单侧',5],
  fields:['FEA01008','视野检查费','单侧',71],
  fundus:['FEA01021','眼底镜检查费','单侧',10],
  angiography:['FEA01022','眼底血管造影费','次',400],
  slit:['FEA01031','裂隙灯检查费','次',11],
  oct:['FEA01033','眼部相干光断层扫描费','单侧',101],
} as const
export function verifyBeijingEye(doc:string,digest:string) {
  if (digest!==eyeDigest) return false
  const text=doc.replace(/[\x00-\x1f]+/g,'|')
  const start=text.indexOf('眼科类|使用说明')
  if (start<0) return false
  const chapter=text.slice(start,start+50000)
  return Object.values(fees).every(([code,name,unit,amount])=>{
    const parts=chapter.split('|'+code+'|')
    if(parts.length!==2) return false
    const row=parts[1].split('|',5)
    return row[0]===name && row[2].startsWith('所定价格涵盖') && row[3]===unit && row[4]===String(amount)
  })
}
const visitTitle=/^(?:(?:(?:北京)?三级医院)?(?:普通)?门诊(?:医事服务费|诊查费)|general outpatient (?:visit|consultation)|consulta (?:geral|ambulatorial)|konsultasi (?:rawat jalan umum|pesakit luar biasa))$/i
const routine=/北京(?:市)?(?:公立)?三级(?:医院)?普通门诊|三级医院普通门诊|Beijing|Pequim/i
const separateCare = (s: string) => outsideGeneralClinic(s) ||
  /急诊|主任医师|副主任|专家号|住院套餐|互联网诊查|已(?:有|获)(?:报价|账单)|已收费|发票|specialist rate|consultório particular|kecemasan|darurat|invoice|billing statement|second opinion/i.test(s)
const includePrimary=/^(?:初诊评估与病历记录|问诊与(?:一般)?查体|初诊建档|普通挂号费?|建档费|registration(?: fee)?|initial history and exam|registro inicial|cadastro inicial|pendaftaran(?: awal)?|fi pendaftaran)$/i
const noExtra=/检测|检查报告翻译|影像会诊|病理|复诊|挂号代理|纸质|检验|材料|检查费|急诊|二次|翻译|复核费|image review|interpreter|follow.up|test fee|translation|revisita|tradução|penerjemah|jurubahasa|terjemahan/i
const register=/^挂号[与及]病历工本$/
const specialTest=/回弹|日曲线|视网膜裂孔|散瞳验光|儿童|眼底照相|眼底摄影|屈光手术|接触镜|散瞳直接|非散瞳直接|术前|开药|新生儿|婴儿|rebound|daily curve|photograph|child|pediatric|paediatric|cyclopleg|ciclopl|criança|anak|siklopleg|pré-operat|preoperat/i
const instructions={
  zh:{
    visit:'普通门诊诊查费',fee:'北京公立三级医院普通门诊每次上限，含建档、问诊查体、查看已有结果和病历书写。',
    only:'按北京公立三级医院一次普通门诊的费用上限估算，不含新开的检查、药物或治疗。',
    single:'北京公立三级医院普通门诊示例，按一次问诊和表内单眼检查的费用上限计算。不含药费、治疗和复诊。',
    baseline:'视力、眼压、裂隙灯、眼底镜检查',test:'普通视力、裂隙灯各一次，常规眼压、眼底镜各查一眼。',
    focus:'显然验光一次，用于测定矫正视力。',title:'单眼初诊及所列检查',
    pressure:'常规眼压，单眼一次。',slit:'裂隙灯检查一次。',fundus:'单眼一般眼底镜检查一次。',basic:'普通视力一次、单眼常规眼压一次。',
    fields:'含本次初诊及表内检查，另加同一眼的眼底 OCT 和视野各一次，按费用上限估算。不含药费和治疗。',
    angiography:'含本次初诊及表内检查，另加单眼眼底 OCT 一次、眼底血管造影一次，按费用上限估算。不含造影剂等药费和治疗。',
    extra:'如果医生建议补查，这笔费用已包含初诊。',check:'门诊已含问诊查体。需要新增哪些检查，由接诊医生结合现有资料判断。',
  },
  en:{
    visit:'General outpatient consultation',fee:'Maximum cost per visit at a Beijing public tertiary hospital, including registration, examination, review of existing results and documentation.',
    only:'Budget upper limit for one general visit at a Beijing public tertiary hospital. New tests, medicines and treatment are separate.',
    single:'Budget upper limit for one general visit and the listed single-eye tests at a Beijing public tertiary hospital. No medicines, treatment or follow-up.',
    baseline:'Visual acuity, tonometry, slit lamp and ophthalmoscopy',test:'Acuity and slit lamp once each. Standard tonometry and ophthalmoscopy of one eye.',
    focus:'One manifest refraction to measure corrected vision.',title:'Single-eye visit and listed tests',
    pressure:'Standard tonometry of one eye.',slit:'One slit-lamp examination.',fundus:'Standard ophthalmoscopy of one eye.',basic:'One visual acuity test and tonometry of one eye.',
    fields:'Maximum estimated cost for the visit and listed tests plus one retinal OCT and one visual field test on the same eye. Medicines and treatment excluded.',
    angiography:'Maximum estimated cost for the visit and listed tests plus one retinal OCT of one eye and one fundus angiogram. Contrast, other medicines and treatment excluded.',
    extra:'If your doctor recommends more tests, this estimate also covers your first visit.',check:'The consultation includes an examination. Your clinician can determine which new tests you need after reviewing your records.',
  },
  pt:{
    visit:'Consulta geral',fee:'Limite por consulta em hospital público terciário de Pequim. Inclui registo, avaliação física, revisão de resultados disponíveis e prontuário.',
    only:'Limite de uma consulta geral num hospital público terciário de Pequim. Exclui novos exames, medicamentos e tratamento.',
    single:'Limite de uma consulta geral e dos exames indicados para um olho num hospital público terciário de Pequim. Exclui medicamentos, tratamento e retorno.',
    baseline:'Acuidade visual, tonometria, lâmpada de fenda e oftalmoscopia',test:'Uma avaliação de acuidade e outra à lâmpada de fenda. Tonometria e oftalmoscopia de um olho.',
    focus:'Uma refração manifesta para medir a acuidade corrigida.',title:'Consulta e exames de um olho',
    pressure:'Tonometria convencional de um olho.',slit:'Um exame à lâmpada de fenda.',fundus:'Oftalmoscopia convencional de um olho.',basic:'Um teste de acuidade visual e tonometria de um olho.',
    fields:'Limite para a consulta e os exames indicados mais uma OCT da retina e um campo visual do mesmo olho. Exclui medicamentos e tratamento.',
    angiography:'Limite para a consulta e os exames indicados mais uma OCT da retina de um olho e uma angiografia. Exclui contraste, medicamentos e tratamento.',
    extra:'Apenas com indicação médica. A primeira consulta já está incluída. Não some os valores.',check:'A consulta inclui avaliação física. O médico analisa os seus resultados para decidir se precisa de novos exames.',
  },
  id:{
    visit:'Konsultasi rawat jalan umum',fee:'Batas tarif per kunjungan di RS pemerintah tingkat tersier di Beijing, termasuk pendaftaran, pemeriksaan fisik, penelaahan hasil dan pencatatan.',
    only:'Batas tarif satu kunjungan umum di RS pemerintah tingkat tersier di Beijing. Tes baru, obat, dan pengobatan terpisah.',
    single:'Batas tarif satu konsultasi umum dan tes untuk satu mata di RS pemerintah tingkat tersier di Beijing. Tidak termasuk obat, pengobatan, dan kontrol.',
    baseline:'Ketajaman visual, tonometri, lampu celah dan oftalmoskopi',test:'Tes ketajaman dan lampu celah masing-masing sekali. Tonometri dan oftalmoskopi untuk satu mata.',
    focus:'Satu tes refraksi subjektif untuk mengukur ketajaman dengan koreksi.',title:'Kunjungan dan tes satu mata',
    pressure:'Tonometri biasa untuk satu mata.',slit:'Satu pemeriksaan lampu celah.',fundus:'Oftalmoskopi biasa untuk satu mata.',basic:'Satu tes ketajaman dan tonometri untuk satu mata.',
    fields:'Batas biaya kunjungan dan tes yang tercantum ditambah satu OCT retina dan satu tes lapang pandang pada mata yang sama. Obat dan terapi terpisah.',
    angiography:'Batas biaya kunjungan dan tes yang tercantum ditambah satu OCT retina pada satu mata dan satu angiografi. Zat kontras, obat, dan terapi terpisah.',
    extra:'Hanya atas saran dokter. Kunjungan awal sudah termasuk. Jangan jumlahkan kedua perkiraan.',check:'Konsultasi mencakup pemeriksaan fisik. Dokter meninjau hasil yang ada sebelum menentukan tes tambahan.',
  },
  ms:{
    visit:'Konsultasi pesakit luar biasa',fee:'Had caj setiap lawatan di hospital awam tertiari di Beijing termasuk pendaftaran, pemeriksaan fizikal, semakan keputusan dan rekod.',
    only:'Had caj bagi satu lawatan ke klinik biasa di hospital awam tertiari di Beijing. Ujian baharu, ubat dan rawatan berasingan.',
    single:'Had caj satu lawatan ke klinik biasa dan ujian untuk sebelah mata di hospital awam tertiari di Beijing. Ubat, rawatan dan susulan tidak termasuk.',
    baseline:'Ketajaman penglihatan, tonometri, lampu celah dan oftalmoskopi',test:'Ujian ketajaman dan lampu celah sekali setiap satu. Tonometri dan oftalmoskopi sebelah mata.',
    focus:'Satu ujian refraksi subjektif untuk mengukur penglihatan dengan pembetulan.',title:'Lawatan dan ujian sebelah mata',
    pressure:'Tonometri biasa untuk sebelah mata.',slit:'Satu pemeriksaan lampu celah.',fundus:'Oftalmoskopi biasa untuk sebelah mata.',basic:'Satu ujian ketajaman dan tonometri untuk sebelah mata.',
    fields:'Had caj lawatan dan ujian yang disenaraikan serta satu OCT retina dan satu ujian medan penglihatan bagi mata yang sama. Ubat dan rawatan tidak termasuk.',
    angiography:'Had caj lawatan dan ujian yang disenaraikan serta satu OCT retina sebelah mata dan satu angiografi. Bahan kontras, ubat dan rawatan tidak termasuk.',
    extra:'Hanya jika disyorkan doktor. Lawatan pertama sudah termasuk. Jangan campurkan anggaran.',check:'Konsultasi termasuk pemeriksaan fizikal. Doktor menyemak keputusan sedia ada untuk menentukan ujian tambahan.',
  },
}

type Charge = Episode['medical'][number]
type Text = typeof instructions[Language]
const eyeLine = /眼底镜|眼压|裂隙灯|显然验光|矫正视力|视野|眼科问诊|tonometr(?:ia?|y)|ophthalmoscopy|oftalmos[ck]op|slit[ -]lamp|refraksi subjektif|manifest refraction|refração manifesta/i
const visitBasis=(x:string)=>x==='bjVisit'||x==='bjVision'
const sameEye=(name:string)=>name.normalize('NFKC').replace(/\s+/g,' ').trim()
const testing={
  pressure:/^(?:眼压(?:检查|测量)(?:费)?|tonometry|tonometri|tonometria)$/i,
  slit:/^(?:裂隙灯(?:显微镜)?检查|slit.lamp exam(?:ination)?|exame (?:à|com) lâmpada de fenda|pemeriksaan lampu celah)$/i,
  fundus:/^(?:眼底镜检查|ophthalmoscopy|oftalmoscopia|oftalmoskopi)$/i,
  basic:/^(?:视力与眼压基础检查|visual acuity and tonometry|acuidade visual e tonometria|ketajaman (?:penglihatan|visual) dan tonometri)$/i,
}
export const visitAmount=(e?:EpisodeEvidence)=>{
  const entries=e?.records?.filter(r=>r.id==='bjVisit')
  if(entries?.length!==1)return
  const [ref]=entries
  const row=ref.items[0]
  return ref.date===projects.bjVisit.date && currentReference(ref,projects.bjVisit.url) &&
    ref.items.length===1 && row.source==='bjVisit' && row.code==='AAAA0005' && row.amount===50 &&
    row.method==='visit' && row.unit==='case' && row.currency==='CNY' ? ref : undefined
}
export const routineVisitCopy=(lang:Language)=>instructions[lang]
// The public maximum belongs to this one line, even when the rest of an
// assessment consists of self-pay estimates without a named institution.
export function publicVisitLine(e:EpisodeEvidence,line:{item:string;note:string;cny?:number[]|null;billing?:string}){
  if(line.billing&&line.billing!=='separate')return
  const tariff=visitAmount(e)
  if(!tariff||!line.cny||line.cny.length!==2||
     !Object.values(instructions).some(words=>line.item===words.visit&&line.note===words.fee))return
  return line.cny.every(n=>n===tariff.items[0].amount)?tariff:undefined
}
function beijing(b:Pick<Episode,'medical'|'standard'|'standardNote'>) {
  const rows=b.medical?.filter(r=>visitTitle.test(r.item.trim()))
  return rows?.length===1 && routine.test([b.standard,b.standardNote,rows[0].item,rows[0].note].join(' ')) ? rows[0] : undefined
}
export function needsRoutineRate(raw:unknown){
  const a=(raw as GeneratedReport|undefined)?.aning
  return !!a?.budget && (visitBasis(a.pricing?.budgetBasis?.source??'')||!!beijing(a.budget))
}
export function usesBeijingRate(b:Pick<Episode,'medical'|'standard'|'standardNote'>,e?:EpisodeEvidence) {
  if (e?.budgetBasis?.source==='xhVision')return false
  return visitBasis(e?.budgetBasis?.source??'') || !!beijing(b)
}
function separateProvider(s:string){
  return hasOtherSite(s.replace(/(?:北京(?:市)?(?:公立)?(?:三级)?(?:医院)?|公立(?:三级)?医院|三级医院|Beijing|Pequim|public tertiary hospital|hospital público terciário|hospital awam tertiari|RS pemerintah tingkat tersier|klinik biasa)/gi,''))
}
function applyLine(row:Charge,value:number,note:string,title?:string){
  if(title) row.item=row.chartLabel=title
  row.billing='separate'
  row.cny=[value,value]
  row.note=note
}
function eyeLines(base:Charge[],words:Text){
  const lines=structuredClone(base)
  const used=new Set<string>()
  for(const r of lines) {
    const named=sameEye(r.item)
    if (r.billing && r.billing!=='separate' || specialTest.test(named+' '+r.note) ||
        /视野|OCT|造影|影像|angiogr|visual field|perimetr/i.test(named+' '+r.note))return
    const bundle=itemNames[1].test(named) || named===words.baseline ||
      named==='眼科问诊与查体' && /含视力、眼压、裂隙灯和眼底镜检查[。.]?$/.test(r.note)
    const test=bundle?'test':itemNames[2].test(named)?'focus':
      (Object.keys(testing) as (keyof typeof testing)[]).find(k=>testing[k].test(named))
    if(!test||used.has(test)) return
    used.add(test)
    const cost=test==='test'?fees.acuity[3]+fees.pressure[3]+fees.slit[3]+fees.fundus[3]:
      test==='basic'?fees.acuity[3]+fees.pressure[3]:test==='focus'?fees.refraction[3]:fees[test][3]
    applyLine(r,cost,words[test],test==='test'?words.baseline:undefined)
  }
  // Only reviewed, non-overlapping bundles. No guessing at which tests a
  // symptom implies or substituting single-eye prices for unspecified sides.
  return ['test','focus+test','fundus+pressure+slit','basic'].includes([...used].sort().join('+'))?lines:undefined
}
function compareVisit(b:Episode,words:Text,amount:number) {
  const label=sameEye(b.alternative||'')
  const note=b.alternativeNote??''
  const fields=/^(?:加做OCT与视野检查|(?:additional )?OCT and visual field (?:test|testing)|OCT e campo visual|OCT dan (?:tes lapang|ujian medan) pandang(?:an)?)$/i.test(label)
  const dye=/^(?:加做OCT与眼底造影|OCT and fundus angiography|OCT e angiografia de fundo de olho|OCT dan angiografi fundus)$/i.test(label)
  if(!fields&&!dye)return
  if(/双眼|双侧|多部位|多次|两次|眼前节|眼底血管OCT|OCT[ -]?A|bilateral|both eyes|ambos|kedua|repeat|anterior segment|each eye|per eye|follow-up included/i.test(note))return
  const priced=note===words.angiography || note===words.fields || (
    /加做|初诊评估基础上含|在初诊基础上含|with (?:the )?(?:initial|first) visit|inclui a consulta|termasuk (?:kunjungan|lawatan)/i.test(note)
    && /不含(?:药费|治疗、用药)|excludes (?:drugs|medication)|exclui medicamentos|ubat.*tidak termasuk|obat.*terpisah/i.test(note)
    && (!dye||/眼底荧光造影|fluoresce[ií]n|fluorese[ií]n/i.test(note))
    && !/B超|验光|超声|plus .+ and|ultrasound|refraction|治疗费另含/i.test(note)
  )
  if(!priced) return
  const total=amount+fees.oct[3]+(fields?fees.fields[3]:fees.angiography[3])
  // Both columns represent complete visits. The second includes two tests
  // and must never be recomputed from one optional row on a later read.
  b.alternativeBasis='independent'
  b.alternativeCny=[total,total]
  b.alternativeNote=fields?words.fields:words.angiography
  b.planComparison=words.extra
}
function expireVisit(b:Episode,e:EpisodeEvidence,words:Text) {
  const eye=e.budgetBasis?.source==='bjVision'
  for(const r of b.medical){
    if((eye||visitTitle.test(r.item)) && Object.values(words).includes(r.note)){
      r.cny=null
      r.note=words.check
    }
  }
  if(b.alternativeNote===words.angiography||b.alternativeNote===words.fields||b.alternativeNote===words.only){
    b.alternativeCny=null
    b.alternativeBasis='variable'
    b.alternativeNote=words.check
  }
  for(const list of [b.reminders,b.patientReminders])if(list?.length&&[words.single,words.only].includes(list[0]))list[0]=words.check
  if(b.standardNote===words.single||b.standardNote===words.only)b.standardNote=words.check
  e.budgetBasis={kind:'partial'}
  return true
}
export function priceOfficeVisit(b:Episode,lang:Language,e:EpisodeEvidence|undefined,need:string) {
  if(!e || !usesBeijingRate(b,e))return false
  const words=instructions[lang]
  const previous=visitBasis(e.budgetBasis?.source??'')
  const reject=()=>previous?expireVisit(b,e,words):false
  const appointment=beijing(b)
  const tariff=visitAmount(e)
  const channel=[need,b.standard,b.standardNote,appointment?.note].join(' ')
  if(!appointment || !tariff || !need || (appointment.billing && appointment.billing!=='separate') ||
      separateCare(channel) || b.medical.some(row => outsideGeneralClinic(row.item, row.note)) || separateProvider(need) || separateProvider(b.standard+' '+b.standardNote) ||
      /(?:副主任|主任医师|一对一|高端|绿色通道|电话问诊|在线咨询|second visit|follow-up (?:visit|consultation)|two visits|多次门诊|[两二2]次门诊)/i.test(channel))return reject()
  const amount=tariff.items[0].amount
  let rows=b.medical.filter(x=>x!==appointment && !(includePrimary.test(x.item.trim())&&!noExtra.test(x.note)))
  const eye=rows.some(r=>eyeLine.test(r.item))
  let basis: Pick<NonNullable<Evidence['budgetBasis']>,'source'|'digest'|'checkedAt'>={
    source:tariff.id,checkedAt:tariff.checkedAt,digest:tariff.digest,
  }
  if(eye) {
    const source=e.references?.find(r=>r.id==='bjVision' && r.digest===eyeDigest && currentReference(r,officeSheets.bjVision.url))
    if(!source||!singleEye(need)||specialTest.test(need)||
      /(?:指定|购买|需要|已买).{0,5}(?:本子|病历本|纸质)|booklet|paper copy/i.test(need))return reject()
    // A paper booklet is not required by this example. Do not charge for
    // either one or a second registration. Preserve any requested service.
    const exact=eyeLines(rows.filter(x=>!register.test(x.item)),words)
    if(!exact)return reject()
    rows=exact
    basis={source:source.id,checkedAt:source.checkedAt,digest:source.digest}
  } else if(rows.some(r=>register.test(r.item))||e.budgetBasis?.source==='bjVision')return reject()
  applyLine(appointment,amount,words.fee,words.visit)
  b.medical=[appointment,...rows]
  if (!eye && rows.length && b.alternativeCny && rows.every(r=>!!r.cny) &&
      /仅科室方向不同|区别只在(?:挂号|首诊)科室方向|only the department (?:differs|changes)|apenas o serviço muda|hanya (?:departemen|jabatan) yang berbe[dz]a/i.test([b.planComparison,b.alternativeNote].join(' ')) &&
      !separateCare(b.alternative+b.alternativeNote) && !separateProvider(b.alternative) &&
      !/另加|加做|额外|复诊费|另含|additional|plus|acrescenta|tambahan/i.test(b.alternative+b.alternativeNote)) {
    const sum=(i:0|1)=>b.medical.reduce((n,r)=>n+r.cny![i],0)
    b.alternativeCny=[sum(0),sum(1)]
    b.alternativeBasis='independent'
  }
  if(eye||!rows.length){
    e.budgetBasis={kind:'posted',...basis}
    b.standardNote=eye?words.single:words.only
    b.costAdvice=words.check
    if(b.guide?.captions)b.guide.captions[0]=eye?words.title:words.visit
    for(const list of [b.reminders,b.patientReminders])if(list?.length)list[0]=b.standardNote
    if(eye)compareVisit(b,words,b.medical.reduce((n,r)=>n+r.cny![0],0))
    else if (b.alternativeNote===words.only || (/仅含一次.{0,14}门诊问诊查体，不含影像、化验/.test(b.alternativeNote) &&
      !separateCare(b.alternative) && !separateProvider(b.alternative))) {
      b.alternativeCny=[amount,amount]
      b.alternativeNote=words.only
    }
  }
  return true
}

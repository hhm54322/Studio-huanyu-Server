import type { ReportSubmissionInput } from '../../validators/reportSubmission.js'
import type { GeneratedReport } from '../types.js'
import { firstVisitOnly, knowledgeScope } from '../knowledgeScope.js'
import { patientCopy,type PatientLanguage } from '../patientContext.js'
import { internationalVisits,isVisitListing,chinaDay } from './internationalVisits.js'
import { currentReference } from './providerSheet.js'
import { shortVisitAllowance } from './living.js'
import type { Evidence } from './catalog.js'
import { estimate } from '../aningBudget.js'
import { team } from '../aningSchema.js'

type Listing=keyof typeof internationalVisits
type Refs=NonNullable<Evidence['references']>
type Site=NonNullable<Evidence['consultationPair']>
type Range=[number,number]

// These labels describe the service on the appointment, never the treatment
// for a disease. A department with no reviewed local label is not substituted.
export const departments:Record<string,[string,string,string,string]>={
  '血液科':['Hematology','Hematologia','Hematologi','Hematologi'],
  '血液内科':['Hematology','Hematologia','Hematologi','Hematologi'],
  '风湿免疫科':['Rheumatology','Reumatologia','Reumatologi','Reumatologi'],
  '风湿免疫病科':['Rheumatology','Reumatologia','Reumatologi','Reumatologi'],
  '骨科':['Orthopedics','Ortopedia','Ortopedi','Ortopedik'],
  '胸外科':['Thoracic surgery','Cirurgia torácica','Bedah toraks','Pembedahan toraks'],
  '心外科':['Cardiac surgery','Cirurgia cardíaca','Bedah jantung','Pembedahan jantung'],
  '神经外科':['Neurosurgery','Neurocirurgia','Bedah saraf','Bedah saraf'],
  '内分泌科':['Endocrinology','Endocrinologia','Endokrinologi','Endokrinologi'],
  '口腔科':['Dentistry','Odontologia','Kedokteran gigi','Pergigian'],
  '基本外科':['General surgery','Cirurgia geral','Bedah umum','Pembedahan am'],
  '心内科':['Cardiology','Cardiologia','Kardiologi','Kardiologi'],
  '妇科肿瘤':['Gynecologic oncology','Oncologia ginecológica','Onkologi ginekologi','Onkologi ginekologi'],
  '妇科':['Gynecology','Ginecologia','Ginekologi','Ginekologi'],
  '眼科':['Ophthalmology','Oftalmologia','Oftalmologi','Oftalmologi'],
  '消化内科':['Gastroenterology','Gastroenterologia','Gastroenterologi','Gastroenterologi'],
  '呼吸内科':['Respiratory medicine','Pneumologia','Pulmonologi','Perubatan respiratori'],
  '泌尿外科':['Urology','Urologia','Urologi','Urologi'],
  '神经科':['Neurology','Neurologia','Neurologi','Neurologi'],
  '中医科':['Traditional Chinese medicine','Medicina tradicional chinesa','Pengobatan tradisional Tiongkok','Perubatan tradisional Cina'],
  '肿瘤内科':['Medical oncology','Oncologia clínica','Onkologi medis','Onkologi perubatan'],
  '乳腺外科':['Breast surgery','Cirurgia da mama','Bedah payudara','Pembedahan payudara'],
  '耳鼻喉科':['ENT','Otorrinolaringologia','THT','Otorinolaringologi'],
  '肝脏外科':['Liver surgery','Cirurgia hepática','Bedah hati','Pembedahan hati'],
  '肝胆外科':['Hepatobiliary surgery','Cirurgia hepatobiliar','Bedah hepatobilier','Pembedahan hepatobiliari'],
  '脊柱外科':['Spine surgery','Cirurgia da coluna','Bedah tulang belakang','Pembedahan tulang belakang'],
  '妇产科':['Obstetrics and gynecology','Ginecologia e obstetrícia','Obstetri dan ginekologi','Obstetrik dan ginekologi'],
  '呼吸与危重症医学科':['Pulmonary and critical care medicine','Pneumologia e medicina intensiva','Pulmonologi dan perawatan intensif','Perubatan pernafasan dan rawatan rapi'],
}
export function pairRequest(input:ReportSubmissionInput){
  const p=input.basicInfo
  if(p.careNeed || p.insurance?.trim() || p.expectedTreatmentTime==='consult_only')return
  const topic=knowledgeScope(input)
  if(!topic || !firstVisitOnly(topic))return
  const ids=(Object.keys(internationalVisits) as Listing[]).filter(id=>internationalVisits[id].match(topic.topic))
  if(ids.length!==1)return
  return {listing:ids[0],topic}
}

export function pairedRates(id:Listing,refs:Refs,at=Date.now(),requiredDepartment?:string){
  const selected=refs.filter(r=>r.id===id)
  if(selected.length!==1 || !isVisitListing(id))return
  const ref=selected[0],meta=internationalVisits[id],checked=Date.parse(ref.checkedAt)
  if(!currentReference(ref,meta.url)||at<checked||
    !ref.visitPairs?.length||!ref.visitRates?.length||ref.visitSheets?.length)return
  const today=chinaDay(at),first=chinaDay(checked),last=chinaDay(checked+7*86400000)
  const groups=new Map<string,{regular:number[];international:number[]}>()
  const valid=(row:{date:string;cny:number;clinic:string},clinic:string)=>
    row.clinic===clinic && row.date>=first && row.date<=last && Number.isFinite(Date.parse(row.date)) &&
    chinaDay(Date.parse(row.date))===row.date && Number.isSafeInteger(row.cny) && row.cny>0 && row.cny<=9999
  for(const {department,regular,international} of ref.visitPairs){
    if(!meta.department.test(department) || !Object.hasOwn(departments,department) ||
       !Array.isArray(regular)||!Array.isArray(international) ||
       !regular.length || !international.length ||
       regular.some(v=>!valid(v,department+'门诊')) ||
       international.some(v=>!valid(v,'国际医疗('+department+')')||
         !ref.visitRates!.some(r=>r.clinic===v.clinic&&r.cny===v.cny&&r.date===v.date)))return
    const a=regular.filter(v=>v.date>=today),b=international.filter(v=>v.date>=today)
    if(!a.length || !b.length || (requiredDepartment && requiredDepartment!==department))continue
    const g=groups.get(department) ?? {regular:[],international:[]}
    g.regular.push(...a.map(v=>v.cny));g.international.push(...b.map(v=>v.cny))
    groups.set(department,g)
  }
  // No department ranking or automatic choice across specialties.
  if(groups.size!==1)return
  const [department,g]=[...groups][0]
  const range=(v:number[]):Range=>[Math.min(...v),Math.max(...v)]
  return {listing:id,department,regular:range(g.regular),international:range(g.international),ref}
}
type Pair=NonNullable<ReturnType<typeof pairedRates>>

function visitCopy(lang:PatientLanguage,dept:string){
  const tx=patientCopy(lang)
  const department=tx(dept,...departments[dept])
  const hospital=tx('北京协和医院','Peking Union Medical College Hospital','Hospital da Faculdade de Medicina da União de Pequim',
    'Rumah Sakit Peking Union Medical College','Hospital Kolej Perubatan Kesatuan Peking')
  const standard=tx('专科门诊初诊','First specialist visit','Primeira consulta com especialista','Konsultasi pertama dengan dokter spesialis','Penilaian awal di klinik pakar')
  const alternative=tx('国际门诊初诊','International clinic consultation','Consulta no ambulatório internacional','Konsultasi di klinik internasional','Penilaian di klinik antarabangsa')
  const ask=tx('预约前先问清哪位医生看你的情况、能否使用已有报告。','Before booking, ask who can review your case and which reports you can use.',
    'Antes de marcar, pergunte qual especialista atende o seu caso e quais laudos levar.',
    'Sebelum memesan, tanyakan dokter yang tepat dan laporan yang perlu dibawa.',
    'Sebelum membuat janji temu, tanya doktor yang sesuai dan laporan yang perlu dibawa.')
  const scope=tx('一次专科问诊，不含另外开具的检查和治疗。',
    'One specialist consultation. Tests ordered separately and treatment are extra.',
    'Uma consulta com o especialista. Não inclui exames adicionais nem tratamento.',
    'Untuk satu konsultasi dokter spesialis. Tidak termasuk tes tambahan atau pengobatan.',
    'Untuk satu rundingan pakar. Tidak termasuk ujian tambahan atau rawatan.')
  const dates=tx('医生和日期会影响费用，出发前先确认号源。','Fees vary by doctor and date. Confirm a slot before travelling.',
    'O valor depende do médico e da data. Confirme a vaga antes de viajar.',
    'Biaya dapat berbeda menurut dokter dan tanggal. Pastikan jadwal sebelum berangkat.',
    'Caj bergantung pada doktor dan tarikh. Sahkan janji temu sebelum berlepas.')
  const choice=tx('同一科室选一种门诊即可。需要语言协助，可先向国际门诊询问语种和费用。',
    'Choose one clinic in the same department. If you need an interpreter, ask the international clinic about languages and fees.',
    'Escolha apenas uma das modalidades do mesmo serviço. Se precisar de intérprete, consulte os idiomas e valores no ambulatório internacional.',
    'Pilih salah satu layanan di bagian yang sama. Jika perlu juru bahasa, tanyakan bahasa dan biaya ke klinik internasional.',
    'Pilih satu perkhidmatan di jabatan yang sama. Jika perlu jurubahasa, tanya klinik antarabangsa tentang bahasa dan caj.')
  const clinic=lang==='zh'?hospital+department:hospital+' · '+department
  return {hospital,department,standard,alternative,ask,scope,dates,choice,clinic}
}


export function visitSections(pair:Pair,topic:string,lang:PatientLanguage){
  const tx=patientCopy(lang)
  const {department,standard,alternative,ask,scope,dates,choice,clinic}=visitCopy(lang,pair.department)
  const wait=tx('先确认门诊日期','Confirm your appointment date','Confirme a data da consulta',
    'Pastikan tanggal konsultasi','Sahkan tarikh temu janji')
  const itinerary=tx('按预约日期安排，是否复诊取决于面诊意见。','Plan around the appointment. Your specialist will advise on follow-up.',
    'Planeje a viagem pela data da consulta. O especialista dirá se é preciso voltar.',
    'Atur perjalanan sesuai tanggal konsultasi. Dokter akan menjelaskan perlu tidaknya kunjungan ulang.',
    'Rancang perjalanan mengikut tarikh temu janji. Doktor akan menasihati sama ada lawatan susulan diperlukan.')
  const review=tx('带上已有报告，先问哪些结果足以帮助判断，哪些检查会改变下一步。',
    'Bring any reports you have and ask which findings could change the next step.',
    'Leve os laudos que tiver e pergunte quais resultados mudariam o próximo passo.',
    'Bawa hasil pemeriksaan yang ada dan tanyakan hasil apa yang dapat mengubah langkah berikutnya.',
    'Bawa laporan yang ada dan tanya keputusan mana yang boleh mengubah langkah seterusnya.')
  const interpretation=tx('如需翻译，请单独询问语种和费用。',
    'Ask separately about interpreter availability and fees.',
    'Verifique à parte a disponibilidade e o valor do intérprete.',
    'Tanyakan ketersediaan dan biaya juru bahasa secara terpisah.',
    'Tanya tentang ketersediaan dan caj jurubahasa secara berasingan.')
  const budget=estimate.parse({
    disease:topic,standard,alternative,message:review,next:ask,uncertainty:dates,
    firstVisit:wait,course:itinerary,stay:itinerary,
    schedule:{trips:[],arrival:null,treatmentDays:null,continuous:false,dailyLiving:true,reviewOnly:true},
    planComparison:choice,standardNote:clinic+' · '+scope,alternativeNote:clinic+' · '+interpretation,
    alternativeCny:pair.international,alternativeBasis:'independent',
    medical:[{item:standard,chartLabel:standard,billing:'separate',cny:pair.regular,note:clinic+' · '+scope}],
    living:shortVisitAllowance(lang),extras:[],reminders:[scope,dates,interpretation],costAdvice:choice,
  })
  const firstQuestion=tx('先说清最想解决的问题，再请医生判断现有资料能回答到哪一步。',
    'Start with the decision you face. Ask how far the available information can take you.',
    'Explique a decisão que precisa tomar e pergunte o que já pode ser definido com os seus dados.',
    'Sampaikan keputusan yang perlu diambil dan tanyakan apa yang dapat dinilai dari data yang ada.',
    'Nyatakan keputusan yang perlu dibuat dan tanya apa yang dapat dinilai daripada maklumat yang ada.')
  const role=tx('接诊专科医生','Consulting specialist','Especialista da consulta','Dokter spesialis','Doktor pakar')
  const why=tx('让你知道是否值得专程来院，以及还需要带什么。','Find out whether a visit is worthwhile and which records to bring.',
    'Entenda se vale a pena viajar e quais documentos levar.',
    'Pertimbangkan manfaat perjalanan dan dokumen yang perlu dibawa.',
    'Pertimbangkan manfaat perjalanan dan dokumen yang perlu dibawa.')
  const fit=tx('希望先与专科医生讨论现有情况，再决定是否继续检查。','For a first discussion before deciding on further tests.',
    'Para conversar com um especialista antes de decidir sobre novos exames.',
    'Untuk berdiskusi dengan dokter sebelum memutuskan tes lanjutan.',
    'Untuk berbincang dengan pakar sebelum membuat keputusan tentang ujian lanjut.')
  const mdt=tx('如果涉及多个专科，可问首诊医生是否需要另约会诊。',
    'If more than one specialty is involved, ask whether a separate joint consultation would help.',
    'Se houver mais de uma especialidade envolvida, pergunte se vale marcar uma consulta conjunta.',
    'Jika beberapa bidang terlibat, tanyakan apakah perlu menjadwalkan konsultasi bersama.',
    'Jika melibatkan beberapa kepakaran, tanya sama ada rundingan bersama perlu ditempah.')
  const sites=team.pick({hospitals:true,selection:true}).parse({
    selection:ask,hospitals:[{
      name:'北京协和医院',city:'北京',level:department,
      profile:department+' · '+standard+' / '+alternative,tech:review,mdt,international:interpretation,
      fit,reason:tx('可先选合适的门诊渠道，再按医生意见决定是否值得多留几天。',
        'Compare clinic options before making travel plans. Ask the doctor whether to leave time for tests.',
        'Compare as modalidades antes de viajar e pergunte se vale reservar dias para exames.',
        'Bandingkan layanan sebelum berangkat dan tanyakan apakah perlu menyiapkan waktu untuk tes.',
        'Bandingkan pilihan sebelum berlepas dan tanya sama ada perlu menyediakan masa untuk ujian.'),
      wait:dates,fee:'',volume:'',doctors:[{role,department,duty:firstQuestion,why}],
    }],
  })
  return {budget,sites}
}

export function pairSource(raw:unknown){
  const pair=(raw as GeneratedReport|undefined)?.aning?.pricing?.consultationPair
  return pair && isVisitListing(pair.listing) ? pair.listing : undefined
}
export function bindPair(a:GeneratedReport['aning'],pair:Pair){
  const e=a.pricing
  if(!e)throw Error('Missing evidence for clinic comparison')
  e.consultationPair={listing:pair.listing,department:pair.department}
  e.budgetBasis={kind:'posted',source:pair.listing,checkedAt:pair.ref.checkedAt,digest:pair.ref.digest}
  e.references=[...(e.references??[]).filter(r=>r.id!==pair.listing),pair.ref]
}
// Revalidate the two numbers together at display time. A changed department
// must never silently replace the service the narrative was written for.
function sameAppointment(a:GeneratedReport['aning'],site:Site,lang:PatientLanguage){
  if(!Object.hasOwn(departments,site.department) || !isVisitListing(site.listing))return false
  const b=a.budget,h=a.team.hospitals[0],names=visitCopy(lang,site.department)
  const city=lang==='zh'?'北京':lang==='pt'?'Pequim':'Beijing'
  return a.team.hospitals.length===1 && h.name===names.hospital && h.city===city &&
    h.level===names.department && b.medical.length===1 && b.medical[0].billing==='separate' &&
    b.alternativeBasis==='independent' && b.standard===names.standard && b.alternative===names.alternative &&
    b.medical[0].item===names.standard
}
export function refreshPair(a:GeneratedReport['aning'],refs:Refs,lang:PatientLanguage){
  const e=a.pricing,b=a.budget,site:Site|undefined=e?.consultationPair
  if(!e||!site)return
  const pair=sameAppointment(a,site,lang) && isVisitListing(site.listing)
    ? pairedRates(site.listing,refs,Date.now(),site.department) : undefined
  if(pair){
    bindPair(a,pair)
    b.medical[0].cny=pair.regular
  }
  else{
    e.budgetBasis={kind:'partial'}
    e.references=e.references?.filter(r=>r.id!==site.listing)
    for(const row of b.medical)row.cny=null
    for(const site of a.team.hospitals){
      site.fee=''
      delete site.feeLabel
    }
  }
  b.alternativeCny=pair?.international??null
  for(const [j,row] of a.world.routes.slice(0,2).entries()){
    row.local=j?b.alternativeCny:pair?.regular??null
    row.usd=null
    row.method=j?b.alternative:b.standard
    row.currency='CNY'
  }
}


// The source defines both the one-visit unit and what is *outside* it.
// Keep the original clinical advice. Never let a writer change inclusion,
// add the two options together or attach an amount to a different hospital.
export function explainPair(a:GeneratedReport['aning'],lang:PatientLanguage){
  const pair=a.pricing?.consultationPair
  if(!pair || !sameAppointment(a,pair,lang))return
  const b=a.budget,tx=patientCopy(lang)
  const terms=visitCopy(lang,pair.department)
  const note=tx('如果医生建议加做检查，先问哪些结果会改变下一步，再决定是否当天做。',
    'If tests are proposed, ask which results could change your next step before paying for same-day tests.',
    'Antes de pagar por exames no mesmo dia, pergunte quais resultados poderiam mudar a conduta.',
    'Sebelum membayar tes pada hari yang sama, tanyakan hasil mana yang dapat mengubah rencana.',
    'Sebelum membayar ujian pada hari yang sama, tanya keputusan mana yang boleh mengubah rancangan.')
  b.costAdvice=note
  b.planComparison=terms.choice
  a.team.costFactors=tx('同一科室，医生和门诊渠道不同，诊查费也会不同。预约时看所选医生当天的费用。',
    'In the same department, the fee can vary by doctor and clinic. Check the fee for the appointment you choose.',
    'Na mesma especialidade, o valor pode variar de acordo com o médico e o ambulatório. Confira o preço da consulta escolhida.',
    'Dalam satu bagian, biaya dapat berbeda menurut dokter dan klinik. Lihat biaya pada jadwal yang Anda pilih.',
    'Dalam jabatan yang sama, caj boleh berbeza mengikut doktor dan klinik. Semak caj bagi slot yang anda pilih.')
  a.team.quoteNote=tx('如果检查结果晚些出来，问清解读结果是否需要再挂一次号。',
    'If results come later, ask whether you need to pay for a return visit to discuss them.',
    'Se os resultados saírem depois, pergunte se haverá nova cobrança para conversar com o médico.',
    'Jika hasil baru tersedia kemudian, tanyakan apakah Anda perlu membayar konsultasi berikutnya untuk membahasnya.',
    'Jika keputusan keluar kemudian, tanya sama ada anda perlu membayar untuk lawatan susulan bagi membincangkannya.')
  if(b.guide)b.guide.captions[0]=tx('按一次专科门诊计算','One specialist visit','Uma consulta com especialista',
    'Satu konsultasi spesialis','Satu rundingan pakar')
  const qa=b.guide?.faq?.[1]
  if(qa){
    qa[0]=tx('专科门诊和国际门诊的诊查费分别包括什么？','What does the visit fee cover at each clinic?',
      'O que está incluído na consulta em cada ambulatório?', 'Apa saja yang termasuk dalam biaya konsultasi di masing-masing klinik?',
      'Apakah yang termasuk dalam caj rundingan di setiap klinik?')
    qa[1]=tx('两种门诊的价格都对应一次专科问诊。如果医生建议加做检查、复核病理切片或接受治疗，这些服务另收费。',
      'Each fee covers one specialist consultation. If your doctor recommends tests, a pathology slide review or treatment, those services cost extra.',
      'Cada valor cobre uma consulta com o especialista. Se o médico recomendar exames, revisão de lâminas ou tratamento, esses serviços são cobrados à parte.',
      'Setiap tarif mencakup satu konsultasi dengan dokter spesialis. Bila dokter menyarankan pemeriksaan, tinjauan preparat patologi atau pengobatan, ada biaya tambahan untuk layanan tersebut.',
      'Setiap caj meliputi satu rundingan dengan pakar. Jika doktor mencadangkan ujian, semakan slaid patologi atau rawatan, perkhidmatan tersebut dikenakan caj berasingan.')
  }
  const h=a.team.hospitals[0]
  if(a.team.hospitals.length===1 && h.name===terms.hospital && b.medical.length===1 &&
    b.medical[0].cny && b.alternativeCny && a.pricing?.budgetBasis?.source===pair.listing){
    const fmt=(r:Range)=>r[0]===r[1]?String(r[0]):r.join('–')
    h.feeLabel=tx('一次诊查','Per visit','Por consulta','Per konsultasi','Setiap lawatan')
    h.fee=tx('专科门诊','Specialist','Especialista','Spesialis','Pakar')+' CNY '+fmt(b.medical[0].cny)+' · '+
      tx('国际门诊','International','Internacional','Internasional','Antarabangsa')+' CNY '+fmt(b.alternativeCny)
  }
}

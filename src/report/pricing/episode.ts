import type { GeneratedReport } from '../types.js'
import type { Evidence } from './catalog.js'
import { hip, knee, projects } from './projects.js'
import { currentReference, hasOtherSite } from './providerSheet.js'
import { productItem } from './benchmarks.js'

type Budget = GeneratedReport['aning']['budget']
export type Episode = Pick<Budget,'standard'|'alternative'|'standardNote'|'alternativeNote'|'alternativeCny'|'alternativeBasis'|'medical'|'costAdvice'|'extras'|'planComparison'> &
  Partial<Pick<Budget,'patientReminders'|'reminders'|'disease'|'imrtSessions'|'course'|'standardDescription'|'alternativeDescription'|'next'|'guide'>>
export type EpisodeEvidence = Pick<Evidence,'records'|'scenarios'|'budgetBasis'|'references'|'optionalPrices'>
export type Language = 'zh'|'en'|'ms'|'id'|'pt'
const words = {
  zh: {
    surgery:'手术、麻醉和住院', implant:'标准髋关节假体和耗材',
    stay:'一次手术，含常规术前检查、麻醉、普通病房5晚、护理和住院康复。',
    set:'一侧髋关节使用一套标准假体和常规耗材，特殊型号及重建材料另询。',
    scope:'按国际患者自费、单侧初次全髋置换和一次住院估算，含标准假体。非医院报价。',
    exclusion:'不含特殊假体、额外重建、取出原内固定物、并发症处理及出院后的费用。',
    robot:'如考虑机器人辅助，请按相同假体、病房和康复范围单独询价。',
    check:'先请关节外科确认标准假体是否适用，再核对手术、假体和住院费用。',
    partial:'手术套餐不含假体。请获取同一医院的假体型号和整套自费价。',
    ask:'请按实际项目和数量索取同院自费明细。',
  },
  en: {
    surgery:'Surgery, anaesthesia and stay', implant:'Standard hip implant and supplies',
    stay:'One operation with routine preoperative tests, anaesthesia, nursing, five standard-ward nights and inpatient rehabilitation.',
    set:'One standard implant set and routine supplies for one hip. Special implants and reconstruction materials are separate.',
    scope:'Self-pay estimate for an international patient having one primary hip replacement and one admission with a standard implant. This is not a hospital quote.',
    exclusion:'Excludes special implants, additional reconstruction, hardware removal, complications and care after discharge.',
    robot:'For a robotic option, request a separate estimate with the same implant, stay and rehabilitation.',
    check:'First ask if a standard implant is suitable, then check the procedure, implant and admission charges together.',
    partial:'The surgical package excludes the implant. Ask the same hospital for the model and full self-pay price of the set.',
    ask:'Ask the treating hospital for the self-pay breakdown for the actual services and quantities.',
  },
  ms: {
    surgery:'Pembedahan, bius dan wad', implant:'Implan pinggul standard dan bahan',
    stay:'Satu pembedahan, ujian praoperasi biasa, bius, penjagaan, lima malam di wad biasa dan pemulihan di hospital.',
    set:'Satu set implan standard dan bahan biasa untuk sebelah pinggul. Implan khas dan bahan pembinaan semula berasingan.',
    scope:'Anggaran bayaran sendiri bagi pesakit antarabangsa untuk penggantian pertama sebelah pinggul dengan implan standard dan sekali kemasukan. Ini bukan sebut harga hospital.',
    exclusion:'Tidak termasuk implan khas, pembinaan semula tambahan, penanggalan alat penetapan, komplikasi dan rawatan selepas keluar.',
    robot:'Bagi pilihan robotik, minta anggaran berasingan dengan implan, tempoh di wad dan pemulihan yang sama.',
    check:'Semak kesesuaian implan standard dahulu, kemudian sahkan kos pembedahan, implan dan wad.',
    partial:'Implan tidak termasuk dalam pakej. Minta model dan harga penuh satu set daripada hospital yang sama.',
    ask:'Minta pecahan bayaran sendiri mengikut perkhidmatan dan kuantiti sebenar daripada hospital yang merawat.',
  },
  id: {
    surgery:'Operasi, anestesi dan rawat inap', implant:'Implan panggul standar dan bahan',
    stay:'Satu operasi, tes praoperasi rutin, anestesi, perawatan, lima malam di kamar standar dan rehabilitasi selama rawat inap.',
    set:'Satu set implan standar dan bahan rutin untuk satu sisi panggul. Implan khusus dan bahan rekonstruksi terpisah.',
    scope:'Perkiraan biaya pribadi bagi pasien internasional untuk penggantian pertama satu sisi panggul dengan implan standar dan satu kali rawat inap. Ini bukan penawaran rumah sakit.',
    exclusion:'Tidak termasuk implan khusus, rekonstruksi tambahan, pelepasan alat fiksasi, komplikasi atau perawatan setelah pulang.',
    robot:'Untuk opsi robotik, minta perkiraan terpisah dengan implan, lama rawat dan rehabilitasi yang sama.',
    check:'Pastikan implan standar sesuai, lalu periksa biaya operasi, implan dan rawat inap.',
    partial:'Paket operasi tidak termasuk implan. Tanyakan model dan harga satu set lengkap di rumah sakit yang sama.',
    ask:'Mintalah rincian biaya pribadi sesuai layanan dan jumlah yang sebenarnya dari rumah sakit yang merawat.',
  },
  pt: {
    surgery:'Cirurgia, anestesia e internação', implant:'Prótese padrão de quadril e materiais',
    stay:'Uma cirurgia, exames pré-operatórios de rotina, anestesia, enfermagem, cinco noites em enfermaria comum e reabilitação na internação.',
    set:'Um conjunto padrão de prótese e materiais para um quadril. Próteses especiais e materiais de reconstrução são à parte.',
    scope:'Estimativa particular para paciente internacional, com uma primeira artroplastia unilateral de quadril, prótese padrão e uma internação. Não é um orçamento do hospital.',
    exclusion:'Exclui prótese especial, reconstrução adicional, retirada de material de fixação, complicações e cuidados após a alta.',
    robot:'Para a opção robótica, solicite orçamento separado com a mesma prótese, internação e reabilitação.',
    check:'Primeiro confirme se a prótese padrão é adequada. Verifique os custos da cirurgia, da prótese e da internação.',
    partial:'O pacote não inclui a prótese. Solicite ao mesmo hospital o modelo e o preço particular do conjunto completo.',
    ask:'Peça ao hospital os valores particulares discriminados pelos serviços e quantidades necessários.',
  },
}
const robot=/机器人|rob[oóô]t/i
const jointImplant=/假体|人工关节|prótese|implant|implan|prosthe/i
const pack=/套餐|包价|package|pacote|pakej|paket/i
const primary=/初次|单侧|单髋|左髋|右髋|\b(?:one|single|first|left|right|primary|unilateral)\b|sebelah|satu sisi|primeira/i
const unsuitable=/翻修|双侧|两侧|半髋|再置换|股骨头置换|revision|bilateral|hemiarthroplasty|revisão|kedua sisi|kedua-dua|semakan implan|revisi|resurfacing|written (?:quote|estimate)|invoice|正式报价|结算单|收据|已有报价/i
function differentStay(request:string, nights:number){
  if(/单人间|套房|私家病房|private (?:room|ward)|single room|suite|quarto individual|bilik persendirian|kamar pribadi/i.test(request))return true
  const length=request.normalize('NFKC').matchAll(/(\d+(?:\s*[-–~至到]\s*\d+)?|[一二两三四五六七八九十]+|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|quatro|cinco|seis|sete|oito|empat|lima|enam|tujuh|delapan|lapan|sepuluh))[\s-]*(?:个?晚上?|夜|(?:standard ward )?nights?\b|malam\b|noites?\b)/gi)
  const allowed=nights===5?['5','五','five','cinco','lima']:['4','四','four','quatro','empat']
  return Array.from(length).some(m=>!allowed.includes(m[1].toLowerCase())) ||
    /住院\s*[一二两三四五六七八九十\d]+天|(?:stay|hospitali[sz]ation) (?:of |for )?\d+ days?|\d+[\s-]*day (?:hospital )?stay/i.test(request)
}
const site=/浙大二院|浙江大学医学院附属第二医院|the second affiliated hospital(?: of)?[, ]+zhejiang university|\b(?:SAHZU|ZJU)\b/i
const same = (a: number[] | null, b: number[]) => !!a && a.length===2 && a.every((v,i)=>v===b[i])
const eligibleLines = /套餐|假体|常规|术前|术后|住院康复|护理|package|implant|preoperat|pre-operat|inpatient rehab|routine|postoperat|in-hospital follow|pacote|prótese|pakej|paket|implan/i
const targeted=/\b(?:at|from|in|by) (?:the )?[\p{Lu}][\p{L}-]+ (?:Hospital|Clinic|Centre)\b|指定医院/u

// Only the original charge with its original amount is retired. These receipts
// describe older projections. They must never become new pricing inputs.
export function removeImportedAmounts(b:Episode,e:EpisodeEvidence,lang:Language) {
  const previous=e.scenarios?.filter(s=>s.unit!=='slide-review') ?? []
  if (!previous.length) return false
  const t=words[lang]
  let derived=false
  for(const r of b.medical){
    const old=previous.filter(x=>x.item===r.item && same(r.cny,x.cny))
    if(!old.length)continue
    r.cny=null
    r.note=t.ask
    if(old.some(s=>s.unit==='dose'))r.billing='historical'
    derived=true
  }
  // Clear the old publication even if the model has since corrected the amount.
  e.scenarios=e.scenarios?.filter(s=>s.unit==='slide-review')
  if(!e.scenarios?.length)delete e.scenarios
  if(derived && (b.alternativeBasis==='basePlus'||robot.test(b.alternative)||
      /hipSystem|product|relma/.test(previous.map(x=>x.source).join(' ')) && !/评估|opinion|assessment|consulta|avaliação|penilaian|evaluasi/i.test(b.alternative))){
    b.alternativeCny=null
    b.alternativeBasis='variable'
    b.alternativeNote=t.ask
  }
  return derived
}

export function replaceNotes(b:Episode,first:string,third?:string) {
  for(const a of [b.reminders,b.patientReminders]){
    if(!a?.length)continue
    a[0]=first
    if(third && a.length>=3)a[2]=third
  }
}

// One de-identified, itemised self-pay scenario, preserved as a whole. The two
// ranges are from one prior estimate for this exact episode, never from a
// hospital package, retail catalogue, procurement result or per-part prices.
// Do not infer a universal admission length or a price for special implants.
const primaryHip = {
  code:'primary-hip-standard-ward-5n-v1',
  surgery:[39000,55000],
  implant:[20000,45000],
} as const
export function reconcileJointEpisode(b:Episode,lang:Language,e:EpisodeEvidence,need:string){
  const name=hip.test(b.standard)?'hip':knee.test(b.standard)?'knee':undefined
  if(!name || robot.test(b.standard))return false
  const issuer=name==='hip'?'zjuHip':'zjuKnee'
  const records=e.records?.filter(r=>r.id===issuer && r.url===projects[issuer].url) ?? []
  const source=records.length===1 ? records[0] : undefined
  const oldBase=name==='hip'?39000:36000
  const packageRow=b.medical.find(r=>pack.test(r.item) && same(r.cny,[oldBase,oldBase]))
  const requested=site.test(need)
  if(!packageRow)return false
  const packageText=[packageRow.item,packageRow.note,b.standardNote].join(' ')
  const historicTerms=/standard preoperative tests, routine nursing and a standard ward(?: stay)?\. The implant is separate|five standard ward nights|four standard ward nights|含术前常规检查、常规护理和普通病房/i
  if(!(site.test(packageText) || (source && (requested || historicTerms.test(packageText)))))return false
  const implant=b.medical.find(r=>r!==packageRow && jointImplant.test(r.item))
  const t=words[lang]
  const request=need.replace(/one hospital stay|one hospital admission|one hospitalisation|inpatient hospital stay|hospital stay|hospital admission/gi,'')
  const anonymous=!requested && !hasOtherSite(request) && !targeted.test(request)
  const canUseWhole=anonymous && name==='hip' && hip.test(need) && primary.test(need) && implant &&
    !unsuitable.test(need+' '+b.standard) && !differentStay(need+' '+packageText,5) &&
    !/普通部|普通门诊|特需|VIP|医保|domestic|ordinary department|general department|children|pediatric|儿童/i.test(need+' '+b.standardNote) &&
    !site.test(b.standard+' '+packageRow.item) &&
    b.medical.every(r=>eligibleLines.test(r.item) && !/complication|revision|特殊|翻修|并发症/i.test(r.item))
  b.alternativeCny=null
  b.alternativeBasis='variable'
  if(canUseWhole){
    b.medical=[
      {item:t.surgery,cny:[...primaryHip.surgery],note:t.stay,billing:'separate'},
      {item:t.implant,cny:[...primaryHip.implant],note:t.set,billing:'separate'},
    ]
    // A standard preoperative assessment and the other option are already
    // represented. This list is only for services outside this admission.
    if(b.extras)b.extras=b.extras.filter(r=>
      !/^(?:preoperative assessment and tests|preoperative imaging and lab review|常规术前检查)$/i.test(r.item) &&
      !(robot.test(b.alternative) && robot.test(r.item) && /upgrade|升级|加收/i.test(r.item)))
    b.standardNote=t.scope
    b.costAdvice=t.check
    if(robot.test(b.alternative))b.alternativeNote=t.robot
    replaceNotes(b,t.scope,t.exclusion)
    e.budgetBasis={kind:'self-pay',source:primaryHip.code}
    return true
  }
  // A package excluding prostheses has no full-patient total. Expiry of the
  // publication also invalidates its *partial* amount. Never infer the issuer
  // from a matching number, a recommended hospital, or a competitor.
  const verified=requested && !hasOtherSite(request.replace(site,'')) && source &&
    currentReference(source,projects[issuer].url) && source.validThrough &&
    source.validThrough>=new Date(Date.now()+8*3600000).toISOString().slice(0,10) &&
    source.validThrough==='2026-12-31' && source.items.filter(x=>x.source===issuer &&
      x.method===name && x.code==='Standard' && x.currency==='CNY' && x.unit==='case' && x.amount===oldBase).length===1 &&
    primary.test(need) && !unsuitable.test(need+' '+b.standard) && !differentStay(need+' '+packageText,name==='hip'?5:4) && !!implant
  for (const r of b.medical) {
    if(r===packageRow && verified)continue
    r.cny=null
    r.note=r===implant?t.partial:t.ask
  }
  b.standardNote=verified?t.partial:t.ask
  b.costAdvice=implant?t.partial:t.ask
  b.alternativeNote=t.ask
  replaceNotes(b,b.standardNote)
  e.budgetBasis=verified?{kind:'partial',source:issuer,checkedAt:source.checkedAt,digest:source.digest}:{kind:'partial'}
  return true
}

const captions = {
  zh:['一次普通门诊和单眼检查','含标准假体和住院康复','询价重点','单眼初诊参考','普通门诊一次和单眼检查，先向眼科确认是否需要加做检查。'],
  en:['One visit and single-eye tests','Includes a standard implant and inpatient rehab','Ask for a quote for','Single-eye visit','One general consultation and tests of one eye. Ask which additional tests you need.'],
  ms:['Satu lawatan dan ujian sebelah mata','Termasuk implan standard dan pemulihan di wad','Minta sebut harga','Lawatan sebelah mata','Satu konsultasi biasa dan ujian sebelah mata. Semak ujian tambahan yang perlu.'],
  id:['Satu kunjungan dan tes satu mata','Termasuk implan standar dan rehabilitasi rawat inap','Tanyakan biaya','Kunjungan satu mata','Satu konsultasi umum dan tes satu mata. Tanyakan tes tambahan yang diperlukan.'],
  pt:['Uma consulta e exames de um olho','Inclui prótese padrão e reabilitação na internação','Solicite o preço de','Consulta para um olho','Uma consulta geral e exames de um olho. Confirme quais exames adicionais serão necessários.'],
}
const enquiry=/^(?:向院方索取分项报价|请向医院索取分项自费报价|Request an itemised hospital quote|Ask the hospital for an itemised quote|Minta rincian biaya dari rumah sakit|Minta (?:pecahan kos|sebut harga terperinci) daripada hospital|Peça um orçamento detalhado ao hospital|Solicite um orçamento detalhado ao hospital|—)$/i
const includesQuestion=/包含|包括|含哪些|怎么估|估价能|估价依据|估价可靠|估价.{0,8}程度|what (?:would i pay|is included|does .+ (?:include|cover))|o que (?:inclui|está incluído)|apa (?:saja )?yang (?:termasuk|disertakan|tercakup)/i
const additional=/额外|另计|extra|additional|tambahan|adiciona/i

// Project the SAME ledger into captions, FAQs and provider cards. A centre
// without an actual offer can identify the relevant enquiry, never borrow a
// price from another card or display a stale price heading above a request.
export function alignEpisodeCopy(a:GeneratedReport['aning'],lang:Language){
  const b=a.budget
  if(!b?.medical?.length)return
  const basis=a.pricing?.budgetBasis
  const eye=!!basis?.source && ['bjVision','xhVision'].includes(basis.source) && basis.kind==='posted' && b.medical.length>1 && b.medical.every(r=>r.cny)
  const joint=basis?.source===primaryHip.code && basis.kind==='self-pay'
  const [visit,included,ask,visitScope,check]=captions[lang]
  if(b.guide?.captions && (eye || joint))b.guide.captions[0]=eye?visit:included
  if(eye)b.costAdvice=check
  for(const qa of b.guide?.faq??[]){
    if(eye && includesQuestion.test(qa[0]) && !additional.test(qa[0]))qa[1]=b.standardNote
    if(joint){
      if(includesQuestion.test(qa[0]) && !additional.test(qa[0]))qa[1]=b.medical.map(r=>r.note).join(lang==='zh'?'':' ')
      if(additional.test(qa[0]) && /preoperative|pre-operative|routine imaging|inpatient rehab/i.test(qa[1]))
        qa[1]=words[lang].exclusion
    }
  }
  const high=b.medical.filter(x=>!!x.cny).sort((x,y)=>y.cny![0]+y.cny![1]-x.cny![0]-x.cny![1])[0]
  const product=basis?.source==='product-required' && b.medical.find(x=>!x.cny && productItem.test(x.item))
  const request=product || b.medical.find(x=>!x.cny) || high
  for(const h of a.team?.hospitals??[]){
    if(!enquiry.test(h.fee||'') && !/待(?:医院)?核实|数万元|几万元|同城可转诊|pending verification|to be verified|a confirmar|perlu (?:disahkan|dikonfirmasi)/i.test(h.fee||'') &&
        h.feeLabel!==ask && h.feeLabel!==visitScope)continue
    if(eye && basis?.source==='xhVision' && /^(?:上海(?:交通大学医学院附属)?新华医院|Xinhua Hospital(?:, Shanghai)?)$/i.test(h.name.trim()) &&
        /上海|Shanghai/i.test(h.city)){
      h.feeLabel=visitScope
      h.fee='CNY '+b.medical.reduce((n,r)=>n+r.cny![0],0)
      continue
    }
    if(!request)continue
    h.feeLabel=ask
    h.fee=product?product.item:(request.chartLabel||request.item)
  }
}

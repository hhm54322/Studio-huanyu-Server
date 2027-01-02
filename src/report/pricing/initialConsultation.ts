import { consultationBeforeSurgery, operation, separateReviewOption } from '../clinicalIntent.js'
import { insuredAmount } from './selfPay.js'
import type { Evidence } from './catalog.js'
import type { GeneratedReport } from '../types.js'
import type { Episode, Language } from './episode.js'
import { recordsVisit } from '../visitGuidance.js'
import { visitOption } from '../serviceScope.js'
import { chinaDay, internationalVisits } from './internationalVisits.js'
import { currentReference, hasOtherSite } from './providerSheet.js'

type Listing = keyof typeof internationalVisits
type References = NonNullable<Evidence['references']>

// Only a separately requested, single in-person consultation is eligible.
// Seeing existing reports during the visit does not include a second reader,
// a written opinion or a work-up. Never use this directory to price a course.
const initial = /初诊|首次(?:来院|问诊|专科|就诊|门诊)|\b(?:first|initial) (?:outpatient |specialist |medical )*(?:assessment|consultation|visit|appointment)|primeira consulta|consulta inicial|(?:konsultasi|kunjungan|lawatan|rundingan|penilaian|pemeriksaan)(?: (?:dengan )?(?:spesialis|pakar))? (?:pertama|awal)/i
const separate = /分别|单独|分开|另算|分列|\bseparat(?:e|ely)\b|por separado|separad[ao](?:mente)?|à parte|terpisah|berasingan/i
const international = /国际(?:部|自费|门诊|医疗|患者)|外籍|境外自费|international (?:self[- ]pay(?:ing) |outpatient )?(?:patient|department|clinic|service)|paciente internacional|(?:pasien|layanan) internasional|(?:pesakit|klinik) antarabangsa/i
const selfPay = /自费|自付|self[- ]?pay|paying (?:myself|out of pocket)|particular|por conta própria|biaya (?:pribadi|sendiri)|bayar(?:an)? sendiri|kos sendiri/i
const restricted = /指定|只考虑|普通门诊|医保|保险报销|私立|套餐|附[一二三]院|和睦家|嘉会|协和|华西|瑞金|复旦|中山|鼎植|浙大|中南|301|PUMCH|Jiahui|United Family|Dingzhi|Fudan|Ruijin|West China|\bVIP\b|private (?:care|provider)|public tariff|insur(?:ed|ance) (?:rate|cover|pay)|subsid|reimburs|reembolso|保险直付|asuransi|insurans|seguro|invoice|written quote|正式报价/i
const otherCare = /复诊|远程|线上|在线|书面|第二意见|二次意见|远程会诊|多学科|病理会诊|切片|重新判读|影像复核|影像复阅|检查组合|套餐|\bMDT\b|multiple visits|follow[- ]?up|remote|virtual|online|teleconsult|second opinion|written report|tumou?r board|panel|multidisci|(?:slide|pathology|radiology|image|imaging) (?:re[- ]?)?review|re[- ]?read|interpretation of|restaging|work[- ]?up|formal (?:review|interpretation)|segunda opinião|parecer escrito|revisão de lâminas|teleconsulta|multidisciplinar|pendapat kedua|opini kedua|dalam talian|daring|semakan slaid|tinjauan preparat|multidisiplin/i
const includedTests = /会诊费|检查费|检查套餐|附加|验血|(?:additional|plus|including) (?:tests|scans|lab|imaging)|(?:one|two|three|[1-9]) (?:scans?|visits|tests|consultations)|加做|验血|抽血|复查|体检|含检查|分期|免疫组化|化验|活检|实验室|\b(?:blood test|biopsy|staging|laboratory|lab tests?|screening|new scans?|repeat imaging|exames? (?:novos|de sangue)|biópsia|biopsi|pemindaian|ujian darah|tes darah)\b/i
const excluded = /(?:不含|不包括|未含|除外|不包含|exclud(?:es?|ing)|without|does not include|not including|não inclui|sem |tanpa|tidak (?:termasuk|mencakup|meliputi))[^。.;；]*/gi
const existingRecord = /报告|资料|病历|records?|reports?|prontuário|laudos|rekod|rekam medis|catatan medis/i
const mixed = /是否.{0,14}(?:病理|会诊)|多学科形式|multidisciplinary format|whether (?:pathology|slide) review is included|conforme.{0,18}multidisciplinar|bergantung.{0,16}multidisiplin/i

const language = {
  zh: {
    fee:'按北京协和医院国际门诊一次专科问诊估算。可以带已有报告。不含新检查、切片复阅或多学科会诊。',
    ask:'请向接诊科室询问一次专科初诊费，带上已有报告。新检查、切片复阅和多学科会诊另计。',
    scope:'初诊单独列示。后续治疗预算不含这次初诊，是否治疗由医生评估。',
  },
  en: {
    fee:'Estimate for one specialist visit at the international clinic of Peking Union Medical College Hospital in Beijing. You can bring existing reports. Excludes new tests, slide review and multidisciplinary consultation.',
    ask:'Ask the clinic for the fee for one first specialist visit with existing reports. New tests, slide review and multidisciplinary consultation cost extra.',
    scope:'The initial consultation is listed separately. The treatment estimate excludes that visit and applies only if your doctor recommends treatment.',
  },
  pt: {
    fee:'Estimativa para uma consulta com especialista no ambulatório internacional do PUMCH em Pequim. Leve os laudos que tiver. Não inclui novos exames, revisão de lâminas ou consulta multidisciplinar.',
    ask:'Peça o valor da primeira consulta com o especialista e leve os laudos existentes. Novos exames, revisão de lâminas e consulta multidisciplinar são cobrados à parte.',
    scope:'A primeira consulta está separada. O orçamento do tratamento exclui essa consulta e só se aplica se houver indicação médica.',
  },
  id: {
    fee:'Perkiraan biaya satu konsultasi spesialis di klinik internasional PUMCH di Beijing. Anda dapat membawa hasil yang ada. Tidak termasuk pemeriksaan baru, tinjauan preparat atau konsultasi multidisiplin.',
    ask:'Tanyakan biaya konsultasi pertama dengan dokter spesialis dan bawa hasil yang sudah ada. Pemeriksaan baru, tinjauan preparat dan konsultasi multidisiplin dikenakan biaya terpisah.',
    scope:'Konsultasi awal tercantum terpisah. Perkiraan biaya pengobatan tidak mencakup konsultasi ini dan hanya berlaku jika dokter menyarankan pengobatan.',
  },
  ms: {
    fee:'Anggaran caj satu lawatan pakar di klinik antarabangsa PUMCH di Beijing. Anda boleh membawa laporan sedia ada. Tidak termasuk ujian baharu, semakan slaid atau rundingan multidisiplin.',
    ask:'Tanya caj lawatan pertama kepada pakar dan bawa laporan sedia ada. Ujian baharu, semakan slaid dan rundingan multidisiplin dikenakan caj berasingan.',
    scope:'Lawatan awal disenaraikan berasingan. Anggaran rawatan tidak merangkumi lawatan ini dan hanya terpakai jika doktor mengesyorkan rawatan.',
  },
}

// A separately billed consultation inside the same surgical estimate can
// answer "what if I start with just the visit?". Never split a package,
// infer a fee from a subtotal or assign a test price to a consultation.
export function priceConsultationBeforeSurgery(b:Episode, lang:Language, request:string) {
  if((lang!=='zh' && lang!=='en') || !operation.test(b.standard))return false
  const copy=consultationBeforeSurgery[lang]
  const included=copy.note+(lang==='zh'?'':' ')+copy.included
  const derived=b.alternative===copy.title && [copy.note,included].includes(b.alternativeNote)
  const candidates=b.medical.filter(r=>initial.test(r.item))
  const row=candidates.length===1?candidates[0]:undefined
  const service=[row?.item,row?.note].join(' ').replace(excluded,'')
  const records=/已有|现有|带来|既往|既有|\b(?:existing|prior|previous|available|bring)\b/i
  const read=/查看|了解|复核|阅读|查阅|看过|核对|审阅|read|discuss|review/i
  const once=/(?<![十百千万0-9])(?:一|1)次|按次|每次|\b(?:one|single|per) (?:outpatient |specialist )?(?:consultation|visit|appointment)\b/i
  const compound=/套餐|另加|多次|[两二三四五六七八九十百]\s*次|(?:[2-9]|[1-9]\d+)\s*次|新开|新做|重做|含.{0,8}(?:检查|检验)|\b(?:two|three|several|package|bundled|repeat|further tests|new tests)\b/i
  const eligible=row?.billing==='separate' && b.medical.length>1 && b.medical.every(r=>r.cny) &&
    row.cny && row.cny[0]>0 && row.cny[1]>=row.cny[0] && row.cny.every(Number.isFinite) &&
    records.test(service) && read.test(service) && once.test(service) && !compound.test(service) &&
    !otherCare.test(service) && !includedTests.test(service) && !mixed.test(service) &&
    !insuredAmount(service,b.standardNote) && !hasOtherSite(service.replace(/outpatient clinic|specialist clinic/gi,''))
  if(!derived && (!eligible || !separateReviewOption(b,request,lang)))return false
  const before=String(b.alternativeCny)
  b.alternativeBasis='independent'
  b.alternativeCny=eligible && row?.cny ? [...row.cny] : null
  b.alternativeNote=b.alternativeCny?included:copy.note
  return !derived || before!==String(b.alternativeCny)
}

function firstOnly(b:Episode) {
  const option = [b.alternative,b.alternativeNote,b.alternativeDescription].join(' ').replace(excluded,'')
  return b.alternativeBasis==='independent' && recordsVisit(b) &&
    !otherCare.test(option) && !includedTests.test(option) && !hasOtherSite(option) && !restricted.test(option)
}

// Never infer a clinic from a recommendation, the name of a drug or another
// country in the comparison. Only a unique match on the submitted topic counts.
export function consultationListing(raw:unknown, need:string) {
  const b=(raw as GeneratedReport | undefined)?.aning?.budget
  if (!b?.alternative || !b.alternativeNote || !need || !firstOnly(b) ||
      !initial.test(need) || !selfPay.test(need) || !international.test(need) || !separate.test(need) ||
      restricted.test(need) || otherCare.test(need)) return
  const request=need.replace(/\bhospital (?:costs|charges|fees)\b|医院(?:费用|收费)|custos hospitalares|(?:biaya|kos) (?:rumah sakit|hospital)/gi,'')
  if(hasOtherSite(request))return
  if (/家族史|未确诊|排除|不考虑|否认|family history|ruled out|negative for|no evidence|histórico familiar|riwayat keluarga|sejarah keluarga/i.test(request)) return
  const matches=(Object.keys(internationalVisits) as Listing[]).filter(id=>internationalVisits[id].match(need))
  return matches.length===1?matches[0]:undefined
}

export function consultationFee(id:Listing, refs:References, department?:string, campus?:'west') {
  const result=datedConsultationFee(id,refs,department,campus)
  if(result)return {date:result.date,cny:result.cny}
}

export function datedConsultationFee(id:Listing, refs:References, department?:string, campus?:'west') {
  const matches=refs.filter(r=>r.id===id)
  if(matches.length!==1)return
  const ref=matches[0], today=chinaDay(Date.now())
  if(!currentReference(ref,internationalVisits[id].url))return
  const rates=ref.visitRates
  if(!rates?.length || rates.some(r=>r.date<chinaDay(Date.parse(ref.checkedAt)) || r.date>chinaDay(Date.parse(ref.checkedAt)+7*86400000) ||
      !Number.isFinite(Date.parse(r.date)) || chinaDay(Date.parse(r.date))!==r.date ||
      !Number.isSafeInteger(r.cny) || r.cny<=0 || r.cny>9999))return
  const selected=campus==='west'?department+'门诊(西院国际医疗)':'国际医疗('+department+')'
  if(campus && !department)return
  const active=rates.filter(r=>r.date>=today && (!department || r.clinic===selected))
  // The same hospital directory also lists a separate west-campus clinic.
  // One fee example must come from exactly one clinic and one department.
  const clinic=active[0]?.clinic
  const specialty=campus==='west'?clinic?.match(/^([^()]+)门诊\(西院国际医疗\)$/)?.[1]:clinic?.match(/^国际医疗\(([^()]+)\)$/)?.[1]
  if(!specialty || !internationalVisits[id].department.test(specialty) ||
      active.some(r=>r.clinic!==clinic))return
  const fees=active.map(r=>r.cny)
  return {date:chinaDay(Date.parse(ref.checkedAt)), cny:[Math.min(...fees),Math.max(...fees)] as [number,number], active}
}

// If an example explicitly names this clinic, use just that outpatient
// department. Never pool campuses, oncology, respiratory and surgery rates.
export function namedClinicExample(id: Listing, refs: References, lang:Language) {
  const department=id==='imsLung'?'肿瘤内科':undefined
  const fee=consultationFee(id,refs,department)
  if(!fee)return
  return {...fee, note:language[lang].fee,department}
}

// A separately displayed assessment must not be added to treatment at another
// centre. Move only a single, identical, separately billed visit. Never split
// a package or subtract a guessed value from a course.
export function alignConsultation(report:GeneratedReport, lang:Language, need:string, refs:References) {
  const b=report.aning.budget
  if(!firstOnly(b) || !b.alternativeCny)return
  const rows=b.medical.filter(r=>visitOption(r.item) && existingRecord.test(r.item) &&
    !/MDT|影像|病理|活检|多学科|pathology|imaging|biopsy|multidisci|patologi|biópsia|imagem/i.test(r.item))
  if(rows.length>1)return
  const row=rows[0]
  if(row && (row.billing!=='separate' || String(row.cny)!==String(b.alternativeCny) ||
      b.medical.length===1 || includedTests.test(row.item) || otherCare.test(row.item)))return
  const option=consultationListing(report,need)
  const verified=option && consultationFee(option,refs)
  const conflict=row && mixed.test(row.note)
  if(!verified && !conflict)return
  const copy=language[lang]
  if(row){
    if(initial.test(need) && separate.test(need)){
      b.medical=b.medical.filter(r=>r!==row)
    }else{
      // An old estimate varied by board/slide review. Relabelling its price
      // as one visit would preserve the wrong amount.
      row.cny=null
      row.billing='historical'
      row.note=copy.ask
    }
  }
  b.alternativeCny=verified?.cny ?? null
  b.alternativeNote=verified?copy.fee:copy.ask
  if(!row || !b.medical.includes(row)) b.planComparison=copy.scope
  delete b.alternativeDescription
  return true
}

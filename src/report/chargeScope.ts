import { includedInVisit } from './serviceScope.js'
import { total } from './aningBudget.js'
import { appendOnce } from './billingNotes.js'
import type { GeneratedReport } from './types.js'
import type { Evidence } from './pricing/catalog.js'
import { bAll, productItem } from './pricing/benchmarks.js'
import { hip, knee } from './pricing/projects.js'

type Budget = GeneratedReport['aning']['budget']
type Quote = Pick<Budget, 'standard'|'standardNote'|'alternative'|'alternativeNote'|'alternativeCny'|
  'alternativeBasis'|'alternativeDescription'|'medical'|'extras'|'costAdvice'|'planComparison'>

export const chargeCopy = {
  zh: {
    packageLabel: '机器人手术套餐',
    included: '含常规术前检查、护理和普通病房，假体另计。',
    supplemental: '仅套餐外项目另计。',
    robot: '机器人套餐含开机费，假体另计。',
    implant: '更换假体只计差价，补强件按需另计。',
    unit: '按实际次数或疗程单独计费。',
    product: '按实际使用的产品和规格计费。',
    changed: '主要支出为手术套餐及假体。',
  },
  en: {
    packageLabel: 'Robotic surgical package',
    included: 'Includes standard preoperative tests, routine nursing and a standard ward. The implant is separate.',
    supplemental: 'Only services outside the package cost extra.',
    robot: 'Robotic activation is included. The implant is separate.',
    implant: 'Only the implant price difference and any required augments are extra.',
    unit: 'Billed per session or course as agreed.',
    product: 'Price depends on the selected product and specification.',
    changed: 'The main costs are the surgical package and implant.',
  },
  id: {
    packageLabel: 'Paket operasi robotik',
    included: 'Termasuk tes praoperasi standar, perawatan rutin dan kamar standar. Implan terpisah.',
    supplemental: 'Hanya layanan di luar paket yang ditagih.',
    robot: 'Aktivasi robot termasuk. Implan terpisah.',
    implant: 'Hanya selisih harga implan dan komponen tambahan yang diperlukan.',
    unit: 'Tagihan per sesi atau per rangkaian sesuai kesepakatan.',
    product: 'Harga sesuai jenis dan spesifikasi produk.',
    changed: 'Biaya utama adalah paket operasi dan implan.',
  },
  ms: {
    packageLabel: 'Pakej pembedahan robotik',
    included: 'Termasuk ujian prapembedahan biasa, penjagaan rutin dan wad biasa. Implan berasingan.',
    supplemental: 'Hanya perkhidmatan di luar pakej dicaj.',
    robot: 'Pengaktifan robot termasuk. Implan berasingan.',
    implant: 'Hanya beza harga implan dan komponen tambahan yang diperlukan.',
    unit: 'Caj mengikut sesi atau kursus yang dipersetujui.',
    product: 'Harga bergantung pada produk dan spesifikasi.',
    changed: 'Kos utama ialah pakej pembedahan dan implan.',
  },
  pt: {
    packageLabel: 'Pacote cirúrgico robótico',
    included: 'Inclui exames pré-operatórios de rotina, enfermagem e enfermaria comum. A prótese é cobrada à parte.',
    supplemental: 'Só os serviços fora do pacote são cobrados à parte.',
    robot: 'A ativação do robô está incluída. A prótese é cobrada à parte.',
    implant: 'Acrescenta-se apenas a diferença da prótese e os componentes adicionais necessários.',
    unit: 'Cobrança por sessão ou ciclo conforme o contrato.',
    product: 'O preço varia por produto e especificação.',
    changed: 'As despesas principais são o pacote cirúrgico e a prótese.',
  },
}
type Copy = typeof chargeCopy[keyof typeof chargeCopy]
const packageName = /套餐|包价|打包|package|bundle|paket|pakej|pacote/i
const includedServices = /术前|护理|pre.?operat|nursing|pra.?operasi|pra.?pembedahan|keperawatan|penjagaan rutin|pré.?operat|enfermagem/i
const distinct = /额外|院外|特殊|延长|额外检查|extra |additional|outpatient|extended|special |tambahan|khusus|khas|especia|adiciona/i
const robotic = /机器人|rob[oóô]t/i
const implant = /假体|植入物|implan|prótese|prosthe/i
const ambiguousUnit = /按次或(?:按)?疗程|per session or (?:per )?course|por sessão ou (?:por )?ciclo|per sesi atau (?:per )?(?:rangkaian|kursus)|setiap sesi atau keseluruhan/i
const history = /历史(?:公示|参考|标价|价格|挂网)|历史.{0,8}价|historical (?:listed |list |public )?prices?|historical listing|preços? históricos?|harga (?:lama|historis|terdahulu)/i
const product = /药物|药品|细胞产品|制剂|产品费|drug|medication|cell product|produto|medicamento|produk|obat|ubat/i

export function coveredWardReview(r:Budget['medical'][number]) {
  // A note can contrast covered inpatient care with excluded outpatient care.
  // Only discard a separate-charge marker when the note confirms inclusion.
  const included=/住院期间已含|住院复查已含|during the included stay|included in (?:the )?(?:stay|package)|incluída na internação|termasuk dalam (?:paket|pakej)/i.test(r.note)
  const description=included ? r.note.split(/[;；。]/)[0] : r.note
  const line=r.item+' '+description
  if (r.cny || (r.billing==='separate' && !included) || /出院后|门诊|院外|康复|化验|影像|术后检查|另收|不含|post.?discharge|after discharge|outpatient|rehab|imaging|radiograph|X-ray|laboratory|billed separately|not included|após a alta|ambulatorial|exame|fora do pacote|setelah pulang|selepas keluar|rawat jalan|pesakit luar|tidak termasuk/i.test(line)) return false
  const review=/复查|查房|随访|follow[ -]?up|review|ward round|revisão|acompanhamento|tinjauan|kontrol|susulan/i
  const covered=/住院期间|套餐内|套餐已含|in[ -]hospital|inpatient|included stay|(?:within|during) (?:the )?(?:package|stay)|in[ -]package|durante a internação|no pacote|selama rawat inap|dalam (?:paket|pakej)|semasa di wad/i
  return review.test(r.item) && covered.test(r.item)
}

// Use one issuer's matched pair of published partial packages. Never replace
// an unrelated hospital estimate or a range with a tariff from another site.
function jointPackage(b: Quote, records: Evidence['records'], l: Copy) {
  const joint = hip.test(b.standard) ? 'hip' : knee.test(b.standard) ? 'knee' : null
  if (!joint || robotic.test(b.standard) || /双侧|bilateral|kedua sisi|kedua-dua/i.test(b.standard)) return false as const
  const source = records.find(r => r.id === (joint === 'hip' ? 'zjuHip' : 'zjuKnee'))
  if (!source?.validThrough || !source.checkedAt ||
      source.checkedAt.slice(0,10) > source.validThrough ||
      new Date(Date.now()+8*3600000).toISOString().slice(0,10)>source.validThrough) return false as const
  const tariff = (name:string) => source.items.find(i => i.source === source.id && i.method === name && i.currency === 'CNY' && i.unit === 'case')?.amount
  const base = tariff(joint)
  const packageRow = b.medical.find(r => packageName.test(r.item) && !robotic.test(r.item) &&
    r.cny?.every(n => n === base))
  if (!base || !packageRow || !b.medical.some(r => r !== packageRow && implant.test(r.item))) return false as const
  const issuer = /浙大二院|浙江大学|浙江大学医学院附属第二医院|Zhejiang|SAHZU|ZJU/i
  const other = /医院|hospital|klinik|rumah sakit/i
  if ([packageRow.item,packageRow.note,b.standard].some(t => other.test(t) && !issuer.test(t))) return false as const
  packageRow.note = l.included
  packageRow.billing = 'separate'
  const exclusions = b.standardNote.split(/(?<=[.。])\s*/).filter(t=>
    /^(?:不含|排除|(?:it )?excludes? |tidak termasuk |tidak mencakup |não inclui |exclui )/i.test(t))
  b.standardNote = [l.included,...exclusions].join(' ')
  // A routine review during the covered stay belongs to the surgical
  // package. Follow-up outside that stay and separate tests are distinct.
  b.medical = b.medical.filter(r=>r===packageRow || !coveredWardReview(r))
  const routine = (item:string) => {
    if (distinct.test(item) || /院后|出院|复查|复诊|全麻|心脏|核磁|造影|MRI|contrast|repeat|after discharge|follow.up|cardiac|pasca|após|ulang/i.test(item)) return false
    return /^(?:常规)?术前(?:常规)?(?:影像|检查|评估|化验|检验|及|和|与|复核|、)+$|^(?:(?:standard|routine) )?pre[- ]?operative (?:(?:standard|routine|imaging|and|lab|laboratory|tests?|assessment|review|checks?|exams?|screening)[ ,]*)+$|^(?:pemeriksaan|penilaian|evaluasi|ujian|pengimejan|pencitraan)(?: (?:rutin|dan|ujian|pencitraan|pengimejan|laboratorium|makmal))* pra[- ]?(?:operasi|pembedahan)$|^(?:exames|avaliação)(?: de rotina| e exames| de imagem| laboratoriais)* pré[- ]?operatóri[ao]s?$|^(?:常规用药及护理|常规护理|routine (?:medicines and )?nursing|perawatan rutin|penjagaan rutin|cuidados de enfermagem de rotina)$/i.test(item.trim())
  }
  b.medical=b.medical.filter(r=>r===packageRow || !routine(r.item))
  if (b.extras) b.extras=b.extras.filter(r=>!routine(r.item))
  // A mixed charge cannot be split by guessing a discount. Preserve the
  // uncovered services as separate inquiries, with no invented price.
  for (const row of b.medical) {
    if (row === packageRow || distinct.test(row.item) || !includedServices.test(row.item) ||
        implant.test(row.item) || /手术费|手术及|procedure|surgical fees?|surgery and/i.test(row.item)) continue
    row.cny = null
    row.note = l.supplemental
    row.billing = 'conditional'
  }
  b.costAdvice = l.changed
  return {packageRow, source, joint}
}

export function classifyCharges(b: Quote, records: Evidence['records'], l: Copy) {
  const matched = jointPackage(b, records, l)
  let revised = false
  const lymphomaPrices = !bAll.test([b.standard,b.standardNote].join(' ')) &&
    records.some(r=>r.id==='whAxi'||r.id==='shRelma') && /CAR[\s‑-]?T/i.test(b.standard)
  const brand = /阿基仑赛|瑞基奥仑赛|纳基奥仑赛|axicabtagene|relmacabtagene|inaticabtagene/i
  for (const r of b.medical) {
    const unspecified = lymphomaPrices && productItem.test(r.item) && !brand.test(r.item+' '+r.note) &&
      !/评估|assessment|consultation|咨询|复核|avaliação|penilaian|evaluasi/i.test(r.item)
    if (unspecified && /CAR[\s‑-]?T/i.test(b.alternative) && !brand.test(b.alternative) &&
        !/评估|assessment|consultation|咨询|复核|avaliação|penilaian|evaluasi/i.test(b.alternative)) b.alternativeCny = null
    if (unspecified || r.billing === 'historical' || (product.test(r.item) && history.test(r.note))) {
      revised ||= !!r.cny
      r.cny = null
      r.billing = 'historical'
      r.note = l.product
    }
    const visit = includedInVisit(r, b.medical)
    if (visit) {
      const note = appendOnce(visit.note, r.item)
      if (note !== visit.note || visit.note.includes(r.item)) {
        visit.note = note
        b.medical = b.medical.filter(x => x !== r)
        revised = true
        continue
      }
    }
    if (r.billing === 'included') {
      // Only merge into another actual bundle. A lone label cannot make a
      // mandatory item disappear from an otherwise incomplete estimate.
      const base = b.medical.filter(x => x !== r && x.billing !== 'included' &&
        x.cny && x.billing !== 'conditional' && packageName.test(x.item))
      if (base.length === 1) {
        const parent = base[0]
        const note = appendOnce(parent.note, r.item + ' · ' + r.note)
        if (note !== parent.note || parent.note.includes(r.item)) {
          parent.note = note
          b.medical = b.medical.filter(x => x !== r)
          revised = true
          continue
        }
      }
      revised ||= !!r.cny
      r.cny = null
      r.note = l.supplemental
    }
  }
  for (const r of b.extras ?? []) {
    const increment = /差价|增量|升级|加收|加价|调整|衬垫修复|difference|incremental|upgrade|adjustment|reline|selisih|perbezaan|diferença|naik taraf|peningkatan/i
    const ambiguous = implant.test(r.item) && b.medical.some(q => implant.test(q.item)) &&
      /或|(?:\bor\b|\bou\b|\batau\b)/i.test(r.item) &&
      !increment.test(r.item+' '+r.note)
    if (r.billing === 'replacement' || ambiguous) {
      revised ||= !!r.cny
      r.billing = 'replacement'
      r.note = l.implant
      r.cny = null
    } else if (ambiguousUnit.test(r.note)) {
      revised ||= !!r.cny
      r.note = l.unit
      r.cny = null
    }
  }
  return {matched, revised} as const
}

export function replacePackage(b: Quote, matched: Exclude<ReturnType<typeof jointPackage>, false>, l: Copy) {
  if (!robotic.test(b.alternative) || !/同一|同样|same |mesm[ao] |yang sama/i.test(
    [b.alternativeNote, b.alternativeDescription, b.planComparison].join(' ')) && !b.alternativeNote.startsWith(l.robot)) return false
  const {packageRow, source, joint} = matched
  const price = source.items.find(i => i.source === source.id && i.method === (joint === 'hip' ? 'robotHip' : 'robotKnee') &&
    i.currency === 'CNY' && i.unit === 'case')?.amount
  if (!price) return false
  const charges = b.medical.map(r => r === packageRow ? {...r, cny:[price,price] as [number,number]} : r)
  b.alternativeCny = total(charges)
  b.alternativeNote = b.alternativeCny ? l.robot : l.robot + ' · ' + l.packageLabel + ' · CNY ' + price.toLocaleString('en-US')
  b.alternativeBasis = 'independent'
  b.extras = b.extras?.filter(r => !robotic.test(r.item) || !/加价|升级|附加|upgrade|surcharge|tambahan|naik taraf|suplemento/i.test(r.item))
  return true
}

export function isAlternative(row: Budget['medical'][number], x: Pick<Budget,'alternative'|'medical'>) {
  const key = row.item.trim().toLowerCase()
  return (
    key === x.alternative.trim().toLowerCase() ||
    (!/评估|讨论|会诊|可行性|assessment|feasibility|discussion|planning|consultation|avaliação|viabilidade|discussão|penilaian|evaluasi|diskusi|perbincangan/i.test(key) &&
    /质子|重离子|proton|carbon.ion|протон|特需|VIP|国际部/i.test(key))
  )
}
export function overlapsBase(row: Budget['medical'][number], x: Pick<Budget,'alternative'|'medical'>) {
  const pet = /PET[\s/–-]*CT/i
  return (
    pet.test(row.item) && !/若基准|如基准|超出部分|仅.*复查|if not included|repeat (?:scan|PET)|apenas se|hanya jika/i.test(row.note) &&
    x.medical.some((m) => pet.test(m.item) && !/不含|除外|excluding/i.test(m.item))
  )
}
// A contingency allowance is not a mandatory service, even when priced.
// Preserve all unpriced core services so a partial sum never looks complete.
export function isOptionalReserve(row: Budget['medical'][number]) {
  if (/(?:并发症|毒性处理|应急)(?:预备金|备用金)|(?:management|complication|emergency) reserve\b|contingency (?:fund|reserve|allowance)|reserva para (?:contingências|complicações)|dana cadangan|dana kecemasan|rizab komplikasi/i.test(row.item)) return true
  return row.cny == null && /预备金|备用金|contingency|optional reserve|reserva para contingências|dana cadangan|dana kecemasan/i.test(row.item) &&
    /另计|另付|不计入|按需|optional|separate|if needed|à parte|terpisah|berasingan/i.test(row.note)
}

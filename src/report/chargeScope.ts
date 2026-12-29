import { includedInVisit } from './serviceScope.js'
import { appendOnce } from './billingNotes.js'
import type { GeneratedReport } from './types.js'
import type { Evidence } from './pricing/catalog.js'

type Budget = GeneratedReport['aning']['budget']
type Quote = Pick<Budget, 'standard'|'standardNote'|'alternative'|'alternativeNote'|'alternativeCny'|
  'alternativeBasis'|'alternativeDescription'|'medical'|'extras'|'costAdvice'|'planComparison'>

export const chargeCopy = {
  zh: {
    supplemental: '仅套餐外项目另计。',
    implant: '更换假体只计差价，补强件按需另计。',
    unit: '按实际次数或疗程单独计费。',
    product: '按实际使用的产品和规格计费。',
  },
  en: {
    supplemental: 'Only services outside the package cost extra.',
    implant: 'Only the implant price difference and any required augments are extra.',
    unit: 'Billed per session or course as agreed.',
    product: 'Price depends on the selected product and specification.',
  },
  id: {
    supplemental: 'Hanya layanan di luar paket yang ditagih.',
    implant: 'Hanya selisih harga implan dan komponen tambahan yang diperlukan.',
    unit: 'Tagihan per sesi atau per rangkaian sesuai kesepakatan.',
    product: 'Harga sesuai jenis dan spesifikasi produk.',
  },
  ms: {
    supplemental: 'Hanya perkhidmatan di luar pakej dicaj.',
    implant: 'Hanya beza harga implan dan komponen tambahan yang diperlukan.',
    unit: 'Caj mengikut sesi atau kursus yang dipersetujui.',
    product: 'Harga bergantung pada produk dan spesifikasi.',
  },
  pt: {
    supplemental: 'Só os serviços fora do pacote são cobrados à parte.',
    implant: 'Acrescenta-se apenas a diferença da prótese e os componentes adicionais necessários.',
    unit: 'Cobrança por sessão ou ciclo conforme o contrato.',
    product: 'O preço varia por produto e especificação.',
  },
}
type Copy = typeof chargeCopy[keyof typeof chargeCopy]
const packageName = /套餐|包价|打包|package|bundle|paket|pakej|pacote/i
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

export function classifyCharges(b: Quote, records: Evidence['records'], l: Copy) {
  let revised = false
  for (const r of b.medical) {
    if (r.billing === 'historical' || (product.test(r.item) && history.test(r.note))) {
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
  return {revised}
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

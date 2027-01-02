import { partnerEstimate, singleArchOffer } from './dentalKnowledge.js'
import type { z } from 'zod'
import type { estimate } from './aningBudget.js'
type Budget = z.infer<typeof estimate>

export type PackageExample = {
  label: string
  amount: [number, number]
  source: string
  scope: string
}

// Package adapters decide only whether the *request* matches, before any model
// can influence the treatment assumed by the different chapters.
export function catalogueExample(specialty: string, text: string): PackageExample | undefined {
  if (specialty !== 'dental') return
  const option = singleArchOffer(text)
  if (!option?.cny) return
  // Read the numeric catalogue entry, not the formatted CNY/USD display text.
  return {
    label: '单颌即刻负重（All-on-6）',
    amount: [option.cny, option.cny],
    source: option.item,
    scope:
      '仅作单颌方案预算参考，需确认能否采用、包含项目和有效报价。不得默认可即刻修复，不能给套餐拆单价。',
  }
}

const terms = {
  zh:['单颌即刻负重（All-on-6）','单颌修复方案','这是合作机构的单颌自费参考价。能否采用、包含哪些项目和实际费用，需面诊后向机构确认。','请先确认另一方案是否适合，再向机构索取相同范围的分项报价。'],
  en:['Single arch immediate loading (All-on-6)','Single arch','This single-arch partner estimate is illustrative. Ask the clinic to confirm suitability, inclusions and the current self-pay quote.','Ask the clinic whether this option fits and request an itemized quote for the same scope.'],
  id:['Pembebanan segera satu rahang (All-on-6)','Satu rahang','Ini perkiraan biaya pribadi untuk satu rahang dari klinik mitra. Pastikan kesesuaian, layanan yang termasuk dan harga saat ini.','Tanyakan apakah pilihan ini sesuai dan minta rincian harga untuk cakupan yang sama.'],
  ms:['Beban segera untuk satu rahang (All-on-6)','Satu rahang','Ini anggaran bayaran sendiri untuk satu rahang daripada klinik rakan kongsi. Sahkan kesesuaian, perkhidmatan yang termasuk dan harga semasa.','Semak kesesuaian pilihan ini dan minta sebut harga terperinci bagi skop yang sama.'],
  pt:['Carga imediata em uma arcada (All-on-6)','Uma arcada','Estimativa particular da clínica parceira para uma arcada. Confirme a indicação, os itens incluídos e o preço atual.','Consulte a clínica sobre a indicação e solicite um orçamento detalhado para o mesmo conjunto de serviços.'],
}
export function bindPackage(b: Budget, offer: PackageExample, locale: string) {
  const [title,label,desc,alternative] = terms[locale as keyof typeof terms] ?? terms.en
  const source=partnerEstimate(b.standard)
  if(!source||offer.source!==source.item||
      offer.amount.length!==2||!offer.amount.every(value=>value===source.cny))
    throw Error('REPORT_SCOPE_MISMATCH: partner method')
  b.medical = [
    {
      item: title,
      chartLabel: label,
      cny: [...offer.amount],
      note: desc,
    },
  ]
  b.imrtSessions = null
  // Keep the clinical trigger. Package exclusions must come from the same provider.
  for (const item of b.extras) {
    item.cny = null
    if (/必须购买|套餐已含|另外收费|[¥￥]|\b(?:CNY|RMB|USD)\b|\d\s*元|must (?:pay|buy)|already included|já incluíd|sudah termasuk/i.test(item.note))
      item.note='—'
  }
  b.standardNote = desc
  b.alternativeCny = null
  b.alternativeNote = alternative
}

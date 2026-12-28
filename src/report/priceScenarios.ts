import type { GeneratedReport } from './types.js'
import { total } from './aningBudget.js'
import { budgetScope } from './comparisonScope.js'

type Budget = GeneratedReport['aning']['budget']
type Quote = Pick<Budget, 'standard' | 'alternative' | 'medical' | 'extras' | 'alternativeCny' |
  'alternativeNote' | 'alternativeDescription' | 'standardNote' | 'costAdvice' | 'planComparison'>
const copy = {
  zh: {
    separate: '本预算按操作费和耗材费分开收取估算。如医院按包价收费，请确认包含项目，已含的耗材不要重复计费。',
    bundle: '表中按分开收费估算。若该项已含在其他收费中，不再加收，合并计费时医疗费预计为',
    conditional: '只按医生确认需要的项目另计。具体项目未确定，请按下方各项增量询价，不要把全部可选费用相加。',
    extended: '包含基础评估及下列按需追加的评估，不含治疗。此金额已含基础评估费，请勿重复相加。',
    independent: '两种情况分别估算，请勿相加。仅评估时参考门诊方案。治疗预算只在医生确认适用时供参考。',
  },
  en: {
    separate: 'This estimate prices the procedure and supplies separately. Confirm the package contents and do not pay again for included supplies.',
    bundle: 'This estimate assumes separate billing. If this item is already included, do not add it again. Estimated medical cost when bundled',
    conditional: 'Only tests ordered by your doctor add to the cost. Confirm the tests and individual charges below. Do not add all optional items together.',
    extended: 'Includes the initial assessment and the additional assessment below, without treatment. Do not add the initial fee again.',
    independent: 'Use the outpatient estimate for assessment alone. The treatment estimate applies only if your doctor confirms suitability. Do not add the two estimates.',
  },
  id: {
    separate: 'Biaya tindakan dan bahan dihitung terpisah. Periksa isi paket agar bahan yang sudah termasuk tidak ditagih lagi.',
    bundle: 'Tabel ini mengasumsikan tagihan terpisah. Jika sudah termasuk, jangan tambahkan biaya ini lagi. Estimasi biaya medis jika digabung',
    conditional: 'Hanya pemeriksaan yang diminta dokter yang dikenai biaya tambahan. Konfirmasikan jenis dan biaya satuan di bawah ini. Jangan jumlahkan semua pilihan.',
    extended: 'Mencakup evaluasi awal dan evaluasi tambahan di bawah ini, tanpa pengobatan. Jangan menambahkan biaya evaluasi awal lagi.',
    independent: 'Untuk evaluasi saja, gunakan estimasi rawat jalan. Estimasi pengobatan hanya berlaku bila dokter menyatakan sesuai. Jangan jumlahkan keduanya.',
  },
  ms: {
    separate: 'Caj prosedur dan bahan dikira berasingan. Sahkan kandungan pakej supaya bahan yang telah termasuk tidak dicaj dua kali.',
    bundle: 'Jadual ini mengandaikan caj berasingan. Jika sudah termasuk, jangan tambah caj ini lagi. Anggaran kos perubatan jika digabungkan',
    conditional: 'Hanya pemeriksaan yang diminta doktor dikenakan caj tambahan. Sahkan jenis dan caj setiap pemeriksaan di bawah. Jangan jumlahkan semua pilihan.',
    extended: 'Termasuk penilaian awal dan penilaian tambahan di bawah, tanpa rawatan. Jangan tambah kos penilaian awal sekali lagi.',
    independent: 'Untuk penilaian sahaja, rujuk anggaran pesakit luar. Anggaran rawatan hanya terpakai jika doktor mengesahkan kesesuaian. Jangan jumlahkan kedua-duanya.',
  },
  pt: {
    separate: 'O procedimento e os materiais foram estimados separadamente. Confirme o conteúdo do pacote para não pagar de novo por materiais já incluídos.',
    bundle: 'A tabela considera cobranças separadas. Se o item já estiver incluído, não o some novamente. Estimativa médica com cobrança conjunta',
    conditional: 'Apenas os exames solicitados pelo médico geram custos adicionais. Confirme os exames e os valores individuais abaixo. Não some todos os itens opcionais.',
    extended: 'Inclui a avaliação inicial e a avaliação adicional indicada abaixo, sem tratamento. Não some novamente a avaliação inicial.',
    independent: 'Para avaliação isolada, consulte a estimativa ambulatorial. O orçamento do tratamento só se aplica se o médico confirmar a indicação. Não some os valores.',
  },
}

// Only explicit conditions on the charge itself qualify. A test with a missing
// price or a note about a possible repeat does not become optional by default.
const optional = /(?:^|[，；。;, ])按需加做|仅在.{1,18}时(?:加做|收取|计费)|仅在.{0,12}需要时|仅按需|only (?:if|when) (?:medically )?(?:needed|required|indicated|ordered)|optional test|apenas (?:se (?:necessári[oa]|indicad[oa])|acrescentad[oa] após)|somente se necessári[oa]|(?:hanya |cuma )(?:jika|bila|apabila) (?:diperlukan|perlu|diindikasikan|disarankan)/i
const bundled = /(?:可|可能)(?:合并|并入|计入|包含).{0,32}(?:单收|单独|另收|分开|另计)|(?:may|can) be (?:bundled|included).{0,50}(?:separately|separate charge)|(?:bisa|boleh|dapat) (?:digabung|disatukan|termasuk).{0,55}(?:terpisah|berasingan)|pode (?:ser incluíd[oa]|estar incluíd[oa]).{0,60}(?:separad[oa]|à parte)/i
const material = /耗材|植入物|假体|supplies|consumables|implant materials|materiais|bahan (?:habis pakai|guna habis|implan)/i
const noSeparateSupply = /不另(?:收取?|计)(?:取)?(?:植入物|耗材|材料)(?:费用?|款)?|(?:no separate (?:fee|charge) for (?:supplies|consumables)|(?:supplies|consumables) (?:are )?(?:included|not billed separately))|materiais (?:incluídos|sem cobrança adicional)|bahan (?:habis pakai|guna habis|implan) (?:sudah termasuk|tidak (?:dicaj|ditagih) (?:berasingan|terpisah))/i
const extraTests = /补充检查|按需补查|加做检查|additional (?:tests|investigations)|exames (?:adicionais|complementares)|pemeriksaan tambahan|ujian tambahan/i
const feasibility = /可行性|适用性|feasibility|viabilidade|kelayakan|kebolehlaksanaan/i
const evaluation = /评估|复核|assessment|evaluation|consulta|avaliação|penilaian|evaluasi|konsultasi/i

export function reconcileScenarios(b: Quote, locale: string) {
  if (!Object.hasOwn(copy, locale)) return false
  const labels = copy[locale as keyof typeof copy]
  const options = b.medical.filter(row => optional.test(row.note))
  const fixed = b.medical.filter(row => !options.includes(row))
  const changed = !!(options.length && fixed.length)
  if (changed) {
    b.medical = fixed
    const names = new Set(options.map(r => r.item))
    b.extras = [...options, ...(b.extras ?? []).filter(r => !names.has(r.item))]
  }
  for (const row of b.medical) {
    if (!row.cny) continue
    if (noSeparateSupply.test(row.note) && b.medical.some(r => r !== row && r.cny && material.test(r.item))) {
      row.note = row.note.replace(noSeparateSupply, '').replace(/[,，、;；]\s*(?=[。.]|$)/g, '').replace(/^\s*[。.]/, '').trim()
      row.note = [row.note, labels.separate].filter(Boolean).join(' ')
    }
    if (bundled.test(row.note) && !row.note.includes(labels.bundle)) {
      const merged = total(b.medical.filter(r => r !== row))
      if (merged) row.note += ' ' + labels.bundle + ' CNY ' + merged.map(n => n.toLocaleString('en-US')).join('–') + (locale === 'zh' ? '。' : '.')
    }
  }
  const extras = b.extras ?? []
  const additions = extras.filter(row => feasibility.test(row.item) && evaluation.test(row.item))
  if (feasibility.test(b.alternative) && evaluation.test(b.alternative) && additions.length === 1 &&
      evaluation.test(b.standard) && (changed || b.alternativeNote === labels.extended)) {
    // Only derive a combined range when the additional evaluation is actually
    // itemised. Never promote a treatment tariff or a price cap to a total.
    b.alternativeCny = total([...b.medical, ...additions])
    b.alternativeNote = labels.extended
    b.alternativeDescription = additions[0].item
    b.planComparison = labels.extended
  } else if (extraTests.test(b.alternative) && extras.length && budgetScope(b) === 'consultation' &&
      /按需|如需|as (?:needed|required)|if (?:needed|required)|conforme|sesuai kebutuhan|ikut keperluan/i.test(b.alternative + ' ' + b.alternativeNote)) {
    // A variable menu has no single price. Preserve the itemised increments.
    b.alternativeCny = null
    b.alternativeNote = labels.conditional
  }
  return changed
}

export function describeDual(b: Quote, locale: string) {
  if (Object.hasOwn(copy, locale)) b.planComparison = copy[locale as keyof typeof copy].independent
}

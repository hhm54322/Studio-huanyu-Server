import { applyOptionalRates } from './pricing/optional.js'
import { separateConditionalFees } from './serviceScope.js'
import { appendOnce, assessment, billing, planning } from './billingNotes.js'
import type { GeneratedReport } from './types.js'
import { chargeCopy, classifyCharges, replacePackage, isOptionalReserve, isAlternative, overlapsBase } from './chargeScope.js'
import type { Evidence } from './pricing/catalog.js'
import { total } from './aningBudget.js'
import { budgetScope } from './comparisonScope.js'

type Budget = GeneratedReport['aning']['budget']
type Quote = Pick<Budget, 'standard' | 'alternative' | 'medical' | 'extras' | 'alternativeCny' |
  'alternativeBasis' | 'alternativeNote' | 'alternativeDescription' | 'standardNote' | 'costAdvice' | 'planComparison'>
const copy = {
  zh: {
    separate: '本预算按操作费和耗材费分开收取估算。如医院按包价收费，请确认包含项目，已含的耗材不要重复计费。',
    conditional: '只按医生确认需要的项目另计。具体项目未确定，请按下方各项增量询价，不要把全部可选费用相加。',
    extended: '包含基础评估及下列按需追加的评估，不含治疗。此金额已含基础评估费，请勿重复相加。',
    independent: '两种情况分别估算，请勿相加。仅评估时参考门诊方案。治疗预算只在医生确认适用时供参考。',
  },
  en: {
    separate: 'This estimate prices the procedure and supplies separately. Confirm the package contents and do not pay again for included supplies.',
    conditional: 'Only tests ordered by your doctor add to the cost. Confirm the tests and individual charges below. Do not add all optional items together.',
    extended: 'Includes the initial assessment and the additional assessment below, without treatment. Do not add the initial fee again.',
    independent: 'Use the outpatient estimate for assessment alone. The treatment estimate applies only if your doctor confirms suitability. Do not add the two estimates.',
  },
  id: {
    separate: 'Biaya tindakan dan bahan dihitung terpisah. Periksa isi paket agar bahan yang sudah termasuk tidak ditagih lagi.',
    conditional: 'Hanya pemeriksaan yang diminta dokter yang dikenai biaya tambahan. Konfirmasikan jenis dan biaya satuan di bawah ini. Jangan jumlahkan semua pilihan.',
    extended: 'Mencakup evaluasi awal dan evaluasi tambahan di bawah ini, tanpa pengobatan. Jangan menambahkan biaya evaluasi awal lagi.',
    independent: 'Untuk evaluasi saja, gunakan estimasi rawat jalan. Estimasi pengobatan hanya berlaku bila dokter menyatakan sesuai. Jangan jumlahkan keduanya.',
  },
  ms: {
    separate: 'Caj prosedur dan bahan dikira berasingan. Sahkan kandungan pakej supaya bahan yang telah termasuk tidak dicaj dua kali.',
    conditional: 'Hanya pemeriksaan yang diminta doktor dikenakan caj tambahan. Sahkan jenis dan caj setiap pemeriksaan di bawah. Jangan jumlahkan semua pilihan.',
    extended: 'Termasuk penilaian awal dan penilaian tambahan di bawah, tanpa rawatan. Jangan tambah kos penilaian awal sekali lagi.',
    independent: 'Untuk penilaian sahaja, rujuk anggaran pesakit luar. Anggaran rawatan hanya terpakai jika doktor mengesahkan kesesuaian. Jangan jumlahkan kedua-duanya.',
  },
  pt: {
    separate: 'O procedimento e os materiais foram estimados separadamente. Confirme o conteúdo do pacote para não pagar de novo por materiais já incluídos.',
    conditional: 'Apenas os exames solicitados pelo médico geram custos adicionais. Confirme os exames e os valores individuais abaixo. Não some todos os itens opcionais.',
    extended: 'Inclui a avaliação inicial e a avaliação adicional indicada abaixo, sem tratamento. Não some novamente a avaliação inicial.',
    independent: 'Para avaliação isolada, consulte a estimativa ambulatorial. O orçamento do tratamento só se aplica se o médico confirmar a indicação. Não some os valores.',
  },
}

// Only explicit conditions on the charge itself qualify. A test with a missing
// price or a note about a possible repeat does not become optional by default.
const optional = /是否加做由医生(?:决定|判断)|(?:^|[，；。;, ])按需加做|仅在.{1,18}时(?:加做|收取|计费)|仅在.{0,12}需要时|仅按需|only (?:if|when) (?:medically )?(?:needed|required|indicated|ordered)|optional test|apenas (?:se (?:necessári[oa]|indicad[oa])|acrescentad[oa] após)|somente se necessári[oa]|(?:hanya |cuma )(?:jika|bila|apabila) (?:diperlukan|perlu|diindikasikan|disarankan)/i
const bundled = /有(?:些|的)医院(?:已|会|可能)?(?:打包|包含|合并)|部分医院.{0,9}(?:打包|包含|合并)|(?:some (?:hospitals|cent(?:er|re)s) (?:may )?(?:bundle|include) (?:it|this)|(?:may|can) be bundled\b)|(?:sebagian|beberapa|sesetengah) (?:rumah sakit|hospital).{0,32}(?:termasuk|menggabungkan|merangkumi|digabung|disertakan)|alguns hospitais.{0,28}(?:incluem|incluir|agrupam)|(?:listed|billed|charged) separately.{0,40}(?:bundles|if included|included only)|(?:可|可能)(?:合并|并入|计入|包含).{0,32}(?:单收|单独|另收|分开|另计)|(?:may|can) be (?:bundled|included).{0,50}(?:separately|separate charge)|(?:bisa|boleh|dapat) (?:digabung|disatukan|termasuk).{0,55}(?:terpisah|berasingan)|pode (?:ser incluíd[oa]|estar incluíd[oa]).{0,60}(?:separad[oa]|à parte)/i
const material = /耗材|植入物|假体|supplies|consumables|implant materials|materiais|bahan (?:habis pakai|guna habis|implan)/i
const noSeparateSupply = /不另(?:收取?|计)(?:取)?(?:植入物|耗材|材料)(?:费用?|款)?|(?:no separate (?:fee|charge) for (?:supplies|consumables)|(?:supplies|consumables) (?:are )?(?:included|not billed separately))|materiais (?:incluídos|sem cobrança adicional)|bahan (?:habis pakai|guna habis|implan) (?:sudah termasuk|tidak (?:dicaj|ditagih) (?:berasingan|terpisah))/i
const extraTests = /补充检查|按需补查|加做检查|additional (?:tests|investigations)|exames (?:adicionais|complementares)|pemeriksaan tambahan|ujian tambahan/i
const feasibility = /可行性|适用性|feasibility|viabilidade|kelayakan|kebolehlaksanaan/i
const evaluation = /评估|复核|assessment|evaluation|consulta|avaliação|penilaian|evaluasi|konsultasi/i

// Match the trigger for the charge, not a possible repeat mentioned
// after the description of an already necessary service.
const triggered = /^(?:only (?:if|when)|apenas (?:se|quando)|somente (?:se|quando)|hanya (?:jika|bila|apabila)|仅在|仅当)|(?:may|can) be waived (?:if|when)|(?:可免收|可免除|免收此项|可减免此项)|pode ser dispensad[oa] se|(?:dapat|boleh) (?:dibebaskan|dikecualikan) (?:jika|apabila)/i
const modalities = [
  /影像|拍片|磁共振|imaging|scan|imagem|pencitraan|pengimejan|\b(?:CT|MRI)\b/i,
  /监测|监护|monitoring|monitoriza|monitoramento|pemantauan/i,
  /化验|实验室|验血|抽血|laborator|lab work|blood tests?|análises|ujian darah|tes darah/i,
]
const sameBase = /同一(?:方案|范围)|基准(?:方案)?(?:上|加)|在.{1,16}基础上|same .{0,40}(?:scope|scenario|procedure|stay|plan|surgery|operation)|base (?:plan|option|scenario) (?:plus|with)|mesm[ao] (?:base|procedimento|escopo|cenário)|(?:plano|opção) de base|(?:cakupan|lingkup|skop|prosedur|pelan) yang sama|(?:pelan|opsi) (?:asas|dasar)/i
const addition = /加收|另加|附加|增加|加用|加上|\b(?:adds?|plus|with|surcharge|acrescenta|adiciona|mais|tambahan|menambah|ditambah)\b/i
const replacement = /替代|替换|取代|instead of|replaces?\b|in place of|substitui|em vez de|menggantikan|sebagai ganti/i
const assisted = /机器人|robot|rob[oóô]ti/i
const oldCap = /(?:^|\s)[^。.!?]{1,95}[(（]\d{4}-\d\d-\d\d[）)](?:[:：] component cap CNY [\d,]+, excluding other services\. Not a total quote\.|公示的单项疗程上限为 ¥[\d,]+，不含其他项目，不是全程报价。)\s*$/i
function reconcileExtras(b: Quote, labels: typeof billing[keyof typeof billing]) {
  const rows = b.extras ?? []
  const alternative = [b.alternative, b.alternativeDescription, b.alternativeNote].join(' ')
  for (const row of rows) {
    if (modalities.some(m => m.test(row.item) && [...rows, ...b.medical].some(r => r !== row && m.test(r.item))))
      row.note = appendOnce(row.note, labels.overlap)
  }
  if (b.alternativeBasis === 'variable') b.alternativeCny = null
  if (assessment.test(b.alternative) || planning.test(b.alternative)) {
    return
  }
  // Normalize input descriptors into one set of line identities. Only
  // a unique increment on the unchanged base can be added to its total.
  const included = alternative.replace(/(?:不含|不包括|除外|excludes?\b|excluding|não inclui|exclui|tidak termasuk|tidak mencakup|tidak merangkumi)[^。.;；]*/gi, '')
  if (replacement.test(included) || b.alternativeBasis === 'independent' || b.alternativeBasis === 'variable') return
  const independent = /独立方案|独立估算|independent (?:alternative|option|estimate)|alternativa independente|pilihan berasingan|pilihan terpisah/i
  const unchanged = !independent.test(alternative) && sameBase.test(included) && addition.test(included)
  const matches = rows.filter(r => {
    if (r.billing) return r.billing === 'upgrade'
    return unchanged && ((assisted.test(r.item) && assisted.test(b.alternative) && !assisted.test(b.standard)) ||
      (r.item.length > 3 && included.toLowerCase().includes(r.item.toLowerCase())))
  })
  if (b.alternativeBasis !== 'basePlus' && !(unchanged && matches.length)) return
  b.alternativeBasis = 'basePlus'
  for (const r of matches) r.billing = 'upgrade'
  const single = matches.length === 1 && !b.medical.some(r => r.item === matches[0].item)
  b.alternativeCny = single ? total([...b.medical, matches[0]]) : null
  b.alternativeNote = appendOnce(b.alternativeNote, b.alternativeCny ? labels.additive : labels.uncertain)
}

export function reconcileScenarios(b: Quote, locale: string, evidence?: Pick<Evidence, 'records'|'scenarios'|'optionalPrices'>, need='') {
  if (!Object.hasOwn(copy, locale)) return false
  const labels = copy[locale as keyof typeof copy]
  const terms = billing[locale as keyof typeof billing]
  const records = evidence?.records ?? []
  const notices = chargeCopy[locale as keyof typeof chargeCopy]
  const before = b.medical.length
  if (b.extras) {
    const draft = {medical:b.medical,extras:b.extras,standardNote:b.standardNote || ''}
    separateConditionalFees(draft)
    b.medical = draft.medical
  }
  const { matched, revised } = classifyCharges(b, records, notices)
  // The item heading must reflect an explicit supplies-only description,
  // even if the draft used a broader implant category.
  for (const row of b.medical) {
    const supplies = row.note?.match(/^(基本耗材|基础耗材|常规耗材)(?:而已|为限)|^(basic consumables|routine supplies) only|^((?:apenas|somente) materiais básicos|hanya bahan (?:habis pakai|guna habis))/i)
    if (supplies && /植入物|假体|implant|implan/i.test(row.item) && /不含.{0,10}(?:植入物|假体)|excludes? (?:fusion )?implants?|sem implantes|tanpa implan/i.test(row.note)) {
      row.item = supplies[1] || supplies[2] || supplies[3]
      row.chartLabel = row.item
    }
  }
  if (b.extras) b.extras = b.extras.filter(r => r.billing === 'upgrade' ||
    (!isAlternative(r,b) && !overlapsBase(r,b)))
  const condition = /(?:\bif (?:clinically )?(?:required|indicated|necessary|needed)|\bas needed|somente se necessário|se necessári[oa]|jika perlu|bila diperlukan|apabila diperlukan|按需另计|如需另计)[.)。 ）]*$/i
  const reserve = /^(?:conditional reserve|optional reserve|仅作备用|仅为预备金|reserva condicional|dana cadangan bersyarat|rizab bersyarat)/i
  const options = b.medical.filter(row => row.billing === 'conditional' ||
    isOptionalReserve(row) || condition.test(row.item) || reserve.test(row.note) || optional.test(row.note) || triggered.test(row.note?.trim()))
  const fixed = b.medical.filter(row => !options.includes(row))
  const changed = !!(options.length && fixed.length) &&
    new Set([...options, ...(b.extras ?? [])].map(r => r.item)).size <= 16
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
    if ((row.billing === 'bundlable' || bundled.test(row.note)) && !row.note.includes(terms.bundleDetail)) {
      const merged = total(b.medical.filter(r => r !== row))
      if (merged) row.note = appendOnce(row.note, terms.bundleDetail + ' CNY ' + merged.map(n => n.toLocaleString('en-US')).join('–') + (locale === 'zh' ? '。' : '.'))
    }
  }
  const replaced = matched && replacePackage(b, matched, notices)
  // Remove historic course caps before adding any assessment explanation.
  if (assessment.test(b.alternative) || planning.test(b.alternative))
    b.alternativeNote = (b.alternativeNote ?? '').replace(oldCap, '').trim() || terms.variable
  const rows = b.extras ?? []
  if (planning.test(b.alternative) && budgetScope(b) === 'consultation' &&
      ![...rows, ...b.medical].some(r => planning.test(r.item) || r.item === terms.planning) &&
      !b.alternativeCny && rows.length < 16) {
    b.extras = [...rows, {item: terms.planning, cny: null, note: terms.variable}]
    b.alternativeNote = appendOnce(b.alternativeNote, terms.variable)
  }
  applyOptionalRates(b, locale as keyof typeof copy, evidence, need)
  reconcileExtras(b, terms)
  const extras = b.extras ?? []
  const additions = extras.filter(row => feasibility.test(row.item) && evaluation.test(row.item))
  // Only total the primary visit plus one identified read. A menu of
  // additional tests has no single price and is never summed wholesale.
  const example = evidence?.scenarios?.find(s=>s.unit==='slide-review')
  const slide = example && extras.find(r=>r.item===example.item && r.cny?.every((v,i)=>v===example.cny[i]))
  if (slide && budgetScope(b)==='consultation' && (!b.alternativeCny || b.alternativeBasis==='basePlus') &&
      /病理复核|切片(?:复阅|复核)|repeat pathology|slide review|revisão de lâminas|semakan slaid|tinjauan preparat/i.test(b.alternative) &&
      !/多学科|染色|活检|影像|追加检查|分子|imaging|bi[oó]ps|stain|FISH|IHC|extra tests|molecular|MDT|pewarnaan|coloração/i.test(b.alternative) &&
      total(b.medical)) {
    const note = {
      zh:'自费预算示例含初诊及一次已有切片复阅，不含追加检测。',
      en:'Self-pay example including the initial visit and one review of existing slides. Additional tests excluded.',
      pt:'Exemplo particular com consulta inicial e uma revisão de lâminas existentes. Sem exames adicionais.',
      id:'Contoh biaya mandiri meliputi konsultasi awal dan satu tinjauan preparat yang ada, tanpa tes tambahan.',
      ms:'Contoh bayaran sendiri termasuk lawatan awal dan satu semakan slaid sedia ada, tanpa ujian tambahan.',
    }[locale as keyof typeof copy]
    b.alternativeBasis='basePlus'
    b.alternativeCny=total([...b.medical,slide])
    b.alternativeNote=b.planComparison=note
    b.alternativeDescription=slide.note
    b.costAdvice=note
  } else if (feasibility.test(b.alternative) && evaluation.test(b.alternative) && additions.length === 1 &&
      evaluation.test(b.standard) && (changed || b.alternativeNote === labels.extended)) {
    // Only derive a combined range when the additional evaluation is actually
    // itemised. Never promote a treatment tariff or a price cap to a total.
    b.alternativeCny = total([...b.medical, ...additions])
    b.alternativeNote = labels.extended
    b.alternativeDescription = additions[0].item
    b.planComparison = labels.extended
  } else if (extras.length && budgetScope(b) === 'consultation' &&
    (b.alternativeBasis === 'variable' || /按需复评|按需再评估|on[ -]demand reassessment|reavaliação (?:se necessário|sob demanda)|(?:evaluasi|penilaian) (?:lanjutan|semula) (?:jika|bila)/i.test(b.alternative) ||
    (extraTests.test(b.alternative) &&
      /按需|如需|as (?:needed|required)|if (?:needed|required)|conforme|sesuai kebutuhan|ikut keperluan/i.test(b.alternative + ' ' + b.alternativeNote)))) {
    // A variable menu has no single price. Preserve the itemised increments.
    b.alternativeCny = null
    b.alternativeBasis = 'variable'
    b.alternativeNote = labels.conditional
    b.planComparison = labels.conditional
    b.alternativeDescription = terms.variable
  }
  return before !== b.medical.length || changed || revised || replaced
}

export function describeDual(b: Quote, locale: string) {
  if (Object.hasOwn(copy, locale)) b.planComparison = copy[locale as keyof typeof copy].independent
}

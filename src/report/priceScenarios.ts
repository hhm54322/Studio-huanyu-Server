import { splitCellConditions } from './pricing/conditionalServices.js'
import {reconcileStages} from './pricing/stageBudget.js'
import { alignOptionalCopy, deferredVisitItem, dependentVisit } from './pricing/visitItems.js'
import {reconcileCourse, separateParticleOptions} from './pricing/courseBudget.js'
import { removeImportedAmounts, reconcileJointEpisode } from './pricing/episode.js'
import { applyVisitSheet } from './pricing/providerSheet.js'
import { priceOfficeVisit, usesBeijingRate } from './pricing/officeVisit.js'
import { applyOptionalRates } from './pricing/optional.js'
import { separateConditionalFees } from './serviceScope.js'
import { appendOnce, assessment, billing, planning, alignBundleScope } from './billingNotes.js'
import type { GeneratedReport } from './types.js'
import { chargeCopy, classifyCharges, isOptionalReserve, isAlternative, overlapsBase } from './chargeScope.js'
import type { Evidence } from './pricing/catalog.js'
import { total } from './aningBudget.js'
import { budgetScope } from './comparisonScope.js'

type Budget = GeneratedReport['aning']['budget']
type Quote = Pick<Budget, 'standard' | 'alternative' | 'medical' | 'extras' | 'alternativeCny' |
  'alternativeBasis' | 'alternativeNote' | 'alternativeDescription' | 'standardNote' | 'costAdvice' | 'planComparison'>
const copy = {
  zh: {
    separate: '本预算按操作费和耗材费分开收取估算。如医院按包价收费，请确认包含项目，已含的耗材不要重复计费。',
    assessmentOnly: '仅含追加评估，不含治疗。是否增加检查由医生决定。',
    conditional: '是否需要补做检查由医生判断，先确认项目和次数，再核对增加的费用。',
    extended: '包含基础评估及下列按需追加的评估，不含治疗。此金额已含基础评估费，请勿重复相加。',
    independent: '两种情况分别估算，请勿相加。仅评估时参考门诊方案。治疗预算只在医生确认适用时供参考。',
  },
  en: {
    separate: 'This estimate prices the procedure and supplies separately. Confirm the package contents and do not pay again for included supplies.',
    assessmentOnly: 'Additional assessment only. Treatment is excluded. Your doctor will decide which tests are needed.',
    conditional: 'Your doctor will decide if further tests are needed. Check which tests and how many before budgeting for them.',
    extended: 'Includes the initial assessment and the additional assessment below, without treatment. Do not add the initial fee again.',
    independent: 'Use the outpatient estimate for assessment alone. The treatment estimate applies only if your doctor confirms suitability. Do not add the two estimates.',
  },
  id: {
    separate: 'Biaya tindakan dan bahan dihitung terpisah. Periksa isi paket agar bahan yang sudah termasuk tidak ditagih lagi.',
    assessmentOnly: 'Hanya evaluasi tambahan, tanpa pengobatan. Dokter akan menentukan pemeriksaan yang diperlukan.',
    conditional: 'Dokter akan menilai perlunya pemeriksaan tambahan. Pastikan jenis dan jumlahnya sebelum menghitung biaya.',
    extended: 'Mencakup evaluasi awal dan evaluasi tambahan di bawah ini, tanpa pengobatan. Jangan menambahkan biaya evaluasi awal lagi.',
    independent: 'Untuk evaluasi saja, gunakan estimasi rawat jalan. Estimasi pengobatan hanya berlaku bila dokter menyatakan sesuai. Jangan jumlahkan keduanya.',
  },
  ms: {
    separate: 'Caj prosedur dan bahan dikira berasingan. Sahkan kandungan pakej supaya bahan yang telah termasuk tidak dicaj dua kali.',
    assessmentOnly: 'Penilaian tambahan sahaja, tanpa rawatan. Doktor akan menentukan ujian yang diperlukan.',
    conditional: 'Doktor akan menilai keperluan ujian tambahan. Semak jenis dan bilangannya sebelum mengira kos.',
    extended: 'Termasuk penilaian awal dan penilaian tambahan di bawah, tanpa rawatan. Jangan tambah kos penilaian awal sekali lagi.',
    independent: 'Untuk penilaian sahaja, rujuk anggaran pesakit luar. Anggaran rawatan hanya terpakai jika doktor mengesahkan kesesuaian. Jangan jumlahkan kedua-duanya.',
  },
  pt: {
    separate: 'O procedimento e os materiais foram estimados separadamente. Confirme o conteúdo do pacote para não pagar de novo por materiais já incluídos.',
    assessmentOnly: 'Apenas avaliação adicional, sem tratamento. O médico indicará os exames necessários.',
    conditional: 'O médico avaliará se precisa de mais exames. Confirme quais são e quantos antes de calcular os custos.',
    extended: 'Inclui a avaliação inicial e a avaliação adicional indicada abaixo, sem tratamento. Não some novamente a avaliação inicial.',
    independent: 'Para avaliação isolada, consulte a estimativa ambulatorial. O orçamento do tratamento só se aplica se o médico confirmar a indicação. Não some os valores.',
  },
}

const material = /耗材|植入物|假体|supplies|consumables|implant materials|materiais|bahan (?:habis pakai|guna habis|implan)/i
const noSeparateSupply = /不另(?:收取?|计)(?:取)?(?:植入物|耗材|材料)(?:费用?|款)?|(?:no separate (?:fee|charge) for (?:supplies|consumables)|(?:supplies|consumables) (?:are )?(?:included|not billed separately))|materiais (?:incluídos|sem cobrança adicional)|bahan (?:habis pakai|guna habis|implan) (?:sudah termasuk|tidak (?:dicaj|ditagih) (?:berasingan|terpisah))/i
const extraTests = /补充检查|按需补查|加做检查|additional (?:tests|investigations)|exames (?:adicionais|complementares)|pemeriksaan tambahan|ujian tambahan/i
const openSet=/具体项目以.{0,12}开单|随实际开立项目|所需项目未定|tests? (?:will )?depend on (?:the )?doctor|tests? (?:not yet|to be) specified|exames a definir|ujian belum (?:ditetapkan|ditentukan)|jenis pemeriksaan belum ditentukan/i
const incrementOnly=/在(?:初诊|原价|基准|基础费用)之外.{0,10}(?:按次|另|加做)|^仅(?:为|计|含)(?:加项|增项|追加|额外)|only (?:the )?(?:added|extra|additional) (?:check |test )?(?:costs?|fees?)|add-on (?:cost|fee) only|(?:hanya|cuma) (?:biaya|caj|kos) tambahan|apenas (?:o |os )?(?:custo|valor)s? adicio(?:nal|nais)/i
function unpricedVisitOption(b:Quote) {
  if(b.alternativeBasis==='basePlus')return false
  const note=b.alternativeNote || ''
  return incrementOnly.test(note) || (/^加做/.test(b.alternative) && /按项计费|按次加做/.test(note)) ||
    (extraTests.test(b.alternative) && openSet.test(note))
}
const feasibility = /可行性|适用性|feasibility|viabilidade|kelayakan|kebolehlaksanaan/i
const evaluation = /评估|复核|assessment|evaluation|consulta|avaliação|penilaian|evaluasi|konsultasi/i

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

// The initial model draft and previously saved budgets share this partition.
export function separateVisitOptions(b:Quote,locale:string) {
  const separated=splitCellConditions(b,locale as keyof typeof copy)
  const reserve = /^(?:conditional reserve|optional reserve|仅作备用|仅为预备金|reserva condicional|dana cadangan bersyarat|rizab bersyarat)/i
  const options = b.medical.filter(row => row.billing === 'conditional' ||
    isOptionalReserve(row) || deferredVisitItem(row,b) || reserve.test(row.note))
  dependentVisit(b,options)
  const fixed = b.medical.filter(row => !options.includes(row))
  const changed = !!(options.length && fixed.length)
  if (changed) {
    b.medical = fixed
    alignOptionalCopy(b,options,locale as keyof typeof copy)
    const names = new Set(options.map(r => r.item))
    b.extras = [...options, ...(b.extras ?? []).filter(r => !names.has(r.item))]
  }
  return changed || separated
}

export function reconcileScenarios(b: Quote, locale: string, evidence?: Pick<Evidence, 'records'|'scenarios'|'optionalPrices'|'budgetBasis'|'references'>, need='') {
  if (!Object.hasOwn(copy, locale)) return false
  const labels = copy[locale as keyof typeof copy]
  const terms = billing[locale as keyof typeof billing]
  const records = evidence?.records ?? []
  const notices = chargeCopy[locale as keyof typeof chargeCopy]
  alignBundleScope(b, locale as keyof typeof billing)
  const before = b.medical.length
  if (b.extras) {
    const draft = {medical:b.medical,extras:b.extras,standardNote:b.standardNote || ''}
    separateConditionalFees(draft)
    b.medical = draft.medical
  }
  const lang = locale as keyof typeof copy
  for(const row of b.extras ?? []) {
    if(lang==='zh')row.item=row.item.replace(/[（(]假设情景增量[）)]$/,'')
  }
  const retired = evidence && removeImportedAmounts(b,evidence,lang)
  const course = reconcileCourse(b,lang,evidence,need)
  const joint = evidence && reconcileJointEpisode(b,lang,evidence,need)
  const { revised } = classifyCharges(b, records, notices)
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
  const changed = separateVisitOptions(b,locale)
  const beijing = usesBeijingRate(b,evidence)
  const posted = !beijing && applyVisitSheet(b,locale,evidence,need)
  for (const row of b.medical) {
    if (!row.cny) continue
    if (noSeparateSupply.test(row.note) && b.medical.some(r => r !== row && r.cny && material.test(r.item))) {
      row.note = row.note.replace(noSeparateSupply, '').replace(/[,，、;；]\s*(?=[。.]|$)/g, '').replace(/^\s*[。.]/, '').trim()
      row.note = [row.note, labels.separate].filter(Boolean).join(' ')
    }
  }
  // A component ceiling is not a quote for any primary or alternative.
  if (oldCap.test(b.alternativeNote ?? ''))
    b.alternativeNote = b.alternativeNote.replace(oldCap, '').trim() || terms.variable
  const rows = b.extras ?? []
  if (planning.test(b.alternative) && budgetScope(b) === 'consultation' &&
      ![...rows, ...b.medical].some(r => planning.test(r.item) || r.item === terms.planning) &&
      !b.alternativeCny && rows.length < 16) {
    b.extras = [...rows, {item: terms.planning, cny: null, note: terms.variable}]
    b.alternativeNote = appendOnce(b.alternativeNote, terms.variable)
  }
  if (evidence?.scenarios?.some(r=>r.unit==='slide-review')) {
    // Retire the derived sum as well as its obsolete cross-provider source.
    if (b.alternativeBasis==='basePlus') {
      b.alternativeBasis='variable'
      b.alternativeCny=null
      b.alternativeNote=b.planComparison=b.costAdvice=labels.conditional
      b.alternativeDescription=terms.variable
    }
  }
  const repriced=applyOptionalRates(b, locale as keyof typeof copy, evidence, need)
  reconcileExtras(b, terms)
  const extras = b.extras ?? []
  const additions = extras.filter(row => feasibility.test(row.item) && evaluation.test(row.item))
  if (feasibility.test(b.alternative) && evaluation.test(b.alternative) && additions.length === 1 &&
      evaluation.test(b.standard) && (changed || b.alternativeNote === labels.extended || b.alternativeNote === labels.assessmentOnly)) {
    // Only derive a combined range when the additional evaluation is actually
    // itemised. Never promote a treatment tariff or a price cap to a total.
    b.alternativeCny = total([...b.medical, ...additions])
    b.alternativeBasis = b.alternativeCny ? 'basePlus' : 'variable'
    b.alternativeNote = b.alternativeCny ? labels.extended : labels.assessmentOnly
    b.alternativeDescription = additions[0].item
    b.planComparison = b.alternativeNote
  } else if (unpricedVisitOption(b) || (extras.length && budgetScope(b) === 'consultation' &&
    (b.alternativeBasis === 'variable' || /按需复评|按需再评估|on[ -]demand reassessment|reavaliação (?:se necessário|sob demanda)|(?:evaluasi|penilaian) (?:lanjutan|semula) (?:jika|bila)/i.test(b.alternative) ||
    (extraTests.test(b.alternative) &&
      /按需|如需|as (?:needed|required)|if (?:needed|required)|conforme|sesuai kebutuhan|ikut keperluan/i.test(b.alternative + ' ' + b.alternativeNote))))) {
    // A variable menu has no single price. Preserve the itemised increments.
    b.alternativeCny = null
    b.alternativeBasis = 'variable'
    if (!unpricedVisitOption(b)) {
      b.alternativeNote = labels.conditional
      b.planComparison = labels.conditional
      b.alternativeDescription = terms.variable
    }
  }
  const office = beijing && priceOfficeVisit(b,lang,evidence,need)
  const particles=separateParticleOptions(b,lang,evidence,need)
  const stages=reconcileStages(b,lang,evidence,need)
  return !!(office || particles || stages || retired || course || joint || posted || repriced || before !== b.medical.length || changed || revised)
}

export function describeDual(b: Quote, locale: string) {
  if (Object.hasOwn(copy, locale)) b.planComparison = copy[locale as keyof typeof copy].independent
}

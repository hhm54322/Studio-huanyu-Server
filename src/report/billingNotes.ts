import { definiteLargest, expenseRanking } from './patientCostText.js'
import { alignVisitGuidance } from './visitGuidance.js'
import {budgetScope} from './comparisonScope.js'
import {alignStageCopy} from './pricing/stageBudget.js'
import {alignEpisodeCopy} from './pricing/episode.js'
import {reconcileFeeText} from './pricing/feeText.js'
import { reconcileArchScope } from './pricing/archScope.js'
import { alignAnswers } from './priceAnswers.js'
import type { GeneratedReport } from './types.js'
import { total } from './aningBudget.js'

type Report = GeneratedReport['aning']

export const billing = {
  zh: {
    change: '改变治疗方案需单独询价，以下仅列原方案可能另收的费用。',
    overlap: '这项服务可能已包含在原方案中，预约时可以先问清是否另收费。',
    variable: '额外费用取决于医生建议加做哪些项目、需要几次。',
    planning: '治疗计划评估',
    additive: '这笔费用已包含原方案和下方列出的附加服务。',
    uncertain: '如果需要加做项目，先了解原方案已包含哪些服务、哪些要另收费。',
    priced: '表中已有金额为自费估算，正式报价需向医院确认。',
    largest: '主要开支预计是',
    tariff: '基础项目的价格可能只含部分服务，比较费用时请留意具体包含哪些项目。',
    quantity: '预约前可以先问清这笔费用包括几次。', threshold: '超过套餐所含次数的部分另收费。',
    separate: '本次预算按明细分项计费。若医院提供套餐，可对照明细查看哪些项目已包含。',
    reason: '预约前可以问这个科室能否先看已有报告，哪些问题需要面诊。',
  },
  en: {
    change: 'A change of procedure needs a separate quote. Possible extras for the current plan include',
    overlap: 'Your plan may already include this service. Ask whether the hospital charges extra for it.',
    variable: 'Extra costs depend on which services you need and how often.',
    planning: 'Treatment planning assessment',
    additive: 'This estimate covers the original plan and the extra services listed below.',
    uncertain: 'If you need extra services, ask which ones your plan covers and which cost extra.',
    priced: 'Amounts shown are self-pay estimates. Confirm the formal quote with the hospital.',
    largest: 'One of the main costs is',
    tariff: 'A basic service price may cover only part of your care. Check which services each price covers.',
    quantity: 'Ask how many sessions this price covers.', threshold: 'This fee applies only to sessions beyond those included in your plan.',
    separate: 'This budget assumes separate charges for the listed services. If the hospital offers a package, check which items it covers.',
    reason: 'Ask this department whether it can provide the assessment and services you requested. Confirm the exact scope directly.',
  },
  pt: {
    change: 'Uma mudança de procedimento exige outro orçamento. Possíveis adicionais do plano atual incluem',
    overlap: 'Conte o mesmo serviço uma só vez. Verifique se já está incluído antes de somar este valor.',
    variable: 'Só se cobram os serviços adicionais necessários. O total depende dos itens e das quantidades confirmadas.',
    planning: 'Avaliação do planejamento do tratamento',
    additive: 'O valor inclui a opção de base uma única vez e o adicional indicado. Confirme o preço dos serviços não listados.',
    uncertain: 'Confirme os serviços comuns às opções antes de calcular o total.',
    priced: 'Os valores indicados são estimativas para pagamento particular. Confirme o orçamento com o hospital.',
    largest: 'Uma das maiores despesas previstas é',
    tariff: 'As tarifas públicas de base e a estimativa particular podem cobrir serviços distintos. A diferença não foi verificada. Não some os valores.',
    quantity: 'O número de sessões incluídas requer confirmação. Estimativa provisória.', threshold: 'Confirme quantas sessões estão incluídas antes de cobrar as adicionais.',
    separate: 'A estimativa considera os itens em separado. Não pague novamente por serviços já incluídos.',
    reason: 'Consulte o departamento sobre a avaliação e os serviços solicitados e confirme a cobertura com o hospital.',
  },
  id: {
    change: 'Perubahan tindakan memerlukan penawaran terpisah. Biaya tambahan yang mungkin timbul mencakup',
    overlap: 'Hitung layanan yang sama satu kali saja. Pastikan biaya belum termasuk dalam pos lain.',
    variable: 'Hanya layanan tambahan yang diperlukan yang ditagih. Total bergantung pada jenis dan jumlah yang dikonfirmasi.',
    planning: 'Evaluasi rencana pengobatan',
    additive: 'Perkiraan mencakup biaya dasar satu kali dan biaya tambahan yang tercantum. Konfirmasikan biaya layanan lain.',
    uncertain: 'Konfirmasikan layanan yang sama dengan pilihan dasar sebelum menghitung total.',
    priced: 'Angka yang tercantum adalah perkiraan biaya mandiri. Konfirmasikan penawaran resmi dengan rumah sakit.',
    largest: 'Salah satu pengeluaran utama adalah',
    tariff: 'Tarif dasar publik dan perkiraan biaya mandiri mungkin mencakup layanan berbeda. Selisih belum terverifikasi. Jangan jumlahkan keduanya.',
    quantity: 'Jumlah sesi yang ditanggung belum dikonfirmasi. Biaya masih berupa perkiraan sementara.', threshold: 'Konfirmasikan jumlah sesi yang termasuk sebelum menghitung biaya sesi tambahan.',
    separate: 'Perkiraan mengasumsikan setiap layanan ditagih terpisah. Jangan bayar lagi layanan yang sudah termasuk.',
    reason: 'Tanyakan kepada bagian ini apakah evaluasi dan layanan yang diminta tersedia. Konfirmasikan cakupannya dengan rumah sakit.',
  },
  ms: {
    change: 'Perubahan prosedur memerlukan sebut harga berasingan. Caj tambahan yang mungkin dikenakan termasuk',
    overlap: 'Kira perkhidmatan yang sama sekali sahaja. Semak sama ada caj sudah termasuk dalam item lain.',
    variable: 'Hanya perkhidmatan tambahan yang diperlukan akan dicaj. Jumlah bergantung pada item dan kuantiti yang disahkan.',
    planning: 'Penilaian perancangan rawatan',
    additive: 'Anggaran merangkumi kos asas sekali sahaja serta caj tambahan yang disenaraikan. Sahkan kos perkhidmatan lain.',
    uncertain: 'Sahkan perkhidmatan yang bertindih dengan pilihan asas sebelum mengira jumlah.',
    priced: 'Angka yang dipaparkan ialah anggaran bayaran sendiri. Sahkan sebut harga rasmi dengan hospital.',
    largest: 'Antara kos utama ialah',
    tariff: 'Tarif asas awam dan anggaran bayaran sendiri mungkin meliputi perkhidmatan berlainan. Perbezaan belum disahkan. Jangan jumlahkan kedua-duanya.',
    quantity: 'Bilangan sesi yang disertakan belum disahkan. Anggaran ini sementara.', threshold: 'Sahkan bilangan sesi yang disertakan sebelum mengira caj sesi tambahan.',
    separate: 'Anggaran mengandaikan setiap item dicaj berasingan. Jangan bayar lagi untuk perkhidmatan yang sudah termasuk.',
    reason: 'Tanya jabatan ini sama ada penilaian dan perkhidmatan yang diminta tersedia. Sahkan skopnya dengan hospital.',
  },
}

export const planning = /计划(?:评估|复核|设计)|(?:treatment|proton|radiation|therapy)[ -]planning|plano de tratamento|planejamento|planeamento|perancangan rawatan|rencana pengobatan/i
export const assessment = /咨询|会诊|讨论|评估|复核|assessment|consultation|discussion|review|avaliação|discussão|consulta|penilaian|evaluasi|konsultasi|perbincangan|diskusi/i

export function appendOnce(text: string, note: string, limit = 1200) {
  if (!text) return note
  if (!note) return text
  return text.includes(note) || text.length + 1 + note.length > limit ? text : (text + ' ' + note).trim()
}

const claimsEmpty = /(?:china (?:rows?|costs?)|figures?|amounts?|prices?|estimates?|costs?|values?) (?:are|is|remain|shown as|left) [“"]?—|(?:preços?|valores?|harga|biaya|kos|jumlah|nilai|montante|custos?) (?:é|são|está|adalah|ialah|masih|ditulis|dipaparkan|ditampilkan) ?—|(?:金额|费用|总价|价格)(?:为|是|显示为) ?—|(?:amounts?|figures?|prices?) remain (?:—|blank|empty)|(?:金额|价格|费用|中国.{0,6}数字).{0,15}(?:均?留空|均?为空|未填|暂不列|未列出)|(?:figures?|amounts?|prices?|estimates?|costs?|values?) (?:are|is|were|have been|has been) (?:all )?(?:not (?:filled|shown|listed|provided)|left\b|blank|empty|omitted)|(?:valores|preços).{0,24}(?:em branco|não foram preenchidos)|(?:angka|biaya|harga|amaun|kos|nilai).{0,25}(?:dikosongkan|kosong|tidak diisi)/i
const visitComparison = /(?:您|你).{0,12}(?:对比|比较|两种术式|两种治疗)|options for comparison|your (?:comparison|question about .{0,50}(?:versus| vs\.? |compared))|sua comparação|perbandingan (?:anda|Anda)/i
const feeQuestion = /费用|报价|总价|收费|估价|预算|总花费|花费|估算|\b(?:costs?|fees?|prices?|estimate|budget|self-pay|charge|custo|custos|orçamento|preço|estimativa|biaya|estimasi|kos|anggaran|caj)\b/i
const extraQuestion = /加收|额外|多花|超出|追加|extra|additional|beyond|adiciona|tambahan/i
const separateBilling = /(?:可能合并|已含|是否包含|有些医院包含|可能打包).{0,25}(?:分开|单收|另计)|(?:bundle|include).{0,60}(?:separately|separate charge)|(?:incluíd|inclui).{0,60}(?:à parte|separad)|(?:termasuk|digabung).{0,60}(?:terpisah|berasingan)/i
const units = /周期|分次|照射次数|多次|数次|cycles?|fractions?|applications?|sessions?|sessões|ciclos?|aplicações|fraksi|siklus|kitaran|\bsesi\b/i
const count = /\d+\s*(?:个?周期|次|[a-zÀ-ÿ]+\b)|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|single|um|uma|satu)\b|一次|一周期/i
const sentences = (s: string) => s.split(/(?<=[。！？]|[.!?](?=\s|$))\s*/u).filter(Boolean)
// An old draft may put the unsupported ranking and a useful question in
// the same sentence. Keep the independent question or scope condition.
function otherAdvice(value:string,locale:string) {
  const zh=locale==='zh'
  const action=zh ? /问清|询问|了解|是否|有哪些|怎么收|哪[些项]|能否|哪些|如需|取决于/ : /\b(?:ask|check|confirm|request|find out|whether|what|how much|depends on)\b/i
  return sentences(value).flatMap(sentence=>{
    if(!expenseRanking.test(sentence))return [sentence]
    if(!zh && locale!=='en')return []
    return sentence.split(/[；;]\s*/u).flatMap(part=>{
      // Only split a comma when the text before it actually ranks items.
      // Keep a condition such as "if you choose this option, ask ..." intact.
      if(expenseRanking.test(part)) {
        const start=part.search(zh ? /，(?=(?:请|可|要)?(?:先问|问清|先确认|确认是否|核对))/u
          : /,\s+(?:so\s+)?(?=(?:ask|check|confirm|find out|compare|request)\b)/iu)
        if(start<0)return []
        part=part.slice(start+1).trim().replace(/^so /i,'')
      }
      if(!action.test(part) || expenseRanking.test(part))return []
      const words=zh ? part.replace(/^其次(?=确认|询问|核实|问清)/,'可先') :
        part.replace(/^[a-z]/,letter=>letter.toUpperCase())
      return [/[。！？.!?]$/.test(words)?words:words+(zh?'。':'.')]
    })
  }).join(zh?'':' ')
}
const reference = /Illustrative billing only|按预算假设.{1,5}次核算基本项|tarif.{0,30}(?:ilustrasi|contoh)|exemplo de (?:cobrança|faturamento)/i

const bundled = /有(?:些|的)医院(?:已|会|可能)?(?:打包|包含|合并)|部分医院.{0,9}(?:打包|包含|合并)|(?:some (?:hospitals|cent(?:er|re)s) (?:may )?(?:bundle|include) (?:it|this)|(?:may|can) be bundled\b)|(?:sebagian|beberapa|sesetengah) (?:rumah sakit|hospital).{0,32}(?:termasuk|menggabungkan|merangkumi|digabung|disertakan)|alguns hospitais.{0,28}(?:incluem|incluir|agrupam)|(?:listed|billed|charged) separately.{0,40}(?:bundles|if included|included only)|(?:可|可能)(?:合并|并入|计入|包含).{0,32}(?:单收|单独|另收|分开|另计)|(?:may|can) be (?:bundled|included).{0,50}(?:separately|separate charge)|(?:bisa|boleh|dapat) (?:digabung|disatukan|termasuk).{0,55}(?:terpisah|berasingan)|pode (?:ser incluíd[oa]|estar incluíd[oa]).{0,60}(?:separad[oa]|à parte)/i

// One billing scenario per estimate. A possibility that an item could be
// included in another charge is not evidence of an exact discount. Remove
// only the old generated adjustments, including those saved inside a FAQ.
const priorTotal = /(?:总额已单列计入|The total includes a separate charge for|O total inclui a cobrança separada de|Total mencakup tagihan terpisah untuk|Jumlah termasuk caj berasingan untuk)\s.{1,1200}?[.。]\s*(?:如已包含此项，合计约为|If already included, the estimated total is|Se já estiver incluída, o total estimado é|Jika sudah termasuk, perkiraan total menjadi|Jika sudah termasuk, anggaran jumlah ialah)\s+CNY\s*[\d,.]+\s*[–-]\s*[\d,.]+[.。]/gi
const priorLine = /(?:表中按分开收费估算。若该项已含在其他收费中|This estimate assumes separate billing\. If this item is already included|A tabela considera cobranças separadas\. Se o item já estiver incluído|Tabel ini mengasumsikan tagihan terpisah\. Jika sudah termasuk|Jadual ini mengandaikan caj berasingan\. Jika sudah termasuk).{0,180}?CNY\s*[\d,.]+\s*[–-]\s*[\d,.]+[.。]/gi
type ScopeBudget = Pick<Report['budget'],'standardNote'|'medical'|'costAdvice'|'guide'>
export function alignBundleScope(b:ScopeBudget, locale:keyof typeof billing){
  const label=billing[locale].separate
  // A previously itemised total can become one package after scope correction.
  // Recompute this sentence from the retained rows, including copies in the FAQ.
  const clear=(s:string)=>(s??'').replaceAll(label,'').replace(priorTotal,'')
    .replace(/这里按单项估算。如果医院提供套餐，可以先看看套餐包含哪些服务。|These estimates are for individual services\. If the hospital offers a package, check what it includes\./gi,'')
    .replace(/以上按明细分开收费估算，已包含的服务不应重复收费。|The estimate assumes separate billing for the listed items\. Do not pay again for included services\./gi,'').trim()
  let separate=false
  for (const row of b.medical) {
    const old=row.note??''
    const clean=old.replace(priorLine,'').trim()
    if(clean!==old){
      row.note=clean || label
      if(!row.billing)row.billing='bundlable'
    }
    if(row.cny && (row.billing==='bundlable' || bundled.test(row.note)))separate=true
  }
  if(b.standardNote)b.standardNote=clear(b.standardNote)
  if(b.costAdvice)b.costAdvice=clear(b.costAdvice)
  if((separate || separateBilling.test(b.costAdvice)) && b.medical.length>1 && total(b.medical))
    b.standardNote=appendOnce(b.standardNote,label)
  for (const pair of b.guide?.faq??[]) {
    if(pair[1])pair[1]=clear(pair[1]) || b.standardNote || label
  }
}

// Both the reviewer and the patient must see the ranking supported
// by the reconciled ledger, never the ordering in an unverified draft.
export function alignExpenseAdvice(b:Report['budget'],locale:keyof typeof billing) {
  const l=billing[locale]
  const end=locale==='zh'?'。':'.'
  if (expenseRanking.test(b.costAdvice)) {
    const largest = definiteLargest(b.medical)
    const other = otherAdvice(b.costAdvice,locale)
    if (largest && b.medical.length > 1) {
      const first = l.largest + (locale === 'zh' ? '' : ' ') + largest.item + end
      b.costAdvice = appendOnce(first, other).replace(/。 +/g,'。')
    } else {
      b.costAdvice = other || b.standardNote || l.uncertain
    }
  }
}

// Run after the writer, evidence checks and currency conversion. Historic
// reports use the same projection on a detached copy, without another model.
export function reconcileBillingNotes(a: Report, locale: string) {
  if (!Object.hasOwn(billing, locale)) return
  const l = billing[locale as keyof typeof billing]
  reconcileArchScope(a,locale as keyof typeof billing)
  alignBundleScope(a.budget,locale as keyof typeof billing)
  reconcileFeeText(a,locale as keyof typeof billing,l)
  const b = a.budget
  // A separately itemised extra must not also drive the base price.
  const stains = /免疫组化|immunohistoch|imuno.histo|imunohisto|\bIHC\b/i
  const intensive = /重症监护|intensive care|\bICU\b|terapia intensiva|rawatan rapi|perawatan intensif/i
  const [slides, routine] = {
    zh:['按例收取已有切片复阅费，追加染色另计。','按疗程计常规支持治疗，重症监护另计。'],
    en:['Per case for existing slides. Additional stains are separate.','Routine supportive care per course. Intensive care is separate.'],
    pt:['Por caso com lâminas existentes. Colorações adicionais à parte.','Suporte de rotina por ciclo. Cuidados intensivos à parte.'],
    ms:['Setiap kes bagi slaid sedia ada. Pewarnaan tambahan dicaj berasingan.','Sokongan rutin setiap kursus. Rawatan rapi dicaj berasingan.'],
    id:['Per kasus untuk preparat yang ada. Pewarnaan tambahan ditagih terpisah.','Perawatan suportif rutin per rangkaian. Perawatan intensif ditagih terpisah.'],
  }[locale as keyof typeof billing]
  for (const row of b.medical) {
    if (!row.cny || /另计|不含|separate|excluded|not included|à parte|berasingan|terpisah/i.test(row.note)) continue
    const separate = (kind:RegExp) => b.extras?.some(x=>kind.test(x.item) && x.cny) && kind.test(row.note) && !kind.test(row.item)
    if (/切片.*复|slide review|revisão de lâminas|semakan slaid|tinjauan preparat/i.test(row.item) && separate(stains)) row.note=slides
    if (/支持治疗|supportive care|cuidados de suporte|rawatan sokongan|perawatan suportif/i.test(row.item) && separate(intensive) &&
        /疗程|per (?:treatment )?course|por ciclo|setiap kursus|per rangkaian/i.test(row.note)) row.note=routine
  }
  const domestic = a.world.routes.slice(0, 2).some(r => r.currency === 'CNY' && r.local)
  const sum = total(b.medical)
  // Older guides use a different question order. Never attach costs to
  // a question about timing or travel just because of its position.
  const faq = b.guide?.faq?.find(([question]) => feeQuestion.test(question) && !extraQuestion.test(question))
  const end = locale === 'zh' ? '。' : '.'
  const outside = a.world.routes.flatMap(row =>
    row.country && !row.local && !/^(?:中国|China|Tiongkok|Cina)$/i.test(row.country) ? [row.country.trim().toLowerCase()] : [])
  function correct(text: string) {
    if (!claimsEmpty.test(text)) return text
    const original = sentences(text)
    const parts = original.filter(s =>
      !claimsEmpty.test(s) || (!/(?:china|中国|all amounts|todos os valores|semua (?:jumlah|biaya))/i.test(s) && (
      outside.some(name => name && s.toLowerCase().includes(name)) ||
      /(?:other countries|outside China|其他国家|其他地区|outros países|negara lain|\b(?:US|UK|USA)\b|alternative (?:figures|amounts|prices)|备选金额)/i.test(s))))
    if (parts.length === original.length) return text
    const kept = parts.join(locale==='zh'?'':' ')
    // Keep the estimate/quote distinction without duplicating the same
    // warning when removing an obsolete display placeholder.
    if (kept && original.some(line=>!parts.includes(line) && line.includes('—'))) return kept
    return appendOnce(kept,l.priced)
  }
  a.world.warning = a.world.warning?.replace(/listed separately below/gi, 'listed separately')
  if (domestic) {
    a.world.warning = correct(a.world.warning)
    if (a.team.advancedAnswer) a.team.advancedAnswer=correct(a.team.advancedAnswer)
    if (b.costAdvice) b.costAdvice=correct(b.costAdvice)
    if (Array.isArray(a.world.interpretation)) a.world.interpretation = a.world.interpretation.map(correct)
  }
  if (b.alternativeNote && !b.alternativeCny) {
    // Retain the reason a different procedure cannot be priced, without
    // directing readers to a dash when the view displays a text label.
    b.alternativeNote=b.alternativeNote
      .replace(/Total price is — because ([a-z])/gi,(_,letter:string)=>letter.toUpperCase())
      .replace(/ and the full course total is —\./gi,'.')
      .replace(/，故总价留空/g,'')
      .trim()
  }
  if (locale==='zh') for(const row of b.living??[])
    row.note=row.note.replace(/(未住宿|无住宿)则为—/g,'$1则不计住宿费')
  if (sum && faq && claimsEmpty.test(faq[1])) {
    const answer = correct(faq[1])
    const items = b.medical.map(r => r.item).join(locale === 'zh' ? '、' : ' · ')
    faq[1] = answer === l.priced ? appendOnce(answer, items + end, 380) : answer
  }
  // A switch to an excluded intervention requires a new quote. A
  // conversion is not a unit charge that can be added to this procedure.
  const conversions = (b.extras ?? []).filter(r =>
    /^(?:改为|改做|转为|转换为|conversion to|switch to|conversão para|mudança para|peralihan ke|pertukaran kepada)/i.test(r.item) &&
    /不在本|不属于|不含在本|excluded from this|outside this|fora (?:deste|do)|tidak termasuk/i.test(r.note))
  if (conversions.length) {
    b.extras = b.extras!.filter(row => !conversions.includes(row))
    b.reminders = b.reminders.filter(s => !conversions.some(r => s.includes(r.item + ' + ')))
    for (const pair of b.guide?.faq ?? []) {
      if (!extraQuestion.test(pair[0]) || !conversions.some(r => pair[1].toLowerCase().includes(r.item.toLowerCase()))) continue
      const items = b.extras.map(r => r.item).join(locale === 'zh' ? '、' : ' · ')
      const answer = l.change + ' ' + items + end
      pair[1] = items && answer.length <= 380 ? answer : l.variable
    }
  }
  alignExpenseAdvice(b,locale as keyof typeof billing)
  for (const row of b.medical) {
    if (reference.test(row.note) && /差异|差额|difference|diferença|selisih|perbezaan/i.test(row.note))
      row.note = appendOnce(row.note, l.tariff)
    const includesQuantity = /(?:\d+|[一二两三四五六七八九十]+)个?(?:周期|月|疗程|次)|\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve)[ -](?:cycles?|months?|sessions?|courses?|fractions?)\b/i.test(row.item)
    if (includesQuantity && row.note.includes(l.quantity)) row.note = row.note.replace(l.quantity, '').trim()
    if (row.cny && !includesQuantity && units.test(row.note) && !count.test(row.note) && !/一个完整|一个常规|一套|一次|一个疗程|一疗程/.test(row.note) &&
        /(?:周期|数次|多次|疗程|several|regimen|cycles|applications|sessões|ciclos|beberapa|siklus|kitaran)/i.test(row.note))
      row.note = appendOnce(row.note, l.quantity)
  }
  for (const row of b.extras ?? []) {
    if (units.test(row.item + ' ' + row.note) && /额外|追加|超出|extra |additional |adicionais|tambahan/i.test(row.item) && !count.test(row.note))
      row.note = appendOnce(row.note, l.threshold)
  }
  if (assessment.test(b.alternative) && !assessment.test(b.standard) && /不含|排除|without|no |exclude|sem |tidak termasuk|tanpa/i.test(b.standard + ' ' + b.standardNote)) {
    for (const h of a.team.hospitals) {
      if (visitComparison.test(h.reason)) h.reason = l.reason
    }
  }
  alignAnswers(a, locale as keyof typeof billing, faq)
  alignEpisodeCopy(a, locale as keyof typeof billing)
  alignStageCopy(a,locale as keyof typeof billing)
  alignAssessmentAndCourse(b,locale)
  alignVisitGuidance(a,locale as keyof typeof billing)
}

// If there is one assessment and one distinct treatment course, preserve the
// two answers even when the alternative is a different radiation modality.
// Never back out an assessment value from a package or a partially priced bill.
function alignAssessmentAndCourse(b:Report['budget'],locale:string) {
  if(b.medical.length!==2 || budgetScope(b)!=='treatment' || b.schedule?.reviewOnly || b.schedule?.planningOnly)return
  const rows=b.medical.filter(row=>/评估|第二诊疗意见|assessment|second opinion|avaliação|penilaian|evaluasi/i.test(row.item))
  const course=b.medical.find(row=>!rows.includes(row) && /疗程|course of treatment|treatment course|ciclo de tratamento|kursus rawatan|rangkaian pengobatan/i.test(row.item))
  const exam=rows[0],estimate=total(b.medical)
  if(!estimate || !exam?.cny || rows.length!==1 || !course?.cny ||
    /复查|治疗后|随访|术后|疗程|after|post[- ]|follow.up|após|selepas|setelah/i.test(exam.item) ||
    [exam,course].some(row=>row.billing && row.billing!=='separate') ||
    /包括评估|已含.{0,6}评估|含评估|includes? (?:the )?assessment|inclui (?:a )?avaliação|termasuk (?:penilaian|evaluasi)/i.test(course.note??''))return
  const money=(values:number[])=>'CNY '+[...new Set(values.map(n=>n.toLocaleString('en-US')))].join('–')
  const assessmentFee=money(exam.cny),combined=money(estimate)
  b.planComparison=({
      zh: `仅做评估预计 ${assessmentFee}。若医生确认适合常规方案，评估和疗程合计预计 ${combined}，已包含评估费。`,
      en: `Assessment alone is estimated at ${assessmentFee}. If your doctor confirms that the standard option is suitable, the course including assessment is estimated at ${combined}.`,
      pt: `A avaliação isolada está estimada em ${assessmentFee}. Se o médico confirmar a opção padrão, o tratamento com a avaliação incluída está estimado em ${combined}.`,
      id: `Estimasi biaya evaluasi saja adalah ${assessmentFee}. Jika dokter menyatakan pilihan standar sesuai, estimasi total pengobatan termasuk evaluasi adalah ${combined}.`,
      ms: `Anggaran kos penilaian sahaja ialah ${assessmentFee}. Jika doktor mengesahkan pilihan standard sesuai, anggaran jumlah rawatan termasuk penilaian ialah ${combined}.`,
  } as Record<string,string>)[locale]
}

// Mirror only public fields from the current team. Replacements must not
// inherit the former institution's location, contact or recommendation.
export function syncSiteSummary(report: GeneratedReport) {
  const sites=report.aning?.team?.hospitals
  if (report.hospitals && Array.isArray(sites)) {
    report.hospitals = sites.map(h => ({
      name:h.name, city:h.city, reason:h.reason, waitTime:h.wait,
      department:h.doctors?.[0]?.department, internationalPatients:h.international,
    }))
  }
}

// Keep the older, flat report fields consistent for saved links and clients
// that still read those fields. Leave any unpriced range unpriced.
export function syncBillingSummary(report: GeneratedReport) {
  const {budget, team, world} = report.aning
  const money = (r: [number,number] | null) => r ? '￥' + r.join('–￥') : '—'
  if (report.plan && Array.isArray(report.plan.breakdown)) {
    report.plan.totalCost = money(total(budget.medical))
    report.plan.breakdown = budget.medical.map(row => ({item:row.item, cost:money(row.cny)}))
  }
  for (const [i, r] of world.routes.entries()) {
    const country = report.countries?.[i]
    if (country && country.name === r.country) {
      if (r.currency) country.fee = r.local ? r.currency + ' ' + [...new Set(r.local)].join('–') + (r.visitQuote?.from ? '+' : '') : '—'
      if (r.visitQuote) {
        country.tech=r.tech
        country.wait=r.wait
        country.service=r.experience
        country.prognosis=r.outcome
      }
      if (team.timeline?.[3]) country.follow = team.timeline[3].description
    }
  }
  syncSiteSummary(report)
  if (report.plan && team.preparation?.length)
    report.plan.preparation = team.preparation.map(({title,description}) => ({title,description}))
  if(report.highlights && world.interpretation?.length) report.highlights = [...world.interpretation]
  if(report.plan?.timeline && team.timeline?.length)
    report.plan.timeline = team.timeline.map(({time,title,description})=>({time,title,description}))
  if (budget.message && report.treatment) report.treatment=budget.message
  if (budget.next && report.subtitle) report.subtitle=budget.next
  if (budget.next && report.plan?.direction) report.plan.direction=budget.next
  const primary = report.advantages?.[0]
  if (primary?.label === budget.standard) primary.value = budget.standardNote
}

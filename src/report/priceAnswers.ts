import type { GeneratedReport } from './types.js'
import { chargeCopy } from './chargeScope.js'
import { bAll, eyeReference, pathologyItem, sources } from './pricing/benchmarks.js'

type Report = GeneratedReport['aning']
const text = {
  zh:['普通切片会诊 {review}/次，免疫组化 {stain}/标本/染色（汕尾三级医院 2021 年参考价）。',
      '出院后复查','仅供转诊联系，现有专科资料不支持推荐。','请先联系对口专科。','主要支出','不含','对比相同范围的服务','两种方案分开估算。'],
  en:['Routine slide review {review}/visit, immunostain {stain}/specimen per stain (Shanwei public tertiary rates, 2021).',
      'Follow-up after discharge','Referral contact only. The specialty listed does not establish a match.','Ask for the relevant specialty team.','Main priced item','Excludes','Compare like services','The two options are priced separately.'],
  id:['Tinjauan preparat rutin {review}/kali, imunohistokimia {stain}/sampel per pewarnaan (tarif publik tersier Shanwei, 2021).',
      'Tindak lanjut setelah pulang','Hanya kontak rujukan. Spesialisasi yang tercantum belum sesuai.','Hubungi tim spesialis terkait.','Biaya utama','Belum termasuk','Bandingkan layanan setara','Kedua pilihan dihitung terpisah.'],
  ms:['Semakan slaid rutin {review}/kali, imunohistokimia {stain}/spesimen bagi setiap pewarnaan (tarif awam tertiari Shanwei, 2021).',
      'Susulan selepas discaj','Hubungan rujukan sahaja. Kepakaran yang disenaraikan belum sepadan.','Hubungi pasukan pakar berkaitan.','Kos utama','Tidak termasuk','Bandingkan perkhidmatan setara','Kedua-dua pilihan dianggarkan berasingan.'],
  pt:['Revisão simples de lâminas {review}/consulta, imuno-histoquímica {stain}/amostra por coloração (tarifa pública terciária de Shanwei, 2021).',
      'Acompanhamento após a alta','Apenas contato para encaminhamento. A especialidade indicada não confirma a adequação.','Procure a equipe da especialidade correspondente.','Principal despesa estimada','Exclui','Compare serviços equivalentes','As duas opções são orçadas separadamente.'],
}
const fee = (n:number) => 'CNY ' + n.toLocaleString('en-US')
const referralMismatch = /(?:specialty|speciality|research|focus).{0,30}(?:does not|may not|doesn’t) match|专科.{0,14}不匹配|especialidade.{0,18}não corresponde|(?:kepakaran|spesialisasi).{0,18}tidak (?:sesuai|sepadan)/i
const formats = /written (?:opinion|review).{0,75}video|书面.{0,15}视频|parecer escrito.{0,35}vídeo|(?:pendapat|ulasan) bertulis.{0,30}video|pendapat tertulis.{0,30}video/i
const homeTime = /回国|返程后|back home|return home|após o retorno|de volta|setelah pulang|selepas pulang/i
const admission = /安排住院|plan admission|admission if|internação|rencanakan rawat inap|rancang kemasukan/i

// Project the checked scope into existing copy slots only. Unmatched items never use
// a second price calculation or a historical list in place of the service.
export function alignAnswers(a:Report, lang:keyof typeof text, faq?:string[]) {
  const {budget:b, team, world:w} = a
  const [slides,home,mismatch,contact,main,excludes,compare,apart] = text[lang]
  const labels = chargeCopy[lang]
  // Old comparison cells often concatenate an empty label and an actual
  // finding. Keep the finding and preserve uncertainty for all estimates.
  if (lang === 'zh') for (const route of w.routes) {
    if (route.outcome) route.outcome = route.outcome
      .replace(/^疗效(?:证据)?待核实[：:，](?=.)/,'')
      .replace(/，疗效(?:条件)?待核实(?=。?$)/,'')
    if (!route.wait || !route.wait.includes('待核实')) continue
    const review = route.wait.match(/预审(?:约)?(?:[\d\-–]+|数)(?:天|周|个月)/)?.[0]
    if (review && /，首诊/.test(route.wait)) route.wait = review + '（非院方排期）'
    else if (/^排期待确认。预审/.test(route.wait)) {
      const steps = route.wait.slice('排期待确认。'.length).replace(/(?:均需|均)?待核实$/,'').replace(/与开期$/,'与开治')
      route.wait = '预约时询问' + steps + (steps.endsWith('时间')?'':'时间')
    }
  }
  for (const row of b.medical) {
    if (!row.cny && /^(药品覆盖范围核对|Drug coverage check)$/.test(row.item)) {
      row.item = {zh:'CAR-T制剂（如另计）',en:'CAR-T cell product (if separate)',id:'Produk sel CAR-T (jika terpisah)',ms:'Produk sel CAR-T (jika berasingan)',pt:'Produto celular CAR-T (se cobrado à parte)'}[lang]
      row.billing = 'historical'
      row.note = labels.product
    }
  }
  const scope = [b.disease,b.standard,b.standardNote].join(' ')
  if (bAll.test(scope) && a.pricing) {
    const unrelated = new Set(['whAxi','shRelma','smc','nice','qd'])
    a.pricing.records = (a.pricing.records ?? []).filter(r=>!unrelated.has(r.id))
    a.pricing.flags = (a.pricing.flags ?? []).filter(f=>!unrelated.has(f.split(':').at(-1)!))
    a.pricing.missing = (a.pricing.missing ?? []).filter(f=>!unrelated.has(f))
    b.reminders = (b.reminders ?? []).filter(t=>!/阿基仑赛|瑞基奥仑赛|axicabtagene|relmacabtagene/i.test(t))
  }
  for (const row of b.medical) {
    if (row.cny) continue
    if (pathologyItem.test(row.item) && !row.note.includes('2021') && /切片会诊|routine slide (?:consultation|review)|revisão simples de lâminas|tinjauan preparat rutin|semakan slaid rutin/i.test(row.note)) {
      const price = fee(sources.pathology.cny)
      const label = {zh:'普通切片会诊',en:'Routine slide review',id:'Tinjauan preparat rutin',ms:'Semakan slaid rutin',pt:'Revisão simples de lâminas'}
      const unit = {zh:'次',en:'visit',id:'kali',ms:'kali',pt:'consulta'}
      row.note = (lang==='zh'?'汕尾三级医院':'Shanwei')+' 2021 · '+label[lang]+' '+price+'/'+unit[lang]
    }
  }
  for (const row of b.extras ?? []) {
    if (!row.cny && pathologyItem.test(row.item) && /免疫组化|immunohisto|imuno.histo|imunohisto/i.test(row.item))
      row.note = slides.replace('{review}',fee(sources.pathology.cny)).replace('{stain}',fee(sources.pathology.stain))
  }
  if (/眼科|眼视|视力|青光眼|白内障|ophthal|eye (?:exam|visit)|glaucoma|cataract|oftalm|mata|katarak/i.test(scope) &&
      !/国际部|特需|国际门诊|private|international (?:clinic|department)|internasional|antarabangsa|internacional/i.test(scope)) {
    for (const r of [...b.medical,...(b.extras ?? [])]) {
      if (r.cny || r.billing==='included') continue
      const unit=eyeReference(r.item,lang)
      if (unit && !r.note.includes(unit)) r.note=unit
    }
  }
  const missing = b.medical.filter(r=>!r.cny).map(r=>r.item)
  const dominant = b.medical.filter(r=>r.cny).sort((a,b)=>b.cny![0]+b.cny![1]-a.cny![0]-a.cny![1])[0]
  const end = lang==='zh' ? '。' : '.'
  if (!missing.length && dominant && a.pricing?.scenarios?.length) {
    const principal = main+' · '+(dominant.chartLabel || dominant.item)
    const basis=b.medical.find(r=>r.item===dominant.item)?.note
    const answers = {
      zh:'这份预算包含哪些费用？',en:'What does the estimate include?',
      ms:'Apakah yang termasuk dalam anggaran ini?',id:'Apa yang termasuk dalam estimasi ini?',
      pt:'O que está incluído na estimativa?',
    }
    const stale=/未计价|暂缺价|费用?未定|核心照射项|其他检查要现场核实|照射按次数|只有分项|金额未定|未定价|总价.{0,5}定不了|no full price|(?:product|drug) (?:line|price|prices?).{0,32}(?:unconfirmed|unknown|not yet known|not confirmed|unavailable)|(?:unresolved|unknown) product|total.{0,12}(?:withheld|stays open)|excludes · (?:CAR|cell)|belum (?:dihitung|dikira)|sem preço|total indisponível/i
    if (b.guide?.captions && principal.length<=100) b.guide.captions[0]=principal
    if (b.costAdvice?.startsWith(main+' · ') || stale.test(b.costAdvice))
      b.costAdvice=principal+end
    const list=b.medical.map(r=>r.chartLabel||r.item).join(lang==='zh'?'、':' · ')
    for (const pair of b.guide?.faq ?? []) {
      if (stale.test(pair.join(' ')) && !/eligibility|适应证|eligible for|when should/i.test(pair[0])) {
        pair[0]=answers[lang]
        pair[1]=list.length<378 ? list+end : b.standardNote.slice(0,380)
      } else if (/largest listed component|biggest expense|drives the cost most|主要开支为/i.test(pair.join(' ')))
        pair[1]=principal+end
    }
    if (w.interpretation) w.interpretation=w.interpretation.map(s=>stale.test(s)?principal+end:s)
    if (w.warning) w.warning=w.warning.split(/(?<=[。.!?])\s*/).filter(s=>!stale.test(s)).join(lang==='zh'?'':' ')
    // A price reminder is derived from the same dose as its row. Never
    // retain a second, model-authored product identity in a pricing claim.
    const dose = a.pricing.scenarios.find(r=>r.unit==='dose')
    const productNote = dose && b.medical.find(row=>row.item===dose.item)?.note
    if (basis && b.patientReminders) b.patientReminders=b.patientReminders.map(s=>{
      if (productNote && /[a-z]+cabtagene|[一-龥]{2,5}仑赛/i.test(s) &&
          /价|price|cost|tarif|harga|biaya|custo|preço/i.test(s)) return productNote
      return stale.test(s)?basis:s
    })
    b.reminders=(b.reminders ?? []).filter(line=>!stale.test(line) &&
      !/(?:含此项的医疗合计|医疗与生活合计|合计 CNY|medical and living costs|total medical|medical total with this item|total médico|total biaya medis|jumlah kos perubatan|treatment and stay)/i.test(line))
  }
  if (missing.length && dominant) {
    const principal = main + ' · ' + (dominant.chartLabel || dominant.item)
    b.costAdvice = principal + end
    if (b.guide?.captions && principal.length <= 100) b.guide.captions[0] = principal
    const scope = excludes + ' · ' + missing.join(' · ') + end
    if (faq && scope.length <= 380 && /unknown.{0,65}total|total.{0,30}planning range|estimate covers.{0,40}product|计入总额|已含全部/i.test(faq[1])) {
      const items = b.medical.filter(i=>i.cny).map(i=>i.chartLabel || i.item).join(' · ') + end
      faq[1] = items.length + scope.length < 380 ? items + ' ' + scope : scope
    }
  }
  if (b.alternativeNote?.startsWith(labels.robot)) {
    if (faq) {
      const other = b.medical.filter(i=>i.note !== labels.included && i.cny).map(i=>i.chartLabel || i.item).join(' · ')
      const services = b.medical.find(i=>i.note === labels.included)?.item
      const answer = other && services ? [services,other].join(' · ') : labels.included
      faq[1] = answer.length <= 380 ? answer : labels.included
    }
    const robot = /机器人|rob[oóô]t/i
    w.warning = w.warning.replace(/[,;，；]\s*[^,;，；.。]{0,18}(?:机器人|rob[oóô]t)[^,;，；.。]{0,72}(?:separately|另收|另计|berasingan|terpisah|à parte)/gi,'')
    for (const pair of b.guide?.faq ?? []) {
      if (!robot.test(pair[1]) || !/extra|另计|加收|tambahan|adiciona/i.test(pair[1])) continue
      const items=(b.extras ?? []).filter(r=>!robot.test(r.item)).map(r=>r.item).join(' · ')
      if(items && items.length<380) pair[1]=items+end
    }
  }
  if (formats.test(w.interpretation?.join(' ')) && !formats.test([b.standard,b.alternative,...w.routes.map(r=>r.method)].join(' '))) {
    w.interpretation = [compare + ' · ' + b.standard, b.planComparison || apart, b.alternativeDescription || b.alternative]
  }
  for (const event of team.timeline ?? []) {
    if (!homeTime.test(event.time) || !admission.test(event.title)) continue
    const match = b.guide?.faq.find(([q])=>homeTime.test(q) || /returning home|居住地|当地随访/i.test(q))
    if (match) Object.assign(event,{title:home,description:match[1]})
  }
  for (const h of team.hospitals) {
    if (!referralMismatch.test(h.reason+' '+h.fit)) continue
    h.reason = h.choiceSummary = mismatch
    h.fit = h.highlight = contact
  }
}

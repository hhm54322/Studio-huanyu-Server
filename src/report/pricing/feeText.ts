import type { GeneratedReport } from '../types.js'
import type { Language } from './episode.js'

// Old reports embedded prices in explanations, not just in charge rows.
// Totals belong to the ledger. Keep clinical conditions, quantities and
// exclusions in the prose without importing a second bill.
const amount = /(?:[¥￥$€£]|\b(?:USD|CNY|RMB|MYR|IDR|BRL)\b|人民币)\s*[\d.,]*\d|\d\s*(?:万(?:元|(?![例人次名台]))|元|美元|美金|人民币|yuan\b|CNY\b|RMB\b|USD\b)|(?:几|数|[一二两三四五六七八九十]+)万(?:元|人民币|[。；，])/iu
const obsolete = /^\s*(?:按条件另计|Conditional extra|Tambahan bersyarat|Adicional condicional)|含此项的医疗合计|medical total with this item|total medical with|total médico com|jumlah (?:kos|biaya) (?:perubatan|medis) dengan/i
export const hasInlineAmount=(value:string)=>amount.test(value) || obsolete.test(value)
export const precisionClaim = /(?:±\s*\d+(?:\.\d+)?\s*[%％]|(?:费用|价格|预算|报价|误差|costs?|price|quote|estimate|orçamento|preço|biaya|harga|kos|caj).{0,26}(?:上下浮动|误差|精确到|accurate to|within|margem de erro|precisão de|akurasi|ketepatan)\s*\d+\s*[%％])/iu
export const unprovenPriceBasis = /(?:来自.{0,12}家医院.{0,15}收费|最终花费会落在|已经留了余量|guarantee(?:s|d)? (?:that )?your final bill|valor final garantido|jaminan (?:biaya|kos) akhir)/i
const unsupportedOutcome=/\d+(?:[,.]\d+)?\s*[%％]/
const guidance={
  zh:['把已有病理、影像和治疗记录发给我们，专业评估可据此核对适合的医院、专科和各项费用。','费用取决于最终方案、治疗次数和住院安排。','可根据病历向接诊医院核对包含项、加收条件和自费金额。','请医生结合诊断和分期解释研究结果对你的适用性。','向接诊方确认预约和治疗安排。','向医生确认两种方案的适用条件和主要风险。'],
  en:['Share your records for a specialist review of suitable centres and itemised costs.','Costs depend on the care plan, the number of sessions and any admission.','Ask for a breakdown of included services, additional charges and self-pay prices.','Ask how the study population compares with your diagnosis and stage.','Confirm appointments and treatment dates with the centre.','Ask which options fit your condition and what risks they carry.'],
  pt:['Envie seus laudos para avaliar equipes e custos por item.','Os custos variam conforme o plano, as sessões e a internação.','Confirme os serviços incluídos, os adicionais e os valores particulares com o hospital.','Pergunte como os resultados do estudo se aplicam ao seu diagnóstico e estágio.','Confirme as datas de consulta e tratamento com o centro.','Pergunte sobre indicações e riscos de cada opção.'],
  id:['Kirim catatan medis untuk meninjau pilihan rumah sakit dan rincian biaya.','Biaya bergantung pada rencana, jumlah sesi, dan rawat inap.','Konfirmasikan layanan yang termasuk, biaya tambahan, dan tarif pribadi dengan rumah sakit.','Tanyakan apakah hasil penelitian berlaku untuk diagnosis dan stadium Anda.','Konfirmasikan jadwal konsultasi dan pengobatan dengan pusat perawatan.','Tanyakan manfaat dan risiko setiap pilihan yang sesuai.'],
  ms:['Hantar rekod perubatan untuk semakan pilihan hospital dan pecahan kos.','Kos bergantung pada pelan, bilangan sesi dan kemasukan ke wad.','Sahkan perkhidmatan yang termasuk, caj tambahan dan kadar bayaran sendiri dengan hospital.','Tanya doktor sama ada hasil kajian terpakai untuk diagnosis dan tahap penyakit anda.','Sahkan tarikh temu janji dan rawatan dengan pusat rawatan.','Tanya tentang kesesuaian dan risiko setiap pilihan.'],
}
const ordinary = {
  zh:'按本次自费方案估算',en:'Estimate for this self-pay plan',pt:'Estimativa para atendimento particular',
  id:'Perkiraan biaya pribadi',ms:'Anggaran bayaran sendiri',
}
const compare = {
  zh:'比较各地费用时，先核对是否包含同一阶段的检查、治疗和复查。',
  en:'Check that each estimate covers the same tests, treatment and follow-up before comparing costs.',
  pt:'Antes de comparar custos, confirme se os mesmos exames, tratamentos e retornos estão incluídos.',
  id:'Pastikan pemeriksaan, pengobatan, dan kontrol yang dicakup sama sebelum membandingkan biaya.',
  ms:'Sebelum membandingkan kos, semak sama ada ujian, rawatan dan susulan yang sama disertakan.',
}

export function outcomeQuestion(locale:string){
  return {
    zh:'比较疗效时，先看研究对象是否与你的病情相近、随访时间是否相同。',
    en:'Compare outcomes only for patients with similar conditions and follow-up periods.',
    ms:'Bandingkan hasil bagi pesakit dengan keadaan dan tempoh susulan yang serupa.',
    id:'Bandingkan hasil pada pasien dengan kondisi dan masa tindak lanjut yang serupa.',
    pt:'Compare os resultados de pacientes com condições e períodos de acompanhamento semelhantes.',
    ru:'Сравнивайте результаты у пациентов с похожим состоянием и сроками наблюдения.',
    mn:'Ижил төстэй өвчний явцтай, хяналтын хугацаа ойролцоо өвчтөнүүдийн үр дүнг харьцуулна уу.',
  }[locale]
}

function withoutAmounts(text: string) {
  if(!hasInlineAmount(text))return text
  // Split a mixed clause only at a recognisable boundary. Decimal points
  // and grouping commas in a number are not sentence boundaries.
  const boundary=/[，,]\s*(?=(?:如|若|一旦|出现|请|建议|需|应|不含|未含|不包括|另收|不包括在内|不计入|(?:if|seek|call|contact|confirm|bring|ask|exclud\w*|not included|se|em caso|procure|confirme|não inclui|sem|jika|bila|sila|segera|hubungi|tidak termasuk|tanpa|caj tambahan)\b|(?:预算|费用|价格|总计|合计|约|费用约|预计|人民币|estimate|total|price|budget|costs?|valor|custo|harga|biaya|kos|caj)\s*[:：]?\s*[\d¥￥$]|[¥￥$€£]|(?:USD|CNY|RMB)\s*\d))/iu
  const han=/[\p{Script=Han}]/u.test(text)
  return text.split(/(?<=[。！？；;])|(?<=\.)\s+/u)
    .map(part=>{
      if(!hasInlineAmount(part))return part.trim()
      const kept=part.split(boundary).filter(x=>!hasInlineAmount(x)).join(han?'，':', ').trim()
      return kept && !/[。！？；;.!?]$/.test(kept) ? kept+(han?'。':'.') : kept
    })
    .filter(Boolean).join(han?'':' ').trim()
}

export function reconcileFeeText(
  data: GeneratedReport['aning'],
  lang: Language,
  labels: {largest: string, priced: string},
){
  const {budget:b,world,team}=data
  const end=lang==='zh'?'。':'.'
  const [next,factors,quote,outcome,wait,options]=guidance[lang]
  const top=b.medical.filter(r=>r.cny)
    .sort((a,b)=>b.cny![0]+b.cny![1]-a.cny![0]-a.cny![1])[0]
  if(b.costAdvice && (hasInlineAmount(b.costAdvice) || precisionClaim.test(b.costAdvice) || unprovenPriceBasis.test(b.costAdvice))) {
    b.costAdvice=top && b.medical.every(r=>r.cny)
      ? labels.largest+(lang==='zh'?'':' ')+top.item+end
      : labels.priced
  }
  if(b.standardNote && hasInlineAmount(b.standardNote)) {
    const rest=withoutAmounts(b.standardNote)
    b.standardNote=ordinary[lang]+end+(rest?(lang==='zh'?'':' ')+rest:'')
  }
  if(precisionClaim.test(b.next))b.next=next
  if(lang==='zh' && b.next)b.next=b.next.replace(/^报告看完之后[：:]\s*/,'')
  if(lang==='zh' && b.uncertainty)b.uncertainty=b.uncertainty.replace(/^唯一还不确定的是什么[：:]\s*/,'')
  if(team){
    if(precisionClaim.test(team.costFactors??''))team.costFactors=factors
    if(precisionClaim.test(team.quoteNote??''))team.quoteNote=quote
  }
  for(const pair of b.guide?.faq??[])if(precisionClaim.test(pair[1]) || unprovenPriceBasis.test(pair[1]))pair[1]=quote
  if(world?.warning)world.warning=withoutAmounts(world.warning) || compare[lang]
  if(world?.interpretation)world.interpretation=world.interpretation.map(line=>
    hasInlineAmount(line)?withoutAmounts(line) || compare[lang]:line)
  // A marketing example without linked studies or appointment sources is
  // not evidence of an individual's outcome, a reserved date or savings.
  const unsubstantiated=unsupportedOutcome.test(world?.warning) ||
    unsupportedOutcome.test(team?.advancedAnswer) || world?.routes?.some(r=>unsupportedOutcome.test(r.outcome))
  if(!b.scoreBasis && !data.pricing?.studySamples?.length && world?.routes && unsubstantiated){
    for(const route of world.routes){
      if(unsupportedOutcome.test(route.outcome) || /^(?:待进一步核实|待核实|to be verified)$/i.test(route.outcome)){
        route.outcome=outcome
        if(route.scores)route.scores[3]=null
      }
      if(!route.days || /不用排队|就能看上|no waiting|no queue|sem espera|tanpa (?:menunggu|antrean)/i.test(route.wait)){
        route.wait=wait
        route.days=null
        if(route.scores)route.scores[2]=null
      }
    }
    if(unsupportedOutcome.test(world.warning))world.warning=options
    if(team && unsupportedOutcome.test(team.advancedAnswer))team.advancedAnswer=options
    world.interpretation=[compare[lang],options,wait]
  }
  for(const route of world?.routes??[]){
    if(/^(?:待进一步核实|待核实|to be verified|pending verification|a verificar|menunggu verifikasi|belum disahkan)[.。]?$/i.test(route.outcome))
      route.outcome=outcomeQuestion(lang) || outcome
  }
  for(const h of team?.hospitals??[]) {
    // A case interview or a different provider's bill cannot be a quote.
    if(h.profile && hasInlineAmount(h.profile))
      h.profile=withoutAmounts(h.profile) || h.tech || h.name
  }
  for(const row of b.medical) {
    if(!row.note)continue
    row.note=row.note.replace(/北京三级普通门诊参考\s*\d+(?:\.\d+)?元[，,]?(?:其他医院与科室浮动。)?/g,'').replace(/；\s+问诊查体$/,'，含问诊查体。')
  }
}

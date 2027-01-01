import { outsideGeneralClinic } from './selfPay.js'
import type { GeneratedReport } from '../types.js'
import type { Evidence } from './catalog.js'
import { visible } from './projects.js'

type Budget = GeneratedReport['aning']['budget']
type Plan = Pick<Budget,'medical' | 'standard'> & Partial<Pick<Budget,'standardNote' | 'disease' | 'costAdvice' | 'reminders' | 'patientReminders'>>
type Sources = Pick<Evidence,'references'|'budgetBasis'>
type Language = keyof typeof wording
const vision = /眼科|视力|屈光|眼压|眼底|\bvision\b|ophthalm|optom|refra[cç]tion|\bvisão\b|\bmata\b|penglihatan/i
export const officeSheets = {
  bjVision: {
    url:'https://www.beijing.gov.cn/zhengce/zhengcefagui/202611/W020261106609020409996.doc',
    match: (s:string) => vision.test(s) && !/上海|Shanghai/i.test(s),
    verify:['眼科类','FEA01001','FEA01033'],
    zh:'北京市公立医疗机构眼科服务最高指导价，2026 年 12 月 19 日起执行。须区分检查方式、计次和眼别。',
    en:'Beijing public eye service ceilings from 19 December 2026. Match technique, billing unit and laterality.',
  },
  xhVision: {
    url:'https://www.xinhuamed.com.cn/med/wujia.html',
    match: (s:string) => vision.test(s),
    verify:['上海交通大学医学院附属新华医院','物价编码','项目名称','除外内容','单价'],
    zh:'上海新华医院普通门诊单项公示。眼压和眼底镜按单侧，其他项目按次。',
    en:'Xinhua Hospital general outpatient tariff. Pressure testing and ophthalmoscopy are per eye. Other tests are per visit.',
  },
}

// Chinese service identifiers are deliberately strings. Check name, exclusions,
// billing unit, amount and uniqueness on the SAME issuer page. Never accept a
// neighbouring line, a different lens, an extra charge or a changed heading.
const rates = {
  appointment: ['011102020010000','门诊诊查费(普通门诊)','次',25],
  acuity:      ['012403000010000','视力检查费(普通)','次',6],
  refraction:  ['012403000040000','显然验光费','次',13],
  pressure:    ['012403000050000','眼压检查费','单侧',9],
  fundus:      ['012403000210000','眼底镜检查费','单侧',13],
  slit:        ['012403000310000','裂隙灯检查费','次',9],
} as const
type Item = readonly [string,string,string,number]
export function confirmEyeSheet(doc: string) {
  return verifyTariffRows(doc,Object.values(rates))
}
export function verifyTariffRows(doc:string, required:readonly Item[]) {
  const amounts=readTariffRows(doc,required)
  return !!amounts&&required.every((row,i)=>row[3]===amounts[i])
}
export function readTariffRows(doc:string, required:readonly (readonly [string,string,string,...number[]])[]) {
  if (!required.length || new Set(required.map(([id])=>id)).size!==required.length) return false
  const items = new Map<string, string[][]>()
  const safe = doc.replace(/<(?:script|style)\b[^>]*>[\s\S]*?<\/(?:script|style)>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
  if (!officeSheets.xhVision.verify.every(t => visible(safe).replace(/\s+/g,'').includes(t))) return false
  for (const tr of safe.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const row = [...tr[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)]
      .map(x => visible(x[1]).normalize('NFKC').replace(/&nbsp;|&#160;|\s/gi,''))
    if (row[0]) items.set(row[0], [...(items.get(row[0]) ?? []), row])
  }
  const amounts:number[]=[]
  for(const [id,name,unit] of required) {
    const rows = items.get(id)
    if (rows?.length !== 1) return false
    const row = rows[0]
    if (row.length !== 5 || row[1] !== name || row[2] !== '' || row[3] !== unit ||
        !/^\d+(?:\.\d{1,2})?$/.test(row[4]) || !(Number(row[4])>0))return false
    amounts.push(Number(row[4]))
  }
  return amounts
}

const wording = {
  zh:['上海新华医院普通门诊按单眼检查举例。含一次普通门诊和表内检查，不含散瞳或治疗。','普通门诊一次。','普通视力、裂隙灯各一次，眼压和眼底镜各查一眼。','显然验光一次，含矫正视力测定。'],
  en:['One-eye example at Xinhua Hospital, Shanghai. One general visit and the listed tests, without dilation or treatment.','One general outpatient consultation.','One acuity and slit-lamp exam, pressure and ophthalmoscopy for one eye.','One manifest refraction including corrected acuity.'],
  id:['Contoh untuk satu mata di RS Xinhua, Shanghai. Satu kunjungan poli umum dan pemeriksaan yang tercantum, tanpa pelebaran pupil atau pengobatan.','Satu konsultasi rawat jalan umum.','Uji ketajaman dan lampu celah sekali, tekanan dan oftalmoskopi untuk satu mata.','Satu refraksi subjektif termasuk ketajaman terkoreksi.'],
  ms:['Contoh untuk sebelah mata di Hospital Xinhua, Shanghai. Satu lawatan ke klinik biasa dan ujian yang disenaraikan, tanpa pelebaran anak mata atau rawatan.','Satu konsultasi pesakit luar biasa.','Ujian ketajaman dan lampu celah sekali, tekanan dan oftalmoskopi untuk sebelah mata.','Satu ujian refraksi subjektif termasuk ketajaman penglihatan selepas pembetulan.'],
  pt:['Exemplo para um olho no Hospital Xinhua, em Xangai. Inclui uma consulta geral e os exames indicados, sem dilatação ou tratamento.','Uma consulta geral em ambulatório.','Um teste de acuidade e exame à lâmpada de fenda, pressão e oftalmoscopia de um olho.','Uma refração manifesta com medição da acuidade visual corrigida.'],
}
export const itemNames = [
  /^(?:(?:三级医院)?普通门诊(?:医事服务费|诊查费)|general outpatient consultation|consulta (?:geral|ambulatorial)|konsultasi (?:rawat jalan umum|pesakit luar biasa))$/i,
  /^(?:视力、眼压、裂隙灯、眼底镜检查|visual acuity, (?:eye pressure|tonometry), slit[- ]lamp (?:exam )?and ophthalmoscopy|acuidade visual, tonometria, lâmpada de fenda e oftalmoscopia|(?:ketajaman (?:visual|penglihatan)), (?:tonometri|tekanan mata), lampu celah (?:dan )?oftalmoskopi)$/i,
  /^(?:验光与矫正视力测定|显然验光|manifest refraction(?: and corrected visual acuity)?|refração manifesta|refraksi subjektif)$/i,
]
const ordinary = /普通门诊|普通部|general outpatient|ordinary department|poli umum|klinik biasa|consulta geral/i
const outOfScope = (s: string) => outsideGeneralClinic(s) || /散瞳|儿童|未成年|小儿|婴儿|双眼|两眼|双侧|专家号|医院报销|已有报价|已报价|正式报价|发票|结算单|书面报价|bilateral|both eyes|ambos|kedua|duas vistas|child|criança|anak|cyclopleg|pediatric|paediatric|siklopleg|ciclopl|invoice|quotation|cotação|sebut harga/i.test(s)
const unilateral = /右眼|左眼|单眼|一只眼|(?:left|right|one|single) eye|um olho|olho (?:direito|esquerdo)|(?:satu|sebelah) mata|mata (?:kiri|kanan)/i
export function singleEye(request: string) {
  return unilateral.test(request) && !outOfScope(request) &&
    !/(?:左眼.{0,20}右眼|右眼.{0,20}左眼|\bleft\b.*\bright\b|\bright\b.*\bleft\b|kiri.*kanan|kanan.*kiri|esquerd[oa].*direit[oa]|direit[oa].*esquerd[oa])/i.test(request)
}
const institution = /医院|中心|诊所|门诊部|眼科院|[医眼]院|协和|同仁|北大|\b(?:hospitals?|clinics?|centres?|centers?|klinik|rumah sakit|clínica)\b/i
const specificSite = /北京|上海|天津|重庆|[一-龥]{2,5}(?:省|市)|广州|深圳|杭州|南京|成都|武汉|长沙|Beijing|Shanghai|Guangzhou|Shenzhen|Hangzhou|Nanjing|Chengdu|Wuhan/i
export function hasOtherSite(need: string) {
  return institution.test(need) || specificSite.test(need)
}
export function needsOfficeSheet(raw: unknown, chief?: string | null) {
  const r = raw as GeneratedReport | undefined
  const b = r?.aning?.budget
  return !!b && (['xhVision','bjVision'].includes(r.aning.pricing?.budgetBasis?.source ?? '') ||
    (!!b.medical?.some(row => itemNames.some(m => m.test(row.item))) &&
      unilateral.test(chief || r.need || '') && vision.test([b.standard,chief || r.need].join(' '))))
}
export function currentReference(ref: {url:string; checkedAt:string; digest:string}, url: string) {
  const age = Date.now() - Date.parse(ref.checkedAt)
  return ref.url === url && /^[a-f0-9]{64}$/i.test(ref.digest) && age >= 0
}

// One complete outpatient scenario. Eligibility requires the patient's own
// unilateral request, an ordinary channel and precisely the same three rows.
// An eye symptom alone does not select tests or a provider.
export function applyVisitSheet(b: Plan, locale: string, e?: Sources, need = '') {
  const repeat=e?.budgetBasis?.source==='xhVision'
  if (assignVisitSheet(b,locale,e,need)) return true
  if (!repeat || !e || !Object.hasOwn(wording,locale))return false
  // All three rows are one posted visit. When the source expires or the
  // side, facility or services change, none of its components can roll over.
  const terms=wording[locale as Language]
  const instruction={
    zh:'请向接诊眼科确认检查眼别、验光方式和需要加做的项目。',
    en:'Ask the eye clinic which eye needs testing, how refraction is done and which additional tests are needed.',
    id:'Tanyakan mata yang perlu diperiksa, jenis pemeriksaan refraksi dan tes tambahan pada klinik mata.',
    ms:'Semak mata yang perlu diperiksa, kaedah pembiasan dan ujian tambahan dengan klinik mata.',
    pt:'Confirme com a clínica qual olho será examinado, o tipo de refração e os exames adicionais.',
  }[locale as Language]
  for(const row of b.medical)if(terms.includes(row.note) || itemNames.some(re=>re.test(row.item))){
    row.cny=null
    row.note=instruction
  }
  for(const field of ['standardNote','costAdvice'] as const)if(b[field]===terms[0])b[field]=instruction
  for(const list of [b.reminders,b.patientReminders])if(list?.[0]===terms[0])list[0]=instruction
  e.budgetBasis={kind:'partial'}
  return true
}
function assignVisitSheet(b: Plan, locale: string, e?: Sources, need = '') {
  if (!Object.hasOwn(wording,locale) || !e || !need || b.medical.length !== 3) return false
  const terms = wording[locale as Language]
  const step = b.standardNote ?? ''
  const repeat = e.budgetBasis?.source === 'xhVision'
  const requested = need.replace(/上海(?:交通大学医学院附属)?新华医院|(?:Shanghai )?Xinhua Hospital/gi,'')
  const target = b.standard + ' ' + (repeat ? '' : step) + ' ' + need
  if (!singleEye(need) || !vision.test(target) || hasOtherSite(requested) ||
      !repeat && (!ordinary.test(step) || specificSite.test(step) || !b.medical.some(r => !r.cny) || institution.test(step.replace(/公立(?:三级)?医院|public (?:tertiary )?hospital|klinik biasa|hospital (?:público|awam)|rumah sakit (?:umum|pemerintah)/gi,''))) ||
      outOfScope(target) || /OCT|MRI|X[- ]?ray|造影|影像|眼底照相|眼底摄影|视野|angiogr|photogra|visual field/i.test(b.medical.map(r=>r.item+' '+r.note).join(' '))) return false
  if (!repeat && b.medical.some(row =>
      outOfScope(row.item + ' ' + row.note) ||
      (row.cny && !/北京三级医院普通门诊|北京市(?:三级医院|公立医疗机构)|北京普通门诊|北京.*公示|北京.*公开|示例/.test(row.note)))) return false
  const rows = itemNames.map(test=>b.medical.filter(r=>test.test(r.item.trim())))
  if (rows.some(v=>v.length !== 1 || v[0].billing && v[0].billing !== 'separate')) return false
  const doc = e.references?.find(r => r.id === 'xhVision' && currentReference(r,officeSheets.xhVision.url))
  if (!doc) return false
  const amounts = [rates.appointment[3], rates.acuity[3]+rates.slit[3]+rates.pressure[3]+rates.fundus[3], rates.refraction[3]]
  for (const [i,[row]] of rows.entries()) {
    row.cny = [amounts[i],amounts[i]]
    row.note = terms[i+1]
    row.billing = 'separate'
  }
  e.budgetBasis = { kind:'posted', source:doc.id, checkedAt:doc.checkedAt, digest:doc.digest }
  if (locale === 'zh') rows[0][0].item = '普通门诊诊查费'
  b.standardNote = terms[0]
  if (b.costAdvice && /北京|Beijing|公示|tariff/i.test(b.costAdvice)) b.costAdvice = terms[0]
  if (b.reminders) b.reminders[0] = terms[0]
  if (b.patientReminders) b.patientReminders[0] = terms[0]
  return true
}

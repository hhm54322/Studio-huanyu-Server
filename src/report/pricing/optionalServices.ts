import { serviceRates } from './unitLabels.js'
import type { GeneratedReport } from '../types.js'

type Line = GeneratedReport['aning']['budget']['medical'][number]
type Code = keyof typeof serviceRates | 'cbc' | 'ct'
const dental=/牙|义齿|齿科|种植修复|口腔|dent(?:al|ure|ário)|tooth|teeth|gigi|odont|dente|all.on.[46]/i
const joint=/关节置换|全膝|全髋|(?:knee|hip) (?:joint )?(?:replacement|arthroplasty)|arthroplast|artroplast|penggantian.{0,16}(?:panggul|lutut|pinggul)/i
const spine=/腰椎|脊柱|椎间盘|spinal|spine|lombar|lumbar|lumbal|tulang belakang/i
const lung=/肺癌|肺部|肺叶|肺切除|\blung\b|lobectom|lobektomi|paru|pulmão|pulmonar/i
const liver=/肝癌|肝细胞|肝切除|liver|hepato|hati|fígado/i
const breast=/乳腺|乳房|breast|mastectom|mastektomi|payudara|mama\b/i
const pancreas=/胰腺|胰十二指肠|pancrea|pâncreas|pankreas/i
const colon=/结肠|直肠|colorectal|colon |cólon|colorretal|kolorektal|usus besar/i
const prostate=/前列腺|prostat|próstata/i
const nasopharynx=/鼻咽|nasophary|nasofarin/i
const eye=/眼科|视力|角膜|眼底|白内障|cataract|ophthalm|ocular|retina|glaucoma|katarak|mata\b|visão|oftalm/i
const cell=/CAR[\s‑–-]?T\b|嵌合抗原受体/i
const specificDrug=/\d+(?:[.,]\d+)?\s*(?:mg\b|ml\b|mcg\b|毫克|毫升|片|支|瓶)|(?:mab|nib|platin|taxel|zumabe|rubicin|arabine|abine|cristine|phosphamide)\b|单抗|替尼|铂|紫杉醇|霉素|阿糖胞苷|长春新碱|环磷酰胺|口服|oral (?:chemo|therapy)/i
const bAll=/\bB[- ‑]?(?:cell )?ALL\b|急性[ＢB]淋巴|B细胞急性淋巴|LLA[- ]B\b|ALL sel B/i
const product=/细胞制剂|CAR[\s‑–-]?T.{0,15}(?:制剂|药品|product|produk|produto)|(?:produto|produk).{0,15}CAR[\s‑–-]?T/i
const imaging=/影像|扫描|imaging|scan[s]?\b|pencitraan|pengimejan|imagem/i
const tests=/化验|检验|检查|血检|tests?|laborat|lab work|ujian|pemeriksaan|exames/i
const follow=/复查|复诊|follow[- ]?up|controle|kontrol|susulan|retorno|seguimento/i
const temporary=/临时|过渡|temporary|interim|sementara|provis[oó]ri/i
const adjust=/调改|调整|adjustment|ajuste|penyesuaian|pelarasan/i
const reline=/重衬|reline|relining|pelapisan (?:semula|ulang)|reembasamento/i
const crown=/冠|crown|mahkota|korona|coroa/i
const denture=/义齿|假牙|denture|gigi (?:palsu|tiruan)|prótese (?:parcial|removível|dentária)/i
const added=/额外|补充|增加|加做|追加|additional|added|extra|updated|tambahan|complementar|adiciona/i
const complication=/并发症|并发处理|complication|komplikasi|complicaç/i
const systemic=/系统治疗|全身治疗|systemic|sistemi[kc]|sistêmic/i
const targeted=/靶向|targeted|bersasar|terarah|terapi target|terapia.alvo/i
const hormonal=/内分泌|激素治疗|endocrin|hormon|endócrin/i
const chemo=/化疗|chemotherap|kemoterapi|quimioterapia/i
const radio=/放疗|放化疗|radiother|radiot[eh]rap|radioterapi|IMRT/i
const privateRoom=/单人间|单间病房|private room|single room|kamar (?:pribadi|tunggal)|bilik (?:persendirian|seorang)|quarto privativo/i

// A change of product or the source of an already budgeted medicine is not
// a second dose. A generic contingency cannot duplicate a priced service.
export function coveredOption(row:Line, medical:Line[],extras:Line[]) {
  if (row.cny) return false
  if (medical.some(r=>r.cny && product.test(r.item))) {
    if (/^(?:donor[- ]derived or alternative product|alternative (?:cell )?product|供者来源或替代制剂|替代细胞制剂|produk (?:penderma atau )?alternatif|produto (?:de doador ou )?alternativo)$/i.test(row.item)) return true
    if (cell.test(row.item) && /院外|另行结算|purchase channel|outside pharmacy|farmácia externa|apotek luar|farmasi luar/i.test(row.item) &&
        !/抗感染|抗菌|支持药|supportive|antibiotic/i.test(row.item+row.note)) return true
  }
  return /植骨评估预备金|bone graft assessment reserve|reserva para avaliação de enxerto|(?:cadangan|rizab).{0,24}(?:cangkok|cantuman)/i.test(row.item) &&
    medical.some(r=>r.cny && /CBCT|锥形束/i.test(r.item)) &&
    extras.some(r=>r!==row && r.cny && /植骨|bone graft|enxerto|cangkok|cantuman/i.test(r.item))
}

// Resolve the charge and its clinical context together. Return undefined
// for other units and [] when a substitution would be incompatible.
export function serviceCodes(item:string, context:string, note:string):Code[] | undefined {
  const both=item+' '+context
  if (/套餐|打包|固定总额|per course|per cycle|full course|package|pacote|pakej|paket|全疗程|全周期|全套检查/i.test(item)) return []
  if (/增强|with contrast|com contraste|dengan kontras|contrast-enhanced|磁共振|MRI|PET[- /]MRI|造影剂|基因测序|透析|dialysis|sequencing/i.test(item)) return []
  if (/植骨|骨增量|引导骨再生|上颌窦提升|sinus (?:lift|augmentation)|bone graft|aumento ósseo|enxerto ósseo|elevação.{0,16}seio|(?:cangkok|cantuman) tulang|pengangkatan sinus/i.test(item) && dental.test(both)) {
    if (/评估|备用金|预备金|assessment|reserve|avaliação|penilaian|evaluasi|block graft|自体块状|内提升|internal lift/i.test(item)) return []
    const codes:Code[]=[]
    if (/^(?:植骨|口腔内简单植骨)|简单植骨|dental bone graft|simple (?:oral )?bone graft|enxerto ósseo|(?:cangkok|cantuman) tulang|bone grafting/i.test(item) &&
        !/复杂|重度|complex|severe/i.test(item)) codes.push('simpleGraft')
    if (/上颌窦(?:外)?提升|sinus (?:lift|augmentation)|elevação.{0,16}seio|pengangkatan sinus/i.test(item)) codes.push('sinus')
    return codes
  }
  if (/穿颧|zygomatic implant|implan zigoma|implante zigomático/i.test(item)) return ['zygoma']
  if (/牙周基础治疗|基础牙周治疗|periodontal (?:care|therapy|treatment)|(?:terapi|rawatan|tratamento) periodontal/i.test(item)) return ['scaling','rootPlaning']
  if (/阻生牙|impacted tooth|gigi (?:impaksi|terimpak)|dente incluso/i.test(item))
    return /残根|root remnant|akar gigi|raiz residual/i.test(item) ? ['impacted','complexExtraction'] : ['impacted']
  if (/拔除无法保留牙|磨牙拔除|molar extraction|(?:pencabutan|cabutan) gigi geraham|extração de molar/i.test(item)) return ['molar']
  if (dental.test(both) && (temporary.test(item)||reline.test(item)||denture.test(item)||adjust.test(item))) {
    const out:Code[]=[]
    if (follow.test(item)) out.push('checkup')
    if (adjust.test(item) && !reline.test(item)) out.push('adjust')
    else {
      if (denture.test(item) && temporary.test(item)) out.push('denture')
      if (crown.test(item) && temporary.test(item)) out.push('singleCrown')
      if (reline.test(item)) out.push('reline')
      if (!out.length && temporary.test(item) && /修复|restora|restorasi|restaura/i.test(item)) out.push('temporary')
    }
    if (out.length) return out
  }
  if (eye.test(both)) {
    if (/OCT|视野检查|visual field|lapang pandang|medan penglihatan|campimetria/i.test(item) && !/冠脉|coronary|angio|OCTA/i.test(item)) {
      const out:Code[]=[]
      if (/OCT/i.test(item)) out.push('oct')
      if (/视野|visual field|lapang pandang|medan penglihatan|campimetria/i.test(item)) out.push('field')
      return out
    }
    if (/角膜|corneal|kornea|córnea/i.test(item)) {
      const out:Code[]=[]
      if (/内皮镜|specular|spekular|especular/i.test(item)) out.push('endothelium')
      if (/地形图|topogra/i.test(item)) out.push('cornea')
      if (out.length) return out
    }
    if (/眼部B超|眼球超声|ocular ultrasound|USG mata|ultrabunyi mata|ultrassom ocular/i.test(item)) return ['eyeUS']
    if (/荧光造影|荧光血管造影|fluorescein|fluoresein|fluoresce[ní]/i.test(item)) return ['angiogram']
    if (/抽血化验等全身筛查|血糖测定|glucose test|glicemia|glukosa/i.test(item)) return ['glucose']
    if (/视网膜激光|retinal laser|laser retina|laser da retina/i.test(item) ||
        (/additional eye procedure|额外眼科操作|prosedur mata tambahan|procedimento ocular adicional/i.test(item) && /retin|视网膜/i.test(note))) return ['retina']
  }
  if (/院外康复|院外运动疗法|出院后康复|康复治疗|outpatient rehabilitation|rehabilitation after discharge|outpatient exercise therapy|rehabilitasi rawat jalan|pemulihan selepas discaj|reabilitação (?:ambulatorial|após a alta)/i.test(item) && !/心脏|肺康复|言语|神经|cardiac|pulmonary|speech/i.test(both)) return ['therapy']
  if (privateRoom.test(item) && /升级|差价|upgrade|selisih|beza|naik taraf|diferença/i.test(item)) return ['room']
  if (/髋臼垫块|acetabular augment|augmentasi asetabulum|reforço acetabular|dysplasia.{0,20}(?:implant|reconstruction)|displasia.{0,22}(?:implan|re[ck]onstru)|发育不良.{0,10}(?:重建|假体)/i.test(item) &&
      /髋|hip\b|panggul|pinggul|quadril/i.test(context)) return ['augment']
  if (complication.test(item)) {
    if (joint.test(context) && /翻修|二次|revision|revisi|semakan|revisão/i.test(item+' '+note)) return ['revision']
    if (lung.test(context) && /lobectom|lobektomi|肺叶切除/i.test(context)) return ['chestDrain']
    if (liver.test(context) && /reinterven|再干预|再次手术/i.test(item)) return ['abscess']
    if (spine.test(context)) return /再(?:次)?手术|revision|reopera|reinterven/i.test(item)?['spinalRemoval']:['dressing']
  }
  if (/普通病房住院|普通病房床位|standard ward bed|general ward stay|bangsal biasa|wad biasa|leito de enfermaria/i.test(item)) return ['bed']
  if (/重症监护|\bICU\b|\bUTI\b|intensive care|rawatan rapi|perawatan intensif|cuidados intensivos/i.test(item)) {
    if (/器官支持|生命支持|呼吸机|life support|ventilat|sokongan hayat|bantuan hidup|suporte de vida/i.test(item)) return ['intensive','ventilation']
    if (/^intensive care if required$|^ICU$|重症监护床位|ICU bed|katil ICU|tempat tidur ICU|leito de UTI/i.test(item)) return ['intensive']
  }
  if (/额外PET[- /]?CT|(?:additional|extra|repeat) PET[- /]?CT|PET[- /]?CT (?:tambahan|adicional)/i.test(item) && !/PSMA|延迟|delayed|brain|脑部/i.test(item+' '+note)) return ['pet']
  if (/移植评估|transplant evaluation|transplant workup|avaliação para transplante|evaluasi transplantasi|penilaian pemindahan/i.test(item) && /异基因|allogeneic|alogen|alogên|HLA/i.test(item)) return ['typing']
  if (cell.test(both)) {
    // An explicitly named bridge regimen or another vial strength cannot
    // take the generic example's price. Exact catalog names are resolved
    // before reaching this free-text matcher.
    if (specificDrug.test((item+' '+note).replace(/托珠单抗|tocilizumab/gi,''))) return []
    if (/托珠单抗|tocilizumab/i.test(item) && /CRS|细胞因子|cytokine|sitokin|citocina/i.test(item+' '+note)) return ['tocilizumab']
    if (/桥接|bridging|terapi (?:jembatan|penghubung)|rawatan penghubung|terapia de ponte/i.test(item) && bAll.test(context)) return ['vincristine']
    if (/eligibility baseline|准入检查|基线检查|ujian kelayakan|tes kelayakan|exames de elegibilidade/i.test(item)) return ['cbc','glucose']
    if (/院外购药与特药|specialty drugs|obat khusus|ubat khusus|medicamentos especiais/i.test(item) && /抗感染|antifungal|antifúngic|antijamur|antikulat/i.test(note)) return ['fluconazole']
  }
  if (/额外照射|增加照射|extra sessions|additional fractions|frações adicionais|sesi tambahan|pecahan tambahan/i.test(item) && /调强|IMRT/i.test(context)) return ['imrt']
  if (/treatment planning assessment|治疗计划评估|放疗计划设计|avaliação do planejamento|penilaian perancangan|evaluasi perencanaan/i.test(item) && /proton|放疗|质子|radioter|radiother|ependymom|室管膜瘤/i.test(context+' '+note)) return /assessment|评估|avaliação|penilaian|evaluasi/i.test(item)?['planningReview']:['plan']
  if (specificDrug.test(item+' '+note)) return []
  if (chemo.test(item) && nasopharynx.test(context)) return ['cisplatin','infusion']
  if (prostate.test(context) && hormonal.test(item)) return ['goserelin']
  if (pancreas.test(context) && chemo.test(item)) return ['gemcitabine','infusion']
  if (colon.test(context) && /分子检测|molecular test|teste molecular|ujian molekul|tes molekuler/i.test(item) && targeted.test(item)) return ['kras','bevacizumab','tislelizumab']
  if (breast.test(context)) {
    if (radio.test(item) && chemo.test(item)) return ['imrt','cyclophosphamide']
    if (targeted.test(item) && hormonal.test(item)) return ['trastuzumab','letrozole']
    if (systemic.test(item)) return targeted.test(item)?['trastuzumab','cyclophosphamide']:['cyclophosphamide']
  }
  if (lung.test(context) && !/(?<!非)小细胞肺癌|(?<!non[ -])small[ -]cell lung cancer|\bSCLC\b/i.test(context)) {
    if (/术后特药|ubat khusus|obat khusus|specialty drug|medicamento especial/i.test(item)) return ['osimertinib']
    if (systemic.test(item)) return ['pemetrexed']
  }
  if (liver.test(context) && systemic.test(item)) return ['sorafenib']
  if (added.test(item) && /分期|staging|estadiamento|stadium|tahap/i.test(item) && lung.test(context)) return ['ct']
  if (imaging.test(item) && (tests.test(item)||follow.test(item)) && !/PET|biops|活检|内镜|endoscop|超声|ultrasound/i.test(item)) {
    if (dental.test(context)) return follow.test(item)?['checkup','panorama']:['panorama','cbc']
    if (added.test(item)) return ['ct','cbc']
  }
  if (/^exames complementares$|^补充检查$|^additional tests(?: ordered at assessment)?$|^ujian tambahan$|^pemeriksaan tambahan$/i.test(item)) {
    if (cell.test(context)) return ['marrow']
    if (/软骨肉瘤|chondrosarcoma|condrossarcoma|kondrosarkoma/i.test(context)) return ['ct']
  }
}

// Names available to the writer are a vocabulary, never a checklist of
// services to add. No drug selection, dosage or patient data is in this list.
export function optionalVocabulary(query:string,locale:string) {
  if (!['zh','en','id','ms','pt'].includes(locale)) return
  const keys=new Set<keyof typeof serviceRates>()
  const include=(test:RegExp,...items:(keyof typeof serviceRates)[])=>{
    if(test.test(query)) for(const k of items)keys.add(k)
  }
  include(dental,'simpleGraft','sinus','scaling','impacted','adjust','reline','singleCrown','panorama')
  include(eye,'oct','field','cornea','endothelium','eyeUS','angiogram')
  include(joint,'therapy','revision','room')
  include(spine,'spinalRemoval','therapy')
  include(cell,'intensive','ventilation','typing','marrow')
  include(radio,'planningReview','imrt')
  include(chemo,'infusion')
  if (!keys.size) return
  return [...keys].map(k=>serviceRates[k].name[locale as keyof typeof serviceRates[typeof k]['name']])
}

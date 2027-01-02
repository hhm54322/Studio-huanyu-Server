import {productOnly} from './conditionalServices.js'
import {hasCourseReceipt} from './internationalCart.js'
import type { GeneratedReport } from '../types.js'
import { evaluationOnly } from '../comparisonScope.js'
import { visitOption } from '../serviceScope.js'
import { cart as cellTherapy } from './projects.js'
import { productItem } from './benchmarks.js'
import { type Episode, type Language, type EpisodeEvidence, replaceNotes } from './episode.js'

// A treatment subtotal is not the price of the patient's first assessment.
// Use only independent assessment lines from this same episode. Keep the
// entire treatment breakdown, including all unknown mandatory charges.
const review=/评估|复核|复诊意见|会诊|第二诊疗意见|second opinion|assess|evaluation|consultation|avaliaç|consulta|parecer|penilaian|evaluasi|konsultasi|semakan/i
const quotedAlternative=/对比|比较|两种治疗|替代治疗|移植|不同方案|备选方案|alternativ[ea]|other (?:option|therapy)|pilihan lain|transplant|transplante|pemindahan|versus|\bvs\b|compare|alternative (?:procedure|treatment)|transplant cost|comparar|perbandingan|bandingkan/i
const initial=/初诊|适用性|适应证|靶点|复发确认|基线|专科评估|分期|复核|病理|会诊|器官功能|治疗前|前评估|再评估|入院前|specialist|pre[- ]?(?:review|treatment)|eligibility|baseline|avaliação (?:inicial|de elegibilidade)|triagem|consulta inicial|penilaian (?:awal|kelayakan)|evaluasi (?:awal|kelayakan)|konsultasi awal/i
const notReview=/术中|术后|采集|回输后|输注后|出院|治疗后|随访|复查|疗程中|术后|疗效评估与复查|供者|配型|细胞制备|清淋|化疗|桥接|并发症|住院|after |post[- ]|discharge|inpatient|surgery|surgical procedure|donor|infusion and|apheresis|collection|chemotherapy|bridging|follow[- ]?up|tratamento e |após|pós-|alta hospitalar|alta médica|internação|coleta|aférese|kemoterap|selepas|setelah|pulang|susulan|tindak lanjut|rawat inap|pengumpulan/i
const qualifiedProduct=/细胞制剂|细胞产品|(?:CAR[\s‑–-]?T|^)(?:制剂|药品|产品费|药费)|药品覆盖范围|倍诺达|奕凯达|纳基奥仑赛|源瑞达|Carteyva|Yescarta|CNCT[- ]?19|HICARA|(?:relma|axi|puzo|equ|zevor)[- ]?cel|[a-z]+cabtagene|阿基仑赛|瑞基奥仑赛|cell product|axicabtagene|relmacabtagene|produto celular|produk sel/i
const previousCheck=/^(?:药品覆盖范围核对|Drug coverage check)$/i
const variant=/仅在另计|另计|if separate|jika berasingan|jika terpisah|se cobrado à parte|specified brand/i
const manufactured=/制备|制造|manufactur|produção|pembuatan|pengeluaran/i
const releaseStep=/制剂(?:的)?(?:制备|放行)|(?:产品|药品)(?:的)?(?:制备|放行)|(?:cell |car[\s‑-]?t )?product (?:preparation|release|manufactur)|(?:preparation|release) of (?:the )?(?:car[\s‑-]?t )?(?:cell )?product|(?:preparo|preparação|liberação) do produto|(?:penyiapan|pelepasan|penyediaan) produk/i
const productAndRelease={
  zh:'CAR-T细胞制剂及其制备和放行',
  en:'CAR-T cell product, preparation and release',
  id:'Produk sel CAR-T, penyiapan dan pelepasan produk',
  ms:'Produk sel CAR-T, penyediaan dan pelepasan produk',
  pt:'Produto celular CAR-T, preparo e liberação do produto',
}
const supplied=/核心药品|含(?:制剂|药品|细胞产品)|includes? (?:the )?(?:cell product|drug)|inclui o produto|termasuk produk/i
const additional=/另计|不含|未含|不包括|不另|não inclui|tidak termasuk|exclud|not included/i
// The description sits immediately above the price. A list of clinical
// steps from the full course would imply that they are all in the subtotal.
const eligibility={
  zh:'仅在接诊中心复核病理和既往治疗、确认适合接受 CAR-T 后考虑此方案。',
  en:'This option depends on a specialist review of your pathology and treatment history to confirm eligibility for CAR-T.',
  pt:'Esta opção depende da análise do laudo anatomopatológico e do histórico de tratamento para confirmar a indicação de CAR-T.',
  id:'Tim spesialis perlu meninjau hasil patologi dan riwayat pengobatan untuk memastikan apakah CAR-T sesuai untuk Anda.',
  ms:'Pasukan pakar perlu menyemak keputusan patologi dan sejarah rawatan untuk menentukan sama ada CAR-T sesuai untuk anda.',
}
const describesPackage=/含(?:制剂|细胞|产品|制备|采集|药品)|包括|涵盖|全包|整套|打包|\b(?:includ(?:es?|ing)|covers?|covering|assumes?|all-inclusive|full course|integra|inclui|incluindo|abrange|cobre|pacote|mencakup|termasuk|meliputi|merangkumi|pake[jt])\b/i
const copy={
  zh:{
    review:'治疗前评估项目',assess:'只计上述评估项目，不含治疗。', separate:'如果先来做评估，可以按列出的检查和会诊准备预算。医生看过资料后，再决定是否安排治疗。',
    product:'CAR-T细胞制剂',combined:'CAR-T制剂与制备质控',item:'请按适应证、具体产品和一人份自费价向接诊中心询价，核对是否已含制备和质控。',
    decision:'先让接诊中心复核病理和治疗记录，确认适用产品及自费价是否已含制备和质控。',
    limit:'小计不含细胞制剂。接诊中心需根据病理和治疗记录确认适用产品与自费价。',
    subtotal:'已列费用不含制剂',conditions:'制剂的价格会影响整体预算。可以先请接诊中心根据病理和治疗记录，确认适合哪种产品、报价包括哪些服务。',
  },
  en:{
    review:'Listed pre-treatment assessment',assess:'The listed assessment items exclude treatment.',separate:'If your first trip is for an assessment, use the estimate for the listed tests and consultations. You can discuss treatment after the specialist reviews your records.',
    product:'CAR-T cell product',combined:'CAR-T product, manufacturing and quality control',item:'Ask the centre for the eligible product and self-pay price of one dose, including whether manufacturing and quality control are covered.',
    decision:'Ask the centre to review your pathology and treatment history, confirm the eligible product and check whether its price already includes manufacturing.',
    limit:'The self-pay subtotal excludes the cell product. Its price depends on eligibility and the product confirmed by the treating centre.',
    subtotal:'Excludes the cell product',conditions:'The choice of cell product affects the total cost. Ask the centre which product is suitable based on your records and what its price covers.',
  },
  id:{
    review:'Evaluasi sebelum terapi saja',assess:'Hanya evaluasi yang tercantum, tanpa pengobatan.',separate:'Biaya evaluasi sudah tercantum dalam rincian terapi. Jangan ditambahkan lagi. Subtotal bukan biaya satu rangkaian lengkap.',
    product:'Produk sel CAR-T',combined:'Produk CAR-T, pembuatan dan kendali mutu',item:'Tanyakan produk yang sesuai, harga pribadi satu dosis, serta cakupan pembuatan dan kendali mutu.',
    decision:'Minta pusat terapi meninjau patologi dan riwayat perawatan, lalu memisahkan biaya produk, pembuatan dan rumah sakit.',
    limit:'Subtotal biaya pribadi tidak mencakup produk sel. Harga bergantung pada kelayakan dan produk yang dikonfirmasi pusat terapi.',
    subtotal:'Belum termasuk produk sel',conditions:'Pisahkan biaya evaluasi, produk dan rumah sakit. Pastikan pembuatan hanya dihitung sekali.',
  },
  ms:{
    review:'Penilaian sebelum rawatan sahaja',assess:'Hanya penilaian yang disenaraikan, tanpa rawatan.',separate:'Caj penilaian sudah disenaraikan dalam pecahan rawatan. Jangan tambah lagi. Subjumlah bukan harga kursus lengkap.',
    product:'Produk sel CAR-T',combined:'Produk CAR-T, pengeluaran dan kawalan mutu',item:'Tanya produk yang sesuai, harga bayaran sendiri bagi satu dos dan sama ada pengeluaran serta kawalan mutu termasuk.',
    decision:'Minta pusat rawatan menyemak patologi dan sejarah rawatan, kemudian asingkan caj produk, pengeluaran dan hospital.',
    limit:'Subjumlah bayaran sendiri tidak termasuk produk sel. Harga bergantung pada kelayakan dan produk yang disahkan pusat rawatan.',
    subtotal:'Tidak termasuk produk sel',conditions:'Asingkan caj penilaian, produk dan hospital. Pastikan pengeluaran dikira sekali sahaja.',
  },
  pt:{
    review:'Apenas avaliação prévia',assess:'Inclui apenas os itens de avaliação indicados, sem tratamento.',separate:'A avaliação já consta no detalhamento do tratamento. Não some novamente. O subtotal não corresponde ao ciclo completo.',
    product:'Produto celular CAR-T',combined:'Produto CAR-T, fabricação e controle de qualidade',item:'Peça ao centro o produto indicado e o preço particular de uma dose. Verifique se a fabricação e o controle de qualidade estão incluídos.',
    decision:'Peça a revisão da patologia e dos tratamentos anteriores. Confirme separadamente os custos do produto, da fabricação e do hospital.',
    limit:'O subtotal particular exclui o produto celular. O preço depende da elegibilidade e do produto confirmado pelo centro.',
    subtotal:'Não inclui o produto celular',conditions:'Separe os custos da avaliação, do produto e do hospital. Verifique se a fabricação foi considerada uma única vez.',
  },
}

const isProduct=(name:string)=>!separateService.test(name)&&(qualifiedProduct.test(name)||productItem.test(name)||previousCheck.test(name)) &&
  !/评估|筛查|检测|随访|复核|testing|monitoring|screening|assessment|avaliação|penilaian|evaluasi/i.test(name)
const separateService=/(?:不含|未含|不包括|不包含)\s*(?:CAR[\s‐‑–-]?T\s*)?(?:药品|药费|细胞产品|细胞制剂|制剂)|(?:药品|药费|细胞产品|制剂)(?:费用)?另计|仅收取.{0,10}服务费|exclud(?:es?|ing) (?:the )?(?:CAR[\s‐‑–-]?T )?(?:cell product|drug|product)|product (?:is )?(?:excluded|billed separately|not included)|não inclui o produto|tanpa produk/i
// A product of unknown price cannot be subtracted from an all-in amount.
// Preserve separately priced services and their original units.
const bundle=/整包|一揽子|全包|打包|套餐|全程|疗程总费|治疗总费|all[- ]in(?:clusive)?\b|package|bundled|full course|complete treatment|total treatment|pacote|paket|pakej/iu
function unresolvedBundle(item:string,note:string){
  return bundle.test(item)&&!separateService.test(item+' '+note)&&
    (cellTherapy.test(item)||cellDelivery.test(item)||supplied.test(note))
}
const collection=/采集|单采|apheresis|collection|coleta|aférese|pengumpulan|pengambilan/i
const collectionAndProduct={
  zh:'细胞采集、制备与CAR-T制剂',en:'Collection, manufacturing and CAR-T cell product',
  ms:'Pengumpulan, pengeluaran dan produk sel CAR-T',id:'Pengumpulan, pembuatan, dan produk sel CAR-T',
  pt:'Coleta, fabricação e produto celular CAR-T',
}
const cellDelivery=/制备|回输|输注|infusion|manufactur|infusão|fabricação|infus|pembuatan|pengeluaran/i

// A price in the model response, an insurance ceiling, a brand, or another
// patient's drug listing cannot establish the receiving centre's cash price.
// Both the generator and the archive call this same gate.
export function ensureCellProduct(b:Pick<Episode,'standard'|'medical'>,locale:string){
  if(!Object.hasOwn(copy,locale) || !cellTherapy.test(b.standard) || evaluationOnly(b.standard))return false
  const t=copy[locale as Language]
  const ambiguous=b.medical.filter(r=>unresolvedBundle(r.item,r.note))
  if(ambiguous.length){
    const named=b.medical.find(r=>isProduct(r.item))??ambiguous[0]
    b.medical=b.medical.filter(r=>r===named||!ambiguous.includes(r))
    named.item=t.product
    delete named.chartLabel
  }
  const rows=b.medical.filter(r=>isProduct(r.item))
  const delivery=b.medical.find(r=>cellDelivery.test(r.item) && !/评估|咨询|assessment|consultation|review|avaliação|evaluasi|penilaian/i.test(r.item))
  if(!rows.length && !delivery)return false
  if(!rows.length && delivery){
    if(b.medical.length>=12 || manufactured.test(delivery.item) && supplied.test(delivery.note) && !additional.test(delivery.note)){
      delivery.item=manufactured.test(delivery.item)?t.combined:delivery.item+' + '+t.product
      delete delivery.chartLabel
      rows.push(delivery)
    }else{
      const row={item:t.product,cny:null,note:t.item}
      b.medical.push(row)
      rows.push(row)
    }
  }
  for(const row of rows){
    // A heading like "product preparation and release" could imply that
    // the medicine itself is included elsewhere in the displayed subtotal.
    if(releaseStep.test(row.item) && /放行|release|liberação|pelepasan/i.test(row.item) &&
        /制备|preparation|preparo|preparação|penyiapan|penyediaan/i.test(row.item) && !collection.test(row.item) &&
        !/回输|输注|住院|infusi|inpatient|hospitali|infusão|internação|rawat inap|kemasukan/i.test(row.item)){
      row.item=productAndRelease[locale as Language]
      delete row.chartLabel
    }
    row.cny=null
    row.billing='historical'
    row.note=t.item
  }
  return true
}

// An inseparable conditional bundle may also have contained a required
// service. Name every omission. Do not label that subtotal a complete course.
function subtotalNotice(b:Episode,lang:Language) {
  const t=copy[lang]
  const missing=b.medical.filter(r=>!r.cny)
  if(missing.length===1 && missing[0].item===t.product)return t.limit
  const names=new Intl.ListFormat(lang,{type:'conjunction',style:'long'}).format(missing.map(r=>r.item))
  const label={
    zh:'小计不含'+names+'。请向接诊中心核对这些项目的自费金额。',
    en:'The subtotal excludes '+names+'. Ask the treating centre for the self-pay prices of these items.',
    pt:'O subtotal não inclui '+names+'. Confirme os valores particulares com o centro responsável.',
    id:'Subtotal tidak mencakup '+names+'. Tanyakan biaya pribadi untuk layanan tersebut kepada pusat perawatan.',
    ms:'Jumlah kecil ini tidak termasuk '+names+'. Sahkan caj bayaran sendiri dengan pusat rawatan.',
  }[lang]
  return label.length<=1040?label:{
    zh:'小计仅含表中有金额的项目，不含细胞制剂。请逐项向接诊中心核对未列金额的项目。',
    en:'Only priced items count towards the subtotal. Ask the treating centre for the product and the other unpriced items.',
    pt:'O subtotal considera apenas os itens com preço. Confirme o preço do produto e dos demais itens com o centro.',
    id:'Subtotal hanya mencakup item dengan harga. Konfirmasikan biaya produk dan item lainnya kepada pusat perawatan.',
    ms:'Jumlah kecil hanya merangkumi item yang mempunyai harga. Sahkan caj produk dan item lain dengan pusat rawatan.',
  }[lang]
}

// Only a separately itemised, complete group of pre-treatment assessments
// can have a budget of its own. Keep the original treatment subtotal and
// unresolved service. A single registration or test is not an assessment.
function partialTreatment(b:Episode,lang:Language,need:string){
  const missing=b.medical.filter(row=>!row.cny)
  if(!missing.length || !b.medical.some(r=>r.cny) || missing.some(r=>r.billing==='included' || r.billing==='conditional' || r.billing==='bundlable'))return false
  const treatment=/治疗|手术|放疗|放化疗|imrt|surgery|therapy|treatment|cirurgia|terapia|tratamento|operasi|terapi|pembedahan|rawatan/i.test(b.standard)
  if(!treatment&&!missing.some(r=>/影像|扫描|磁共振|MRI|CT|imaging|scan/i.test(r.item)))return false
  // Plan inclusions can reflect all proposed care. The note immediately
  // above the subtotal must instead describe the services actually priced.
  const original=b.standardNote || ''
  if(lang==='zh'){
    const office=original.match(/^(?:按)?(?:国际门诊|公立(?:三级|三甲)?医院普通部|国际患者)(?:全额)?自费估算/)?.[0]
    const channel=office || (/普通部/.test(b.standard)?'按公立医院普通部自费估算':'')
    const omitted=missing.map(r=>r.item)
    for(const clause of original.split(/[。；;]/)){
      if(!/^\s*(?:不含|排除|不包括|另计)/.test(clause))continue
      const services = clause.trim().replace(/^(?:不含|排除|不包括|另计)/,'')
        .replace(/(?:[，\s]+)(?:不是院方报价|非正式报价|本次预算按明细分项计费).*$/u,'')
      for(const item of services.split('、')){
        const key=item.trim()
        if(key && !omitted.some(name=>name.includes(key)))omitted.push(key)
      }
    }
    if(!original.includes('小计不含'+omitted.join('、')))
      b.standardNote=(channel?channel+'，':'')+'小计不含'+omitted.join('、')+'。'
    if(missing.some(r=>/照射/.test(r.item)) && /完整\s*IMRT/i.test(b.standard)){
      b.standard=b.standard.replace(/完整\s*IMRT/gi,'IMRT')
        .replace(/（[^（）]*未假定分期[^（）]*非正式估算）/g,'')
    }
  }else if(lang==='en'){
    const exclusions=original.split(/[;]|\.\s/).filter(s=>/^\s*(?:excludes?\b|not included\b)/i.test(s))
    const omitted=new Intl.ListFormat(lang,{type:'conjunction'}).format(missing.map(r=>r.item))
    b.standardNote='The subtotal excludes '+omitted+'.'+(exclusions.length?' '+exclusions.join('. ').replace(/\.$/,'')+'.':'')
  }
  const updated=original!==b.standardNote
  const previous=b.alternativeCny
  if(previous && (lang==='zh'||lang==='en') && missing.some(r=>/靶向药|免疫治疗药|免疫巩固|化疗药|targeted (?:medicine|drug)|immunotherapy drug|chemotherapy drug/i.test(r.item))&&
    /靶向药|免疫治疗药|免疫巩固|化疗药|targeted (?:medicine|drug)|immunotherapy drug|chemotherapy drug/i.test(
      (b.alternativeNote||'').split(/不含|不包括|另计|excludes?|not included/i)[0])&&
    !/(?:\d+|一|两)\s*(?:个?月|周期|次|盒|支|剂|(?:doses?|months?|cycles?|packs?)\b)/i.test(b.alternativeNote)){
    b.alternativeCny=null
    b.alternativeBasis='variable'
    b.alternativeNote=lang==='zh'?'确认药名、规格、用量及治疗次数后，可以向医院核对这项方案的自费预算。':
      'Ask for the self-pay estimate after the team confirms the medicine, strength, amount and number of treatments.'
  }
  return treatment&&assessmentBudget(b,lang,need)||updated||previous!==b.alternativeCny
}

function assessmentBudget(b:Episode,lang:Language,need:string) {
  if(b.alternativeCny || evaluationOnly(b.standard) || quotedAlternative.test(need) ||
     (b.alternative && need.includes(b.alternative)) ||
     (/放化疗|chemoradi/i.test(b.alternative) && /放化疗|chemoradi/i.test(need)) ||
     (/手术|切除|surg|resection/i.test(b.alternative) && !/手术|切除|surg|resection/i.test(b.standard) && /手术|切除|surg|resection/i.test(need)) ||
     /(?:质子|重离子|粒子放疗|质子重离子|对照|另一个|另一种|proton|carbon[ -]ion|instead of|rather than|second option)/i.test(need))return false
  const diagnostic=/门诊初诊|专科初诊|病理|分期(?:影像|评估|与)|(?:鼻咽|头颈|颈部).{0,8}MRI|EBV[ -]?DNA|基线化验|initial consultation|pathology|staging|baseline (?:tests|labs?)|histopatolog|estadiamento|stadium|penentuan tahap/i
  const bundled=/已含在|含于|已计入|套餐|包价|并入|[一二两]者选一|included in|bundled|package|incluído em|termasuk dalam/i
  const later=/治疗后|术后|照射期间|术中|治疗期间|治疗中|post[- ]?(?:op|treatment)|follow[- ]?up|after (?:treatment|surgery)/i
  const group=b.medical.filter(row=>diagnostic.test(row.item) && !later.test(row.item))
  if(group.length<2 || group.length===b.medical.length ||
      !group.some(row=>/病理|patholog|patolog/i.test(row.item)) ||
      !group.some(row=>/分期|MRI|estadiamento|staging|stadium|penentuan tahap/i.test(row.item)) ||
      group.some(r=>!r.cny || r.cny[0]<=0 || r.cny[1]<r.cny[0] || r.billing && r.billing!=='separate' ||
        /化疗|照射|手术费|住院|给药|surgery|chemotherapy|inpatient/i.test(r.item) ||
        bundled.test(r.note||'')) || new Set(group.map(r=>r.item)).size!==group.length)return false
  return useAssessment(b,lang,group)
}

function useAssessment(b:Episode,lang:Language,rows:Episode['medical']){
  const t=copy[lang]
  const names=rows.map(r=>r.item).join(lang==='zh'?'、':', ')
  if(names.length>600)return false
  b.alternative=t.review
  b.alternativeCny=rows.reduce<[number,number]>(([x,y],r)=>[x+r.cny![0],y+r.cny![1]],[0,0])
  b.alternativeBasis='independent'
  b.alternativeDescription=t.assess
  b.alternativeNote=names+(lang==='zh'?'。':'. ')
  b.planComparison=t.separate
  return true
}

// A standalone drug line can be a quote for a supply, a cycle or one
// defined course. Do not treat a unit tariff or an unassigned duration
// as an episode total. A follow-up interval never supplies the quantity.
const systemicDrug = /^(?:(?:同步|辅助|术前|术后|巩固|口服|新辅助|维持|联合|初始|起始|首阶段))*(?:化疗|免疫(?:治疗)?|靶向(?:治疗)?|内分泌(?:治疗)?|抗肿瘤)(?:起始|初始|首次|首阶段)?(?:用药|药品|药物|药费|药)|^(?:(?:initial|starting|first|adjuvant|oral|concurrent|systemic|maintenance|induction|neoadjuvant) )*(?:chemotherapy|immunotherapy|(?:targeted|hormon(?:e|al)|endocrine)(?: therapy)?) (?:drug|medication|medicine|tablet)s?\b/i
const assignedSupply = /(?:(?:首|[一二两三四五六七八九十\d]+)\s*个?\s*(?:周期|月|年|周|疗程|天|日|次|片|盒|支|剂|瓶))(?![的后]?(?:复查|随访|一查|住院|监测))|按年用药|\b(?:first|one|two|three|four|five|six|seven|eight|nine|ten|twelve|\d+)[ -](?:cycles?|months?|courses?|weeks?|days?|years?|doses?|vials?|tablets?|packs?)\b(?![ -]+(?:of )?(?:review|follow[- ]?up|monitoring|interval|hospital stay))/i
function includedInOneCourse(b: Pick<Episode,'standardNote'>, item: string) {
  if (!b.standardNote || !item.trim()) return false
  const full = /(?:完整|一(?:个)?|本次|上述)(?:放化疗|放疗|用药|治疗)?疗程|\b(?:one (?:complete |full )?|a (?:complete |single |full )|the (?:assumed |planned |entire ))(?:radiotherapy |treatment |chemo(?:radio)?therapy )?course\b/i
  if (!full.test(b.standardNote)) return false
  const token = item.toLowerCase().trim()
  return b.standardNote.split(/[。;；]|\.(?!\d)/).some(part =>
    /(?:包含|包括|涵盖|含有|计入|includes?|covers?)\b|包含|包括|涵盖|计入/i.test(part) &&
    !/不含|另计|未(?:包括|计入)|不包括|exclud|not included|separate charge/i.test(part) &&
    part.toLowerCase().includes(token))
}

export function unassignedDrugAmount(row: Episode['medical'][number], bill?: Pick<Episode,'standardNote'>) {
  if (!row.cny || row.billing === 'included' || row.billing === 'conditional' ||
      !systemicDrug.test(row.item) || /复查|检测|化验|测试|评估|咨询|随访|monitoring|test|review|assessment|consultation/i.test(row.item)) return false
  if (bill && includedInOneCourse(bill,row.item) &&
      !/另计|另收|分开计费|charged separately|per (?:the )?cycle|per dose/i.test(row.note)) return false
  // A unit price, "initial supply" or "priced by cycle" does not
  // establish the quantity in this estimate. Look for positive evidence.
  const detail = [row.item,row.note].flatMap(s=>s.split(/[，。；,;]|\.(?!\d)/))
  return !detail.some(s => !/随访|复查|住院|常见|通常|可能|例如|每隔|follow[- ]?up|recheck|monitor|usually|typical|hospital stay|example|every /i.test(s) &&
    assignedSupply.test(s))
}

function itemiseMedication(b: Episode, lang: Language) {
  if (lang !== 'zh' && lang !== 'en') return false
  let changed = false
  for (const row of b.medical) {
    if (!unassignedDrugAmount(row)) continue
    if (!unassignedDrugAmount(row,b)) {
      row.note = lang === 'zh'
        ? '按本次计划中的一个疗程估算，实际费用取决于药物和剂量。'
        : 'Estimated for the planned course. The medicine and dose affect the cost.'
      changed = true
      continue
    }
    row.cny = null
    row.note = lang === 'zh'
      ? '请肿瘤科确认药物、每次用量和治疗次数，再向药房核对这段治疗的自费药费。'
      : 'Ask the oncologist about the medicine, dose and number of cycles, then check the self-pay drug cost for that period.'
    changed = true
  }
  return changed
}

export function reconcileStages(b:Episode,lang:Language,e:EpisodeEvidence|undefined,need:string){
  if(hasCourseReceipt(b,e,lang))return false
  const t=copy[lang]
  let changed=false
  if(cellTherapy.test(b.alternative) && !visitOption(b.alternative) && b.alternativeCny){
    b.alternativeCny=null
    delete b.alternativeBasis
    b.alternativeNote=t.decision
    changed=true
  }
  if(ensureCellProduct(b,lang)){
    const missing=b.medical.find(r=>!r.cny && isProduct(r.item))
    if(missing){
      // The product is mandatory, even if an older estimate listed it as
      // optional. A second dose or an outside-purchase channel is distinct.
      if(b.extras) b.extras=b.extras.filter(row=>!productOnly.test(row.item.trim()))
      if(lang==='en')for(const notes of [b.reminders,b.patientReminders]){
        if(!notes)continue
        for(let i=0;i<Math.min(notes.length,3);i++)notes[i]=notes[i]
          .replace(/complications beyond the listed reserve/gi,'complication treatment')
          .replace(/two scenario totals must not be added/gi,'the visit estimate covers assessment only')
      }
      // One all-inclusive product already covers manufacture. A prior artificial
      // "coverage check" is not a second payable dose. Neither is a separate
      // hospital handling charge evidence of a product price.
      const ambiguous=b.medical.filter(r=>r!==missing && manufactured.test(r.item) &&
        !separateService.test(r.note) && !/评估|咨询|assessment only|consultation/i.test(r.item))
      if(ambiguous.length){
        b.medical=b.medical.filter(r=>!ambiguous.includes(r))
        missing.item=ambiguous.some(r=>collection.test(r.item))?collectionAndProduct[lang]:t.combined
        delete missing.chartLabel
      }else if(previousCheck.test(missing.item) || variant.test(missing.item))missing.item=t.product
      missing.note=t.item
      missing.billing='historical'
      const channel = b.standardNote.match(/^(?:按)?公立三级医院(?:血液科)?普通部(?:全额)?自费(?:模型)?估算|^Public tertiary hospital general department, full self-pay|^Self-pay international-channel estimate/i)?.[0]
      const scope=subtotalNotice(b,lang)
      if(!b.standardDescription || describesPackage.test(b.standardDescription))b.standardDescription=eligibility[lang]
      b.standardNote=channel?channel+(lang==='zh'?'。':'. ')+scope:scope
      b.costAdvice=t.decision
      replaceNotes(b,t.conditions)
      if(e)e.budgetBasis={kind:'partial',source:'product-required'}
      changed=true
    }
  }
  if (!cellTherapy.test(b.standard)) {
    const medicationChanged = !e?.budgetBasis?.source && itemiseMedication(b,lang)
    return partialTreatment(b,lang,need) || medicationChanged || changed
  }
  if(!need || !review.test(need) || quotedAlternative.test(need) || !b.medical.some(r=>!r.cny) ||
      !b.medical.some(r=>r.cny && !visitOption(r.item)) || evaluationOnly(b.standard))return changed
  if(b.alternative!==t.review && /(?:transplant|移植|transplante|替代治疗|other treatment|trial|临床试验|临床研究|免疫治疗|放化疗|terapi lain)/i.test(need))return changed
  if(b.alternative!==t.review && b.alternativeCny && visitOption(b.alternative) &&
     !/含制剂|含回输|including (?:the )?(?:infusion|cell product)/i.test(b.alternativeNote) &&
     !/替代|替代治疗|其他方案|second treatment|different treatment|alternative (?:drug|therapy)/i.test(b.alternative))return changed
  const rows=b.medical.filter(r=>initial.test(r.item) && !notReview.test(r.item) &&
    !/HLA|供者|donor|doador|penderma|出院前|输注后|回输后|after infusion|post[- ]infusion/i.test(r.item+' '+r.note) && r.billing!=='conditional' && r.billing!=='included')
  if(!rows.length || rows.some(r=>!r.cny || r.billing==='bundlable'))return changed
  return useAssessment(b,lang,rows) || changed
}
export function alignStageCopy(a:GeneratedReport['aning'],lang:Language){
  const b=a.budget
  if(hasCourseReceipt(b,a.pricing,lang)){
    if(b.guide?.captions)b.guide.captions[0]=lang==='zh'?'包含制剂和两次住院的医疗费':'Cell product and medical care for both admissions'
    return
  }
  const t=copy[lang]
  if(a.pricing?.budgetBasis?.source!=='product-required')return
  b.costAdvice=t.decision
  if(b.guide?.captions)b.guide.captions[0]=b.medical.filter(row=>!row.cny).length>1 ?
    {zh:'不含制剂等未列价项目',en:'Excludes the product and other unpriced items',
      pt:'Sem o produto e os demais itens sem preço',id:'Tanpa produk dan item lain tanpa harga',
      ms:'Tidak termasuk produk dan item lain tanpa harga'}[lang] : t.subtotal
  if(b.alternative===t.review)b.planComparison=t.separate
  for(const qa of b.guide?.faq??[]){
    if(/^(?:费用估价|这份估价|how reliable|what does (?:this|the) estimate include)/i.test(qa[0]))qa[1]=subtotalNotice(b,lang)
  }
}

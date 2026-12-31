import {productOnly} from './conditionalServices.js'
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
const qualifiedProduct=/细胞制剂|细胞产品|(?:CAR[\s‑–-]?T|^)(?:制剂|药品|产品费|药费)|药品覆盖范围|阿基仑赛|瑞基奥仑赛|cell product|axicabtagene|relmacabtagene|produto celular|produk sel/i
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
    review:'治疗前评估项目',assess:'只计上述评估项目，不含治疗。', separate:'如果这次只想了解是否适合治疗，先看治疗前评估的费用。医疗费小计已含这部分评估。',
    product:'CAR-T细胞制剂',combined:'CAR-T制剂与制备质控',item:'请按适应证、具体产品和一人份自费价向接诊中心询价，核对是否已含制备和质控。',
    decision:'先让接诊中心复核病理和治疗记录，确认适用产品及自费价是否已含制备和质控。',
    limit:'小计不含细胞制剂。接诊中心需根据病理和治疗记录确认适用产品与自费价。',
    subtotal:'已列费用不含制剂',conditions:'制剂的价格会影响整体预算。可以先请接诊中心根据病理和治疗记录，确认适合哪种产品、报价包括哪些服务。',
  },
  en:{
    review:'Listed pre-treatment assessment',assess:'The listed assessment items exclude treatment.',separate:'If you are deciding whether treatment is suitable, start with the assessment estimate. The medical subtotal already includes that assessment.',
    product:'CAR-T cell product',combined:'CAR-T product, manufacturing and quality control',item:'Ask the centre for the eligible product and self-pay price of one dose, including whether manufacturing and quality control are covered.',
    decision:'Ask the centre to review your pathology and treatment history, confirm the eligible product and check whether its price already includes manufacturing.',
    limit:'The self-pay subtotal excludes the cell product. Its price depends on eligibility and the product confirmed by the treating centre.',
    subtotal:'Excludes the cell product',conditions:'The cell product can be a major expense. Ask the centre which product is suitable based on your records and what its price covers.',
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

const isProduct=(name:string)=>(qualifiedProduct.test(name)||productItem.test(name)||previousCheck.test(name)) &&
  !/评估|筛查|检测|随访|复核|testing|monitoring|screening|assessment|avaliação|penilaian|evaluasi/i.test(name)
const separateService=/不含(?:药品|细胞产品|制剂)|仅收取.{0,10}服务费|excludes? (?:the )?(?:cell product|drug)|product (?:is )?excluded|não inclui o produto|tanpa produk/i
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

export function reconcileStages(b:Episode,lang:Language,e:EpisodeEvidence|undefined,need:string){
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
  if(!cellTherapy.test(b.standard) || !need || !review.test(need) || quotedAlternative.test(need) || !b.medical.some(r=>!r.cny) ||
      !b.medical.some(r=>r.cny && !visitOption(r.item)) || evaluationOnly(b.standard))return changed
  if(b.alternative!==t.review && /(?:transplant|移植|transplante|替代治疗|other treatment|trial|临床试验|临床研究|免疫治疗|放化疗|terapi lain)/i.test(need))return changed
  if(b.alternative!==t.review && b.alternativeCny && visitOption(b.alternative) &&
     !/含制剂|含回输|including (?:the )?(?:infusion|cell product)/i.test(b.alternativeNote) &&
     !/替代|替代治疗|其他方案|second treatment|different treatment|alternative (?:drug|therapy)/i.test(b.alternative))return changed
  const rows=b.medical.filter(r=>initial.test(r.item) && !notReview.test(r.item) &&
    !/HLA|供者|donor|doador|penderma|出院前|输注后|回输后|after infusion|post[- ]infusion/i.test(r.item+' '+r.note) && r.billing!=='conditional' && r.billing!=='included')
  if(!rows.length || rows.some(r=>!r.cny || r.billing==='bundlable'))return changed
  const names=rows.map(r=>r.item).join(lang==='zh'?'、':', ')
  if(names.length>600)return changed
  b.alternative=t.review
  b.alternativeCny=rows.reduce<[number,number]>(([x,y],r)=>[x+r.cny![0],y+r.cny![1]],[0,0])
  b.alternativeBasis='independent'
  b.alternativeDescription=t.assess
  b.alternativeNote=names+(lang==='zh'?'。':'. ')+t.assess
  b.planComparison=t.separate
  return true
}
export function alignStageCopy(a:GeneratedReport['aning'],lang:Language){
  const b=a.budget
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

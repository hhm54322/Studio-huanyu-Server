import { test } from 'node:test'
import assert from 'node:assert/strict'
import { total } from './aningBudget.js'
import { alignBundleScope, billing, reconcileBillingNotes } from './billingNotes.js'
import { reconcileScenarios } from './priceScenarios.js'
import { assessmentRequested, sectionConflict, separateVisitAndTreatment, treatmentBudgetRequested } from './serviceScope.js'
import type { GeneratedReport } from './types.js'

type Range = [number,number] | null
const row = (item: string, note = '', cny: Range = [100,200]) => ({item,note,cny})
function fixture() {
  return {
    budget: {
      standard: 'Outpatient consultation', standardNote: 'Review only',
      alternative: 'Additional assessment', alternativeDescription: '', alternativeNote: 'If indicated',
      alternativeCny: null, extras: [], reminders: [], medical: [row('Visit')], costAdvice: '',
      guide: {faq:[['When can I travel?', 'After review.'], ['What does the estimate cover?', 'The visit.']]},
    },
    world: {warning:'Confirm the quote.', interpretation:[], routes:[{local:[100,200],currency:'CNY'}]},
    team: {hospitals:[]},
  } as unknown as GeneratedReport['aning']
}

test('the itemised-charge sentence follows the reconciled bill on every read',()=>{
  for(const lang of ['zh','en'] as const){
    const b=fixture().budget
    b.medical=[{...row('Primary'),billing:'bundlable'},row('Alternative')]
    const clean=b.standardNote
    alignBundleScope(b,lang)
    assert(b.standardNote.includes(billing[lang].separate))
    b.guide!.faq[1][1]=b.standardNote
    b.medical.pop()
    alignBundleScope(b,lang)
    assert.equal(b.standardNote,clean)
    assert.equal(b.guide!.faq[1][1],clean)
    alignBundleScope(b,lang)
    assert.equal(b.standardNote,clean)
  }
})

test('narrative prices cannot reintroduce a second total or an unproven guarantee',()=>{
  for(const [lang,excluded,urgent] of [
    ['zh','不含化疗。','如突然气短，请立即就近急诊。'],
    ['en','Excludes chemotherapy.','If breathing worsens, seek care now.'],
    ['id','Tanpa kemoterapi.','Jika sesak napas, segera cari pertolongan.'],
    ['ms','Tidak termasuk kemoterapi.','Jika sesak nafas, segera dapatkan bantuan.'],
    ['pt','Sem quimioterapia.','Se houver falta de ar, procure atendimento.'],
  ] as const){
    const a=fixture(), b=a.budget
    b.costAdvice='Conditional extra · CNY 89,000'
    b.standardNote='CNY 100,200.50, '+excluded
    b.next='±10%'
    a.world.warning='CNY 2,000, '+urgent
    a.world.interpretation=['CNY 2,000. '+excluded]
    a.team.quoteNote='±10%'
    a.team.costFactors='±10%'
    reconcileBillingNotes(a,lang)
    assert.equal(a.world.warning,urgent,lang)
    assert.equal(a.world.interpretation[0],excluded,lang)
    assert.ok(b.standardNote.endsWith(excluded),lang)
    assert.doesNotMatch(JSON.stringify(a),/89,000|100,200\.50|2,000|±10|Conditional extra/)
    assert.deepEqual(total(b.medical),[100,200])
    const once=structuredClone(a)
    reconcileBillingNotes(a,lang)
    assert.deepEqual(a,once)
  }
})

test('a negated price and historical treatment are not a second budget in any locale', () => {
  for (const text of [
    '只想咨询评估费用，检查费用分开，不要治疗报价。',
    'What would review of existing records cost? List new tests separately. I am asking about assessment only, not the price of the treatment.',
    'How much is the assessment for surgery? List scans separately.',
    'She already had surgery. What would the initial review cost? Show imaging separately. We are not requesting a quote for a course of radiation.',
    'Quero apenas a avaliação. Exames à parte, não o preço do tratamento.',
    'Biaya konsultasi saja. Tes terpisah, bukan harga pengobatan.',
    'Kos penilaian sahaja. Ujian berasingan, bukan harga rawatan.',
  ]) {
    assert.equal(separateVisitAndTreatment(text),false,text)
    assert.equal(treatmentBudgetRequested(text),false,text)
    assert(assessmentRequested(text),text)
    const b = fixture().budget
    b.medical = [row('Decompression')]
    assert(sectionConflict('budget',b,text))
  }
  const dual = 'What would a consultation cost? Please give separate estimates for assessment only and surgery. I have no plan for fusion.'
  assert(separateVisitAndTreatment(dual))
  const b = fixture().budget
  b.standard = 'Decompression alone'
  b.standardNote = 'Without fusion'
  b.medical = [row('Lumbar decompression')]
  assert.equal(sectionConflict('budget', b, dual),'')
})

test('conditional and waived items stay out of the base, mandatory unpriced items remain', () => {
  const cases = [
    ['zh','仅当医院要求复查时加做','上传资料后可免收'],
    ['en','Only if the clinic arranges it','May be waived if uploads are accepted'],
    ['pt','Apenas se o hospital solicitar','Pode ser dispensada se aceitar os arquivos'],
    ['id','Hanya jika diminta dokter','Dapat dibebaskan jika diterima'],
    ['ms','Hanya apabila diminta doktor','Boleh dikecualikan jika diterima'],
  ]
  for (const [locale,condition,waiver] of cases) {
    const b = fixture().budget
    b.medical.push(row('MRI',condition),row('B',waiver),row('C','',null))
    b.extras = [row('CT')]
    assert(reconcileScenarios(b,locale))
    assert.deepEqual(b.medical.map(r => r.item), ['Visit','C'])
    assert.equal(total(b.medical),null)
    assert.equal(b.extras?.length,3)
    assert(b.extras?.[0].note.includes(billing[locale as keyof typeof billing].overlap))
    const once = structuredClone(b)
    reconcileScenarios(b,locale)
    assert.deepEqual(b,once)
  }
})

test('an unverified add-on cannot be summed, exclusions and replacements are not charged', () => {
  for (const [locale,alt,note,item] of [
    ['zh','机器人辅助手术','在常规手术基础上增加机器人使用费','机器人系统使用费'],
    ['en','Robot-assisted hip replacement','Same scenario but adds robotic assistance. Excludes implant upgrades.','Robotic assistance'],
    ['pt','Cirurgia robótica','Mesmo procedimento mais assistência robótica','Assistência robótica'],
    ['id','Operasi robotik','Prosedur yang sama ditambah bantuan robot','Bantuan robot'],
    ['ms','Pembedahan robotik','Prosedur yang sama ditambah bantuan robot','Bantuan robot'],
  ]) {
    const b=fixture().budget
    Object.assign(b,{standard:'A',alternative:alt,alternativeNote:note,alternativeCny:[64000,84000],
      medical:[row('A','',[39000,55000]),row('B','',[20000,45000])],
      extras:[row(item,'',[25000,40000]),row('Implant upgrade','',null)]})
    reconcileScenarios(b,locale)
    assert.deepEqual(b.alternativeCny,null,locale)
    const once=structuredClone(b)
    reconcileScenarios(b,locale)
    assert.deepEqual(b,once)
    b.medical[0].cny=null
    reconcileScenarios(b,locale)
    assert.equal(b.alternativeCny,null)
    b.alternativeNote='Same scenario but replaces the base procedure instead of adding a fee.'
    b.alternativeCny=[100,200]
    reconcileScenarios(b,locale)
    assert.deepEqual(b.alternativeCny,[100,200])
  }
})

test('charge notes, chart order and cost FAQ follow the ledger, without changing travel questions', () => {
  const a=fixture()
  const b=a.budget
  b.medical=[row('Consultation','',[1500,3500]),row('Files','',[800,2500]),row('Interpreter','May be bundled or charged separately.',[800,2000])]
  b.costAdvice='The largest charge is the interpreter. Ask about the visit.'
  a.world.warning='The China figures are not filled because no quote was provided. Keep the plans separate.'
  a.world.routes[0].local=total(b.medical)
  reconcileScenarios(b,'en')
  reconcileBillingNotes(a,'en')
  assert.deepEqual(total(b.medical),[3100,8000])
  assert.equal(b.costAdvice,'Ask about the visit.')
  b.medical[0].cny=[2600,3500]
  b.costAdvice='The largest charge is the interpreter. Ask about the visit.'
  reconcileBillingNotes(a,'en')
  assert.match(b.costAdvice,/Consultation\. Ask about the visit/)
  assert.ok(b.standardNote.includes(billing.en.separate))
  assert.doesNotMatch(b.standardNote,/2,300–6,000/)
  assert.equal(b.guide!.faq[1][1],'The visit.')
  assert.equal(b.guide!.faq[0][1],'After review.')
  assert.match(a.world.warning,/Keep the plans separate.*self-pay estimates/)
  assert.doesNotMatch(a.world.warning,/not filled/)
  const once=structuredClone(a)
  reconcileScenarios(b,'en')
  reconcileBillingNotes(a,'en')
  assert.deepEqual(a,once)
})

test('planning cannot use an ordinary consultation fee or inherit a treatment cap', () => {
  const b=fixture().budget
  b.alternative='Added imaging and proton planning review'
  b.alternativeNote='If needed. Beijing (2026-07-11): component cap CNY 170,000, excluding other services. Not a total quote.'
  b.extras=[row('MRI')]
  reconcileScenarios(b,'en')
  assert.equal(b.alternativeCny,null)
  assert.doesNotMatch(b.alternativeNote,/170,000/)
  assert.deepEqual(b.extras.map(r=>r.cny),[null,null])
  assert.match(b.extras[1].item,/planning/)
  assert.doesNotMatch(b.extras[1].note,/expert visit|CNY/)
  reconcileScenarios(b,'en')
  assert.equal(b.extras.length,2)
  assert.equal(b.alternativeCny,null)
  assert.doesNotMatch(b.alternativeNote,/170,000/)
})

test('unconfirmed course counts and a change of procedure do not become extra sessions or an additive conversion', () => {
  const a=fixture()
  const b=a.budget
  b.medical=[row('IMRT','Assumes 25 sessions. Illustrative billing only, 25 sessions. Difference: verify payer.'),row('Infusions','Depends on regimen and cycles.')]
  b.extras=[row('Extra applications','Per application.'),row('Conversion to surgery','Excluded from this scenario.')]
  b.guide!.faq.push(['Which extra charges?', 'Conversion to surgery.'])
  reconcileBillingNotes(a,'en')
  assert.ok(b.medical[0].note.includes(billing.en.tariff))
  assert.match(b.medical[0].note,/25 sessions/)
  assert.doesNotMatch(b.medical[0].note,/add these|public base tariffs|how many sessions/i)
  assert.match(b.medical[1].note,/how many sessions this price covers/i)
  assert.equal(b.extras.length,1)
  assert.match(b.extras[0].note,/only to sessions beyond those included/)
  assert.match(b.guide!.faq[2][1],/separate quote.*Extra applications/)
})

test('a domestic estimate cannot fill a missing foreign quote or an unpriced alternative', () => {
  const a=fixture()
  a.world.warning='Japan prices are blank. Alternative prices are not filled.'
  a.world.routes.push({...a.world.routes[0], currency:'CNY',local:null},
    {...a.world.routes[0],country:'Japan',currency:'JPY',local:null})
  reconcileBillingNotes(a,'en')
  assert.equal(a.world.warning,'Japan prices are blank. Alternative prices are not filled.')
})

test('archived bundling examples cannot become multiple unsupported treatment totals',()=>{
  const a=fixture()
  const line='This estimate assumes separate billing. If this item is already included, do not add it again. Estimated medical cost when bundled CNY 200–400.'
  const old='The total includes a separate charge for Imaging review. If already included, the estimated total is CNY 200–400.'
  a.budget.medical=[row('Consultation'),row('Initial review','Records. '+line),row('Imaging review','Images. '+line)]
  a.budget.standardNote='One visit. '+old+' '+old
  const faq=structuredClone(a.budget.guide!.faq)
  a.budget.guide!.faq[1][1]+=' '+old
  for(let i=0;i<3;i++) {
    reconcileBillingNotes(a,'en')
    assert.deepEqual(a.budget.guide!.faq,faq)
    assert.equal(a.budget.standardNote,'One visit. '+billing.en.separate)
    assert.deepEqual(a.budget.medical.slice(1).map(r=>r.note),['Records.','Images.'])
  }
})

test('a priced domestic plan cannot claim a dash in a cost explanation or a treatment answer',()=>{
  const a=fixture()
  a.world.warning='China rows are — because no quote was obtained. Review the records. Japan prices are —.'
  a.team.advancedAnswer='The current estimate is — because there is no hospital quote. Check the itemized fees.'
  a.world.routes.push({...a.world.routes[0],country:'Japan',currency:'JPY',local:null})
  reconcileBillingNotes(a,'en')
  assert.equal(a.world.warning,'Review the records. Japan prices are —.')
  assert.equal(a.team.advancedAnswer,'Check the itemized fees.')
})
test('cross-package arch ranges have no domestic alternative amount, including in the comparison',()=>{
  for(const [lang,name] of Object.entries({zh:'上颌穿颧穿翼即刻负重',en:'Zygomatic implants',ms:'Implan zigomatik',id:'Implan zigomatik',pt:'Implantes zigomáticos'})){
    const a=fixture()
    a.team.selection='影像评估后再选方案。备选约¥128,000（约$17,800）。'
    a.budget.alternative=name
    a.budget.alternativeCny=[128000,298000]
    a.world.routes.push({...a.world.routes[0],method:name,local:[128000,298000],usd:[18000,42000]})
    reconcileBillingNotes(a,lang)
    assert.equal(a.budget.alternativeCny,null)
    assert.equal(a.world.routes[1].local,null)
    assert.equal(a.world.routes[1].usd,null)
    assert.equal(a.team.selection,'影像评估后再选方案。')
    assert.deepEqual(a.world.routes[0].local,[100,200])
    a.budget.alternative='Other procedure'
    a.budget.alternativeCny=[128000,298000]
    reconcileBillingNotes(a,lang)
    assert.deepEqual(a.budget.alternativeCny,[128000,298000])
  }
})
test('arch restoration and conditional treatment are not part of the assessment subtotal',()=>{
  const a=fixture()
  a.rate=7.2
  Object.assign(a.budget,{standard:'牙科评估',alternative:'半口种植修复',medical:[
    row('口腔CBCT','按次',[800,2000]),row('牙科检查与方案','初诊',[300,800]),
    row('牙周基础治疗','按需另计',[1200,3600]),row('半口种植修复','半口All-on-6',[98000,128000]),
  ]})
  reconcileBillingNotes(a,'zh')
  assert.deepEqual(total(a.budget.medical),[1100,2800])
  assert.deepEqual(a.world.routes[0].local,[1100,2800])
  assert.deepEqual(a.world.routes[0].usd,[153,389])
  assert.equal(a.budget.extras?.[0].item,'牙周基础治疗')
  assert.equal(a.budget.extras?.[0].cny,null)
  assert.equal(a.budget.alternativeCny,null)
  const one=structuredClone(a)
  reconcileBillingNotes(a,'zh')
  assert.deepEqual(a,one)
})

test('a separate eligibility assessment remains visible alongside the course even when another technique is compared',()=>{
  for(const lang of ['zh','en','id','ms','pt']){
    const a=fixture(),b=a.budget
    b.standard='质子放疗评估与疗程情景'
    b.standardNote='自费情景，定位、计划、照射与疗程复查。'
    b.alternative='重离子放疗完整疗程'
    b.medical=[row('第二诊疗意见与可行性评估','仅评估，不含治疗。',[6500,12000]),row('质子放疗疗程情景','定位、计划和照射。',[240000,400000])]
    reconcileBillingNotes(a,lang)
    assert.match(b.planComparison!,/6,500–12,000/)
    assert.match(b.planComparison!,/246,500–412,000/)
    b.medical[1].note='已含评估和放疗。'
    b.planComparison='alternatives'
    reconcileBillingNotes(a,lang)
    assert.doesNotMatch(b.planComparison!,/6,500/)
  }
})

test('legacy rankings do not discard the adjoining question or invent a largest medical item',()=>{
  for (const [locale,copy,question] of [
    ['en','The largest likely medical costs are implants; ask whether scans cost extra.','Ask whether scans cost extra.'],
    ['en','The largest controllable medical item is imaging, so ask which scans can be reused.','Ask which scans can be reused.'],
    ['zh','这笔钱的大头在手术费；选机器人辅助时，先问清材料是否另收费。','选机器人辅助时，先问清材料是否另收费。'],
  ] as const){
    const a=fixture()
    a.budget.medical=[row('A','',[800,1000]),row('B','',[900,1400])]
    a.budget.costAdvice=copy
    reconcileBillingNotes(a,locale)
    assert.equal(a.budget.costAdvice,question)
    reconcileBillingNotes(a,locale)
    assert.equal(a.budget.costAdvice,question)
  }
})

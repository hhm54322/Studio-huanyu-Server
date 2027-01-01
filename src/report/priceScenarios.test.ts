import assert from 'node:assert/strict'
import { test } from 'node:test'
import { total } from './aningBudget.js'
import { cleanReportCopy } from './reportCopy.js'
import { distinctPaths, separateDeclaredAlternative } from './pricing/exclusivePaths.js'
import { budgetScope } from './comparisonScope.js'
import { reconcileScenarios } from './priceScenarios.js'
import { sectionConflict, separateVisitAndTreatment } from './serviceScope.js'
import type { GeneratedReport } from './types.js'

const line = (item: string, note = '', cny: [number, number] | null = [300, 800]) => ({item, note, cny})
const quote = () => ({
  standard: 'Avaliação inicial', standardNote: 'Apenas avaliação', costAdvice: 'Confirmar',
  alternative:'Avaliação adicional de viabilidade', alternativeNote:'Tratamento', alternativeCny:null,
  medical:[line('Consulta'),line('Avaliação complementar de viabilidade','Apenas acrescentado após a avaliação principal')],
  extras: [line('Exames', 'A confirmar', null)],
})

test('original request separates consultation from a conditional intervention in all five locales', () => {
  const requests = [
    '腰椎滑脱，外院片子提示 L4/5 I 度滑脱。腰痛伴间歇性腿麻一年，已尝试康复，尚未确定是否需要手术。想了解来华复核影像及门诊评估的费用。如果医生建议减压和融合内固定，手术、耗材和住院大约需要多少钱？请把仅评估和手术两种情况分开。',
    'Separate prices for assessment only and treatment if indicated.',
    'Berapa biaya konsultasi dan biaya operasi secara terpisah?',
    'Anggaran kos penilaian dan pembedahan secara berasingan.',
    'Quanto custa a avaliação? Se houver indicação, qual seria a estimativa separada para o tratamento?',
  ]
  for (const request of requests) {
    assert(separateVisitAndTreatment(request), request)
    const valid = {standard:'一次手术住院', standardNote:'假设医生确认适用，含手术费', medical:[line('手术费')], alternative:'门诊评估与复核'}
    assert.equal(sectionConflict('budget', valid, request), '')
    assert.ok(sectionConflict('budget',{...valid,alternative:'第二种手术'},request))
    assert.ok(sectionConflict('budget',{...valid,medical:[line('门诊评估')]},request))
  }
  for(const text of ['仅评估，不含手术。生活费分开。','Surgery last year. Cost of consultation only. List travel separately.', 'Jangan masukkan kos pembedahan dalam penilaian. Senaraikan kos perjalanan berasingan.'])
    assert.equal(separateVisitAndTreatment(text),false)
})

test('an independent option echoed in a bill is not part of its primary total',()=>{
  const main=[1200,1800] as [number,number], second=[1400,2900] as [number,number]
  const cases=[
    ['左侧保乳手术加前哨淋巴结活检','左侧乳房切除术加前哨淋巴结活检'],
    ['左膝全关节置换术','左膝截骨矫形术'],
    ['颈椎前路减压融合','颈椎后路椎管扩大成形'],
    ['质子放疗','调强放疗'],['根管治疗','拔牙后种植修复'],['手术甲','手术乙'],
    ['Partial nephrectomy','Radical nephrectomy'],['IMRT','Proton therapy'],['Knee replacement','Osteotomy'],
  ]
  for (const opts of cases) for (const [a,b] of [opts,[...opts].reverse()]) {
    const zh=/\p{Script=Han}/u.test(a)
    const description=zh?'，自费住院，单次手术阶段':' (self-pay admission)'
    const label=zh?'，住院手术费':', hospital stay'
    const primary=line(a+label,'',main),other=line(b+label,'',second)
    const exam=line(zh?'术前检查':'Preoperative tests','',[20,40])
    const ancillary=line(zh?'术后复查':'Follow-up','',second)
    for(const rows of [[primary,other],[other,primary]]){
      const q={...quote(),medical:[exam,...rows,ancillary],standard:a+description,alternative:b+description,
        alternativeBasis:'independent' as const,alternativeCny:second}
      assert(separateDeclaredAlternative(q),a)
      assert.deepEqual(q.medical,[exam,primary,ancillary])
      assert.deepEqual(q.alternativeCny,second)
      assert(!separateDeclaredAlternative(q))
      assert.equal(total(q.medical)![0],2620)
    }
  }
})

test('a matching amount is not proof of duplication, and a combined plan keeps its components',()=>{
  for(const [standard,alternative,other] of [
    ['保乳手术及术后全乳放疗','全乳放疗','全乳放疗'],
    ['Surgery followed by radiotherapy','Radiotherapy','Radiotherapy'],
    ['药物治疗','维持治疗六个周期','维持治疗一个周期'],
    ['左膝置换','左膝翻修','右膝翻修'],
    ['Ablation','Surgery','Surgery consultation'],
    ['假体置换','康复训练','康复训练耗材'],
  ]) {
    const q={...quote(),standard,alternative,alternativeBasis:'independent' as const,alternativeCny:[100,200] as [number,number],
      medical:[line(standard),line(other,'',[100,200])]}
    assert(!separateDeclaredAlternative(q),standard)
    assert.equal(q.medical.length,2)
  }
})

test('two exclusive treatment paths reuse only explicit common charges, not a third price or an optional service',()=>{
  const en={...quote(),standard:'One primary treatment course',standardNote:'Self-pay. Includes evaluation, one primary treatment course, and early recheck.',
    alternative:'Private service',alternativeCny:[700,900] as [number,number],extras:[],medical:[
      line('Tests','Baseline',[500,800]),
      line('Resection pathway: surgery and inpatient care','If resectable: surgery and admission.',[5000,8500]),
      line('Radiotherapy pathway: IMRT planning and delivery','If radiotherapy chosen: planning and 15 fractions.',[4000,6000]),
      line('Supportive medications','As indicated',[500,800]),line('First review','After treatment',[300,600]),
    ]}
  assert(distinctPaths(en))
  assert(reconcileScenarios(en,'en'))
  assert.deepEqual(total(en.medical),[5800,9900])
  assert.equal(budgetScope(en),'treatment')
  assert.deepEqual(en.alternativeCny,[4800,7400])
  assert.match(en.standard,/resection/i)
  assert.match(en.alternative,/IMRT/i)
  assert.match(en.alternativeNote,/15 fractions/i)
  assert.equal(distinctPaths(en),undefined)
  const again=structuredClone(en)
  reconcileScenarios(en,'en')
  assert.deepEqual(en,again)
  const zh={...quote(),standard:'两种治疗方案择一',standardNote:'两种方案均含术前检查，二选一',alternative:'其他医院',extras:[],
    medical:[line('检查费','评估两种方案',[21.30,30.25]),line('方案一：介入治疗','方案一',[4200,4800]),line('方案二：手术切除','方案二',[8600,9800])]}
  assert(reconcileScenarios(zh,'zh'))
  assert.deepEqual(total(zh.medical),[4221.30,4830.25])
  assert.deepEqual(zh.alternativeCny,[8621.30,9830.25])
  const concurrent={...quote(),standard:'Surgery followed by adjuvant radiotherapy',standardNote:'Treatment in two stages',extras:[],
    medical:[line('Surgery pathway: lumpectomy','If suitable'),line('Radiotherapy pathway: irradiation','If indicated after surgery')]}
  assert.equal(distinctPaths(concurrent),undefined)
  const different={...quote(),standard:'Two choices',standardNote:'Both options include assessment',extras:[],
    medical:[line('Outpatient review','First contact'),line('Option A: treatment at Hospital A'),line('Option B: treatment at Hospital B')]}
  reconcileScenarios(different,'en')
  assert.deepEqual(different.alternativeCny,[300,800])
  assert.doesNotMatch(different.alternativeNote,/both options include/i)
})

test('a condition on an extra procedure cannot charge it by default or suppress a base component',()=>{
  for(const [lang,name,note,extra] of [
    ['zh','术前评估','先评估，患者需要时再做增强检查','仅在另一部位有指征时加做。'],
    ['en','Vascular assessment','Includes ultrasound. MRI added only if clinically indicated.','Added only if additional vessels need treatment.'],
  ]){
    const b={...quote(),standard:name,standardNote:note,alternative:'',extras:[],medical:[line(name,note),line(lang==='en'?'Secondary branch treatment':'其他部位治疗',extra)]}
    reconcileScenarios(b,lang)
    assert.deepEqual(b.medical.map(x=>x.item),[name])
    assert.deepEqual(total(b.medical),[300,800])
  }
})

test('conditional assessment is not a treatment quote and needs its own evidence', () => {
  const b = quote()
  assert(reconcileScenarios(b,'pt'))
  assert.deepEqual(total(b.medical),[300,800])
  assert.deepEqual(b.alternativeCny,null)
  assert.equal(b.extras.length,2)
  assert.match(b.alternativeNote,/sem tratamento/)
  const once = structuredClone(b)
  reconcileScenarios(b,'pt')
  assert.deepEqual(b,once)
})

test('keep unpriced core services and do not total a variable menu of additional tests', () => {
  const b = {...quote(),standard:'Konsultasi', alternative:'Konsultasi + pemeriksaan tambahan sesuai kebutuhan',
    alternativeCny:[1000,4500] as [number,number], medical:[line('Konsultasi','',null),line('Berkas','Hanya bila diperlukan')]}
  reconcileScenarios(b,'id')
  assert.equal(total(b.medical),null)
  assert.equal(b.medical.length,1)
  assert.equal(b.alternativeCny,null)
})

test('one itemised estimate never assumes a discount for possible bundling', () => {
  const b = {...quote(),medical:[line('手术费','含手术操作，不另计耗材。'),line('内固定耗材费')]}
  reconcileScenarios(b,'zh')
  assert.match(b.medical[0].note,/分别列出操作和耗材费用/)
  assert.doesNotMatch(b.medical[0].note,/重复计费/)
  assert.doesNotMatch(b.medical[0].note,/不另计耗材/)
  assert.deepEqual(total(b.medical),[600,1600])
  b.medical = [line('Konsultasi','',[500,1500]),line('Berkas','bisa digabung ke biaya konsultasi atau dikenakan terpisah.')]
  reconcileScenarios(b,'id')
  assert.doesNotMatch(b.medical[1].note,/CNY/)
  assert.match(b.standardNote,/ditagih terpisah/)
  assert.deepEqual(total(b.medical),[800,2300])
})

test('cleanup leaves provenance, URLs, unrelated words and medical acronyms intact', () => {
  const clean = (s:string, l:string) => cleanReportCopy({need:s} as GeneratedReport,l).need
  assert.equal(clean('tertiary plus MRI https://example.com/tertiary','id'),'tingkat tersier dan MRI https://example.com/tertiary')
  assert.equal(clean('bawa kepala asal MRI plus CT','ms'),'membawa imej MRI kepala yang asal dan CT')
  assert.equal(clean('equipa, opiniões, iões e protões','pt'),'equipe, opiniões, íons e prótons')
})

import { separateReviewOption } from './clinicalIntent.js'

test('the known tumour site excludes an incompatible operation and its price in both directions', () => {
  for (const [locale, history, correct, wrong] of [
    ['zh', '胰头肿块，穿刺病理为导管腺癌', '胰十二指肠切除术', '根治性胰体尾切除术（如部位变化）'],
    ['en', 'Pancreatic head cancer', 'Whipple procedure', 'Distal pancreatectomy'],
    ['zh', '胰体尾癌', '远端胰腺切除', '胰十二指肠切除'],
    ['en', 'Tumour in the pancreatic tail', 'Distal pancreatectomy', 'Whipple procedure'],
  ]) {
    const q = {...quote(), standard: correct, standardNote: correct, alternative: wrong, alternativeCny: [48000,84000] as [number,number], medical:[line(correct)]}
    assert(separateReviewOption(q, history, locale))
    assert.equal(q.alternativeCny, null)
    assert.equal(q.standard, correct)
    assert.equal(sectionConflict('budget', q, history), '')
    assert.match(sectionConflict('budget',{...q,standard:wrong},history),/部位/)
    assert.match(sectionConflict('budget',{...q,medical:[line(wrong)]},history),/部位/)
    assert.equal(separateReviewOption({...q,standard:wrong,alternative:wrong},history,locale),false)
  }
})

test('a conditional subsequent treatment stays out of the surgery bill even if marked separately chargeable', () => {
  for (const [lang, procedure, item, note] of [
    ['zh','胰十二指肠切除术','术后辅助化疗（条件性下一阶段）','按术后病理决定适用性后另行计费。通常以周期计，常见约4至6个周期。'],
    ['zh','肺叶切除术','术后靶向治疗','根据术后病理再定。'],
    ['en','Breast surgery','Adjuvant chemotherapy (conditional next phase)','Only if recommended after pathology review.'],
  ]) {
    const b = {...quote(),standard:procedure,standardNote:procedure,alternative:'',alternativeNote:'',costAdvice:procedure,extras:[],
      medical:[line(procedure,procedure,[30000,48000]),{...line(item,note,[5000,9000]),billing:'separate' as const}]}
    reconcileScenarios(b,lang)
    assert.deepEqual(total(b.medical),[30000,48000])
    assert.equal(b.extras.length,1)
    assert.equal((b.extras[0] as ReturnType<typeof line>).cny,null)
    assert.doesNotMatch(JSON.stringify(b.extras),/4至6|条件性下一阶段/)
    const once = structuredClone(b)
    reconcileScenarios(b,lang)
    assert.deepEqual(b,once)
  }
})

test('a planned fixed course and a consultation about later therapy remain billable', () => {
  const b = {...quote(),standard:'乳腺手术及术后辅助治疗',standardNote:'手术、化疗四周期及肿瘤科复诊。',alternative:'',alternativeNote:'',costAdvice:'手术费用受术式影响。',
    medical:[line('乳腺手术'),line('术后辅助化疗四周期','按已确定的四个周期计费。'),line('术后辅助化疗评估','按复诊一次计费，根据病理决定是否开始治疗。')]}
  reconcileScenarios(b,'zh')
  assert.deepEqual(total(b.medical),[900,2400])
})

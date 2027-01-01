import { test } from 'node:test'
import assert from 'node:assert/strict'
import { caseFacts, withoutStatedResult } from './caseFacts.js'
import { total } from './aningBudget.js'
import { scopeInstruction, sectionConflict, treatmentBudgetRequested } from './serviceScope.js'
import { pathwayContext } from './pricing/scopePrompt.js'
import { splitVisitTreatment } from './pricing/visitTreatment.js'
import {
  beamQuestion,
  ordinaryBeam,
  pricedBeamExample,
  readBeamExample,
  showBeamExample,
} from './pricing/radiationExample.js'
import { boneSchedules } from './pricing/clinicalResources.js'
import { assembleFaq, readFaq, reviewCopy } from './writePatientGuide.js'
import { nextReview } from './consultationFollowUp.js'
import { assembleOpening, budgetPriority } from './briefOpening.js'
import { unsupportedFaqNumber } from './patientQuestions.js'
import type { Budget } from './patientContext.js'

test('a treatment budget does not inherit the single-visit prompt, even with a negative history', () => {
  for (const s of [
    '尚未手术，想确认肺叶切除及术后靶向治疗费用。',
    '未接受治疗。希望评估乳腺癌手术及术后放疗，预计费用及住院天数。',
    '考虑做人工髋关节置换，手术费用多少？',
    'I want a lobectomy and adjuvant therapy. What is the surgery cost and hospital stay?',
    'Painful bone metastases in a rib. How much is radiation therapy?',
  ]) {
    assert(treatmentBudgetRequested(s), s)
    assert.match(scopeInstruction(s), /核心治疗/, s)
    assert.doesNotMatch(
      scopeInstruction(s) + pathwayContext(s).join(' '),
      /medical只列诊查费|从初诊和已有资料复核讲起/,
    )
    assert(
      sectionConflict(
        'budget',
        { standard: '专家初诊（含已有影像复核）', standardNote: '仅诊查', medical: [], extras: [] },
        s,
      ),
    )
  }
  for (const s of [
    '只想知道手术评估的初诊费',
    '曾做手术，现仅评估。初诊多少钱？',
    'What does a consultation about surgery cost?',
  ])
    assert.equal(treatmentBudgetRequested(s), false, s)
})

test('specific procedure names trigger a budget without generic operation words and stay distinct from follow-up', () => {
  for (const text of [
    '想做肺叶切除，多少钱？',
    '只想咨询保乳手术的费用和住院时长。',
    '打算做保乳和前哨淋巴结活检，费用多少钱？',
    '我想做部分胃切除。费用要多少？',
    '做过手术想来华做化疗，费用是多少？',
    '不问化疗，问手术多少钱。',
    'I am considering a pancreaticoduodenectomy. How much does it cost?',
    'I have not received any prior therapy and want to ask about the cost of a lumpectomy.',
    'We had chemotherapy but now want a lumpectomy. How much?',
  ]) {
    assert(treatmentBudgetRequested(text), text)
    assert(!scopeInstruction(text).includes('患者明确仅询问评估费用'))
    assert(
      pathwayContext(text).some((v) => v.includes('主表以本次所问治疗为中心')),
      text,
    )
  }
  for (const text of [
    '肺叶切除术后，复诊费用多少？',
    '我不打算做手术。咨询医生要多少钱？',
    '未做手术，只要复查费用。',
    '不想做手术，只问住院检查费。',
    'I had surgery. What does a follow-up consultation cost?',
    'Lobectomy was performed 2 years ago. How much does an MRI cost?',
    'Consultation for a lumpectomy. How much will the appointment cost?',
    'I do not want a lumpectomy, what are the imaging costs?',
    'What is the cost of the initial visit in the neurosurgery department?',
  ])
    assert(!treatmentBudgetRequested(text), text)
})

test('declined treatments are neither requested nor prior therapy and scans retain anatomical polarity', () => {
  for (const q of ['我不希望手术，我想咨询放疗。', 'I do not want a lumpectomy. I am considering radiation.']) {
    const f = caseFacts(q)
    assert.deepEqual(f.requested, ['radiation'], q)
    assert.deepEqual(f.notReceived, [])
    assert.deepEqual(f.prior, [])
  }
  for (const [s, status] of [
    ['转移到肋骨', 'reported'],
    ['未转移到肋骨', 'denied'],
    ['不能排除肋骨转移', 'suspected'],
    ['No pain from bone metastases.', 'reported'],
    ['Suspected rib metastases', 'suspected'],
    ['It has not metastasized to the bones.', 'denied'],
    ['Metastatic to the ribs', 'reported'],
  ])
    assert.deepEqual(caseFacts(s).spread, [{ site: 'bone', status }], s)
  assert(!caseFacts('转移至肺门淋巴结。').spread)
})

const clinic = '胸外科专家初诊（含阅读病理报告）'
const surgery = '单侧肺叶切除术'
const request = '确诊肺腺癌，考虑来华做单侧肺叶切除术，手术住院费用多少？'
const charge = (item: string, amount: number, note = '按次计费。') => ({
  item,
  note,
  billing: 'separate' as const,
  cny: [amount, amount] as [number, number],
})
function ledger() {
  return {
    standard: clinic,
    standardNote: '初诊只含诊查与阅读病理报告，不含手术和住院。',
    alternative: '多学科会诊',
    alternativeCny: [30, 30],
    alternativeNote: '专家讨论一次。',
    medical: [charge(clinic, 10), charge('多学科会诊', 30), charge(surgery, 100), charge('术后住院护理', 40)],
    extras: [],
    reminders: [],
    schedule: { trips: [], reviewOnly: true },
  } as unknown as Budget
}
test('a consultation and a second opinion never inflate the operation and ward charges', () => {
  const b = ledger()
  assert.equal(splitVisitTreatment(b, 'zh', request), true)
  assert.equal(b.standard, surgery + '及住院照护')
  assert.deepEqual(total(b.medical), [140, 140])
  assert.deepEqual(b.alternativeCny, [10, 10])
  assert.equal(b.alternative, clinic)
  assert.equal(b.extras?.[0].item, '多学科会诊')
  assert.equal(b.schedule?.reviewOnly, undefined)
  const again = structuredClone(b)
  assert.equal(splitVisitTreatment(b, 'zh', request), false)
  assert.deepEqual(b, again)
  const en = ledger()
  en.standard = en.medical[0].item = 'Initial consultation'
  en.standardNote = 'One appointment only. Excludes surgery and hospital care.'
  en.alternative = en.medical[1].item = 'Multidisciplinary review'
  en.medical[2].item = 'Lumpectomy'
  en.medical[3].item = 'Inpatient care'
  en.medical.forEach((row) => (row.note = 'A separate self-pay service.'))
  assert(
    splitVisitTreatment(
      en,
      'en',
      'I have breast cancer, considering a lumpectomy. How much will surgery and the hospital stay cost?',
    ),
  )
  assert.equal(en.standard, 'Lumpectomy and inpatient care')
  assert.deepEqual(total(en.medical), [140, 140])
})
test('ambiguous bills, a different procedure or institution and incomplete episodes cannot be reassembled', () => {
  for (const change of [
    (b: Budget) => b.medical.splice(2, 1),
    (b: Budget) => b.medical.push(charge('胃切除术', 50)),
    (b: Budget) => (b.medical[2].item = '肺叶切除术前评估'),
    (b: Budget) => (b.medical[2].item = '乳腺切除术'),
    (b: Budget) => (b.medical[2].item = '肺叶切除套餐'),
    (b: Budget) => (b.medical[2].note = '费用已含住院和麻醉。'),
    (b: Budget) => (b.medical[3].note = '已包括手术操作费用。'),
    (b: Budget) => (b.medical[2].item = '华西医院肺叶切除术'),
    (b: Budget) => (b.medical[3].note = '收费按瑞金医院标准。'),
    (b: Budget) => (b.medical[2].note = '按协和医院收费。'),
    (b: Budget) => (b.medical[3].item = '术后床位费'),
    (b: Budget) => (b.medical[3].item = '住院药费'),
    (b: Budget) => (b.medical[3].item = '住院护理（仅含床位）'),
    (b: Budget) => (b.medical[3].item = '住院前评估'),
    (b: Budget) => (b.medical[2].billing = 'bundlable'),
    (b: Budget) => (b.medical[2].cny = null),
    (b: Budget) => (b.medical[1].cny = [31, 31]),
  ]) {
    const b = ledger()
    change(b)
    const initial = structuredClone(b)
    assert(!splitVisitTreatment(b, 'zh', request))
    assert.deepEqual(initial, b)
  }
  assert(!splitVisitTreatment(ledger(), 'zh', request + '只考虑华西医院。'))
  assert(!splitVisitTreatment(ledger(), 'zh', '曾行单侧肺叶切除术，现在只想咨询初诊费用。'))
  assert(!splitVisitTreatment(ledger(), 'zh', '曾行单侧肺叶切除术，现在考虑做肺段切除术，手术住院费用？'))
  const named = ledger()
  named.medical[2].item = '开胸单侧肺叶切除术'
  assert(!splitVisitTreatment(named, 'zh', '想做胸腔镜单侧肺叶切除术，手术住院费用？'))
})
test('an extra introductory question cannot displace any of the seven complete topics',()=>{
  const names=['需要翻译吗？','预算包括什么？','如何加收？','如何选医院？','适合什么情况？','回国后如何复查？','怎么安排行程？']
  const rows=names.map(question=>({question,answer:'回复'+question}))
  const overview={question:'这次来华可以咨询和评估什么？',answer:'可在门诊了解治疗方案。'}
  assert.deepEqual(readFaq([rows[0],overview,...rows.slice(1)]),rows.map(r=>[r.question,r.answer]))
  const unknown=[rows[0],{...overview,question:'如果病情发生变化如何联系医生？'},...rows.slice(1)]
  assert.equal(readFaq(unknown),unknown)
})

test('the bill can supply an omitted named charge question without replacing other answers',()=>{
  const rows=Object.fromEntries(['language','estimate','matching','technology','followUp','itinerary'].map(k=>[k,{question:k,answer:k+' answer'}]))
  const pair:[string,string]=['What may cost extra?','A separate review may cost extra.']
  const trip:[string,string]=['When should I return?','Ask the team to check your treatment dates.']
  const result=assembleFaq(rows,trip,i=>i===2?pair:undefined) as string[][]
  assert.equal(result.length,7)
  assert.deepEqual(result[2],pair)
  assert.deepEqual(result[3],['matching','matching answer'])
  const other:typeof rows={...rows,extras:rows.estimate}
  delete other.technology
  const unavailable=assembleFaq(other,trip,i=>i===2?pair:undefined)
  assert(reviewCopy({faq:unavailable},'en','').includes('faq'))
})

test('seven labelled FAQ pairs retain their positions and cannot borrow a missing answer', () => {
  const pairs = Array.from({ length: 7 }, (_, i) => ({
    question: 'Topic ' + i + '?',
    answer: 'The reply for topic ' + i + '.',
  }))
  assert.deepEqual(
    readFaq(pairs),
    pairs.map((r) => [r.question, r.answer]),
  )
  for (const invalid of [
    pairs.slice(1),
    [...pairs, pairs[0]],
    pairs.map((r, i) => (i === 2 ? { question: r.question } : r)),
  ]) {
    assert.equal(readFaq(invalid), invalid)
    assert(reviewCopy({ faq: readFaq(invalid) }, 'en', '').includes('faq'))
  }
})
test('recognize a stated marker without authorizing a new lab value, a claim or a quantity', () => {
  const s = 'EGFR L858R, PD-L1 TPS 30%, Ki-67 15%'
  for (const phrase of ['Your PD-L1 TPS 30% result', '复核 Ki-67 15% 和 EGFR L858R。'])
    assert(!unsupportedFaqNumber(phrase, s, s))
  for (const bad of [
    'Ki-67 30%',
    'PD-L1 30%',
    'PD-L1 TPS 31%',
    'Survival for PD-L1 TPS 30%',
    'Ki-67 15% 保证治愈',
    'Ki-67 15% 费用',
    'Ki-67 15%, 3 extra visits',
  ])
    assert(unsupportedFaqNumber(bad, s, s), bad)
  assert.equal(withoutStatedResult('PD-L1 TPS 30%', s + ', PD-L1 TPS 10%'), 'PD-L1 TPS 30%')
  assert(unsupportedFaqNumber('Ki-67 15%', s, ''))
})
test('short patient actions preserve the decision about cost and stay without a compulsory checklist', () => {
  const b = ledger()
  b.disease = '肺腺癌'
  splitVisitTreatment(b, 'zh', request)
  const intro = {
    opening: '来华可请胸外科医生核对手术条件。',
    priority: '请先带齐影像、病理、基因、检查报告。'.repeat(10),
  }
  const question = request + '还想了解住院和在华停留。'
  assembleOpening(intro, b, 'zh', question)
  assert.match(intro.priority, /费用/)
  assert.match(intro.priority, /停留/)
  assert.doesNotMatch(intro.priority, /带齐/)
  assert.match(nextReview(b, 'zh'), /胸外科/)
  b.medical = [charge('靶向药三个月', 200)]
  b.standard = '靶向用药评估'
  assert.doesNotMatch(nextReview(b, 'zh'), /三个月/)
})

test('combined questions reuse the billed service and the visit stage in either language',()=>{
  const b=ledger()
  delete b.schedule!.reviewOnly
  b.standardNote='单次手术及住院。'
  b.standard='手术及住院（自费渠道，按次计价）'
  b.medical=[charge('住院手术',100)]
  const reply=budgetPriority(b,'zh','想了解费用和在华停留时间')
  assert.match(reply || '',/手术及住院.*费用.*停留.*复查/)
  assert.doesNotMatch(reply || '',/自费渠道/)
  assert.match(budgetPriority(b,'zh','这次手术需要多少钱？') || '',/手术及住院.*费用/)
  assert.equal(budgetPriority(b,'zh','这次手术需要带什么？'),undefined)
  b.standard='Surgery and admission'
  b.medical=[charge('Inpatient surgery',100)]
  assert.match(budgetPriority(b,'en','How long should I stay and what will it cost?') || '',/Surgery and admission.*budget.*discharge/)
  b.medical.push({...charge('Second operation',300),cny:null})
  const partial=budgetPriority(b,'en','How long is the stay? What is the price?')
  assert.match(partial || '',/subtotal/)
  assert.doesNotMatch(partial || '',/Surgery and admission/)
})

const tariff = [
  ['013401020010000', '放疗模拟定位', '次', 880],
  ['013401010010000', '放疗计划制定', '次', 430],
  ['013401010020000', '放疗计划验证', '次', 108],
  ['013401030020000', '外照射治疗（光子线-适形）', '次', 950],
] as const
const table =
  '上海交通大学医学院附属新华医院 物价编码 项目名称 除外内容 单价' +
  tariff
    .map(
      ([id, name, u, p]) =>
        '<tr><td>' + id + '</td><td>' + name + '</td><td></td><td>' + u + '</td><td>' + p + '.00</td></tr>',
    )
    .join('')
const rateSource = (page = table, dept = ordinaryBeam.verify.join(' ')) =>
  readBeamExample(async (url) => ({
    doc: url === ordinaryBeam.department ? dept : page,
    digest: 'd'.repeat(64),
    checkedAt: new Date().toISOString(),
  }))
test('a single-site example requires an affirmative pain report and no conflicting site, schedule or history', () => {
  const zh = '65岁，明确1处肋骨转移伴疼痛，想了解放疗费用。'
  const en = 'Age 52. Painful rib metastasis. What would radiation for bone metastases cost? '
  assert(beamQuestion(zh + '没有接受过放射治疗。'))
  assert(beamQuestion(en + 'No prior radiation.'))
  for (const s of [
    zh.replace('伴疼痛', '没有骨痛'),
    zh.replace('伴疼痛', '无疼痛'),
    zh.replace('伴疼痛', '无症状'),
    zh.replace('1处肋骨', '多发肋骨'),
    zh.replace('1处肋骨', '肋骨和髂骨同时'),
    zh.replace('1处肋骨', '多处肋骨'),
    ...['肋骨骨折', '已在外院接受过放射治疗', '分10个疗次', '不需要放疗', '已做过照射', '不想询问照射的费用'].map(
      (v) => zh + v,
    ),
    en.replace('Painful', 'Painless'),
    en.replace('Painful', 'No pain from a'),
    en.replace('Painful rib metastasis', 'Multiple rib metastases with pain'),
    ...[
      'Not considering radiotherapy.',
      'One fraction.',
      'Ten sessions.',
      'The site was irradiated before.',
      'History of a fracture.',
    ].map((v) => en + v),
  ])
    assert(!beamQuestion(s), s)
})

test('one hospital, exact units and items, department and current guideline are all required', async () => {
  const v = await rateSource()
  assert(v)
  for (const changed of [
    table.replace('950.00', '951'),
    table.replace('次', '疗程'),
    table + table,
    table.replace('模拟定位', '计划验证'),
    table.replace('适形', '调强'),
    table.replace('013401010020000', ''),
    table.replace('<td></td>', '<td>材料</td>'),
  ])
    assert.equal(await rateSource(changed), null)
  assert.equal(await rateSource(table, '放疗科'), null)
  const g = {
    id: 'boneSchedules',
    url: 'https://doi.org/' + boneSchedules.doi,
    summary: boneSchedules.zh,
    summaryEn: boneSchedules.en,
    checkedAt: new Date().toISOString(),
    digest: 'b'.repeat(64),
  }
  for (const [lang, s] of [
    ['zh', '68岁，肋骨转移伴骨痛，评估骨转移放疗、全身治疗和费用。'],
    ['en', 'Age 58. Pain from one rib metastasis. How much is radiation for painful bone metastases?'],
  ]) {
    assert(beamQuestion(s), s)
    assert(pricedBeamExample(s, [v, g]))
    assert(pricedBeamExample(s, [{...v,checkedAt:'2000-01-01T00:00:00Z'},g]))
    for (const refs of [
      [v],
      [g],
      [v, v, g],
      [v, { ...g, summary: 'different' }],
      [{ ...v, url: ordinaryBeam.department }, g],
      [{ ...v, departmentProof: undefined }, g],
      [{ ...v, checkedAt: 'invalid' }, g],
    ])
      assert(!pricedBeamExample(s, refs))
    const b = ledger()
    b.standard = '专科初诊及放疗定位'
    b.standardNote = '只含放疗定位和评估，不含放疗实施。'
    b.medical = [charge('放疗定位及制订计划', 50)]
    b.guide = { faq: Array.from({ length: 7 }, () => ['?', 'answer']) } as Budget['guide']
    const original = structuredClone(b.medical)
    showBeamExample(b, lang, s, [v, g])
    assert.match(b.guide!.faq[2][1], /6,168/)
    assert.deepEqual(b.medical, original)
    assert.deepEqual(total(b.medical), [50, 50])
  }
  for (const q of [
    '复旦医院',
    '只在北京',
    '国际部自费',
    '脊柱转移',
    '曾有放疗史',
    '明确选择IMRT',
    '病理性骨折',
    '多发骨转移',
    '只想了解初诊费',
  ])
    assert(!beamQuestion('67岁，单处肋骨转移，骨痛，需要了解骨转移放疗费用。' + q), q)
  assert(!beamQuestion('10岁，肋骨转移伴骨痛，希望了解骨转移放疗费用。'))
  const denied = '51岁，肋骨疼痛，无骨转移。请问放疗费用。'
  const facts = caseFacts(denied)
  assert.deepEqual(facts.spread, [{ site: 'bone', status: 'denied' }])
  assert.equal(facts.distantMetastases, 'unspecified')
  assert(!beamQuestion(denied))
})

test('one explicitly supplied TNM code is not a fee, dose or duration, and cannot authorize a different stage',async()=>{
  const {unsupportedFaqNumber}=await import('./patientQuestions.js')
  for (const input of ['患者报告临床分期 cT2N1M0。','Reported clinical stage cT2N1M0.']){
    for(const text of ['复核 cT2N1M0 分期。','The reported stage is cT2 N1 M0.'])
      assert.equal(unsupportedFaqNumber(text,input,input),false,text)
    for(const text of ['cT2N1M1','T2N1M0','pT2N1M0','cT2N1M0，花费10000元','cT2N1M0 and 7 weeks','cT2N1M02'])
      assert(unsupportedFaqNumber(text,input,input),text)
  }
  assert(unsupportedFaqNumber('T1N0M0','T1N0M0',''))
})

test('only an extra inclusions summary following all seven correctly positioned topics can be removed',()=>{
  for (const questions of [
    ['外文病历需要翻译吗？','预算包括什么？','哪些项目另收费？','怎样选择医院？','如何判断手术是否合适？','回国后怎样复查？','哪些情况影响返程？','费用估算包含哪些服务？'],
    ['Do I need an interpreter?', 'What does the estimate cover?', 'Are there extra charges?', 'How do I choose a clinic?', 'Is this treatment suitable?', 'What follow-up is needed?', 'When can I return home?', 'What is included in the estimate?'],
  ]) {
    const rows=questions.map((question,i)=>({question,answer:'Sample answer '+i}))
    assert.deepEqual(readFaq(rows),rows.slice(0,7).map(r=>[r.question,r.answer]))
    const unique=[...rows.slice(0,7),{question:'What are the risks?',answer:'Specific risk'}]
    assert.equal(readFaq(unique),unique)
    const mixed=[...rows.slice(1),rows[0]]
    assert.equal(readFaq(mixed),mixed)
  }
})

test('recover price remarks only as three independent clauses with no guessed amounts',async()=>{
  const { normalizeBudgetDraft }=await import('./aningBudget.js')
  const raw={remarks:'本次估算包含问诊和资料复核，不含重新检查；实际费用随服务范围变化。',reminders:undefined as string[]|undefined}
  delete raw.reminders
  normalizeBudgetDraft(raw)
  assert.deepEqual(raw.reminders,['本次估算包含问诊和资料复核。','实际费用随服务范围变化。','不含重新检查。'])
  const incomplete={remarks:'本次估算包含问诊，不含重新检查。'}
  normalizeBudgetDraft(incomplete)
  assert(!('reminders'in incomplete))
  const other={...raw,reminders:['保留本次已有的有效说明。']}
  normalizeBudgetDraft(other,['living'])
  assert.equal(other.reminders.length,1)
})

test('section field spelling can vary without borrowing a price from another field or another section',async()=>{
  const {sectionFields}=await import('./sectionRecovery.js')
  const shape={standardNote:'',medical:[{item:'',cny:[]}],alternativeCny:[]}
  const loose={Data:{standard_note:'included',medical:[{item:'consultation',CNY:[124,182]}],'alternative-cny':null}}
  const normalized=sectionFields(loose,shape,['data'])
  assert.deepEqual(JSON.parse(JSON.stringify(normalized)),{standardNote:'included',medical:[{item:'consultation',cny:[124,182]}],alternativeCny:null})
  assert.deepEqual(loose.Data.medical[0].CNY,[124,182])
  const conflict=sectionFields({alternativeCny:[300,400],alternative_cny:[200,450],standardNote:'unchanged'},shape,[]) as Record<string,unknown>
  assert.equal(conflict.alternativeCny,undefined)
  assert.equal(conflict.standardNote,'unchanged')
  assert.equal((sectionFields({other:{medical:[]}},shape,['data']) as Record<string,unknown>).medical,undefined)
  const bill={medical:[{item:'Consultation',CNY:[300,500]}]}
  const enveloped={success:true,data:{status:'OK',required_shape:bill}}
  const keys=['data','result','requiredShape']
  assert.deepEqual(JSON.parse(JSON.stringify(sectionFields(enveloped,shape,keys))),
    {medical:[{item:'Consultation',cny:[300,500]}]})
  for(const extra of [{success:false},{code:500},{result:bill},{alternativeCny:[20,100]}])
    assert.equal(sectionFields({...enveloped,...extra},shape,keys).medical,undefined)
})

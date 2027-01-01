import test from 'node:test'
import assert from 'node:assert/strict'
import type { GeneratedReport } from './types.js'
import { alignBillNarrative, alignTreatmentCharges, alignMedicationWindow, unboundedDrugPhase } from './treatmentCharges.js'
import { reflectPaymentChoice } from './paymentGuidance.js'
import { alignContactStep, directsRecordTransfer } from './guideCards.js'
import { syncBillingSummary } from './billingNotes.js'
import { total } from './aningBudget.js'

function twoOptions(zh: boolean) {
  const standard = zh
    ? '保乳手术加前哨淋巴结活检，术后全乳放疗，并行内分泌治疗'
    : 'Lumpectomy and radiation with concurrent endocrine therapy'
  const alternative = zh
    ? '乳房切除术加前哨淋巴结活检，术后按病理决定放疗，并行内分泌治疗'
    : 'Mastectomy, postoperative radiotherapy based on pathology and concurrent endocrine therapy'
  const country = zh ? '中国' : 'China'
  const rows = [standard, alternative].map((method, i) => ({
    country,
    method,
    local: i ? [400, 500] : [160, 280],
    usd: i ? [80, 100] : [32, 56],
    currency: 'CNY',
    priceComparable: true,
  }))
  return {
    countries: rows.map((r) => ({ name: country, fee: 'CNY ' + r.local.join('–') })),
    aning: {
      world: { routes: rows },
      team: {
        hospitals: [{ fit: standard }],
        timeline: [],
        requiredRecords: zh ? '先确认医保或商保是否适用。' : 'Please check your health insurance.',
        quoteNote: zh ? '本次服务含初诊，不含手术。' : 'This service includes the first visit.',
      },
      budget: {
        standard,
        alternative,
        planComparison: zh
          ? '两种术式都要求单发病灶，但多灶也考虑全切。'
          : 'Both operations require a single lesion.',
        standardNote: zh ? '手术和放疗费用已计入。' : 'The estimate covers surgery and radiation.',
        alternativeCny: [400, 500],
        alternativeBasis: 'independent',
        alternativeNote: zh
          ? '含手术和一次住院，随访三个月。'
          : 'Surgery and one admission with three months of follow-up.',
        guide: {
          captions: ['', '', '', ''],
          faq: [
            [zh ? '本次预算包含什么？' : 'What does this estimate cover?', zh ? '包含手术。' : 'Surgery.'],
          ],
        },
        medical: [
          { item: zh ? '手术和放疗' : 'Surgery and radiation', cny: [150, 250], note: '' },
          {
            item: zh ? '术后内分泌药物三个月用量' : 'Three months of endocrine medication',
            cny: [10, 30],
            note: '',
          },
        ],
      },
    },
  } as unknown as GeneratedReport
}

test('a comparison cannot extend an inpatient estimate with unpriced follow-on care', () => {
  for (const lang of ['zh','en'] as const) {
    const zh = lang === 'zh'
    for (const [main, other, added] of zh ? [
      ['左侧保乳手术及住院','乳房切除术及住院','保乳方案另含术后放疗准备，是否适合这两项手术由术后病理决定。'],
      ['膝关节置换手术住院','膝关节截骨手术住院','置换方案的价格还包括出院康复。'],
      ['粒子放疗','调强放疗','前一方案已包含额外的定位服务。'],
    ] : [
      ['Lumpectomy and hospital stay','Mastectomy and hospital stay','The first estimate also includes radiation planning.'],
      ['Knee replacement surgery with admission','Osteotomy and hospital stay','The second fee covers rehabilitation.'],
      ['Proton therapy','IMRT','Both estimates include additional scans.'],
    ]) {
      const r=twoOptions(zh)
      const b=r.aning.budget
      b.standard=main
      b.alternative=other
      b.planComparison=added
      b.standardNote=b.alternativeNote=zh?'按国际门诊自费渠道估算，含本次治疗；后续治疗另计。':'International outpatient self-pay estimate. Includes the procedure only. Further care is extra.'
      b.standardDescription=zh&&main.includes('保乳')?'适合保切。':undefined
      b.medical=b.medical.slice(0,1)
      b.medical[0].item=main
      r.aning.world.routes[0].method=main
      r.aning.world.routes[1].method=other
      r.aning.world.interpretation=[added,added,added]
      const fees=structuredClone([b.medical,b.alternativeCny])
      alignTreatmentCharges(r,lang)
      assert.notEqual(b.planComparison,added)
      assert(!r.aning.world.interpretation.some(s=>s===added))
      assert.deepEqual([b.medical,b.alternativeCny],fees)
      if (/住院|hospital stay/i.test(main)) {
        assert.doesNotMatch(b.standardNote+b.alternativeNote,/门诊|outpatient/i)
        assert.match(b.standardNote,/住院|inpatient/i)
      } else assert.match(b.standardNote,/门诊|outpatient/i)
      if (b.standardDescription) assert.equal(b.standardDescription,'适合保乳手术。')
      const once = structuredClone(r)
      alignTreatmentCharges(r,lang)
      assert.deepEqual(r,once)
    }
  }
})

test('an admission in the paid rows is distinct from the international appointment channel',()=>{
  for(const lang of ['zh','en'] as const) {
    const zh=lang==='zh'
    const r=twoOptions(zh), b=r.aning.budget
    b.standard=zh?'保乳手术及术后放疗':'Breast-conserving surgery followed by radiotherapy'
    b.medical[0].item=zh?'保乳手术（单次住院手术）':'Breast surgery and admission, including the hospital stay'
    b.standardNote=zh?'估算按国际门诊或同等自费渠道、一次住院手术加术后放疗。':'International outpatient self-pay estimate for surgery and radiotherapy.'
    b.reminders=[zh?'手术和放疗按国际门诊自费渠道计。':'International outpatient self-pay estimate for two phases.']
    const appointment=zh?'另计国际门诊初诊费。':'The international outpatient appointment costs extra.'
    b.reminders.push(appointment)
    const prices=structuredClone(b.medical)
    alignTreatmentCharges(r,lang)
    assert.doesNotMatch(b.standardNote+b.reminders[0],/门诊|outpatient/i)
    assert.equal(b.reminders[1],appointment)
    assert.deepEqual(b.medical,prices)
  }
})

test('an ambiguous drug phase cannot borrow supply or price from the other operation, on reopen or download', () => {
  for (const lang of ['zh', 'en'] as const) {
    const r = twoOptions(lang === 'zh')
    const { budget: b, world: w, team: t } = r.aning
    assert(unboundedDrugPhase(b))
    alignTreatmentCharges(r, lang)
    alignMedicationWindow(b, lang)
    reflectPaymentChoice(r, lang, { insurance: 'self-pay' })
    syncBillingSummary(r)
    assert.equal(b.alternativeCny, null)
    assert.equal(b.alternativeBasis, 'independent')
    assert.equal(w.routes[1].local, null)
    assert.equal(w.routes[1].usd, null)
    assert.equal(w.routes[1].priceComparable, false)
    assert(!r.countries[1].fee.includes('400'))
    assert.deepEqual(total(b.medical), [160, 280])
    assert.equal(b.standard, w.routes[0].method)
    assert.equal(b.standard, t.hospitals[0].fit)
    assert.doesNotMatch(b.planComparison!, /都要求单发|both operations require/i)
    for (const v of [b.standard, b.guide!.faq[0][1], b.guide!.captions[0], b.standardNote])
      assert.match(v, /3个月|3 months/)
    assert.ok(t.requiredRecords && t.quoteNote)
    assert.doesNotMatch(t.requiredRecords, /医保|商保|insurance/i)
    assert.doesNotMatch(t.quoteNote, /含初诊|includes the first visit/i)
    const check = structuredClone(r)
    alignTreatmentCharges(r, lang)
    alignMedicationWindow(b, lang)
    reflectPaymentChoice(r, lang, { insurance: 'self-pay' })
    syncBillingSummary(r)
    assert.deepEqual(check, r)
  }
})
test('the quoted quantity must refer to medication, not an inpatient or follow-up interval', () => {
  for (const [title, notes, missing] of [
    ['乳房切除术和内分泌治疗', '住院一周，术后复查3个月。', true],
    ['乳房切除术和内分泌治疗', '含内分泌药物3个月用量。', false],
    ['肺叶切除术和靶向治疗', '含术后住院及3个月随访。', true],
    ['Lobectomy followed by targeted therapy', 'The discharge summary includes a three-month review.', true],
    ['Lobectomy with three months of targeted therapy', 'Includes the operation and medication.', false],
    ['Mastectomy with hormone therapy', 'Medication excluded. Hormone therapy is separate.', false],
    ['Mastectomy and endocrine therapy assessment only', 'One admission.', false],
  ] as const) {
    const b = twoOptions(false).aning.budget
    b.alternative = title
    b.alternativeNote = notes
    assert.equal(!!unboundedDrugPhase(b), missing, notes)
  }
})
test('asking how to provide records is distinct from instructions to mail them in advance', () => {
  for (const s of [
    '先咨询并寄资料',
    '邮寄病历原件',
    'Please mail your original records.',
    'Send an email and post your slides.',
  ])
    assert(directsRecordTransfer(s), s)
  for (const s of [
    '先问清是否需要寄送切片。',
    '无需邮寄。',
    'Ask how to mail the slides.',
    'Do not post your documents.',
  ])
    assert(!directsRecordTransfer(s), s)
})

test('record transfer is corrected before semantic review as well as when reopening a saved report', () => {
  for (const locale of ['zh', 'en']) {
    const notice =
      locale === 'zh'
        ? { title: '先咨询并寄资料', description: '确认预约科室与预算假设。' }
        : { title: 'Mail your records', description: 'Discuss budget assumptions.' }
    assert(alignContactStep(notice, locale))
    assert(!directsRecordTransfer(notice.title + ' ' + notice.description))
    assert.match(notice.description, /预约方式|how to book/)
    const checked = structuredClone(notice)
    assert(!alignContactStep(notice, locale))
    assert.deepEqual(notice, checked)
    const leave = { title: '先确认', description: '请询问医生是否需要寄送切片。' }
    assert.equal(alignContactStep(leave, locale), false)
  }
})

import { alignDrugEstimate } from './treatmentCharges.js'
import { unassignedDrugAmount } from './pricing/stageBudget.js'

test('the same separately billed service must not look like a new expense on top of its total',()=>{
  for (const zh of [true,false]) {
    const r=twoOptions(zh),b=r.aning.budget
    const surgery=zh?'住院手术':'Surgery'
    const routine=zh?'术后常规病理及切缘评估':'Routine postoperative pathology and margin assessment'
    const other=zh?'补充病理会诊另计。':'Repeat pathology is billed separately.'
    const note=(zh?'手术含麻醉，术后病理另计，':'Surgery includes anaesthesia. Postoperative pathology is billed separately. ')+other
    b.standardNote=note
    b.medical=[{item:surgery,note:surgery,cny:[1000,1500]},{item:routine,note:routine,cny:[100,200]}]
    b.guide!.faq=[[zh?'本次预算包括什么？':'What is included?',note]]
    const rows=structuredClone(b.medical)
    alignBillNarrative(b,zh?'zh':'en')
    for(const s of [b.standardNote,b.guide!.faq[0][1]]) {
      assert.match(s,zh?/术后病理已单独列入/:/includes a separate charge for postoperative pathology/)
      assert.ok(s.includes(other))
    }
    assert.deepEqual(rows,b.medical)
  }
})

test('the complete bill includes separate preoperative services in every summary',()=>{
  for (const zh of [true,false]) {
    const names=zh?['膝关节置换手术','术前评估检查']:['Knee replacement surgery','Preoperative tests']
    const amount=zh?'本次费用只含住院手术。':'The estimate covers only surgery.'
    const note=zh?'含手术、麻醉、护理；院外康复另计。':'Includes surgery, anaesthesia and nursing. Rehabilitation is charged separately.'
    const b={standard:names[0],standardDescription:(zh?'适合手术时可讨论置换。':'Discuss replacement if indicated. ')+amount,standardNote:note,
      medical:names.map((item,i)=>({item,cny:i?[300,600]:[40000,50000],billing:i?'separate':'bundlable'})),
      guide:{faq:[[zh?'本次预算包括哪些项目？':'What does the estimate cover?',amount]]}
    } as unknown as GeneratedReport['aning']['budget']
    const saved = structuredClone(b.medical)
    alignBillNarrative(b, zh?'zh':'en')
    assert.deepEqual(b.medical,saved)
    assert(!b.standardDescription?.includes(amount))
    for(const s of [b.standardNote,b.guide!.faq[0][1]]) {
      assert(names.every(name=>s.includes(name)))
      assert.match(s,/康复|Rehabilitation/)
    }
    const projected=structuredClone(b)
    alignBillNarrative(b,zh?'zh':'en')
    assert.deepEqual(b,projected)
  }
})

test('the subject of an MDT is distinct from a quoted supply of medication', () => {
  for (const [title,note] of [
    ['肺癌多学科会诊（MDT），讨论手术与术后辅助靶向治疗的选择','会诊费按一次多学科会诊计，含相关专科讨论与书面意见。'],
    ['乳腺专科初诊评估（确认能否保乳及后续放疗、内分泌治疗安排）','含一次乳腺专科初诊的面诊与方案讨论；重新阅片、病理会诊及后续手术另计。'],
    ['消化肿瘤初诊（讨论化疗）','仅含一次消化肿瘤科初诊，追加检查另计。'],
    ['Initial consultation (discuss endocrine therapy)','One breast surgery consultation and a review of available reports.'],
    ['Specialist consultation to discuss chemotherapy','One specialist consultation with a written opinion.'],
    ['乳腺专科初诊，讨论内分泌治疗方案','仅含专科问诊，不含药费。'],
  ]) {
    const zh = title.includes('诊')
    const b = {standard:zh?'手术':'Surgery',alternative:title, alternativeNote:note,
      alternativeCny:[1200,2400] as [number,number], reminders:['化疗按六个周期另列。']}
    const saved=structuredClone(b)
    assert.equal(unboundedDrugPhase(b), undefined, title)
    assert.equal(alignDrugEstimate(b, zh?'zh':'en'), false)
    assert.deepEqual(b, saved)
  }
  for(const [title,note] of [
    ['多学科会诊含术后靶向药','按一次多学科会诊和靶向药计。'],
    ['多学科会诊与辅助化疗','一次会诊，含化疗药费。'],
    ['Multidisciplinary consultation plus chemotherapy','One consultation including chemotherapy.'],
  ]) assert(unboundedDrugPhase({alternative:title, alternativeNote:note, alternativeCny:[1000,2000]}),title)
})

test('a medication amount needs an explicit period in the same estimate, including after surgery', () => {
  const draft = (title: string, note: string) => ({
    standard: 'Whipple procedure',
    alternative: title,
    alternativeNote: note,
    alternativeCny: [2000, 5000] as [number, number],
    alternativeDescription: '',
    reminders: [] as string[],
    planComparison: '',
  })
  for (const [title, note, missing] of [
    ['术后辅助化疗', '含给药及复查。术后病理确定药物和周期数。', true],
    ['术后辅助化疗', '一般做6个周期，治疗前评估剂量。', true],
    ['术后辅助化疗', '包含化疗6周期，复诊另外收费。', false],
    ['Postoperative adjuvant chemotherapy', 'Drug costs and a six-month review.', true],
    ['Chemotherapy', 'Includes chemotherapy for about 6 cycles and monitoring.', false],
    ['Adjuvant chemotherapy', 'A two-month stay, then chemotherapy.', true],
    ['Targeted therapy plus radiotherapy', 'Includes targeted therapy for three months.', false],
    ['免疫联合化疗系统治疗', '药品按周期另列。', true],
  ] as const) {
    assert.equal(!!unboundedDrugPhase(draft(title, note)), missing, title + ' ' + note)
  }
  const before = draft('术后辅助化疗', '给药和复查另列。')
  before.reminders.push('本次按一次住院估算，化疗按术后约6个周期另列。')
  assert(alignDrugEstimate(before, 'zh'))
  assert.match(before.alternativeNote, /6个周期/)
  assert.deepEqual(before.alternativeCny, [2000, 5000])
  const copy = structuredClone(before)
  assert(!alignDrugEstimate(before, 'zh'))
  assert.deepEqual(before, copy)
  const separate = draft('术后辅助化疗', '根据复查结果决定。')
  separate.standard = '术前化疗联合手术'
  separate.reminders.push('化疗按术前4个周期另列。')
  assert(alignDrugEstimate(separate, 'zh'))
  assert.equal(separate.alternativeCny, null)
})

test('a test, another drug or a follow-up interval cannot price a mandatory drug course', () => {
  const row = (item: string, note: string) => ({ item, note, cny: [4250, 5150] as [number, number] })
  assert(unassignedDrugAmount(row('内分泌治疗起始用药（口服药）','按本次起始阶段计，月数由医生决定，3个月后复查。')))
  assert(unassignedDrugAmount(row('Initial endocrine medication','Initial prescription. Check the plan at a three-month follow-up.')))
  assert(!unassignedDrugAmount(row('内分泌治疗起始用药','按一个月药量估算，首次复查另计。')))
  assert(!unassignedDrugAmount(row('Initial endocrine medication','One month of tablets. Review separately.')))
  assert(!unassignedDrugAmount(row('免疫治疗药物','按年用药和具体药品计。')))
  assert(unassignedDrugAmount(row('免疫治疗药物', '按药名、剂量和周期另计。复查时间为3个月。')))
  assert(
    unassignedDrugAmount(row('Adjuvant chemotherapy drugs', 'Billed per cycle. Six months of follow-up.')),
  )
  assert(!unassignedDrugAmount(row('免疫治疗药物12个月', '按疗程和周期计费。')))
  assert(!unassignedDrugAmount(row('口服药物前评估', '按周期计。')))
  assert(
    !unassignedDrugAmount(row('Oral chemotherapy drug', 'Cycles and dose are not confirmed.'), {
      standardNote:
        'The single treatment estimate includes the oral chemotherapy drug for one complete course.',
    }),
  )
  assert(
    unassignedDrugAmount(row('Oral chemotherapy drug', 'Cycles and dose are not confirmed.'), {
      standardNote:
        'The estimate covers one complete course of radiation. It excludes the oral chemotherapy drug.',
    }),
  )
})

test('the label on a surgical subtotal follows the priced items in every section',()=>{
  for (const zh of [true,false]) {
    const r=twoOptions(zh),b=r.aning.budget
    const title=zh?'保乳手术和术后内分泌治疗':'Lumpectomy and adjuvant endocrine treatment'
    b.message=b.standard=r.aning.world.routes[0].method=r.aning.team.hospitals[0].fit=title
    const operation=zh?'保乳手术':'Lumpectomy'
    b.medical=[
      {item:operation,note:operation,cny:[1000,2000]},
      {item:zh?'内分泌治疗起始用药':'Initial endocrine medication',note:'',cny:null},
    ]
    alignTreatmentCharges(r,zh?'zh':'en')
    assert.equal(b.standard,operation)
    assert.equal(b.message,operation)
    assert.equal(r.aning.world.routes[0].method,operation)
    assert.equal(r.aning.team.hospitals[0].fit,operation)
    assert.equal(b.medical.length,2)
    assert.equal(b.medical[1].cny,null)
  }
})

test('a plan expressly limited to review does not label its price as drug treatment', () => {
  const r = twoOptions(true),
    b = r.aning.budget,
    w = r.aning.world
  b.alternative = w.routes[1].method = '内科评估与药物治疗'
  b.alternativeNote = '仅包含内科问诊和检查，药物另计。'
  alignTreatmentCharges(r, 'zh')
  assert.deepEqual(b.alternativeCny, [400, 500])
  assert.equal(b.alternative, '内科评估')
  assert.equal(w.routes[1].method, b.alternative)
})

test('self-pay travel costs do not ask about a medical policy', () => {
  const r = twoOptions(true),
    b = r.aning.budget
  b.living = [{ item: '签证与旅行保险', note: '保险是否覆盖既往症和住院需单独确认。', cny: [300, 1000] }]
  reflectPaymentChoice(r, 'zh', { insurance: '无保险' })
  assert.doesNotMatch(b.living[0].note, /既往症|覆盖/)
  assert.match(b.living[0].note, /出行/)
  assert.deepEqual(b.living[0].cny, [300, 1000])
})

test('an inconsistent cumulative boost count is not converted to extra fractions', () => {
  const report = twoOptions(false)
  const b = report.aning.budget
  b.medical[0].item = 'IMRT delivery: 25 fractions plus boost to 15 fractions'
  b.medical[0].note = 'One planned course. Boost counted separately from the base fractions.'
  alignTreatmentCharges(report, 'en')
  assert.match(b.medical[0].item, /25 base fractions and a separate boost/)
  assert.doesNotMatch(b.medical[0].note, /15 fractions/)
  const normal = twoOptions(false)
  const row = normal.aning.budget.medical[0]
  row.item = 'IMRT delivery: 15 fractions plus boost to 20 fractions'
  row.note = 'One planned course. Boost counted separately.'
  alignTreatmentCharges(normal, 'en')
  assert.match(row.item, /boost to 20 fractions/)
})

test('a separate immunotherapy drug line is not implicitly billed a second time with chemotherapy', () => {
  const r = twoOptions(true)
  const b = r.aning.budget
  b.medical = [
    { item: '术前化疗联合免疫治疗', note: '约4周期，免疫药另列。', cny: [30000, 40000] },
    { item: '免疫治疗药物', note: '剂量和周期需确认。', cny: null },
  ]
  alignTreatmentCharges(r, 'zh')
  assert.equal(b.medical[0].item, '术前化疗')
  assert.equal(b.medical[1].cny, null)
  assert.deepEqual(b.medical[0].cny, [30000, 40000])
})

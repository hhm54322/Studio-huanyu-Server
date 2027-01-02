import test from 'node:test'
import { companionAdvice } from './guideReview.js'
import assert from 'node:assert/strict'
import { asksForRemoteReview, patientQuestions, answerIssue, faqIssue, englishFaqIssue, unsupportedNarrativeNumber } from './patientQuestions.js'
import { alignContactStep, impliesPrerequisite, promisesRecordReview, visitConfirmedByProvider } from './guideCards.js'
import {dentalImplantPriceItems} from './dentalKnowledge.js'
import { catalogueExample, bindPackage } from './quoteContext.js'
import { reviewCopy } from './writePatientGuide.js'
import { auditGuide } from './auditGuide.js'

test('separate a remote enquiry from a confirmed medical service, including on reopened itineraries',()=>{
  for(const [lang,request,step] of [
    ['zh','出发前能不能帮忙复核影像结果？','把核磁片子直接发给医生先看，能提前判断是否符合条件。'],
    ['en','Can the doctor review my tests before I travel?', 'Send your scans to the doctor for review.'],
    ['en','Would a video consultation be possible?', 'The team can review your records remotely.'],
  ] as const){
    assert(asksForRemoteReview(request),request)
    assert(promisesRecordReview(step),step)
    const row={title:'',description:step}
    assert(alignContactStep(row,lang))
    assert(!promisesRecordReview(row.description))
    assert.match(row.description,/是否接受|whether the clinic accepts/)
    const before={...row}
    alignContactStep(row,lang,request)
    assert.deepEqual(row,before)
  }
  for(const text of ['我想先到门诊评估。','没有片子，过去前需要做检查吗？','我不需要线上会诊。','Can I book a visit in advance?','I have a written report.'])
    assert(!asksForRemoteReview(text),text)
  for(const doc of ['MRI','DICOM','CT','报告','病历','化验单','切片']){
    assert(asksForRemoteReview('可以把'+doc+'传给医生听听意见吗？'))
    assert(!asksForRemoteReview('能不能把'+doc+'带到门诊，请医生当面看一下？'))
    assert(!asksForRemoteReview('我不想发给医生看'+doc+'，可以直接去门诊吗？'))
  }
  for(const doc of ['MRI','biopsy slides','test results','scans','past records']){
    assert(asksForRemoteReview('How do I forward my '+doc+' for feedback?'))
    assert(!asksForRemoteReview('Can I upload my '+doc+' to register for the appointment?'))
    assert(!asksForRemoteReview('I would rather not share my '+doc+' for a remote review.'))
  }
  assert(asksForRemoteReview('我不想跑空，但可以把检查报告先发过去请医生看看吗？'))
  assert(asksForRemoteReview('不想白跑一趟，能否上传既往病历请医生先看看？'))
  assert(asksForRemoteReview("I don't know if I can send a scan and get an opinion."))
  assert(!asksForRemoteReview('Can I send my records for a consultation when I arrive?'))
  assert(!asksForRemoteReview('Can I bring my MRI in person for a review?'))
  assert.deepEqual(patientQuestions('吃过药还是没好转，多少治疗费？').map(v=>v.name),['cost'])
  assert.deepEqual(patientQuestions('先手术还是先放疗？').map(v=>v.name),['choice'])
  assert.deepEqual(patientQuestions('What should I expect to pay? Do I have to fly back a second time?').map(v=>v.name),['visits','cost'])
})

test('medication instructions become a concrete action for the companion without losing unrelated advice',()=>{
  for (const lang of ['zh','en'] as const) {
    const zh=lang==='zh'
    const lead=zh?'记下复诊日期。':'Note the follow-up date. '
    for(const text of (zh?[
      '围手术期只建议核对用药清单，不自行指示服药、停药或改量。',
      '高血压药按原方案服用。','提醒患者停药。',
    ]:[
      'Do not advise the patient to change medication.',
      'Continue taking the usual medication as usual.','Skip the evening dose.',
    ])){
      const copy=companionAdvice(lead+text,lang,true)
      assert(copy.startsWith(lead))
      assert(!copy.includes(text))
      assert.match(copy,zh?/麻醉团队/:/surgical team/)
      assert.equal(companionAdvice(copy,lang,true),copy)
      assert.equal(companionAdvice(text,lang,false),text)
    }
    const list=zh?'记录正在服用的药物，带上检查资料。':'Bring a medication list and the latest scans.'
    assert.equal(companionAdvice(list,lang,true),list)
  }
})

test('priorities cover both requests, not the repeated question or an invented diagnosis', () => {
  const d = { complaint: '是否需要分次来中国？费用大概如何？' }
  assert.match(answerIssue('你最关心分次和费用。', '建议先预约', d)!, /再来.*花费/)
  assert.ok(answerIssue('初诊能确认费用。', '建议预约门诊。', d))
  assert.equal(answerIssue('费用主要看耗材。', '看复查安排再定要不要再来。', d), undefined)
  assert.ok(answerIssue('', '当地紧急就诊', { ...d, urgent: true }))
  assert.equal(answerIssue('', '请先分诊', { ...d, mismatch: true }), undefined)
  assert.equal(answerIssue('', '', { desiredCare: '住多久？' })?.includes('在华'), true)
  assert.deepEqual(
    patientQuestions('没有检查能先来吗？医生需要我准备什么？').map((x) => x.name),
    ['records', 'access'],
  )
  assert.deepEqual(
    patientQuestions('病理是否要重做？').map((x) => x.name),
    ['recheck'],
  )
  assert.deepEqual(
    patientQuestions('How many trips? What is the budget?').map((x) => x.name),
    ['visits', 'cost'],
  )
  assert.ok(answerIssue('来中国看看。', '初诊后看预算。', { complaint: '手术预算要算哪些项目？' }))
})

test('records are useful, never a blanket barrier for first consultation', () => {
  for (const v of [
    '第一步是把切片、影像和过往的检查报告带齐。',
    '先完成全部检查再来华。',
    '先完成分期和病理，才能申请初诊。',
    '出发前必须先完成影像检查。',
    '来华前必须准备齐全。',
  ])
    assert.ok(impliesPrerequisite(v), v)
  for (const v of [
    '来华前无需把检查报告带齐。',
    '不用先做完检查，可以先约初诊。',
    '如有报告可以带来。',
    '到院后医生再决定是否补做检查。',
    '先完成复核与分期，再决定是否放疗。',
    '门诊先完成影像评估，再按需要安排治疗。',
  ])
    assert.ok(!impliesPrerequisite(v), v)
})

test('accept equivalent confirmation wording with no artificial booking interval', () => {
  for (const v of [
    '初诊时间以医院确认为准',
    '初诊日期待院方确认',
    '由接诊方确认日期',
    '按门诊预约时间来院',
  ]) {
    assert.ok(visitConfirmedByProvider(v))
    assert.ok(
      !reviewCopy(
        { captions: ['手术支出较多', '初诊后按检查安排停留', v, '复查时再定节奏'] },
        'zh',
        '',
      ).includes('captions'),
    )
  }
  assert.ok(!visitConfirmedByProvider('提前告知翻译需求'))
  assert.ok(faqIssue(0, '语言不通怎么办？', '要看自费范围。'))
  assert.ok(faqIssue(1, '预算包含哪些？', '待核实'))
  assert.equal(faqIssue(5, '回国后怎么复查？', '请医生写下复查项目，交给当地医生。'), undefined)
})

test('the clinical rhythm card cannot discuss a surcharge even after review', async () => {
  const draft = {
    captions: ['手术费是主要支出', '初诊后按检查安排停留', '初诊日期待院方确认', '设备加收另计'],
  }
  await auditGuide(
    { draft },
    { complaint: '需要复查吗？' },
    'zh',
    () => [],
    async ({ messages }) => {
      const { errors } = JSON.parse(messages[1].content)
      assert.match(errors.join(' '), /ID 0.*排序/)
      assert.match(errors.join(' '), /ID 3.*复查/)
      return JSON.stringify({ edits: [{ id: 0, text: '费用随术式而定' }, { id: 3, text: '复查结果决定下一步' }] })
    },
  )
  assert.match(draft.captions[3], /复查/)
})

test('catalogue amounts do not leak to competing or unrequested procedures', () => {
  for (const text of [
    '仅咨询半口种植',
    '不考虑半口种植',
    '全口和半口种植比较',
    '半口种植All-on-4',
    '半口种植10枚',
    '半口延期种植',
    '半口穿颧种植',
    '仅评估是否需要治疗',
    'single arch implant with 4 implants',
    '去北京大学口腔医院做半口种植',
    '想了解上海鼎植半口种植费用',
    '深圳鼎植半口种植的价格包含植骨吗？',
    'Single arch implants at another hospital',
    'Single arch implant including bone graft',
    'A binding quote for my single arch implants',
    '在深圳鼎植福田门店半口种植要花多少钱？',
  ])
    assert.equal(catalogueExample('dental', text), undefined, text)
  assert.equal(catalogueExample('other', '半口种植'), undefined)
  const offer = catalogueExample('dental', '考虑半口种植修复')!
  const [published]=dentalImplantPriceItems.filter(row=>row.item===offer.source)
  assert.ok(published?.cny)
  assert.deepEqual(offer.amount,[published.cny,published.cny])
  assert.deepEqual(catalogueExample('dental','想咨询深圳鼎植半口种植方案和费用')?.amount,offer.amount)
  const b = {
    standard: '单颌All-on-6即刻负重',
    standardNote: '含全部服务',
    alternativeCny: [1, 2],
    extras: [{ item: '辅助检查', cny: [2000, 2200], note: '必须购买' }],
  } as Parameters<typeof bindPackage>[0]
  bindPackage(b, offer, 'zh')
  assert.equal(b.medical.length, 1)
  assert.deepEqual(b.medical[0].cny, offer.amount)
  assert.equal(b.extras[0].cny, null)
  assert.equal(b.alternativeCny, null)
  assert.doesNotMatch(b.standardNote, /含全部服务/)
  assert.throws(()=>bindPackage(b,{...offer,amount:[offer.amount[0],offer.amount[1]+1]},'zh'),/SCOPE_MISMATCH/)
  assert.throws(()=>bindPackage(b,{...offer,source:'另一家机构的同名单项'},'zh'),/SCOPE_MISMATCH/)
  b.standard = '双颌即刻负重'
  assert.throws(() => bindPackage(b, offer, 'zh'), /SCOPE_MISMATCH/)
})
test('unrelated fee excerpts and reference values cannot be injected as prices', async () => {
  const context = await import('./quoteContext.js')
  assert.equal('scopedFees' in context,false)
  assert.equal(catalogueExample('other', 'international outpatient visit, no implants'),undefined)
})

test('keep the opening independent of ratings; no travel assurance during a series', async () => {
  assert.ok(
    reviewCopy({ opening: '来华能先弄清病因。我给四星。' }, 'zh', '').includes('opening'),
  )
  const draft = { opening: '我给四星。', priority: '通常不必全程住在中国。' }
  await auditGuide(
    { draft },
    { score: null, complaint: '能来吗' },
    'zh',
    () => [],
    async ({ messages }) => {
      const { errors } = JSON.parse(messages[1].content)
      assert.match(errors.join(' '), /不重复页首分数.*离开中国/)
      return JSON.stringify({
        edits: [
          { id: 0, text: '可以先预约初诊。' },
          { id: 1, text: '问清到院安排再定返程。' },
        ],
      })
    },
  )
  assert.match(draft.priority, /返程/)
})
test('assessment fees exclude optional tests without silently dropping an unknown core fee', async () => {
  const { assessmentFeeConflict } = await import('./serviceScope.js')
  const main = { item: '会诊', note: '单项费用尚需核实', cny: null }
  assert.equal(assessmentFeeConflict({ standard: '初诊', medical: [main] }), undefined)
  assert.ok(
    assessmentFeeConflict({
      standard: '初诊',
      medical: [main, { item: '化验', note: '是否加做由医生决定', cny: [30, 65] }],
    }),
  )
  assert.ok(
    assessmentFeeConflict({
      standard: '初诊',
      medical: [main, { item: '问诊', note: '不单独收费', cny: null }],
    }),
  )
})

test('an actual charge name can replace the general cost noun; the upgrade price alone cannot', () => {
  for (const fee of [
    '普通门诊医事服务费',
    '多学科第二意见咨询费',
    '病理会诊费',
    '假体费',
    '手术费用',
  ]) {
    assert.ok(
      !reviewCopy(
        { next: '付费专业版可核对' + fee + '，并匹配相关专家。' },
        'zh',
        '',
      ).includes('next'),
      fee,
    )
  }
  assert.ok(reviewCopy({ next: '付费专业版可匹配相关专家。' }, 'zh', '').includes('next'))
  for (const next of [
    '如果考虑两种术式，付费专业评估可以核对假体费，并帮你找适合的关节专科。',
    '付费专家复核可以比较两家医院的门诊费。',
  ]) assert.ok(!reviewCopy({ next }, 'zh', '').includes('next'))
  assert.ok(reviewCopy({ next: '收费专业评估可匹配相关专家。' }, 'zh', '').includes('next'))
})

test('unknown items prevent cost ranking and a first visit does not require nonexistent scans', async () => {
  const draft = {
    priority: '带上既往检查资料来医院。',
    captions: ['挂号是主要支出', '初诊后看检查安排', '以预约时间为准', '医生按需安排'],
  }
  await auditGuide(
    { draft },
    { unpriced: [{ item: '必要检查' }], complaint: '没做过检查，能否先来初诊？' },
    'zh',
    () => [],
    async ({ messages }) => {
      const { errors } = JSON.parse(messages[1].content)
      assert.match(errors.join(' '), /未做过检查.*未定价/)
      return JSON.stringify({
        edits: [
          { id: 0, text: '记录症状变化就可以先咨询。' },
          { id: 1, text: '初诊后按需安排检查' },
        ],
      })
    },
  )
  assert.doesNotMatch(draft.priority, /既往/)
  assert.equal(draft.captions[0], '初诊后按需安排检查')
})

test('targeted review retains the earlier constraint for the same line', async () => {
  const budgetCopy = { costAdvice: '最大开支是其他费用' }
  const facts = { largestEstimate: '材料费', items: [{ item: '材料费', cny: [20, 25] }] }
  let n = 0
  await auditGuide(
    { budgetCopy },
    facts,
    'zh',
    () => [],
    async ({ messages }) => {
      const req = JSON.parse(messages[1].content)
      n++
      if (n === 1)
        return JSON.stringify({
          edits: [{ id: 0, text: '材料费是最大开支。第一步是带齐检查报告。' }],
        })
      assert.match(req.keep.join(' '), /材料费/)
      assert.match(req.errors.join(' '), /到院后/)
      return JSON.stringify({ edits: [{ id: 0, text: '材料费是主要开支，先问清有哪些选择。' }] })
    },
  )
  assert.equal(n, 2)
})

test('a misplaced FAQ carries both editable lines and the intended subject into review', async () => {
  const draft = {
    faq: [
      ['How long am I staying?', 'You will be in hospital for 4 to 7 days.'],
      ['What does the estimate cover?', 'It covers an assessment.'],
      ['What may cost extra?', 'Additional tests may cost extra.'],
    ],
  }
  assert(englishFaqIssue(3, 'Does the package fit?', 'A package may suit you.'))
  assert(!englishFaqIssue(0, 'I speak English only.', 'Ask about interpreters.'))
  let calls = 0
  await auditGuide(
    { draft },
    {},
    'en',
    () => [],
    async ({ messages }) => {
      const req = JSON.parse(messages[1].content)
      calls++
      assert.equal(req.errors.length, 2)
      assert.match(req.errors[0], /^ID 0 .*language support/)
      assert.match(req.errors[1], /^ID 1 .*language support/)
      if (calls === 1) return JSON.stringify({ edits: [] })
      assert.deepEqual(
        req.reviewLines.map((line: unknown[]) => line[0]),
        [0, 1],
      )
      return JSON.stringify({
        edits: [
          { id: 0, text: 'Can I get language support?' },
          { id: 1, text: 'Ask the clinic to confirm an interpreter before the visit.' },
        ],
      })
    },
  )
  assert.equal(calls, 2)
  assert.match(draft.faq[0][1], /interpreter/)
})

test('suitability includes candidacy, with confirmed medical identifiers but never prices or dates', () => {
  assert(!englishFaqIssue(4,'Am I eligible for CAR-T?', 'Eligibility depends on the centre reviewing your CD19 results.', 'CD19'))
  assert(englishFaqIssue(4,'Am I eligible?', 'Your CD20 result is needed.', 'CD19'))
  assert(englishFaqIssue(4,'Am I eligible?', 'In 7 days.', '7 days'))
  assert(englishFaqIssue(4,'Am I eligible?', 'It costs USD500.', 'USD500'))
})
test('answer a fee question with a concrete charge, not the cost of upgrading',()=>{
  const ask={complaint:'白内障初诊费用和流程？'}
  assert.equal(answerIssue('初诊先看视力情况。','主要支出是问诊费，如需另查眼底才会加收检查费。',ask),undefined)
  assert.equal(answerIssue('初诊先听取专科意见。','主要花在诊查费。',{complaint:'初诊预算主要花在哪里？'}),undefined)
  assert.ok(answerIssue('可以先来初诊。','付费升级专业版。',ask))
})

test('review flags accounting instructions and passive booking notices without changing clinical uncertainty',async()=>{
  for(const locale of ['zh','en'] as const) {
    const zh=locale==='zh'
    const clinical=zh?'这两种药物的副作用可能叠加。':'Do not combine these medicines. The diagnosis still needs confirmation.'
    const copy={
      budgetCopy:{costAdvice:zh?'与前面的费用有重叠，不要相加。':'Do not add these prices together.'},
      hospitals:[{international:zh?'国际门诊待院方确认。':'International appointment route needs confirmation.'}],
      teamCopy:{background:clinical},
    }
    const cost=zh?'费用包含这次初诊和病历讨论。':'The price covers one consultation to discuss your records.'
    const contact=zh?'可先问如何预约口译。':'Ask how to book an interpreter.'
    let count=0
    await auditGuide(copy,{},locale,()=>[],async({messages})=>{
      count++
      const {errors}=JSON.parse(messages[1].content)
      assert.equal(errors.length,2,JSON.stringify(errors))
      assert.match(errors[0],zh?/ID 0.*包含/:/ID 0.*covers/)
      assert.match(errors[1],zh?/ID 1.*出发前/:/ID 1.*before travel/)
      return JSON.stringify({edits:[{id:0,text:cost},{id:1,text:contact}]})
    })
    assert.equal(count,1)
    assert.equal(copy.teamCopy.background,clinical)
    assert.equal(copy.budgetCopy.costAdvice,cost)
    assert.equal(copy.hospitals[0].international,contact)
  }
})

test('paired anatomy and pathology identifiers preserve order, endpoints and context across the report',()=>{
  for(const [source,restated,wrong] of [
    ['C5/6 disc','C5–C6','C5/7'],
    ['Lumbar level L3-L4','L3/4','L3/S4'],
    ['影像提示 T12/L1 突出','T12-L1','T12/1'],
    ['L5-S1 disc protrusion','L5/S1','L5-S2'],
    ['病理 Gleason 3 + 4','Gleason score 3+4','Gleason 4+3'],
    ['Gleason score 4+5','格里森评分 4＋5','Gleason 5+4'],
  ]){
    const scope=source+' '+wrong
    assert(!unsupportedNarrativeNumber(restated,scope,source),source)
    for(const value of [wrong,'CNY '+restated,restated+' 7 mg',restated+' 5 days',restated+' 90%',restated+' 4+5'])
      assert(unsupportedNarrativeNumber(value,scope,source),value)
    const opening='可以请专科医生复核 '+restated+' 对治疗选择的影响。'
    const faq=Array.from({length:7},(_,i)=>['问题','内容'])
    faq[3]=['如何选择专科？','请专科结合 '+restated+' 和现有检查说明下一步。']
    assert(!reviewCopy({faq,opening},'zh',source).some(k=>k==='opening'||k==='faq'),restated)
  }
})

test('the same reported medical identifier is valid in family advice and comparisons', () => {
  const intake = 'EGFR L858R、PD-L1 TPS 30%，IIB期 T2bN1M0。'
  for (const code of ['EGFR L858R','PD-L1 TPS 30%','T2bN1M0']) {
    const family = [['记录问题','记下'+code+'对治疗安排的影响。'],['照顾起居','可以记录症状，复诊时交给医生。'],['轮换陪护','家属轮班，安排休息。']]
    const interpretation = ['先了解接诊流程。','请专科复核现有病理。','我的'+code+'会影响用药选择吗？']
    const invalid = reviewCopy({family,interpretation},'zh',intake)
    assert(!invalid.includes('family') && !invalid.includes('interpretation'),code)
  }
  for (const code of ['EGFR L858Q','CNY 858','PD-L1 TPS 50%','T2bN2M0','给药858毫克']) {
    const interpretation = ['先看费用。','先了解医院流程。','需要考虑'+code+'吗？']
    assert(reviewCopy({interpretation},'zh',intake).includes('interpretation'),code)
  }
})

test('a clinical identifier can survive editing but cannot introduce a price or a different identifier',async()=>{
  const { unsupportedFaqNumber, faqTask }=await import('./patientQuestions.js')
  const facts='CD19, C5-C6, All-on-4, HER2, PD-L1, USD500 and day-7'
  for(const text of ['Review C5-C6.', 'All-on-4 or CD19', 'HER2 阳性','PD-L1'])
    assert.equal(unsupportedFaqNumber(text,facts),false,text)
  for(const text of ['C5-C7', 'CD191', 'All-on-6','CNY 500','USD500','day-7','12-24 months','2026-04-19'])
    assert.equal(unsupportedFaqNumber(text,facts),true,text)
  assert.match(faqTask('zh'),/患者口吻/)
  assert.match(faqTask('en'),/supported clinical identifiers/)
  assert(!faqIssue(1,'自费预算包含什么？','包含一次问诊和现有资料复核。'))
  assert(faqIssue(4,'你更关注费用还是方案？','医生会核对不同方案。'))
  assert(englishFaqIssue(4,'Do you want to ask about additional tests?', 'The tests depend on the assessment.'))
})

test('price questions use the full medical estimate for this plan and never reuse an amount from the question',async()=>{
  const {estimateCard}=await import('./guideReview.js')
  const budget=(q:string)=>({
    standard:'Day surgery',alternative:'Inpatient surgery',alternativeCny:[18000,27000],
    medical:[{item:'Specialist visit',cny:[500,500]},{item:'Day surgery',cny:[4000,8000]}],
    living:[{item:'Hotel',cny:[600,900]}],extras:[{item:'MRI',cny:[700,1200]}],
    guide:{faq:[[],[q,'CNY 999,999']]},
  }) as unknown as import('./patientContext.js').Budget
  for(const q of ['What would a first visit cost?','How much should I budget for a consultation?','What is the estimated cost and stay?']){
    const [question,answer]=estimateCard(budget(q),'en')
    assert.doesNotMatch(question,/consultation|first visit|stay/)
    assert.match(question,/Day surgery/)
    assert.match(answer,/CNY 4,500–8,500/)
    assert.doesNotMatch(answer,/18,000|999|MRI|Hotel/)
    assert.deepEqual(estimateCard(budget(question),'en'),[question,answer])
  }
  for(const q of ['费用大约多少？','这次大概要准备多少预算？','大概要花多少钱？']){
    const b=budget(q)
    Object.assign(b,{standard:'日间手术',alternative:'住院治疗'})
    b.medical[0].item='专科门诊'
    b.medical[1].item='日间手术'
    const [question,answer]=estimateCard(b,'zh')
    assert.match(question,/日间手术/)
    assert.match(answer,/4,500–8,500 元，包括专科门诊和日间手术/)
    assert.doesNotMatch(answer,/18,000|999|MRI|Hotel/)
  }
  const [q,answer]=estimateCard(budget('What should I budget for each option?'),'en')
  assert.match(q,/each option/)
  assert.match(answer,/4,500–8,500.*18,000–27,000/)
  assert.doesNotMatch(answer,/22,500|35,500/)
  assert.equal(estimateCard(budget('What does the self-pay estimate include?'),'en')[0],'What does the estimate cover?')
})

test('all incomplete costs are called out with the subtotal, including unpriced treatment',async()=>{
  const {estimateCard}=await import('./guideReview.js')
  for(const lang of ['zh','en'] as const) {
    const items=lang==='zh'?['初诊','病理复核','手术']:['First visit','Pathology review','Surgery']
    const b={medical:items.map((item,i)=>({item,cny:i===0?[450,450]:null}))} as unknown as import('./patientContext.js').Budget
    const [q,answer]=estimateCard(b,lang)
    assert.match(q,/小计|subtotal/)
    assert.match(answer,/450/)
    assert.doesNotMatch(answer,/450–450|预计总|estimated total/)
    for (const item of items.slice(1))assert(answer.includes(item))
    b.medical[0].cny=null
    const none=estimateCard(b,lang).join(' ')
    assert.doesNotMatch(none,/小计|subtotal|450|0 元|CNY 0/)
    for(const item of items) assert(none.includes(item))
  }
})

test('questions ask from the patient perspective and distinguish follow-up time from eligibility',async()=>{
  const {patientQuestion}=await import('./guideReview.js')
  const {asksAboutStay}=await import('./patientQuestions.js')
  assert.equal(patientQuestion('你希望了解放疗与手术的适应证差异吗？','zh'),'怎么判断放疗与手术哪种更适合我？')
  assert.equal(patientQuestion('你问一次就能做完吗？','zh'),'一次就能做完吗？')
  assert.equal(patientQuestion('Do you want to ask about genetic studies?', 'en'),'Could genetic studies help in my case?')
  assert.equal(patientQuestion('How do you select a hospital?', 'en'),'How do you select a hospital?')
  assert(asksAboutStay('需要在国内住多久？'))
  assert(asksAboutStay('How long do I stay in China?'))
  assert(!asksAboutStay('How long does an implant last?'))
})

test('a saved interviewer prompt cannot be detached from the subject of its answer',async()=>{
  const {patientQuestion,unsuitableAdvice}=await import('./guideReview.js')
  assert.equal(patientQuestion('Would you like to compare a simple operation with a complex operation?', 'en'),'')
  assert(unsuitableAdvice('The two options are separate and should not be added together.'))
})

test('an optional enquiry can use existing records without losing a checked factual edit', async () => {
  for (const [locale, before, proposed, expected] of [
    ['zh', '病理会影响下一步。', '病理会影响治疗选择，行前可先备齐资料咨询。', '病理会影响治疗选择，行前可先用已有资料咨询。'],
    ['en', 'We can help.', 'You may collect all your medical records for an initial enquiry.', 'You may start an enquiry with the records you have.'],
  ] as const) {
    const teamCopy = { upgradeIntro: before as string, coordination: locale === 'zh' ? '可预约翻译。' : 'Interpreting is available on request.' }
    let requests = 0
    await auditGuide({ teamCopy }, {}, locale, () => [], async () => {
      requests++
      return JSON.stringify({ edits: [{ id: 0, text: proposed }] })
    })
    assert.equal(requests, 1)
    assert.equal(teamCopy.upgradeIntro, expected)
  }
})

test('a hard clinical prerequisite for an enquiry still fails review in either language', async () => {
  for (const [locale, text] of [
    ['zh', '来华前必须把所有检查报告备齐。'],
    ['en', 'You must complete all new tests before contacting us.'],
  ] as const) {
    const teamCopy = { upgradeIntro: text }
    await assert.rejects(auditGuide({ teamCopy }, {}, locale, () => [], async () => '{"edits":[]}'), /SEMANTIC_REVIEW_FAILED/)
  }
  assert.equal(impliesPrerequisite('You need to complete tests before surgery.'), false)
  assert.equal(impliesPrerequisite('You do not need to complete all tests before contacting us.'), false)
})

test('optional preparation and clinical conditions remain distinct when the reviewer changes the wording', async () => {
  const { recordInvitation } = await import('./guideCards.js')
  assert.equal(recordInvitation('可以先收齐病历后再咨询是否能安排复诊。', 'zh'), '可先用已有资料咨询是否能安排复诊。')
  assert.equal(recordInvitation('You can gather all your reports to contact us.', 'en'), 'You can start an enquiry with the records you have.')
  for (const text of ['不可以先备齐资料咨询。', '医院要求术前备齐病历。', '必须先完成术前检查。', 'You must gather all records before surgery.']) {
    for (const locale of ['zh','en']) assert.equal(recordInvitation(text,locale),text)
  }
  const before = '如需付费专业评估，我们可以帮你匹配相应专科医生，核对手术费用。'
  const draft = { next:before, opening:'可先了解手术条件。' }
  await auditGuide({draft}, {fixedNext:before}, 'zh', () => [], async ({messages}) => {
    const content = JSON.parse(messages[1].content)
    assert.deepEqual(content.reviewLines,[[0,'opening',draft.opening]])
    assert.equal(content.facts.fixedNext,before)
    return '{"edits":[{"id":0,"text":"可以向专科医生咨询手术条件。"}]}'
  })
  assert.equal(draft.next,before)
  assert.equal(draft.opening,'可以向专科医生咨询手术条件。')
})

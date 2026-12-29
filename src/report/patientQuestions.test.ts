import test from 'node:test'
import assert from 'node:assert/strict'
import { patientQuestions, answerIssue, faqIssue, englishFaqIssue } from './patientQuestions.js'
import { impliesPrerequisite, visitConfirmedByProvider, conciseTimingLabel } from './guideCards.js'
import { catalogueExample, bindPackage } from './quoteContext.js'
import { reviewCopy } from './writePatientGuide.js'
import { auditGuide } from './auditGuide.js'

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
    '来华前必须准备齐全。',
  ])
    assert.ok(impliesPrerequisite(v), v)
  for (const v of [
    '来华前无需把检查报告带齐。',
    '不用先做完检查，可以先约初诊。',
    '如有报告可以带来。',
    '到院后医生再决定是否补做检查。',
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
        null,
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
      assert.match(errors[0], /ID 3.*复查/)
      return JSON.stringify({ edits: [{ id: 3, text: '复查结果决定下一步' }] })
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
  ])
    assert.equal(catalogueExample('dental', text), undefined, text)
  assert.equal(catalogueExample('other', '半口种植'), undefined)
  const offer = catalogueExample('dental', '考虑半口种植修复')!
  assert.deepEqual(offer.amount, [98000, 98000])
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
  b.standard = '双颌即刻负重'
  assert.throws(() => bindPackage(b, offer, 'zh'), /SCOPE_MISMATCH/)
})
test('unrelated fee excerpts and reference values cannot be injected as prices', async () => {
  const context = await import('./quoteContext.js')
  assert.equal('scopedFees' in context,false)
  assert.equal(catalogueExample('other', 'international outpatient visit, no implants'),undefined)
})

test('shorten only a duplicate heading and keep duration restrictions intact', () => {
  assert.equal(conciseTimingLabel(0, '按初诊结果定停留'), '按初诊结果定')
  assert.equal(conciseTimingLabel(0, '可以停留几个星期'), '可以停留几个星期')
  assert.equal(conciseTimingLabel(2, '检查后由医生定节奏'), '检查后由医生定')
  assert.equal(conciseTimingLabel(0, '待确认'), '待确认')
})

test('no substitution of stars for a missing score; no travel assurance during a series', async () => {
  assert.ok(
    reviewCopy({ opening: '来华能先弄清病因。我给四星。' }, null, 'zh', '').includes('opening'),
  )
  const draft = { opening: '我给四星。', priority: '通常不必全程住在中国。' }
  await auditGuide(
    { draft },
    { score: null, complaint: '能来吗' },
    'zh',
    () => [],
    async ({ messages }) => {
      const { errors } = JSON.parse(messages[1].content)
      assert.match(errors.join(' '), /无评分.*离开中国/)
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
        null,
        'zh',
        '',
      ).includes('next'),
      fee,
    )
  }
  assert.ok(reviewCopy({ next: '付费专业版可匹配相关专家。' }, null, 'zh', '').includes('next'))
  for (const next of [
    '如果考虑两种术式，付费专业评估可以核对假体费，并帮你找适合的关节专科。',
    '付费专家复核可以比较两家医院的门诊费。',
  ]) assert.ok(!reviewCopy({ next }, null, 'zh', '').includes('next'))
  assert.ok(reviewCopy({ next: '收费专业评估可匹配相关专家。' }, null, 'zh', '').includes('next'))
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
          { id: 1, text: '必要检查费用另核实' },
        ],
      })
    },
  )
  assert.doesNotMatch(draft.priority, /既往/)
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

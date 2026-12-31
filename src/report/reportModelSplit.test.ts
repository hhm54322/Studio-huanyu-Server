import { test } from 'node:test'
import assert from 'node:assert/strict'

process.env.HUANYU_ENV_FILE = '/dev/null'
process.env.MEDICAL_LLM_API_KEY = 'test'
process.env.MEDICAL_LLM_BASE_URL = 'https://model.invalid'
process.env.MEDICAL_LLM_PROVIDER = 'ant_ling'
process.env.MEDICAL_LLM_MODEL = 'Ling-3.2-flash'
process.env.MEDICAL_LLM_COPY_MODEL = 'Ling-3.2-air'
const { config } = await import('../config.js')
const {
  createMedicalLlmUsageMetrics,
  runWithMedicalLlmUsageMetrics,
  medicalLlmUsageByModel,
  requestMedicalChatCompletion: chat,
} = await import('./medicalLlmProvider.js')
const { reviewCopy } = await import('./writePatientGuide.js')
const { readCards, studyEndpoints, timingLabelIssue } = await import('./guideCards.js')
const { auditGuide } = await import('./auditGuide.js')
const { sectionConflict } = await import('./serviceScope.js')

test('only designated writing calls use Air, concurrently, with separate usage and no prompt logging', async (t) => {
  const models: Record<string, string> = {}
  t.mock.method(globalThis, 'fetch', async (_: unknown, options: RequestInit) => {
    const body = JSON.parse(String(options.body))
    models[body.messages[0].content] = body.model
    return Response.json({
      choices: [{ message: { content: '{}' } }],
      usage: {
        prompt_tokens: 10,
        prompt_tokens_details: { cached_tokens: 2 },
        completion_tokens: 3,
      },
    })
  })
  const request = (content: string, purpose?: 'patient-copy') =>
    chat({
      purpose,
      temperature: 0,
      expertKnowledgeModules: [],
      messages: [{ role: 'user', content }],
      stream: false,
      disableFallbackVariants: true,
    })
  const m = createMedicalLlmUsageMetrics()
  await runWithMedicalLlmUsageMetrics(m, () =>
    Promise.all([request('draft-private', 'patient-copy'), request('fees'), request('review')]),
  )
  assert.deepEqual(
    { ...models },
    { 'draft-private': 'Ling-3.2-air', fees: 'Ling-3.2-flash', review: 'Ling-3.2-flash' },
  )
  const counts = medicalLlmUsageByModel(m)
  assert.equal(counts['Ling-3.2-flash'].httpRequests, 2)
  assert.equal(counts['Ling-3.2-flash'].inputTokens, 20)
  assert.equal(counts['Ling-3.2-air'].cachedInputTokens, 2)
  assert.equal(counts['Ling-3.2-air'].outputTokens, 3)
  assert(!JSON.stringify(counts).includes('private'))
  const original = { ...config }
  try {
    config.medicalLlmProvider = 'different'
    await request('different', 'patient-copy')
    assert.equal(models.different, config.medicalLlmModel)
    config.medicalLlmProvider = 'ant_ling'
    config.medicalLlmCopyModel = config.medicalLlmModel
    await request('disabled', 'patient-copy')
    assert.equal(models.disabled, config.medicalLlmModel)
  } finally {
    Object.assign(config, original)
  }
})

test('named slots preserve the display order and never shift an absent label', () => {
  const slots = { course: '依方案确定', firstVisit: '按约初诊', stay: '初诊后再定' }
  assert.deepEqual(readCards('timingLabels', slots), ['初诊后再定', '按约初诊', '依方案确定'])
  assert(!Array.isArray(readCards('timingLabels', { stay: 'a', course: 'b', other: 'c' })))
  assert.deepEqual(studyEndpoints(['某研究从完成治疗至首次复查间隔四周']), {
    from: '完成治疗',
    to: '首次复查',
  })
  for (const text of ['约需分段停留', '门诊后定方案', '按约复诊', '预约后治疗', '约工作日照射'])
    assert(timingLabelIssue(1, text, 'zh', true))
  assert(!timingLabelIssue(1, '按约门诊', 'zh', false))
  for (const text of ['先住几周', '停留数日', '等待两个月', 'Stay a few weeks']) {
    const locale = text.startsWith('Stay') ? 'en' : 'zh'
    assert(timingLabelIssue(0, text, locale, false))
    assert(reviewCopy({ duration: text }, 90, locale, '').includes('duration'))
  }
})

test('Flash receives precise problem IDs on the mandatory first audit and cannot overwrite prices', async () => {
  const draft = { timingLabels: ['先住几周', '约需分段停留', '受方案影响'] }
  const facts = { items: [{ item: '场景费用', cny: [1, 10] }] }
  const validate = () => reviewCopy(draft, 90, 'zh', '').filter((k) => k === 'timingLabels')
  let calls = 0
  await auditGuide(
    { draft },
    facts,
    'zh',
    validate,
    async (request) => {
      calls++
      assert.equal(request.purpose, undefined)
      const { errors, reviewLines } = JSON.parse(request.messages[1].content)
      assert.match(errors.join(' '), /ID 0 .*日期/)
      assert.match(errors.join(' '), /ID 1 .*初诊.*预约/)
      assert.doesNotMatch(errors.join(' '), /四个字|含预约|含“定”/)
      assert.equal(reviewLines.length, 3)
      return JSON.stringify({
        edits: [
          { id: 0, text: '初诊后再定' },
          { id: 1, text: '预约后初诊' },
        ],
      })
    },
    validate(),
  )
  assert.equal(calls, 1)
  assert.deepEqual(facts.items[0].cny, [1, 10])
  assert.deepEqual(draft.timingLabels, ['初诊后再定', '预约后初诊', '受方案影响'])
})

test('treatment budgets cannot quietly become an initial assessment', () => {
  const a = { standard: '上颌评估与基础处理', standardNote: '含基础检查', medical: [] }
  assert.match(sectionConflict('budget', a, '咨询种植费用'), /评估/)
  assert.match(
    sectionConflict('budget', { ...a, standard: '骨科评估与方案确认' }, '膝关节置换费用'),
    /评估/,
  )
  assert.equal(sectionConflict('budget', a, '只想做评估，不考虑治疗'), '')
})

test('audit keeps the source weekday qualifier and distinguishes stay from hospitalization', async () => {
  const draft = { captions: ['按项目估算', '住院时间初诊后定', '提前预约', '每天治疗一次'] }
  const facts = { cadence: ['一般在工作日每天一次'], schedule: { reference: { series: true } } }
  let calls = 0
  await auditGuide(
    { draft },
    facts,
    'zh',
    () => [],
    async (request) => {
      calls++
      const { errors } = JSON.parse(request.messages[1].content)
      assert.match(errors.join(' '), /ID 1 .*住院/)
      assert.match(errors.join(' '), /ID 3 .*工作日/)
      return JSON.stringify({
        edits: [
          { id: '1', text: '初诊与治疗分开计划' },
          { id: 3, text: '通常工作日每天一次' },
        ],
      })
    },
  )
  assert.equal(calls, 1)
  assert.equal(draft.captions[3], '通常工作日每天一次')
})

test('a course length alone is not evidence of treatment frequency', async () => {
  const draft = { captions: ['按项目估算', '初诊后看方案', '预约看诊', '频率请向医生确认'] }
  await auditGuide(
    { draft },
    { cadence: [], schedule: { reference: { series: true } } },
    'zh',
    () => [],
    async (request) => {
      assert.deepEqual(JSON.parse(request.messages[1].content).errors, [])
      return '{"edits":[]}'
    },
  )
})

test('when a line adds an unapproved quantity, only the original line is re-reviewed', async () => {
  const budgetCopy = {
    costAdvice: '最大开支为操作费',
    standardDescription: '按项目估算',
    alternativeDescription: '按需另计',
  }
  const facts = { largestEstimate: '材料6件', items: [{ item: '材料6件', chartLabel: '材料费' }] }
  const sizes: number[] = []
  await auditGuide(
    { budgetCopy },
    facts,
    'zh',
    () => [],
    async (request) => {
      const { errors, reviewLines } = JSON.parse(request.messages[1].content)
      sizes.push(reviewLines.length)
      assert.match(errors.join(' '), /材料费/)
      if (sizes.length === 1)
        return JSON.stringify({
          edits: [
            { id: 0, text: '最大开支为材料6件' },
            { id: 1, text: '根据项目逐项估算' },
          ],
        })
      assert.deepEqual(reviewLines, [[0, 'budget.costAdvice', '最大开支为操作费']])
      assert.equal(budgetCopy.standardDescription, '按项目估算')
      return JSON.stringify({ edits: [{ id: 0, text: '材料费是主要开支' }] })
    },
  )
  assert.deepEqual(sizes, [3, 1])
  assert.equal(budgetCopy.standardDescription, '根据项目逐项估算')
  assert.equal(budgetCopy.costAdvice, '材料费是主要开支')
})

test('audit identifies a single ambiguous prerequisite in a question list', async () => {
  const draft = {
    faq: [
      ['如何安排？', '先完成检查，再考虑来华。'],
      ['需要带什么？', '如有旧资料可带来。'],
    ],
  }
  await auditGuide(
    { draft },
    {},
    'zh',
    () => [],
    async (request) => {
      const { errors } = JSON.parse(request.messages[1].content)
      assert.equal(errors.length, 1)
      assert.match(errors[0], /^ID 1 .*来华前提/)
      return JSON.stringify({ edits: [{ id: 1, text: '可先咨询来华初诊。' }] })
    },
    ['faq'],
  )
})

test('do not expose writing keys, infer treatment intent or use a therapy name as stay duration', () => {
  assert(
    reviewCopy(
      { captions: ['预算', '分阶段确认', '初诊预约', 'cadence按工作日核实时'] },
      90,
      'zh',
      '',
    ).includes('captions'),
  )
  assert(timingLabelIssue(0, '分期与同步化疗', 'zh', true))
  assert(timingLabelIssue(0, '分次来华就诊', 'zh', true))
  assert(!timingLabelIssue(0, '初诊后确认', 'zh', true))
  assert(timingLabelIssue(1, '按预约到初诊', 'zh', true))
  assert(
    reviewCopy({ courseTitle: '根治性治疗周期' }, 90, 'zh', '', [], false, undefined, false, [
      '文献提及治疗周期',
    ]).includes('courseTitle'),
  )
})

test('an independent price cannot be embedded into either description of scope', async () => {
  const { draftScopeIssues, conflictingScopeFields } = await import('./serviceScope.js')
  assert.deepEqual(
    draftScopeIssues({
      standardNote: '情景参考约¥98000，含材料。',
      alternativeNote: '参考金额为12.5万元。',
      medical: [],
      reminders: [],
    }),
    ['standardNote', 'alternativeNote'],
  )
  assert.deepEqual(
    draftScopeIssues({
      standardNote: '以6个单元为例，非正式报价',
      alternativeNote: '自费估算含检查',
      medical: [],
      reminders: [],
    }),
    [],
  )
  const verified = {
    standardNote: '自费估算',
    alternativeNote: '公示的单项上限为 ¥170,000，不含其他项目。',
    medical: [],
    reminders: [],
  }
  assert.deepEqual(draftScopeIssues(verified), ['alternativeNote'])
  assert.deepEqual(conflictingScopeFields(verified), [])
})

test('a treatment request cannot be answered with a workup subtotal even under a treatment title', () => {
  const plan = {
    standard: '治疗计划',
    standardNote: '包含评估与检查',
    medical: ['专科检查与方案设计', '口腔CBCT', '牙周基础检查', '抽血与感染筛查'].map((item) => ({
      item,
      cny: [100, 200],
    })),
  }
  assert.match(sectionConflict('budget', plan, '咨询半口种植费用'), /明细只有评估/)
  assert.match(
    sectionConflict(
      'budget',
      { ...plan, medical: [{ item: '门诊评估' }, { item: '影像检查' }] },
      '请问关节置换手术价格',
    ),
    /治疗费/,
  )
  assert.equal(sectionConflict('budget', plan, '只想先评估种植费用，不做治疗'), '')
  assert.equal(
    sectionConflict(
      'budget',
      { ...plan, medical: [...plan.medical, { item: '手术费用', cny: null }] },
      '手术价格',
    ),
    '',
  )
  assert.equal(
    sectionConflict('budget', { ...plan, medical: [{ item: '检查与手术打包' }] }, '手术费用'),
    '',
  )
})

test('generic return-home questions are distinct from an invented country', async () => {
  const { unstatedDestination } = await import('./guideCards.js')
  assert(!unstatedDestination('治疗结束后，回国还需要哪些后续安排？', ''))
  assert(!unstatedDestination('回家后如何复诊？', ''))
  assert(unstatedDestination('回到美国后如何复诊？', ''))
  assert(!unstatedDestination('回到美国后如何复诊？', '目前在美国'))
})

test('keep a valid conditional stay and minimize any remaining scheduling correction', async () => {
  const draft = { timingLabels: ['初诊后由医生定', '按预约看初诊', '依复查安排'] }
  const facts = {
    complaint: 'patient narrative',
    items: ['fee records'],
    hospitals: ['hospital list'],
  }
  let calls = 0
  assert(!timingLabelIssue(0, '初诊后由医生定', 'zh', true))
  assert(!timingLabelIssue(0, '评估后院方定', 'zh', true))
  await auditGuide(
    { draft },
    facts,
    'zh',
    () => [],
    async (request) => {
      const data = JSON.parse(request.messages[1].content)
      if (++calls === 1) {
        assert.deepEqual(data.errors, [])
        assert.deepEqual(data.facts, facts)
        return JSON.stringify({ edits: [{ id: 1, text: '需要预约后才能到院初诊' }] })
      }
      assert.deepEqual(data.reviewLines, [[1, 'timingLabels.firstVisit', '按预约看初诊']])
      assert.deepEqual(data.facts, { locale: 'zh', triage: false, series: false, hasPeriod: false })
      return '{"edits":[]}'
    },
  )
  assert.equal(calls, 2)
  assert.equal(draft.timingLabels[0], '初诊后由医生定')
})

test('formatting a supported title never manufactures a treatment duration', async () => {
  const { formatPeriodTitle } = await import('./writePatientGuide.js')
  const evidence = ['常规IMRT完整疗程', '常规外照射一般为5至7周']
  assert.equal(formatPeriodTitle('常规IMRT照射', false, evidence), '常规IMRT照射周期')
  assert.equal(formatPeriodTitle('无依据的名称', false, evidence), '无依据的名称')
  assert.equal(formatPeriodTitle('常规IMRT照射5–7周', false, evidence), '常规IMRT照射5–7周')
  assert.equal(
    formatPeriodTitle('从临时桥到最终修复', true, ['从临时桥到最终修复间隔']),
    '临时桥到最终修复周期',
  )
  assert.equal(formatPeriodTitle('治疗周期', false, evidence), '治疗周期')
  assert.equal(formatPeriodTitle('一年', false, ['一年内']), '一年')
})
test('an unsupported written year must be identified for correction', async () => {
  const draft = { faq: [['后续怎么安排？', '一年内复查与维护要纳入计划。']] }
  await auditGuide(
    { draft },
    {},
    'zh',
    () => [],
    async (request) => {
      const { errors } = JSON.parse(request.messages[1].content)
      assert.match(errors[0], /ID 1 .*一年/)
      return JSON.stringify({ edits: [{ id: 1, text: '复诊安排需由医生根据检查结果确认。' }] })
    },
  )
  assert(!draft.faq[0][1].includes('一年'))
})

test('a focused title repair cannot conflate the treatment interval with the whole itinerary', async () => {
  const draft = { courseTitle: '根治性放疗周期', opening: '可以来咨询', next: '可先预约初诊' }
  const intervalQuotes = ['常规外照射一般为5至7周，通常工作日每天一次。']
  const facts = {
    intervalQuotes,
    standard: '根治性放疗',
    timeline: ['初诊', '随访'],
    schedule: { reference: { series: true } },
    locale: 'zh',
  }
  let calls = 0
  await auditGuide(
    { draft },
    facts,
    'zh',
    () => (draft.courseTitle === '常规外照射周期' ? [] : ['courseTitle']),
    async ({ messages }) => {
      const payload = JSON.parse(messages[1].content)
      if (++calls === 1) {
        assert.equal(payload.reviewLines.length, 3)
        return '{"edits":[]}'
      }
      assert.deepEqual(payload.facts, { locale: 'zh', intervalQuotes })
      assert.equal(payload.reviewLines.length, 1)
      return JSON.stringify({ edits: [{ id: 0, text: '常规外照射周期' }] })
    },
    ['courseTitle'],
  )
  assert.equal(calls, 2)
  assert.equal(draft.courseTitle, '常规外照射周期')
})

test('summary values answer the heading and keep trip length separate from the care course', () => {
  for (const [locale, timingLabels] of Object.entries({
    en: ['China stay', 'First visit', 'Care pathway'],
    zh: ['在华停留时间', '初诊时间', '治疗周期'],
    pt: ['Tempo de permanência', 'Primeira consulta', 'Duração do tratamento'],
  })) {
    timingLabels.forEach((v, i) => assert(timingLabelIssue(i, v, locale, false), v))
    assert(reviewCopy({ timingLabels }, null, locale, '').includes('timingLabels'))
  }
  const timingLabels = ['Decided after assessment', 'By appointment', 'Depends on the plan']
  assert(!reviewCopy({ timingLabels }, null, 'en', '').includes('timingLabels'))
  assert(reviewCopy({ courseTitle: 'Stay after surgery' }, null, 'en', '').includes('courseTitle'))
  assert(
    !reviewCopy({ courseTitle: 'Recovery after surgery' }, null, 'en', '').includes('courseTitle'),
  )
})

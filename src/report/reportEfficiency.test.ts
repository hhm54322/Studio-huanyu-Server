import { test } from 'node:test'
import assert from 'node:assert/strict'

// Use a local test double. No paid API, production credentials or patient records.
process.env.HUANYU_ENV_FILE = '/dev/null'
process.env.MEDICAL_LLM_API_KEY = 'unit-test'
process.env.MEDICAL_LLM_BASE_URL = 'https://model.invalid'
const { auditGuide } = await import('./auditGuide.js')
const {
  requestMedicalChatCompletion: chat,
  runWithMedicalLlmUsageMetrics: meter,
  createMedicalLlmUsageMetrics: create,
  medicalLlmUsageTotals: totals,
} = await import('./medicalLlmProvider.js')
const { referencePeriod, cardTimingEvidence } = await import('./visitPlanning.js')
const { repeatsBrief, readFaq, formatPeriodTitle, reviewCopy } =
  await import('./writePatientGuide.js')

test('a complete audit precedes a targeted correction; keep successful edits staged and check the whole report again', async () => {
  const long = '预约时告诉协调员可到院日期和需要哪一种语言的翻译'
  const draft = { captions: ['预算', '行程', long, '疗程'], opening: '原句' }
  const saved = structuredClone(draft)
  const ids: number[][] = []
  let checks = 0
  await auditGuide(
    { draft },
    { complaint: '初诊', items: [{ item: '无关费用明细' }] },
    'zh',
    () => {
      checks++
      assert.equal(draft.opening, '核对已有资料')
      return []
    },
    async ({ messages }) => {
      const { reviewLines, facts } = JSON.parse(messages[1].content)
      ids.push(reviewLines.map((row: [number]) => row[0]))
      assert.deepEqual(draft, saved)
      if (ids.length === 1) return JSON.stringify({ edits: [{ id: 4, text: '核对已有资料' }] })
      assert.equal(facts.complaint, '初诊')
      assert.equal(facts.items, undefined)
      return JSON.stringify({ edits: [{ id: 2, text: '初诊看门诊预约日期' }] })
    },
  )
  assert.deepEqual(ids, [[0, 1, 2, 3, 4], [2]])
  assert.equal(checks, 2)
  assert.equal(draft.opening, '核对已有资料')
  assert.equal(draft.captions[2], '初诊看门诊预约日期')
})

test('an out-of-scope patch or a truncated approval never commits the other staged changes', async () => {
  const draft = {
    captions: ['费用', '在华', '预约时说明何时方便抵达以及是否要翻译陪诊服务', '节奏'],
    opening: '保留',
  }
  const saved = structuredClone(draft)
  const counts: number[] = []
  await assert.rejects(
    auditGuide(
      { draft },
      {},
      'zh',
      () => [],
      async ({ messages }) => {
        counts.push(JSON.parse(messages[1].content).reviewLines.length)
        if (counts.length === 1) return '{"edits":[{"id":4,"text":"未提交修改"}]}'
        if (counts.length === 2)
          return '{"edits":[{"id":4,"text":"越界修改"},{"id":2,"text":"预约前说明语言需求"}]}'
        return '{"edits":['
      },
    ),
    /SEMANTIC_REVIEW_FAILED/,
  )
  assert.deepEqual(counts, [5, 1, 5, 5])
  assert.deepEqual(draft, saved)
  await assert.rejects(
    auditGuide(
      { copy: '没有异常' },
      {},
      'zh',
      () => [],
      async () => '{"edits":[',
    ),
    /SEMANTIC_REVIEW_FAILED/,
  )
})

test('the duration card uses the exact source of the period and cannot change treatment or study endpoints', () => {
  const spans: Parameters<typeof referencePeriod>[0] = [
    { id: 'regA', digest: 'a', kind: 'course', quote: '研究从临时桥至最终修复间隔3至6个月。' },
    { id: 'regB', digest: 'b', kind: 'cadence', quote: '另一个研究在12个月随访。' },
    { id: 'regC', digest: 'c', kind: 'phase', quote: '第一步需要1周。' },
  ]
  const period = referencePeriod(spans, '', '')
  const evidence = cardTimingEvidence(spans, '', '', period)
  assert.deepEqual(evidence, [spans[0].quote])
  assert.deepEqual(cardTimingEvidence(spans, '', '', undefined), [])
  const plan = {
    trips: [],
    arrival: null,
    continuous: false,
    treatmentDays: null,
    reference: period,
  }
  const invalid = (title: string, quotes = evidence) =>
    reviewCopy({ courseTitle: title }, 'zh', '', [], false, plan, false, quotes).includes(
      'courseTitle',
    )
  assert.ok(invalid('植入至最终修复周期'))
  assert.ok(invalid('术后复诊周期'))
  assert.ok(!invalid(formatPeriodTitle('从临时桥到最终修复的间隔周期', true)))
  assert.ok(
    reviewCopy({ courseTitle: '同步放化疗周期' }, 'zh', '', [], false, undefined, false, [
      '调强放疗需5至7周',
    ]).includes('courseTitle'),
  )
  assert.ok(
    !reviewCopy({ courseTitle: '调强放疗周期' }, 'zh', '', [], false, undefined, false, [
      '调强放疗需5至7周',
    ]).includes('courseTitle'),
  )
})

test('FAQ topics stay in display order and a missing answer cannot silently shift another item', () => {
  const topics = [
    'language',
    'estimate',
    'extras',
    'matching',
    'technology',
    'followUp',
    'itinerary',
  ]
  const answer = Object.fromEntries(
    [...topics].reverse().map((question) => [question, { question, answer: '内容' }]),
  )
  assert.deepEqual(
    readFaq(answer),
    topics.map((q) => [q, '内容']),
  )
  delete answer.itinerary
  assert.ok(reviewCopy({ faq: readFaq(answer) }, 'zh', '').includes('faq'))
})

const options = {
  expertKnowledgeModules: [],
  messages: [],
  temperature: 0,
  requireComplete: true,
  disableFallbackVariants: true,
  maxAttempts: 1,
}
test('meter reported usage once per response, including rejected partial outputs, and reject broken streams', async (t) => {
  const m = create()
  const usage = {
    prompt_tokens: 100,
    completion_tokens: 20,
    prompt_tokens_details: { cached_tokens: 40 },
  }
  const stream = (reason: string) => {
    const event = { choices: [{ delta: { content: '{}' }, finish_reason: reason }], usage }
    return new Response(
      'data: ' +
        JSON.stringify(event) +
        '\n\ndata: ' +
        JSON.stringify({ choices: [], usage }) +
        '\n\ndata: [DONE]',
      { headers: { 'Content-Type': 'text/event-stream' } },
    )
  }
  const inputs = [
    Response.json({ choices: [{ message: { content: '{}' }, finish_reason: 'stop' }], usage }),
    stream('stop'),
    stream('length'),
    Response.json({ choices: [{ message: { content: '{}' }, finish_reason: 'abort' }], usage }),
    Response.json({ choices: [{ message: { content: '{}' } }] }),
  ]
  t.mock.method(globalThis, 'fetch', async () => inputs.shift()!)
  await meter(m, async () => {
    assert.equal(await chat(options), '{}')
    assert.equal(await chat(options), '{}')
    await assert.rejects(chat(options), /Incomplete medical response/)
    await assert.rejects(chat(options), /Incomplete medical response/)
    assert.equal(await chat(options), '{}')
  })
  assert.deepEqual(totals(m), {
    inputTokens: 400,
    outputTokens: 80,
    cachedInputTokens: 160,
    reportedResponses: 4,
    logicalRequests: 5,
    httpRequests: 5,
    missingUsage: 1,
    inFlight: 0,
  })
})
test('billing failures stop review and HTTP retries for this report only', async (t) => {
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () =>
    ++calls === 1
      ? new Response('balance_insufficient', { status: 402 })
      : Response.json({ choices: [{ message: { content: '{}' } }] }),
  )
  const m = create()
  await meter(m, async () => {
    await assert.rejects(
      auditGuide({ copy: '复核' }, {}, 'zh', () => []),
      /request failed: 402/,
    )
    await assert.rejects(
      chat({ ...options, disableFallbackVariants: false }),
      /request failed: 402/,
    )
  })
  assert.equal(calls, 1)
  assert.equal(totals(m).httpRequests, 1)
  assert.equal(await meter(create(), () => chat(options)), '{}')
  assert.equal(calls, 2)
})
test('a section explicitly limited to one attempt cannot silently expand to three', async (t) => {
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => {
    calls++
    return new Response('unavailable', { status: 503 })
  })
  await assert.rejects(chat({ ...options, expertKnowledgeModules: ['cost'] }), /503/)
  assert.equal(calls, 1)
})

test('reject copied writing instructions in lists without rejecting real condition data', () => {
  const brief = '逐项核对两地的项目范围；建议一个患者可提的具体问题。'
  assert(repeatsBrief(['逐项核对两地的项目范围。'], brief))
  assert(repeatsBrief([['陪同', '建议一个患者可提的具体问题！']], brief))
  assert(!repeatsBrief(['请确认两地的项目范围是否都包括复查。'], brief))
})
test('a missing upload or supported treatment cadence cannot be changed into an invented personal plan', async () => {
  const sections = {
    draft: {
      priority: '今天可先做影像评估',
      captions: ['费用', '停留', '预约时说明语种', '看看再说'],
    },
  }
  let received = 0
  await auditGuide(
    sections,
    { uploadStatus: 'none', schedule: { reference: { series: true } } },
    'zh',
    () => [],
    async ({ messages }) => {
      const { errors } = JSON.parse(messages[1].content)
      received = errors.length
      return JSON.stringify({
        edits: [
          { id: 0, text: '你可以先咨询来华初诊。' },
          { id: 4, text: '通常工作日安排治疗' },
        ],
      })
    },
  )
  assert.equal(received, 2)
  assert.equal(sections.draft.captions[3], '通常工作日安排治疗')
})

test('reject drafting directions that leaked into a patient caption or service recommendation', () => {
  const captions = ['费用', '行程', '预约时开头请告知可到院日期', '节奏']
  assert(reviewCopy({ captions }, 'zh', '').includes('captions'))
  captions[2] = '预约时请告知可到院日期'
  assert(!reviewCopy({ captions }, 'zh', '').includes('captions'))
})

test('a late section cannot start another paid request after the report has failed', async (t) => {
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => {
    calls++
    return Response.json({ choices: [{ message: { content: '{}' } }] })
  })
  let release!: () => void
  const delayed = new Promise<void>((resolve) => {
    release = resolve
  })
  const metrics = create()
  let late!: Promise<unknown>
  await assert.rejects(
    meter(metrics, async () => {
      late = delayed.then(() => chat(options))
      throw new Error('Invalid report section')
    }),
    /Invalid report section/,
  )
  release()
  await assert.rejects(late, /already failed/)
  assert.equal(calls, 0)
  assert.equal(totals(metrics).httpRequests, 0)
  assert.equal(await meter(create(), () => chat(options)), '{}')
  assert.equal(calls, 1)
})

test('strict mode rejects a dropped or damaged stream even if the surviving JSON parses', async (t) => {
  const data = 'data: ' + JSON.stringify({ choices: [{ delta: { content: '{}' } }] }) + '\n\n'
  const responses = [
    data,
    data + 'data: {"choices":\n\ndata: [DONE]\n\n',
    data + 'data: [DONE]\n\n',
  ]
  t.mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response(responses.shift(), { headers: { 'Content-Type': 'text/event-stream' } }),
  )
  await assert.rejects(chat(options), /Incomplete medical response/)
  await assert.rejects(chat(options), /Incomplete medical response/)
  assert.equal(await chat(options), '{}')
})

test('a paid item cannot also be excluded in the summary or reminders, across specialties', async () => {
  const { conflictingScopeFields } = await import('./serviceScope.js')
  const plan = (
    item: string,
    standardNote: string,
    reminder = '',
    cny: [number, number] | null = [100, 150],
  ) => ({
    standardNote,
    medical: [{ item, cny, note: '示例' }],
    reminders: [reminder],
  })
  assert.deepEqual(
    conflictingScopeFields(
      plan('最终固定修复', '不含植骨、最终修复与异地复查。', '不含最终修复、生活费用。'),
    ),
    ['standardNote', 'reminders'],
  )
  assert.deepEqual(conflictingScopeFields(plan('术后常规复查', '含检查，不包括术后复查费。')), [
    'standardNote',
  ])
  assert.deepEqual(conflictingScopeFields(plan('复查', '不含异地复查。')), [])
  assert.deepEqual(conflictingScopeFields(plan('放疗定位', '不含化疗、住院。')), [])
  assert.deepEqual(conflictingScopeFields(plan('住院费', '不含住院。', '', null)), [])
  assert.deepEqual(
    conflictingScopeFields(
      plan('final fixed restoration', 'Excludes bone graft and final restoration.'),
    ),
    ['standardNote'],
  )
  assert.deepEqual(conflictingScopeFields(plan('surgery', 'Excludes surgery follow-up.')), [])
  for (const note of ['Não inclui transporte.', 'Tidak termasuk transporte.'])
    assert.deepEqual(conflictingScopeFields(plan('transporte', note)), ['standardNote'])
})

test('a tariff window cannot trigger a paid timing review or be quoted as a course', async () => {
  const { courseEvidence } = await import('./courseEvidence.js')
  const source = (scope: string) =>
    ({
      records: [{ id: 'example', digest: 'fake', scope }],
      status: 'matched',
      missing: [],
      flags: [],
    }) as unknown as Parameters<typeof courseEvidence>[0]
  let calls = 0
  let prompt = ''
  const stub: NonNullable<Parameters<typeof courseEvidence>[3]> = async ({ messages }) => {
    calls++
    prompt = messages.at(-1)!.content
    return JSON.stringify({
      items: [
        { index: 0, kind: 'course', quote: '6个月' },
        { index: 0, kind: 'course', quote: '持续4周' },
      ],
    })
  }
  const scope = '6个月内同一适应症合并计费。'
  assert.deepEqual(await courseEvidence(source(scope), 'a', 'b', stub), [])
  assert.equal(calls, 0)
  const spans = await courseEvidence(source(scope + '阶段持续4周。'), 'a', 'b', stub)
  assert.equal(calls, 1)
  assert(!prompt.includes('6个月'))
  assert.deepEqual(
    spans.map((x) => x.quote),
    ['持续4周'],
  )
})

test('a review may echo its own positions without turning indexes into medical figures', async () => {
  for (const locale of ['zh', 'en'] as const) {
    const zh = locale === 'zh'
    const rows = Array.from({length: 72}, () => ({note: zh ? '核对费用。' : 'Check the fees.'}))
    const next = zh ? '请问清楚初诊费包含哪些服务。' : 'Ask what the first visit includes.'
    let calls = 0
    await auditGuide({ rows }, {}, locale, () => [], async ({messages}) => {
      calls++
      const {reviewLines} = JSON.parse(messages[1].content)
      return JSON.stringify({edits: reviewLines.map(([id, position, original]: [number,string,string]) =>
        ({id, text: position + (zh ? '：' : ': ') + (id === 3 ? next : original)}))})
    })
    assert.equal(calls, 1)
    assert.equal(rows[3].note, next)
    assert.ok(rows.every(({note}) => !note.includes('rows.')))
  }
})

test('position recovery cannot authorize an amount, move a correction or expose a field name', async () => {
  for (const bad of ['rows.1：费用为1元。', 'rows.0：错误归属。', 'rows.1：']) {
    const rows = ['先核对病史。', '请询问费用。', '先确认日期。']
    const seen: number[][] = []
    await auditGuide({rows}, {}, 'zh', () => [], async ({messages}) => {
      const {reviewLines} = JSON.parse(messages[1].content)
      seen.push(reviewLines.map(([id]: [number]) => id))
      return JSON.stringify({edits: [{id: 1, text: seen.length === 1 ? bad : 'rows.1：请问初诊多少钱？'}]})
    })
    assert.deepEqual(seen, [[0,1,2], [1]])
    assert.deepEqual(rows, ['先核对病史。','请问初诊多少钱？','先确认日期。'])
  }
})

test('the final text review cannot reintroduce excluded, priced items', async () => {
  const copy = { budgetCopy: { patientReminders: ['已含复查。', '费用为估算。', '交通另计。'] } }
  const facts = {
    largestEstimate: '术后常规复查',
    items: [{ item: '术后常规复查', cny: [20, 30] }],
  }
  const lengths: number[] = []
  await auditGuide(
    copy,
    facts,
    'zh',
    () => [],
    async ({ messages }) => {
      const { reviewLines } = JSON.parse(messages[1].content)
      lengths.push(reviewLines.length)
      return JSON.stringify({
        edits: [{ id: 0, text: lengths.length === 1 ? '不含术后复查。' : '包含术后复查。' }],
      })
    },
  )
  assert.deepEqual(lengths, [3, 1])
  assert.equal(copy.budgetCopy.patientReminders[0], '包含术后复查。')
})

test('only a changing, fully reviewed issue may use the last focused correction', async () => {
  const draft = {duration:'Unknown', opening:'Original', priority:'Confirm details'}
  const seen: number[][] = []
  let validations = 0
  await auditGuide({draft}, {}, 'en',
    () => {
      validations++
      return draft.duration === 'Visits depend on the plan.' ? [] : ['duration']
    },
    async ({messages}) => {
      const {reviewLines} = JSON.parse(messages[1].content)
      seen.push(reviewLines.map(([id]: [number]) => id))
      assert.equal(draft.duration, 'Unknown')
      const text = ['Check', 'Check travel', 'Check visit', 'Confirm visit', 'Visits depend on the plan.'][seen.length-1]
      return JSON.stringify({edits:[{id:0,text}]})
    })
  assert.equal(validations,5)
  assert.deepEqual(seen, [[0,1,2],[0],[0],[0],[0]])
  assert.equal(draft.duration,'Visits depend on the plan.')
})

test('malformed full review rechecks every slot and commits both groups together', async () => {
  const sections = { lines: Array.from({length:80}, (_,i)=>'Original line '+i) }
  const counts:number[]=[]
  await auditGuide(sections,{},'en',()=>[],async ({messages})=>{
    const {reviewLines}=JSON.parse(messages[1].content)
    counts.push(reviewLines.length)
    assert.equal(sections.lines[0],'Original line 0')
    // Conflicting replacements are ambiguous. A separate explanatory reason is harmless.
    if(counts.length===1) return '{"edits":[{"id":1,"text":"bad","replacement":"different"}]}'
    return JSON.stringify({edits:[{id:reviewLines[0][0],text:'Reviewed'}]})
  })
  assert.deepEqual(counts,[80,40,40])
  assert.equal(sections.lines[0],'Reviewed')
  assert.equal(sections.lines[40],'Reviewed')
})

test('review booking questions without erasing negation or mistaking care duration for a waiting list',async()=>{
  const routes=[
    { wait:'Guaranteed appointment within 2 days.', tech:'Pathology processing takes 2 days.' },
    { wait:'No guaranteed appointments.' },
    { wait:'No waiting time is available.' },
  ]
  await auditGuide({routes},{},'en',()=>[],async ({messages})=>{
    const {reviewLines,errors}=JSON.parse(messages[1].content)
    assert.deepEqual(errors,[])
    assert.match(reviewLines[0][2],/Ask the clinic/)
    return '{"edits":[]}'
  })
  assert.equal(routes[0].tech,'Pathology processing takes 2 days.')
  assert.equal(routes[1].wait,'No guaranteed appointments.')
  assert.equal(routes[2].wait,'No waiting time is available.')
})

test('verified intake identifiers are accepted throughout narrative checks, while quantities and altered codes fail', () => {
  const intake = '乳腺癌，临床分期 T2N1M0。'
  for (const [key,text] of [
    ['opening', '可向专科咨询 T2N1M0 分期对应的治疗选择。'],
    ['priority', '带上手头已有的分期资料，让医生复核 T2N1M0。'],
    ['uncertainty', '如果复核结果与 T2N1M0 不同，治疗选择也会改变。'],
  ]) {
    const invalid=(s:string)=>reviewCopy({[key]:s},'zh',intake).includes(key as 'opening')
    assert(!invalid(text))
    assert(invalid(text.replace('T2N1M0','T2N0M0')))
    assert(invalid(text+' 需 900 元。'))
  }
})

test('opening, priority and FAQ share the same intake-backed identifier checks', () => {
  for (const [marker,code] of [['EGFR','L858R'],['BRAF','V600E'],['KRAS','G12C'],['','HER2'],['','BRCA1']]) {
    const subject = (marker + ' ' + code).trim()
    for (const loc of ['zh','en'] as const) {
      const text = loc==='zh'
        ? '来华可评估治疗方案。'+subject+'检测结果有助于专科医生判断后续用药。'
        : 'A review of the '+subject+' result can help the team discuss treatment options.'
      const invalid = (s:string) => reviewCopy({opening:s},loc,subject).includes('opening')
      assert(!invalid(text),text)
      assert(invalid(text.replace(code,'X915Z')))
      assert(invalid(text+(loc==='zh'?'费用为800元。':'The fee is USD 800.')))
      assert(invalid(text+(loc==='zh'?'要等15天。':'Allow 15 days.')))
    }
  }
  const full = '专科医生可以和你讨论不同的治疗方案，结合既往的治疗记录和检查结果评估下一步安排。能否在一次行程中完成相关的评估和治疗，要看检查是否齐全、身体情况和医院安排。'
  assert(full.length>75)
  assert(!reviewCopy({opening:full},'zh','').includes('opening'))
})

test('a transport interruption on one correction does not restart unrelated sections', async () => {
  const draft = { captions: ['费用分布','初诊和后续分开','等候期','治疗安排'], opening:'可以先咨询。' }
  const counts:number[]=[]
  await auditGuide({draft},{},'zh',()=>draft.captions[2]==='等候期'?['captions']:[],async({messages})=>{
    const req=JSON.parse(messages[1].content)
    counts.push(req.reviewLines.length)
    if(counts.length===1)return '{"edits":[{"id":4,"text":"可先问专科医生。"}]}'
    if(counts.length===2)throw Error('Incomplete medical response')
    return '{"edits":[{"id":2,"text":"请门诊确认初诊日期"}]}'
  },['captions'])
  assert.deepEqual(counts,[5,1,1])
  assert.equal(draft.opening,'可先问专科医生。')
  assert.equal(draft.captions[2],'请门诊确认初诊日期')
})

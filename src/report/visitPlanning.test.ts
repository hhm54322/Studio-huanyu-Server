import test from 'node:test'
import assert from 'node:assert/strict'
import { resetDraftTiming, schedule } from './patientGuide.js'
import { referencePeriod, applyVisitBasis } from './visitPlanning.js'
import { auditGuide } from './auditGuide.js'
import { reviewCopy } from './writePatientGuide.js'
import type { CourseSpan } from './courseEvidence.js'

const quote = (
  kind: CourseSpan['kind'],
  text: string,
  id = 'registry',
  digest = 'sourceA',
): CourseSpan => ({ kind, id, digest, quote: text })
const base = { trips: [[70, 98]], arrival: [1, 14], treatmentDays: [42, 49], continuous: true }
test('reject model provenance and keep appointment, travel and treatment distinct', () => {
  const draft={schedule:{...base, dailyLiving:false,reference:{range:[1,2]}},stayDays:90}
  resetDraftTiming(draft,'zh')
  const proposed = schedule.parse(draft.schedule)
  assert.equal(proposed.reference,undefined)
  assert.deepEqual(proposed.trips,[])
  assert.equal(proposed.dailyLiving,true)
  const raw = {
    standard: '调强放疗 IMRT',
    schedule: proposed,
    stayDays: 90,
    stay: '70至98天',
    course: '6至7周',
    firstVisit: '1至14天',
  } as Parameters<typeof applyVisitBasis>[0]
  const span = '鼻咽癌外照射5至7周，通常工作日每天一次。'
  applyVisitBasis(
    raw,
    [quote('course', span, 'npcExternalTime'), quote('cadence', span, 'npcExternalTime')],
    '鼻咽癌',
    'zh',
  )
  assert.equal(raw.schedule?.arrival, null)
  assert.deepEqual(raw.schedule?.reference?.range, [5, 7])
  assert.equal(raw.schedule?.reference?.series, true)
  assert.deepEqual(raw.schedule?.trips, [])
  assert.equal(raw.schedule?.dailyLiving, true)
  assert.doesNotMatch(raw.stay + raw.firstVisit, /70|98|14/)
  applyVisitBasis(raw, [], '', 'zh')
  assert.equal(raw.schedule?.reference, undefined)
  assert.equal(raw.schedule?.treatmentDays, null)
})
test('only use matching evidence, separate an interval in a study from a clinical duration', () => {
  const item = quote('course', '研究中临时修复至最终修复间隔3至6个月。', 'archTime')
  const result = referencePeriod([item], '牙列缺失', '半口种植即刻负重')
  assert.ok(result?.staged && result.study)
  assert.equal(referencePeriod([item], '牙列缺失', '单颗牙常规种植'), undefined)
  assert.equal(
    referencePeriod(
      [quote('phase', '常规种植愈合可需 3–6 个月，复诊约4至6次。', 'dentalTime')],
      '牙科',
      '常规种植',
    )?.healing,
    true,
  )
})
test('new specialties require exact unambiguous durations, never assume that another source supplies frequency', () => {
  const course = quote('course', '3–5 weeks')
  assert.equal(
    referencePeriod([course, quote('cadence', 'daily', 'other', 'sourceB')], '', '')?.series,
    false,
  )
  assert.equal(referencePeriod([course, quote('course', '4 to 8 weeks')], '', ''), undefined)
  for (const q of ['follow up', 'billing 2–5 weeks', '2–5 weeks and 8–12 days', '25–2天', '0至3周'])
    assert.equal(referencePeriod([quote('course', q)], '', ''), undefined)
  assert.equal(referencePeriod([quote('phase', '住院2到3天')], '', ''), undefined)
})
test('check the role of upgrade, safety, family rest and appointment captions', () => {
  const review = (v: object, urgent = false) =>
    reviewCopy(v as Record<string, unknown>, 80, 'zh', '', [], urgent)
  assert.ok(review({ next: '先完成所有检查再来华' }).includes('next'))
  assert.ok(review({ next: '先在当地急诊就医。' }, true).includes('next'))
  assert.ok(!review({ next: '现在可以咨询国内口腔专科，了解保牙的费用和复诊次数。' },true).includes('next'))
  assert.ok(review({ next: '先把检查做完才能来华咨询专科医生。' },true).includes('next'))
  assert.ok(
    !review({
      next: '先确认现有资料能否受理，再升级付费专业版，核对各项费用及合适的专家。',
    }).includes('next'),
  )
  assert.ok(
    review({ captions: ['费用重点', '复诊另约', '安排复查', '留出恢复期'] }).includes('captions'),
  )
  assert.ok(review({ courseTitle: '调强化疗周期' }).includes('courseTitle'))
  assert.ok(
    review({
      family: [
        ['一', '记下问题'],
        ['二', '安排食宿'],
        ['三', '去医院'],
      ],
    }).includes('family'),
  )
})

test('keep travel labels short and do not treat the name of a research centre as a cohort', () => {
  assert.ok(
    reviewCopy(
      { timingLabels: ['到院初诊后再另行安排', '按预约就诊', '复查决定'] },
      90,
      'zh',
      '',
    ).includes('timingLabels'),
  )
  assert.equal(
    referencePeriod([quote('course', '某研究中心介绍服务为5至7周。')], '', '')?.study,
    false,
  )
})

import { separateConditionalFees } from './serviceScope.js'
test('a conditional charge excluded in both places is separate, an unknown core fee blocks a total', () => {
  const excluded = { item: '追加处理', note: '评估后按需另计', cny: null }
  const main = { item: '检查', note: '先确认范围', cny: null }
  const plan = {
    standardNote: '含治疗；不含追加处理。',
    medical: [{ item: '治疗', note: '按次', cny: [20, 30] }, excluded, main],
    extras: [],
  } as Parameters<typeof separateConditionalFees>[0]
  separateConditionalFees(plan)
  assert.deepEqual(plan.extras, [excluded])
  assert.deepEqual(
    plan.medical.map((row) => row.item),
    ['治疗', '检查'],
  )
  plan.standardNote = '含治疗和追加处理。'
  plan.medical.push(excluded)
  plan.extras = []
  separateConditionalFees(plan)
  assert.equal(plan.medical.length, 3)
})

test('echoed lines do not exhaust the edit limit or trigger a new model request', async () => {
  const paragraphs = Array.from({ length: 106 }, (_, i) => '段落' + i)
  const original = [...paragraphs]
  let count = 0
  await auditGuide(
    { paragraphs },
    {},
    'zh',
    () => [],
    async () => {
      count++
      return JSON.stringify({
        edits: original.map((text, id) => ({ id, text: id < 8 ? '修改' + text : text })),
      })
    },
  )
  assert.equal(count, 1)
  assert.deepEqual(
    paragraphs,
    original.map((text, id) => (id < 8 ? '修改' + text : text)),
  )
})

test('a repeated ID after an echo or over 60 actual changes is rejected before applying anything', async () => {
  const paragraphs = Array.from({ length: 61 }, (_, i) => '原文' + i)
  const original = [...paragraphs]
  let count = 0
  await auditGuide(
    { paragraphs },
    {},
    'zh',
    () => [],
    async () => {
      assert.deepEqual(paragraphs, original)
      count++
      if (count === 1)
        return JSON.stringify({
          edits: [
            { id: 0, text: original[0] },
            { id: 0, text: '重复' },
          ],
        })
      if (count === 2)
        return JSON.stringify({ edits: original.map((text, id) => ({ id, text: '修改' + text })) })
      return JSON.stringify({ edits: [] })
    },
  )
  assert.equal(count, 3)
  assert.deepEqual(paragraphs, original)
})

test('reject new written-out periods and explain which line to fix', async () => {
  const draft = { faq: [['什么时候复查？', '按医嘱复诊']] }
  let calls = 0
  await auditGuide(
    { draft },
    {},
    'zh',
    () => [],
    async ({ messages }) => {
      const { errors } = JSON.parse(messages[1].content)
      calls++
      if (calls === 1) return JSON.stringify({ edits: [{ id: 1, text: '一周后复诊' }] })
      assert.match(errors[0], /invalid edit 1.*中文时长/)
      return JSON.stringify({ edits: [] })
    },
  )
  assert.equal(calls, 2)
  assert.equal(draft.faq[0][1], '按医嘱复诊')
})

test('the hospital section cannot turn a complete workup into an entry condition or a study into a schedule', async () => {
  const draft = { captions: ['费用', '行程', '门诊', '复诊节奏按研究随访，个人以复查为准'] }
  const teamCopy = { selection: '来华第一步是带齐检查报告。' }
  const hospitals = [{ choiceSummary: '先做影像检查，再决定是否分次来华。' }]
  await auditGuide(
    { draft, teamCopy, hospitals },
    {},
    'zh',
    () => [],
    async ({ messages }) => {
      const { errors } = JSON.parse(messages[1].content)
      assert.equal(errors.length, 3)
      assert.match(errors[0], /ID 3.*研究/)
      assert.match(errors[1], /ID 4.*到院后/)
      assert.match(errors[2], /ID 5.*到院后/)
      return JSON.stringify({
        edits: [
          { id: 3, text: '研究仅供参考，间隔请医生判断' },
          { id: 4, text: '可先咨询来华初诊，已有的报告可以带来。' },
          { id: 5, text: '来华初诊时请医生评估是否需要影像检查。' },
        ],
      })
    },
  )
  assert.equal(draft.captions[3], '研究仅供参考，间隔请医生判断')
})

test('largest expense must come from the chart and accept the matching chart label', async () => {
  const draft = { captions: ['费用大头在其他耗材', '行程', '初诊', '节奏'] }
  const budgetCopy = { costAdvice: '最大开支是备选方案设备' }
  const facts = {
    largestEstimate: '常规手术与耗材',
    items: [{ item: '常规手术与耗材', chartLabel: '手术耗材' }],
  }
  await auditGuide(
    { draft, budgetCopy },
    facts,
    'zh',
    () => [],
    async ({ messages }) => {
      const { errors } = JSON.parse(messages[1].content)
      assert.equal(errors.length, 2)
      return JSON.stringify({
        edits: [
          { id: 0, text: '费用大头在常规手术及耗材' },
          { id: 4, text: '最大开支是手术耗材' },
        ],
      })
    },
  )
  assert.equal(budgetCopy.costAdvice, '最大开支是手术耗材')
})

test('ask the reviewer to shorten a caption rather than wrapping the last character alone', async () => {
  const draft = {
    captions: ['医疗预算', '停留阶段', '预约时告诉协调员可到院日期或翻译需求', '阶段安排'],
  }
  await auditGuide(
    { draft },
    {},
    'zh',
    () => [],
    async ({ messages }) => {
      const { errors } = JSON.parse(messages[1].content)
      assert.match(errors[0], /ID 2.*压缩/)
      return JSON.stringify({ edits: [{ id: 2, text: '预约时说明到院日期和语言需求' }] })
    },
  )
  assert.equal(draft.captions[2], '预约时说明到院日期和语言需求')
})

test('arrival references follow hospital cities unless the patient supplied a transit city', async () => {
  const hospitals = [{ city: '天津' }, { city: '北京' }, { city: '齐齐哈尔' }]
  for (const [time, complaint, conflict] of [
    ['抵沪后', '', true],
    ['抵达上海后', '', true],
    ['抵京后', '', false],
    ['抵沪后', '经上海转机', false],
    ['到达医院', '', false],
  ] as const) {
    const draft = { timeline: [{ time }] }
    let checked = false
    await auditGuide({ draft }, { hospitals, complaint }, 'zh', () => [], async ({ messages }) => {
      const { errors } = JSON.parse(messages[1].content)
      checked = true
      assert.equal(/行程城市/.test(JSON.stringify(errors)), conflict)
      return JSON.stringify({ edits: conflict ? [{ id: 0, text: '到院初诊' }] : [] })
    })
    assert.ok(checked)
    assert.equal(draft.timeline[0].time, conflict ? '到院初诊' : time)
  }
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { schedule, stayRange, timingIssue } from './patientGuide.js'
import { reviewCopy } from './writePatientGuide.js'
test('separate arrival, cumulative local stays and elapsed course', () => {
  const data = schedule.parse({
    trips: [
      [7, 10],
      [15, 20],
    ],
    arrival: null,
    treatmentDays: [90, 180],
    continuous: false,
  })
  assert.deepEqual(stayRange(data), [22, 30])
  assert.equal(timingIssue(data, 26), undefined)
  assert.ok(timingIssue(data, 90))
  assert.ok(timingIssue({ ...data, arrival: [1, 12] }, 26))
  assert.ok(timingIssue({ ...data, continuous: true }, 26))
  assert.ok(timingIssue({ ...data, trips: [[15, 21]], continuous: true }, 20))
  assert.equal(
    timingIssue({ ...data, trips: [[42, 56]], treatmentDays: [42, 49], continuous: true }, 50),
    undefined,
  )
  assert.equal(schedule.safeParse({ ...data, trips: [[3, 2]] }).success, false)
})
test('score, distinct captions, language and ungrounded numbers fail independently', () => {
  const check = (v: Record<string, unknown>) => reviewCopy(v, 80, 'zh', '')
  assert.ok(check({ opening: '可行性评分是90分' }).includes('opening'))
  assert.ok(!check({ opening: '可行性评分是80分' }).includes('opening'))
  assert.ok(check({ next: '费用精确到10%' }).includes('next'))
  assert.ok(check({ captions: Array(4).fill('请提前联系医院预约') }).includes('captions'))
  assert.ok(check({ courseTitle: '主要治疗完整周期' }).includes('courseTitle'))
  assert.ok(reviewCopy({ priority: '待检查' }, 80, 'en', '').includes('priority'))
})

import { groundedWindow } from './courseWindow.js'
test('require an exact treatment span with the right unit and compatible stay', () => {
  const text = '准备约1周，核心治疗约6–7周，总行程约10周。'
  const plan = {
    trips: [[65, 72] as [number, number]],
    arrival: null,
    treatmentDays: null,
    continuous: true,
  }
  const quote = { quote: '6–7周', low: 6, high: 7, daysPerUnit: 7 }
  assert.deepEqual(groundedWindow(quote, text, plan), [42, 49])
  assert.equal(groundedWindow({ ...quote, daysPerUnit: 1 }, text, plan), undefined)
  assert.equal(groundedWindow({ ...quote, low: 5 }, text, plan), undefined)
  assert.equal(groundedWindow(quote, '只有行程十周', plan), undefined)
  assert.equal(groundedWindow(quote, text, { ...plan, trips: [[2, 6]] }), undefined)
})
test('a digit in a supplied procedure name is distinct from a new count', () => {
  const row = { priority: '先评估是否适合All-on-6。' }
  assert.ok(!reviewCopy(row, 75, 'zh', '', ['All-on-6种植']).includes('priority'))
  assert.ok(reviewCopy(row, 75, 'zh', '', ['All-on-4种植']).includes('priority'))
  assert.ok(
    reviewCopy({ priority: '需复查6次' }, 75, 'zh', '', ['All-on-6种植']).includes('priority'),
  )
})
test('a travel scenario cannot become an assurance about number of visits', () => {
  assert.ok(reviewCopy({ priority: '通常不必分次来。' }, 55, 'zh', '').includes('priority'))
  assert.ok(
    !reviewCopy({ priority: '是否分次来华要等检查后确认。' }, 55, 'zh', '').includes('priority'),
  )
})

import { reviewTripScope } from './courseWindow.js'
test('travel repair cannot overwrite the base price or adopt insufficient days', async () => {
  const b = {
    standard: '基准',
    alternative: '备选',
    course: '四周',
    stay: '按备选估算',
    stayDays: 35,
    schedule: {
      trips: [[28, 40] as [number, number]],
      arrival: null,
      treatmentDays: [28, 28] as [number, number],
      continuous: true,
    },
    medical: [500],
  }
  let n = 0
  await reviewTripScope(b, 'zh', async () =>
    JSON.stringify({
      consistent: false,
      stay: '按基准估算',
      trips: ++n === 1 ? [[5, 7]] : [[28, 35]],
      stayDays: 30,
      medical: [1],
    }),
  )
  assert.equal(n, 2)
  assert.equal(b.stayDays, 30)
  assert.deepEqual(b.medical, [500])
  assert.equal(b.stay, '按基准估算')
})
test('treatment with assessment is not labeled assessment only', () => {
  const terms = ['模拟项目评估与治疗']
  assert.ok(
    reviewCopy({ courseTitle: '项目评估周期' }, 70, 'zh', '', terms).includes('courseTitle'),
  )
  assert.ok(
    !reviewCopy({ courseTitle: '项目治疗周期' }, 70, 'zh', '', terms).includes('courseTitle'),
  )
})

import { auditGuide } from './auditGuide.js'
test('only editable text is exposed, reject ungrounded numbers, invalid IDs and duplicate edits atomically', async () => {
  const section = { copy: '先看报告', note: '核实费用', amount: 520 }
  let step = 0
  await auditGuide(
    { section },
    { price: 520 },
    'zh',
    () => [],
    async ({ messages }) => {
      const { reviewLines } = JSON.parse(messages[1].content)
      assert.equal(reviewLines.length, 2)
      assert.equal(section.copy, '先看报告')
      const bad = [
        { id: 1, text: '改成800元' },
        { id: 20, text: '改写' },
        { id: 0, text: '重复修改' },
      ]
      return JSON.stringify({
        edits: [{ id: 0, text: '先核对已有资料' }, ...(step < 3 ? [bad[step++]] : [])],
      })
    },
  )
  assert.deepEqual(section, { copy: '先核对已有资料', note: '核实费用', amount: 520 })
})
test('semantic review fails closed after bounded attempts and rolls back failed validation', async () => {
  const section = { text: '保留' }
  let turns = 0
  await assert.rejects(
    auditGuide(
      { section },
      {},
      'zh',
      () => ['unsafe'],
      async () => {
        turns++
        return JSON.stringify({ edits: [{ id: 0, text: '不可接受' }] })
      },
    ),
    /SEMANTIC_REVIEW_FAILED/,
  )
  assert.equal(turns, 4)
  assert.equal(section.text, '保留')
})
import { weeklyWindow } from './courseWindow.js'
test('derive weeks only for one scheduled series with an explicit frequency', () => {
  const s = {
    trips: [[49, 70] as [number, number]],
    continuous: true,
    arrival: null,
    treatmentDays: null,
  }
  assert.deepEqual(weeklyWindow('假设30–35次、每周5次', s), [42, 49])
  assert.deepEqual(weeklyWindow('12 sessions, 3 per week', s), [28, 28])
  for (const invalid of [
    '30次',
    '30次，每周0次',
    '35次，每周4至5次',
    '20次，每周5次，10次，每周5次',
    '10次，每周2次，中断',
  ])
    assert.equal(weeklyWindow(invalid, s), undefined)
  assert.equal(weeklyWindow('30次，每周5次', { ...s, continuous: false }), undefined)
})

import { matchingWindow } from './courseWindow.js'
import { localizeStrings } from './reportLocale.js'
test('a single unambiguous duration must agree with the structured schedule', () => {
  const s = {
    trips: [[90, 180] as [number, number]],
    continuous: true,
    arrival: null,
    treatmentDays: [90, 180] as [number, number],
  }
  assert.deepEqual(matchingWindow('curso de 90 a 180 dias', s), [90, 180])
  assert.equal(matchingWindow('curso de 90 a 120 dias', s), undefined)
  assert.equal(matchingWindow('temporary 90-180 days', s), undefined)
  assert.equal(matchingWindow('3 days + 90-180 days', s), undefined)
})
test('localization keeps opening and priority on separate lines', async () => {
  const source = '评分55分\n先整理病历'
  const result = await localizeStrings(
    { message: source, treatment: source },
    'pt',
    async (lines) => {
      assert.deepEqual(lines, ['评分55分', '先整理病历'])
      return { '0': 'Pontuação 55', '1': 'Prepare os documentos' }
    },
  )
  assert.equal(result.message, 'Pontuação 55\nPrepare os documentos')
  assert.equal(result.treatment, result.message)
})
test('the guide distinguishes a short visit from a longer course in every section', () => {
  const s = {
    trips: [[14, 21] as [number, number]],
    continuous: false,
    arrival: null,
    treatmentDays: [90, 270] as [number, number],
  }
  assert.ok(
    reviewCopy({ duration: '一次连续在华完成检查与治疗' }, 60, 'zh', '', [], false, s).includes(
      'duration',
    ),
  )
  assert.ok(
    reviewCopy({ duration: 'One trip for the full course' }, 60, 'en', '', [], false, s).includes(
      'duration',
    ),
  )
  assert.ok(
    !reviewCopy(
      { duration: '在华停留只计就诊阶段，后续安排要等复诊确认。' },
      60,
      'zh',
      '',
      [],
      false,
      s,
    ).includes('duration'),
  )
  assert.ok(
    reviewCopy({ opening: '来华就医可行性评分60分，代表准备程度。' }, 60, 'zh', '').includes(
      'opening',
    ),
  )
})
import { refineCourse } from './courseWindow.js'
test('a temporary phase must not be labelled as the whole episode', async () => {
  const plan = {
    continuous: true,
    trips: [[14, 21] as [number, number]],
    arrival: null,
    treatmentDays: null,
  }
  const stage = '临时处理约7-21天'
  const quote = { quote: '7-21天', low: 7, high: 21, daysPerUnit: 1 }
  const text = stage + '，正式修复在回国后另约。'
  const title = await refineCourse('修复', text, plan, async () =>
    JSON.stringify({ ...quote, stage, title: '临时处理周期' }),
  )
  assert.equal(title, '临时处理周期')
  assert.deepEqual(plan.treatmentDays, [7, 21])
  await refineCourse('修复', text, plan, async () => JSON.stringify(quote))
  assert.equal(plan.treatmentDays, null)
})
test('misplaced cost explanation cannot pass as a stay caption', () => {
  assert.ok(
    reviewCopy(
      { captions: ['与手术范围有关', '计划费用占大头', '带上既往资料', '分阶段进行'] },
      70,
      'zh',
      '',
    ).includes('captions'),
  )
})
import { retryDelay } from './medicalLlmProvider.js'
test('provider backoff respects both forms of Retry-After and is bounded', () => {
  assert.equal(retryDelay('5', 0, 0), 5000)
  assert.equal(retryDelay(new Date(10000).toUTCString(), 0, 0), 10000)
  assert.equal(retryDelay('incorrect', 1, 0), 5000)
  assert.equal(retryDelay('700', 0, 0), 60000)
})
test('avoid duplicated closing clauses in the two opening paragraphs', () => {
  const repeated = '在结果出来之前还没法确定准确金额。'
  assert.ok(
    reviewCopy(
      { priority: '先看看资料。' + repeated, uncertainty: '方案跟检查有关。' + repeated },
      55,
      'zh',
      '',
    ).includes('uncertainty'),
  )
})
test('the next action does not repeat the full checklist or assume one visit is enough', () => {
  const errors = reviewCopy(
    {
      next: '准备病历、影像、用药清单、体检结果。',
      opening: '可以按一次连续在华完成来安排，来华就医可行性评分为55分。',
    },
    55,
    'zh',
    '',
  )
  assert(errors.includes('opening'))
  assert(errors.includes('next'))
})

test('unscored openings give a next step without a fabricated score', () => {
  const rejected = (opening: string) => reviewCopy({ opening }, null, 'zh', '').includes('opening')
  assert.equal(rejected('请先确认相关专科是否接诊。'), false)
  for (const text of ['可行性评分为null分', '可行性评分为零分', '可行性评分为90分']) {
    assert.equal(rejected(text), true)
  }
})

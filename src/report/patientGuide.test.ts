import { test } from 'node:test'
import assert from 'node:assert/strict'
import { schedule, stayRange, resetDraftTiming } from './patientGuide.js'
import { distinctEnding } from './briefOpening.js'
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
  for (const locale of ['zh','en']) {
    const draft = { schedule:data, stayDays:90, firstVisit:'12', stay:'100' }
    resetDraftTiming(draft,locale)
    assert.equal('stayDays' in draft,false)
    assert.deepEqual(draft.schedule.trips,[])
    assert.equal(draft.schedule.arrival,null)
    assert.equal(draft.schedule.treatmentDays,null)
    assert.equal(draft.schedule.dailyLiving,true)
    assert.doesNotMatch(draft.stay+draft.firstVisit,/\d/)
  }
  assert.equal(schedule.safeParse({ ...data, trips: [[3, 2]] }).success, false)
})
test('score, distinct captions, language and ungrounded numbers fail independently', () => {
  const check = (v: Record<string, unknown>) => reviewCopy(v, 'zh', '')
  assert.ok(check({ opening: '可行性评分是90分' }).includes('opening'))
  assert.ok(check({ opening: '可行性评分是80分' }).includes('opening'))
  assert.ok(!check({ opening: '来华可先由专科医生评估能否手术。' }).includes('opening'))
  assert.ok(check({ next: '费用精确到10%' }).includes('next'))
  assert.ok(check({ captions: Array(4).fill('请提前联系医院预约') }).includes('captions'))
  assert.ok(check({ courseTitle: '主要治疗完整周期' }).includes('courseTitle'))
  assert.ok(reviewCopy({ priority: '待检查' }, 'en', '').includes('priority'))
})

test('a digit in a supplied procedure name is distinct from a new count', () => {
  const row = { priority: '先评估是否适合All-on-6。' }
  assert.ok(!reviewCopy(row, 'zh', '', ['All-on-6种植']).includes('priority'))
  assert.ok(reviewCopy(row, 'zh', '', ['All-on-4种植']).includes('priority'))
  assert.ok(
    reviewCopy({ priority: '需复查6次' }, 'zh', '', ['All-on-6种植']).includes('priority'),
  )
})
test('a travel scenario cannot become an assurance about number of visits', () => {
  assert.ok(reviewCopy({ priority: '通常不必分次来。' }, 'zh', '').includes('priority'))
  assert.ok(
    !reviewCopy({ priority: '是否分次来华要等检查后确认。' }, 'zh', '').includes('priority'),
  )
})

test('a repeated procedure or punctuation alone cannot reject two different answers', () => {
  const shared='术后病理、切缘和淋巴结结果'
  const priority='医生会结合'+shared+'评估后续治疗。费用包括手术、麻醉、常规耗材与住院护理。'
  const uncertainty=shared+'会影响放疗安排，医生可以据此解释是否需要追加治疗。'
  const errors = reviewCopy({priority,uncertainty},'zh','')
  assert(!errors.includes('priority') && !errors.includes('uncertainty'))
})

test('treatment with assessment is not labeled assessment only', () => {
  const terms = ['模拟项目评估与治疗']
  assert.ok(
    reviewCopy({ courseTitle: '项目评估周期' }, 'zh', '', terms).includes('courseTitle'),
  )
  assert.ok(
    !reviewCopy({ courseTitle: '项目治疗周期' }, 'zh', '', terms).includes('courseTitle'),
  )
})

import { auditGuide } from './auditGuide.js'
test('a speculative mailing instruction does not displace a valid first contact step', async () => {
  const first = '先说明就诊目的，确认预约方式、需要带的资料和初诊费用。'
  const draft = {timeline:[{description:first}]}
  let turns=0
  await auditGuide({draft},{},'zh',()=>[],async()=>{
    turns++
    return JSON.stringify({edits:[{id:0,text:'出发前请邮寄病历原件。'}]})
  })
  assert.equal(turns,1)
  assert.equal(draft.timeline[0].description,first)
})

test('a proposed unsupported date or a rephrased percentage leaves an already valid fact intact', async()=>{
  const draft={duration:'返程要根据恢复情况和复查安排决定。'}
  const teamCopy={background:'Ki-67 15%，尚未开始治疗。'}
  const proof=structuredClone({draft,teamCopy})
  let n=0
  await auditGuide({draft,teamCopy},{},'zh',()=>[],async()=>{
    n++
    return JSON.stringify({edits:[{id:0,text:'术后10天返程。'},{id:1,text:'尚未开始治疗，Ki-67 15%。'}]})
  })
  assert.equal(n,1)
  assert.deepEqual({draft,teamCopy},proof)
})
test('unambiguous provider envelopes and tuple edits receive the same checks', async () => {
  const section = {copy:'先看报告',note:'核实费用'}
  let calls = 0
  await auditGuide({section}, {}, 'zh', () => [], async () => {
    calls++
    return JSON.stringify({result:{edits:[['0','先核对已有资料'],{id:1,text:'问清项目和费用',reason:'internal'}]}})
  })
  assert.equal(calls,1)
  assert.deepEqual(section,{copy:'先核对已有资料',note:'问清项目和费用'})
})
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
import { localizeStrings } from './reportLocale.js'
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
    reviewCopy({ duration: '一次连续在华完成检查与治疗' }, 'zh', '', [], false, s).includes(
      'duration',
    ),
  )
  assert.ok(
    reviewCopy({ duration: 'One trip for the full course' }, 'en', '', [], false, s).includes(
      'duration',
    ),
  )
  assert.ok(
    !reviewCopy(
      { duration: '在华停留只计就诊阶段，后续安排要等复诊确认。' },
      'zh',
      '',
      [],
      false,
      s,
    ).includes('duration'),
  )
  assert.ok(
    reviewCopy({ opening: '来华就医可行性评分60分，代表准备程度。' }, 'zh', '').includes(
      'opening',
    ),
  )
})
test('misplaced cost explanation cannot pass as a stay caption', () => {
  assert.ok(
    reviewCopy(
      { captions: ['与手术范围有关', '计划费用占大头', '带上既往资料', '分阶段进行'] },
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
  const draft = { priority: '先看看资料。' + repeated, uncertainty: '方案跟检查有关。' + repeated }
  distinctEnding(draft)
  assert.equal(draft.priority,'先看看资料。'+repeated)
  assert.equal(draft.uncertainty,'方案跟检查有关。')
  const english = { priority: 'Discuss the results. Extra tests may cost more.', uncertainty: 'Wait for the scan. Extra tests may cost more.' }
  distinctEnding(english)
  assert.equal(english.uncertainty,'Wait for the scan.')
})
test('the next action does not repeat the full checklist or assume one visit is enough', () => {
  const errors = reviewCopy(
    {
      next: '准备病历、影像、用药清单、体检结果。',
      opening: '可以按一次连续在华完成来安排，来华就医可行性评分为55分。',
    },
    'zh',
    '',
  )
  assert(errors.includes('opening'))
  assert(errors.includes('next'))
})

test('unscored openings give a next step without a fabricated score', () => {
  const rejected = (opening: string) => reviewCopy({ opening }, 'zh', '').includes('opening')
  assert.equal(rejected('请先确认相关专科是否接诊。'), false)
  for (const text of ['可行性评分为null分', '可行性评分为零分', '可行性评分为90分']) {
    assert.equal(rejected(text), true)
  }
})

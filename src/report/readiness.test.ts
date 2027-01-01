import { technology } from './pricing/technology.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readiness } from './readiness.js'
import { lungScope, scopeConflict } from './comparisonScope.js'
import { departmental } from './pricing/departmentProfiles.js'
import { sources, type Evidence } from './pricing/catalog.js'
import { cohorts } from './pricing/cohorts.js'
import { reportSubmissionSchema } from '../validators/reportSubmission.js'
const now = Date.parse('2026-12-22T00:00:00Z')
const intake = reportSubmissionSchema.parse({
  locale: 'zh',
  basicInfo: {
    fullName: 'QA',
    email: 'qa@example.invalid',
    gender: 'female',
    visitPurpose: 'other',
    chiefComplaint: '咨询',
    preferredLanguage: 'zh',
  },
  selectedRegions: ['north_america'],
})
const verified = { checkedAt: new Date(now).toISOString(), digest: '1'.repeat(64) }
const tariff = (id: 'bj' | 'cd') => ({
  ...verified,
  id,
  url: sources[id].url,
  items: [{ method: 'imrt', currency: 'CNY', source: id, amount: 1 }],
})
const price = {
  status: 'matched',
  flags: [],
  missing: [],
  records: [tariff('bj')],
} as unknown as Evidence
const url = 'https://doi.org/' + cohorts.npcChina.doi
const refs = {
  ...price,
  references: [{ ...verified, id: 'npcChina', url }],
  studySamples: [{ country: 'CN', url, count: 2607 }],
} as unknown as Evidence
const context = { specialty: 'nasopharyngeal_cancer', disease: '鼻咽癌', standard: 'IMRT' }
const calc = (e = refs) => readiness(intake, e, true, now, context)
test('v5 score weights measure domestic resource availability, never form completion', () => {
  const a = structuredClone(intake)
  a.basicInfo.preferredLanguage = ''
  a.basicInfo.gender = 'other'
  a.basicInfo.nationality = 'US'
  a.basicInfo.expectedTreatmentTime = 'within_1_month'
  a.parsedFiles.push({ status: 'parsed', text: 'Example' } as (typeof a.parsedFiles)[number])
  const result = calc()
  assert.deepEqual(result.factors, {
    access: 25,
    technology: 22,
    pathway: 20,
    cost: 3,
    timing: 0,
    support: 5,
  })
  assert.equal(result.score, 75)
  assert.deepEqual(readiness(a, refs, true, now, context), result)
  assert.deepEqual(calc({ ...refs, records: [...refs.records, ...refs.records] }), result)
  assert.equal(
    calc({
      ...refs,
      records: [
        ...refs.records,
        {
          ...refs.records[0]!,
          id: 'cd',
          url: sources.cd.url,
          items: [{ ...refs.records[0]!.items[0]!, source: 'cd' }],
        },
      ],
    }).score,
    78,
  )
})
test('exclude malformed, future, invalid, missing, foreign and unrelated tariffs', () => {
  for (const bad of [
    { checkedAt: new Date(now + 1).toISOString() },
    { checkedAt: 'invalid' },
    { digest: 'bad' },
    { validThrough: '2026-12-21' },
    { url: 'https://example.com' },
  ]) {
    assert.equal(
      calc({ ...refs, records: refs.records.map((r) => ({ ...r, ...bad })) }).factors.cost,
      0,
    )
  }
  assert.equal(calc({ ...refs, missing: ['bj'] }).factors.cost, 0)
  for (const bad of [
    { currency: 'USD' },
    { method: 'proton' },
    { method: 'implantSystem' },
    { method: 'visit' },
    { amount: 0 },
  ] as const) {
    assert.equal(
      calc({
        ...refs,
        records: refs.records.map((r) => ({ ...r, items: r.items.map((i) => ({ ...i, ...bad })) })),
      }).factors.cost,
      0,
    )
  }
})
test('resource gaps cannot earn treatment credit and urgent or mismatched visits are on hold', () => {
  for (const flag of ['urgent', 'mismatch'] as const) {
    const result = readiness(intake, refs, true, now, { ...context, [flag]: true })
    assert.equal(result.score, 0)
    assert.equal(result.scoreBasis.focus,'hold')
    assert.equal(result.scoreBasis.status, flag)
  }
  assert.equal(readiness(intake, price, true, now, { standard: 'IMRT' }).scoreBasis.focus, 'resources')
  assert.equal(readiness(intake, refs, false, now, { ...context, specialty: 'other' }).scoreBasis.focus, 'resources')
  assert.equal(calc({ ...refs, records: [], flags: ['missing_reference:npcChina'] }).scoreBasis.focus, 'resources')
  assert.equal(readiness(intake, refs, true, now + 7 * 86400000 + 1, context).scoreBasis.focus, calc().scoreBasis.focus)
  const more = structuredClone(refs)
  more.studySamples![0]!.count = 999999
  assert.deepEqual(calc(more), calc())
  more.studySamples![0]!.country = 'US'
  assert.equal(calc({ ...more, records: [] }).scoreBasis.focus, 'resources')
})

test('a different treatment in the request cannot turn an alternative into the primary technology', () => {
  const ref = { ...verified, id: 'ruijinProton', url: technology.ruijinProton.url }
  const evidence = { ...price, records: [], references: [ref] } as unknown as Evidence
  const a = structuredClone(intake)
  a.basicInfo.chiefComplaint = '比较质子和调强'
  assert.equal(readiness(a, evidence, true, now, context).scoreBasis.focus, 'resources')
  assert.equal(readiness(a, evidence, true, now, { ...context, standard: '质子放疗' }).score, 80)
})

test('foreign source mislabeled in CNY is excluded even with a matching procedure name', () => {
  const record = {
    ...verified,
    id: 'qst',
    url: sources.qst.url,
    items: [{ source: 'qst', method: 'carbon', currency: 'CNY', amount: 1234 }],
  }
  const e = { ...price, records: [record] } as unknown as Evidence
  const result = readiness(intake, e, true, now, { ...context, standard: '重离子放疗' })
  assert.equal(result.factors.cost, 0)
})

import { courseEvidence } from './courseEvidence.js'
test('new treatment summaries can support timing without a new scoring rule', async () => {
  const summary = '示例疗程共8周，每周两次。'
  const e = {
    ...refs,
    references: [
      { ...verified, id: 'unseenSource', url: 'https://example.com', summary, summaryEn: '' },
    ],
  }
  const spans = await courseEvidence(e, '示例', '新方案', async () =>
    JSON.stringify({
      items: [
        { index: 0, kind: 'course', quote: '疗程共8周' },
        { index: 0, kind: 'cadence', quote: '每周两次' },
        { index: 0, kind: 'phase', quote: '不存在的5周' },
      ],
    }),
  )
  assert.deepEqual(
    spans.map((s) => s.kind),
    ['course', 'cadence'],
  )
  // An unapproved host still cannot influence points.
  assert.equal(readiness(intake, e, true, now, { ...context, spans }).factors.timing, 0)
})
test('billing windows and nights are not full courses', async () => {
  const summary = 'USD 200 from 41 days before through 154 days after surgery'
  const e = {
    ...refs,
    references: [{ ...verified, id: 'study', url, summary, summaryEn: '' }],
    records: refs.records.map((r) => ({ ...r, scope: '4 nights' })),
  }
  const result = await courseEvidence(e, 'a', 'b', async () => {
    assert.fail('should not call model')
  })
  assert.deepEqual(
    result.map((r) => r.kind),
    ['phase'],
  )
})
test('timing evidence remains scoped across repeated polling intervals', async () => {
  const e = {
    ...refs,
    references: [
      {
        ...verified,
        id: 'npcExternalTime',
        url: 'https://www.cancerresearchuk.org/about-cancer/nasopharyngeal-cancer/treatment/radiotherapy/external',
        summary: '疗程5至7周，通常工作日每天一次。',
        summaryEn: '',
      },
      ...refs.references!,
    ],
  }
  const spans = await courseEvidence(e, '鼻咽癌', 'IMRT')
  const current = readiness(intake, e, true, now, { ...context, spans })
  assert.equal(current.factors.timing, 10)
  assert.equal(current.factors.support, 5)
  assert.equal((await courseEvidence(e, '鼻咽癌', '其他方案')).length, 0)
  assert.equal(
    readiness(intake, e, true, now + 8 * 86400000, { ...context, spans }).factors.timing,
    current.factors.timing,
  )
})

test('a verified lung oncology service supports a consultation without evidence of a treatment', () => {
  const profile = departmental.pkuPulmonary
  const service = { ...verified, id: 'pkuPulmonary', url: profile.url, summary: profile.zh, summaryEn: profile.en }
  const sample: Evidence = { status: 'no_match', records: [], references: [service], missing: [], flags: [] }
  const visit = {specialty:'lung_cancer',disease:'肺癌',standard:'国际门诊初诊与资料复核'}
  const score = readiness(intake,sample,false,now,visit)
  assert.ok(score.score != null && score.score > 0)
  assert.equal(readiness(intake,sample,false,now,{...visit,standard:'IMRT'}).scoreBasis.focus,'consultation')
  assert.equal(readiness(intake,sample,false,now,{...visit,urgent:true}).scoreBasis.status,'urgent')
  assert.equal(readiness(intake,sample,false,now,{...visit,mismatch:true}).scoreBasis.status,'mismatch')
  assert.equal(readiness(intake,sample,false,now+8*86400000,visit).scoreBasis.focus, readiness(intake,sample,false,now,visit).scoreBasis.focus)
  assert.equal(readiness(intake,{...sample,references:[]},false,now,visit).scoreBasis.focus, 'resources')

  // A disease-only request previously inherited IMRT from the tariff catalogue.
  const lung = structuredClone(intake)
  lung.basicInfo.visitPurpose = 'lung_cancer'
  lung.basicInfo.chiefComplaint = ''
  const scope = lungScope(visit.disease, lung.basicInfo.chiefComplaint)
  const catalogue = { ...price, references: [service], records: [tariff('bj'), tariff('cd')] } as Evidence
  const budget = { alternative: '补充分期评估', medical: [{ item: '初诊门诊费' }] }
  const imrt = '常规调强放疗（IMRT）'
  assert.equal(scopeConflict(scope, { ...budget, standard: imrt }), true)
  assert.equal(readiness(lung, catalogue, false, now, { ...visit, standard: imrt }).scoreBasis.focus, 'consultation')
  for (const standard of ['国际初诊与已有资料复核', 'International first consultation and record review']) {
    assert.equal(scopeConflict(scope, { ...budget, standard }), false)
    const review = readiness(lung, catalogue, false, now, { ...visit, standard })
    assert.equal(review.scoreBasis.version, 5)
    assert.equal(review.scoreBasis.status, 'scored')
    assert.deepEqual(review.factors, { access: 25, technology: 23, pathway: 20, cost: 0, timing: 0, support: 5 })
    assert.equal(review.score, 73)
    assert.equal(review.scoreBasis.audit.available,100)
  }
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gradeResources } from './resourceGrade.js'
const basics = {
  site: true,
  specialty: true,
  contact: true,
  procedure: true,
  application: true,
  clinical: true,
  direction: true,
  assessment: true,
  coordination: true,
  rate: true,
  second: true,
  phase: true,
  course: true,
  cadence: true,
}
test('hospitalization and partner references count without becoming official quotes', () => {
  const npc = gradeResources({ ...basics, price: 'historical' })
  const oral = gradeResources({ ...basics, price: 'partner', related: true })
  assert.equal(npc.factors.cost, 8)
  assert.equal(oral.factors.cost, 9)
  assert.ok(oral.factors.technology < 30)
  assert.equal(gradeResources({ ...basics, price: 'complete' }).score, 100)
  assert.equal(npc.score, 98)
  assert.deepEqual(gradeResources({ ...basics, price: 'historical' }), npc)
})
test('missing information is distinct from exclusions and urgent cases', () => {
  const missing = gradeResources({
    ...basics,
    price: 'unknown',
    rate: false,
    second: false,
    course: false,
    cadence: false,
    phase: false,
  })
  assert.equal(missing.states.timing, 'unknown')
  assert.equal(missing.states.cost, 'unknown')
  assert.ok(missing.score! < 90)
  assert.equal(gradeResources({ ...basics, price: 'unknown', urgent: true }).score, 0)
  assert.equal(gradeResources({ ...basics, price: 'unknown', mismatch: true }).score, 0)
  assert.equal(gradeResources({ ...basics, price: 'unknown', site: false }).status, 'limited')
  assert.equal(
    gradeResources({ ...basics, price: 'unknown', cadence: false, cadenceApplicable: false })
      .factors.timing,
    10,
  )
})
import { clinicalResources } from './pricing/clinicalResources.js'
import { courseEvidence } from './courseEvidence.js'
import { readiness } from './readiness.js'
import { candidates, topicFor } from './pricing/discovery.js'
import { readReference, timeScope } from './pricing/references.js'
import { partnerEstimate } from './dentalKnowledge.js'
import type { Evidence } from './pricing/catalog.js'
const input = { basicInfo: { chiefComplaint: '' } } as Parameters<typeof readiness>[0]
const now = Date.now()
function docs(...ids: (keyof typeof clinicalResources)[]) {
  return {
    status: 'matched',
    flags: [],
    missing: [],
    records: [],
    references: ids.map((id) => {
      const r = clinicalResources[id]
      return {
        id,
        checkedAt: new Date(now).toISOString(),
        digest: 'c'.repeat(64),
        url: 'https://doi.org/' + r.doi,
        summary: r.zh,
        summaryEn: r.en,
      }
    }),
  } as Evidence
}
test('verified institution and inpatient evidence match the primary treatment only', () => {
  const refs = docs('imrtCentreCN', 'npcInpatientCN')
  const context = { disease: '鼻咽癌', standard: 'IMRT' }
  const first = readiness(input, refs, false, now, context)
  assert.equal(first.scoreBasis.detail.technology.institutional, 8)
  assert.equal(first.scoreBasis.audit.price, 'historical')
  assert.equal(first.factors.cost, 5)
  refs.references!.reverse()
  assert.deepEqual(first, readiness(input, refs, false, now, context))
  assert.equal(
    readiness(input, refs, false, now, { ...context, standard: '质子' }).scoreBasis.detail
      .technology.institutional,
    0,
  )
  assert.equal(
    readiness(input, refs, false, now, { ...context, disease: '复发鼻咽癌' }).scoreBasis.focus,
    'resources',
  )
  assert.equal(readiness(input, refs, false, now + 8 * 86400000, context).scoreBasis.focus, readiness(input, refs, false, now, context).scoreBasis.focus)
  refs.references![0]!.url = 'https://example.org'
  assert.equal(readiness(input, refs, false, now, context).factors.cost, 0)
})
test('arch evidence counts a clinical family and recall, not trips, full course or universal package', async () => {
  const refs = docs('archImmediateCN', 'archRecall')
  const standard = '上半口即刻负重All-on-6'
  const spans = await courseEvidence(refs, '缺牙', standard)
  const result = readiness(input, refs, false, now, { specialty: 'dental', standard, spans })
  assert.match(spans[0]!.quote, /1、3、6、12/)
  assert.equal(result.scoreBasis.detail.technology.clinicalEvidence, 4)
  assert.equal(result.scoreBasis.detail.timing.cadence, 3)
  assert.equal(result.scoreBasis.detail.timing.course, 0)
  assert.equal(result.scoreBasis.audit.price, 'partner')
  assert.deepEqual(timeScope('archRecall', '', '半口即刻负重5枚植体'), [])
  assert.deepEqual(timeScope('archTime', '', '半口不做即刻负重'), [])
  assert.deepEqual(timeScope('dentalTime', '', 'Implantes convencionais com prótese fixa'), [
    'phase',
    'cadence',
  ])
  for (const other of [
    '半口即刻负重All-on-4',
    '全口即刻负重',
    '单颗即刻负重',
    '半口不做即刻负重',
    '半口穿翼即刻负重',
  ])
    assert.equal(partnerEstimate(other), undefined)
  const altered = spans.map((s) => ({ ...s, digest: 'd'.repeat(64) }))
  assert.equal(readiness(input, refs, false, now, { standard, spans: altered }).factors.timing, 0)
})
test('retracted publications and unrelated papers cannot validate a clinical claim', async () => {
  const meta = clinicalResources.archImmediateCN
  for (const changes of [
    { isRetracted: 'Y' },
    { doi: '10.1234/wrong' },
    { abstractText: 'unrelated' },
  ]) {
    const doc = JSON.stringify({
      hitCount: 1,
      resultList: {
        result: [
          { pmid: meta.pmid, doi: meta.doi, abstractText: meta.verify.join(' '), ...changes },
        ],
      },
    })
    assert.equal(
      await readReference('archImmediateCN', async () => ({
        doc,
        checkedAt: new Date().toISOString(),
        digest: 'a'.repeat(64),
      })),
      null,
    )
  }
})
test('discovery never sends patient text or accepts an inconsistent hit', async () => {
  const id = topicFor('IMRT patient private-name 12345')!
  assert.equal(id, 'imrt')
  const urls: string[] = []
  const entry = {
    pmid: '1234567',
    doi: '10.1111/example',
    abstractText: 'patients receiving intensity modulated radiotherapy',
  }
  const candidate = await candidates(id, async (url) => {
    urls.push(url)
    return {
      doc: JSON.stringify({
        hitCount: 1,
        resultList: { result: [{ ...entry, isRetracted: urls.length === 1 ? 'N' : 'Y' }] },
      }),
      digest: 'a'.repeat(64),
      checkedAt: new Date().toISOString(),
    }
  })
  assert.equal(urls.length, 2)
  assert.ok(urls.every((u) => !u.includes('private-name')))
  assert.deepEqual(candidate?.pmids, [])
})
test('all price and timing combinations reconcile with breakdown and respect ceilings', () => {
  for (const price of ['unknown', 'historical', 'component', 'partner', 'complete'] as const) {
    for (let mask = 0; mask < 64; mask++) {
      const grade = gradeResources({
        ...basics,
        price,
        course: !!(mask & 1),
        phase: !!(mask & 2),
        cadence: !!(mask & 4),
        cadenceApplicable: !!(mask & 8),
        rate: !!(mask & 16),
        second: !!(mask & 32),
      })
      assert.ok(grade.score! <= 100)
      for (const [key, entries] of Object.entries(grade.detail)) {
        assert.equal(
          Object.values(entries).reduce((sum, n) => sum + n, 0),
          grade.factors[key as keyof typeof grade.factors],
        )
      }
    }
  }
})

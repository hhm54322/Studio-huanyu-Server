import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readiness } from './readiness.js'
import { sources, type Evidence } from './pricing/catalog.js'
import { cohorts } from './pricing/cohorts.js'
import { reportSubmissionSchema } from '../validators/reportSubmission.js'
const now = Date.parse('2026-12-22T00:00:00Z')
const intake = reportSubmissionSchema.parse({
  locale: 'zh',
  basicInfo: {
    fullName: 'QA',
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
  items: [{ method: 'imrt', source: id, amount: 1 }],
})
const price = { status: 'matched', flags: [], missing: [], records: [tariff('bj')] } as unknown as Evidence
test('published records cannot be inflated by replay, stale checks, future checks, or wrong URLs', () => {
  const score = (e: Evidence) => readiness(intake, e, false, now).score
  assert.equal(score(price), 30)
  assert.equal(score({ ...price, records: [...price.records, ...price.records] }), 30)
  for (const bad of [
    { url: 'https://example.org' },
    { digest: '' },
    { checkedAt: '2026-12-01' },
    { checkedAt: '2026-12-23' },
    { validThrough: '2026-12-20' },
  ]) {
    assert.equal(score({ ...price, records: price.records.map((r) => ({ ...r, ...bad })) }), 15)
  }
  assert.equal(score({ ...price, missing: ['bj'] }), 15)
})
test('study participant counts do not confer strength, outcomes or additional points', () => {
  const url = 'https://doi.org/' + cohorts.npcChina.doi
  const refs = {
    ...price,
    references: [{ ...verified, id: 'npcChina', url }],
    studySamples: [{ country: 'CN', url, count: 2607 }],
  } as unknown as Evidence
  const score = () => readiness(intake, refs, true, now)
  assert.equal(score().score, 65)
  refs.studySamples![0].count = 999999
  assert.equal(score().score, 65)
  refs.flags = [...refs.flags, 'missing_reference:npcChina']
  assert.equal(score().score, 50)
  assert.equal(score().factors.access, 20)
})
test('input-only check points require parsed text, do not use identity, age, nationality or gender', () => {
  const a = structuredClone(intake)
  const score = () => readiness(a, price, false, now)
  a.basicInfo.gender = 'other'
  a.basicInfo.nationality = 'US'
  assert.equal(score().score, 30)
  a.parsedFiles.push({ status: 'failed', text: 'bad' } as (typeof a.parsedFiles)[number])
  assert.equal(score().score, 30)
  a.parsedFiles[0].status = 'parsed'
  assert.equal(score().score, 40)
  assert.equal(
    score().score,
    Object.values(score().factors).reduce((a, b) => a + b),
  )
})

test('a complete submission reaches 100 only when all nine checkpoints are met', () => {
  const a = structuredClone(intake)
  a.basicInfo.expectedTreatmentTime = 'within_1_month'
  a.parsedFiles.push({ status: 'parsed', text: 'Example' } as (typeof a.parsedFiles)[number])
  const references = (['npcChina', 'npcJapanTrial'] as const).map((id) => ({
    ...verified,
    id,
    url: 'https://doi.org/' + cohorts[id].doi,
  }))
  const studies = references.map(({ url }, i) => ({ url, country: i ? 'JP' : 'CN', count: 1 }))
  const e = {
    ...price,
    records: [tariff('bj'), tariff('cd')],
    references,
    studySamples: studies,
  } as unknown as Evidence
  const result = readiness(a, e, true, now)
  assert.deepEqual(result.factors, { access: 35, pathway: 30, logistics: 20, readiness: 15 })
  assert.equal(result.score, 100)
  assert.equal(Object.values(result.scoreBasis.checks).filter(Boolean).length, 9)
  assert.equal(readiness(a, e, true, now + 7 * 86400000 + 1).score, 55)
})
test('no matched evidence awards no specialist or pathway points', () => {
  const result = readiness(intake, { status: 'no_match', flags: [], missing: [], records: [] }, false, now)
  assert.equal(result.factors.access, 0)
  assert.equal(result.factors.pathway, 0)
  assert.equal(result.score, 15)
})

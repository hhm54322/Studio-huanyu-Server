import { test } from 'node:test'
import assert from 'node:assert/strict'
import { rankPartners, prioritize, partnerMatches } from './match.js'

const make = (id: string, focus: string, priority = 0) => ({
  id,
  site: id,
  person: id,
  hospital: '机构' + id,
  city: '上海',
  department: '专科',
  technique: '',
  focus,
  priority,
  sitePriority: 0,
  corroborated: false,
})
const rows = [
  make('A', '乳腺癌外科手术', 1),
  make('B', '乳腺癌药物治疗', 2),
  make('C', '鼻咽癌内科', 2),
]
test('Professional scope precedes partnership rank across languages', () => {
  for (const sample of [
    '乳腺癌手术',
    '乳腺癌根治术与专科门诊费用',
    'breast cancer resection',
    'breast cancer surgery',
    'kanker payudara operasi',
    'kanser payudara pembedahan',
    'câncer de mama cirurgia',
  ]) {
    assert.deepEqual(
      rankPartners(rows, 'Other', sample).map((m) => m.roleId),
      ['A'],
    )
  }
  assert.deepEqual(
    rankPartners(rows, '乳腺癌', '药物治疗').map((m) => m.roleId),
    ['B'],
  )
  assert.deepEqual(
    rankPartners(rows, '乳腺癌', '').map((m) => m.roleId),
    ['B', 'A'],
  )
  assert.deepEqual(rankPartners(rows, '鼻咽癌', '质子放疗'), [])
})
test('No route for mismatches, dental work, family history, conflicting diagnoses or urgent cases', async () => {
  for (const sample of [
    '牙科种植',
    '乳腺癌家族史',
    '乳腺癌合并鼻咽癌',
    'family history of breast cancer',
    '未确诊乳腺癌',
    '普通体检',
  ]) {
    assert.deepEqual(rankPartners(rows, 'Other', sample), [])
  }
  assert.deepEqual(await partnerMatches('乳腺癌', '', true), [])
})
test('Public shortlist carries hospital information only and preserves external fallback', () => {
  const matches = rankPartners(
    [...rows, { ...rows[0], id: 'other-campus' }],
    '乳腺癌',
    '',
  )
  const other = { name: '外院', city: '广州', service: '核实资料' }
  assert.equal(matches.length, 2)
  const centres = prioritize(matches, [matches[1].hospital, other])
  assert.deepEqual(
    centres.map((x) => x.name),
    ['机构B', '机构A', '外院'],
  )
  assert.deepEqual(prioritize([], [other]), [other])
  for (const c of centres)
    assert.deepEqual(Object.keys(c).sort(), ['city', 'name', 'service'])
})

import { matchesShortlist } from './match.js'
test('Professional shortlist rejects missing, repeated, invented and wrong-city hospitals', () => {
  const valid = [
    { hospital: 'A', city: '上海' },
    { hospital: 'B', city: '广州' },
  ]
  const expected = valid.map((h) => ({ name: h.hospital, city: h.city }))
  assert.ok(matchesShortlist(expected, [...valid].reverse()))
  for (const wrong of [
    valid.slice(0, 1),
    [valid[0], valid[0]],
    [valid[0], { hospital: 'C', city: '广州' }],
    [valid[0], { hospital: 'B', city: '上海' }],
  ])
    assert.ok(!matchesShortlist(expected, wrong))
})

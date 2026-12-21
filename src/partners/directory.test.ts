import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hospitalDirectory, outpatient } from './verify.js'
import { importDirectory, saveEntry } from './directory.js'
import type { PoolClient } from 'pg'
const profile = {
  name: '测试',
  department: '乳腺肿瘤中心',
  site: 'shca',
  revision: 1,
  person_revision: 1,
  site_revision: 1,
  id: 'test',
  focus: '乳腺',
}
test('Match staff by exact hospital, name and specialty, not by adjacent rows or hidden comments', () => {
  const html =
    '<title>复旦大学附属肿瘤医院</title><tr><th>乳腺外科</th><a>测试</a><tr><tr><th>胃外科</th><a>测试二</a><!--<a>测试</a>-->'
  const parse = outpatient(html)
  assert.deepEqual(parse(profile), { clinic: '乳腺外科' })
  assert.equal(parse({ ...profile, department: '胃外科' }), null)
  assert.equal(parse({ ...profile, name: '测试二' }), null)
  assert.throws(() => outpatient('<title>其他</title>'))
  assert.throws(() => outpatient('<title>复旦大学附属肿瘤医院</title>'))
})
test('Directory links must belong to the same department and have matching title and text', () => {
  const parse = hospitalDirectory(
    '<title>专家介绍 上海长征医院</title><div class="item"><span class="sName left">心血管内科</span><a title="测试" href="https://www.shcz.com/list/100/1.html">测试</a><div class="item"><span class="sName left">胃外科</span><a title="测试" href="https://www.shcz.com/list/100/2.html">另一人</a>',
  )
  assert.deepEqual(parse({ ...profile, department: '心血管内科' }), {
    department: '心血管内科',
  })
  assert.equal(parse({ ...profile, department: '胃外科' }), null)
})
test('Reject invalid priority, stale updates, empty roster and untrusted metadata', async () => {
  const db = { query: async () => ({ rows: [] }) } as unknown as PoolClient
  const entry = {
    kind: 'people',
    id: 'abc',
    data: { name: '测试' },
    revision: 1,
  }
  await assert.rejects(saveEntry(db, 'a', entry), { status: 409 })
  await assert.rejects(
    saveEntry(db, 'a', { ...entry, data: { name: '测试', priority: 3 } }),
    { name: 'ZodError' },
  )
  await assert.rejects(saveEntry(db, 'a', { ...entry, source: 'verified' }), {
    name: 'ZodError',
  })
  await assert.rejects(importDirectory(db, {}), { name: 'ZodError' })
})

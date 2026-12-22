import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inspect, audit } from './report-source-coverage.mjs'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const now = Date.parse('2026-12-21T12:00:00Z')
function knee() {
  return {
    status: 'ok',
    lastGood: {
      id: 'zjuKnee',
      url: 'https://en.z2hospital.com/list/68225d8d3a664a8686086d09bfb13362.html',
      digest: 'a'.repeat(64),
      checkedAt: new Date(now).toISOString(),
      validThrough: '2026-12-31',
      items: ['knee', 'robotKnee'].map((method, i) => ({
        method,
        source: 'zjuKnee',
        unit: 'case',
        currency: 'CNY',
        amount: i ? 61000 : 36000,
      })),
    },
  }
}
const check = (state) => inspect('zjuKnee', state, now - 1000, now)
test('valid but expiring package and Beijing midnight cutoff', () => {
  const s = knee()
  assert.equal(check(s).expiring, '2026-12-31')
  s.lastGood.validThrough = '2026-12-21'
  for (const [time, expired] of [
    ['15:59:59', false],
    ['16:00:00', true],
  ]) {
    assert.equal(
      Boolean(inspect('zjuKnee', s, now - 1000, Date.parse('2026-12-21T' + time + 'Z')).error),
      expired,
    )
  }
  delete s.lastGood.validThrough
  assert.ok(check(s).error)
})
test('wrong procedure, unit, price or currency fails independently', () => {
  for (const change of [
    { unit: 'session' },
    { currency: 'USD' },
    { method: 'robotHip' },
    { amount: 1 },
  ]) {
    const s = knee()
    Object.assign(s.lastGood.items[1], change)
    assert.ok(check(s).error)
  }
})
test('unapproved issuer and prior-cycle or failed snapshot cannot pass', () => {
  const s = knee()
  assert.ok(inspect('zjuKnee', s, now + 1, now + 100).error)
  assert.ok(inspect('zjuKnee', s, now - 1, now + 21600001).error)
  assert.ok(check({ ...s, status: 'failed' }).error)
  s.lastGood.url = s.lastGood.url.replace('z2hospital.com', 'example.org')
  assert.ok(check(s).error)
})
test('approved agency mirror stays distinct from the original', () => {
  const row = {
    ...knee().lastGood,
    id: 'nhsa',
    summary: 'zh',
    summaryEn: 'en',
    url: 'https://www.jxxf.gov.cn/xfxxxgk/c100797/202605/f89e6f799bae45868a77965adc21dccb.shtml',
  }
  assert.equal(
    inspect('nhsa', { status: 'recovered', lastGood: row }, now, now).alternate,
    '替代政府资料',
  )
})
test('lost records are assigned to affected scopes, without mixing four and six implants', () => {
  const dir = mkdtempSync(join(tmpdir(), 'check-source-'))
  try {
    const time = new Date(now).toISOString()
    writeFileSync(
      join(dir, 'scheduler.json'),
      JSON.stringify({ startedAt: time, finishedAt: time, intervalMs: 18000000 }),
    )
    writeFileSync(join(dir, 'zjuKnee.json'), JSON.stringify(knee()))
    const result = audit(dir, now)
    assert.deepEqual(result.unmapped, [])
    assert.equal(result.failed.length, Object.keys(result.checks).length - 1)
    assert.ok(
      result.projects
        .find((p) => p.name.includes('六植体'))
        .errors.some((e) => e.startsWith('jlFixedSix ')),
    )
    assert.ok(
      !result.projects.find((p) => p.name.includes('四植体')).required.includes('jlFixedSix'),
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

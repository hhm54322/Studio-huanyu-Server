import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { research, readAnchor, saveResearch } from './research.js'
import { technology } from '../report/pricing/technology.js'
import { readReference } from '../report/pricing/references.js'
import type { PoolClient } from 'pg'

test('All four projects have ten common fields and specific questions', () => {
  assert.deepEqual(
    Object.values(research).map((v) => v.length),
    [15, 15, 16, 16],
  )
  for (const fields of Object.values(research)) {
    assert.deepEqual(
      fields.slice(0, 10).map(([k]) => k),
      research.joint.slice(0, 10).map(([k]) => k),
    )
    assert.equal(new Set(fields.map(([k]) => k)).size, fields.length)
  }
})

test('Separate partial and total joint equipment, drug labels and populations', () => {
  assert.equal(technology.makoPartial.match('单髁置换'), true)
  assert.equal(technology.makoKnee.match('单髁置换'), false)
  assert.equal(technology.makoHip.match('total knee replacement'), false)
  assert.equal(technology.spineNav.match('lumbar fusion'), true)
  assert.equal(technology.spineNav.match('牙科种植机器人'), false)
  assert.equal(technology.axiHistory.match('CAR-T 多发性骨髓瘤'), false)
  assert.equal(technology.axiHistory.match('CAR-T DLBCL'), true)
  assert.equal(technology.ruijinProton.match('重离子'), false)
  assert.equal(technology.particleVolume.match('质子放疗'), true)
})
test('Fail closed when page no longer contains matching scope or period', async () => {
  const now = new Date().toISOString()
  for (const key of Object.keys(technology) as (keyof typeof technology)[]) {
    const ref = technology[key]
    const fetch = (doc: string) => async () => ({
      doc,
      digest: 'f'.repeat(64),
      checkedAt: now,
    })
    assert.equal(
      (await readReference(key, fetch(ref.verify.join(' '))))?.url,
      ref.url,
    )
    for (const token of ref.verify) {
      assert.equal(
        await readReference(
          key,
          fetch(ref.verify.filter((x) => x !== token).join(' ')),
        ),
        null,
      )
    }
  }
})
test('Hide stale or failed public references even when a snapshot remains', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'research-'))
  try {
    const write = async (
      status: string,
      age: number,
      url = technology.makoKnee.url,
    ) => {
      await writeFile(
        join(dir, 'makoKnee.json'),
        JSON.stringify({
          status,
          lastGood: {
            url,
            id: 'makoKnee',
            checkedAt: new Date(Date.now() - age).toISOString(),
            digest: 'c'.repeat(64),
            summary: 'test',
          },
        }),
      )
      return readAnchor('makoKnee', dir)
    }
    assert.ok(await write('ok', 100))
    assert.equal(await write('failed', 100), null)
    assert.equal(await write('ok', 7 * 3600000), null)
    assert.equal(await write('ok', 0, 'https://example.com/'), null)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
test('Reject fields from another project, inverted dates and write conflicts', async () => {
  const db = { query: async () => ({ rows: [] }) } as unknown as PoolClient
  const input = {
    project: 'joint',
    field: research.joint[10][0],
    site: 'test',
    revision: 0,
    data: {
      note: 'test',
      status: '估算数据',
      source: 'qa',
      checked: '2020-01-01',
      expires: '2020-01-02',
    },
  }
  await assert.rejects(saveResearch(db, 'test', input), { status: 409 })
  await assert.rejects(
    saveResearch(db, 'test', { ...input, project: 'cart' }),
    { status: 400 },
  )
  await assert.rejects(
    saveResearch(db, 'test', {
      ...input,
      data: { ...input.data, expires: '2019-12-31' },
    }),
    { status: 400 },
  )
})

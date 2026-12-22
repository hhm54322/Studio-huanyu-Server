import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { freeView, portrait } from './freeView.js'
import { cohorts, populationReferences } from '../report/pricing/cohorts.js'
import type { Evidence } from '../report/pricing/catalog.js'
test('free report projection keeps hospitals, hides expert identity in nested and historical fields', () => {
  const raw = {
    previewPeople: ['hidden-id'],
    expertMatches: [{ name: '张某' }],
    aning: {
      team: {
        hospitals: [
          {
            name: '测试医院',
            contacts: ['张某'],
            doctors: [{ role: '张某', department: '肿瘤科' }],
          },
        ],
      },
      summary: 'Zhang Mou 张某',
      doctorPhoto: 'raw.jpg',
      archive: { expertId: 123, doctorUrl: 'private-url' },
    },
  }
  const masked = freeView(raw, 'zh', ['张某', 'Zhang Mou'])
  assert.doesNotMatch(
    JSON.stringify(masked),
    /张某|hidden-id|raw.jpg|private-url|Zhang Mou|123/,
  )
  assert.match(JSON.stringify(masked), /测试医院/)
  assert.equal(raw.aning.team.hospitals[0].contacts[0], '张某')
})
test('private pictures return a distinct low-resolution mosaic, missing or invalid keys return null', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'portrait-'))
  try {
    await writeFile(
      join(dir, 'smoke.jpg'),
      await sharp({
        create: { width: 512, height: 512, channels: 3, background: 'orange' },
      })
        .jpeg()
        .toBuffer(),
    )
    const a = await portrait('smoke', false, dir),
      b = await portrait('smoke', true, dir)
    assert.ok(a && b)
    assert.notEqual(a, b)
    assert.equal(
      (await sharp(Buffer.from(a.split(',')[1], 'base64')).metadata()).width,
      120,
    )
    assert.equal(await portrait('../smoke', true, dir), null)
    assert.equal(await portrait('missing', false, dir), null)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
test('clinical study arms stay separate, out-of-scope or failed evidence is excluded', () => {
  const references = Object.entries(cohorts).map(([id, c]) => ({
    id,
    url: 'https://doi.org/' + c.doi,
    checkedAt: new Date().toISOString(),
  }))
  const e = { references, flags: [] } as unknown as Evidence
  assert.deepEqual(
    populationReferences(e, '鼻咽癌')
      .map((r) => r.count)
      .sort((a, b) => a - b),
    [28, 49, 75, 348, 2607],
  )
  assert.deepEqual(populationReferences(e, '牙科'), [])
  assert.deepEqual(
    populationReferences(
      { ...e, flags: references.map((r) => 'missing_reference:' + r.id) },
      '鼻咽癌',
    ),
    [],
  )
})

test('the built-in free preview contains only the greyscale mosaic', async () => {
  const { lockedPortrait } = await import('./preview.js')
  assert.match(lockedPortrait, /^data:image\/jpeg;base64,/)
  const image = sharp(Buffer.from(lockedPortrait.split(',')[1], 'base64'))
  const meta = await image.metadata()
  assert.equal(meta.width, 126)
  assert.equal(meta.height, 154)
  assert.equal(meta.exif, undefined)
  const pixels = await image.greyscale().raw().toBuffer()
  // A 9 by 11 mosaic should have little variation inside each block.
  let variation = 0
  for (let y = 0; y < 154; y++) for (let x = 1; x < 126; x++) {
    if (x % 14) variation += Math.abs(pixels[y*126+x] - pixels[y*126+x-1])
  }
  assert.ok(variation / pixels.length < 2)
})

test('study selection uses the chosen arch protocol, not the department or alternative', () => {
  const references = Object.entries(cohorts).map(([id, c]) => ({
    id, url: 'https://doi.org/' + c.doi, checkedAt: new Date().toISOString(),
  }))
  const e = { references, flags: [] } as unknown as Evidence
  for (const standard of ['单颗种植', 'All-on-6', '覆盖义齿', 'All-on-40']) {
    assert.deepEqual(populationReferences(e, '牙科 备选All-on-4', standard), [])
  }
  for (const plan of ['All-on-4', '下颌单颌四植体固定修复', 'All on Four']) {
    const samples = populationReferences(e, '牙科', plan)
    assert.deepEqual(samples.map(s => s.count), [69, 152, 561])
    assert.equal(populationReferences({ ...e, flags: ['missing_reference:archUS'] }, '牙科', plan)
      .some(s => s.country === 'US'), false)
  }
})

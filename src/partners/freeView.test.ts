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
test('private pictures return a distinct blurred thumbnail, missing or invalid keys return null', async () => {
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

test('built-in preview is a smooth color thumbnail with no original metadata', async () => {
  const { lockedPortrait } = await import('./preview.js')
  const image = sharp(Buffer.from(lockedPortrait.split(',')[1], 'base64'))
  const meta = await image.metadata()
  assert.deepEqual([meta.width, meta.height, meta.channels], [120, 120, 3])
  assert.equal(meta.exif, undefined)
  const pixels = await image.raw().toBuffer()
  let chroma = 0
  let edge = 0
  for (let i = 0; i < pixels.length; i += 3) {
    chroma = Math.max(chroma, Math.abs(pixels[i] - pixels[i+2]))
    if (i % 360) edge = Math.max(edge, Math.abs(pixels[i] - pixels[i-3]))
  }
  assert.ok(chroma > 20 && edge < 20)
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

test('saved flags, labels and monetary text cannot exempt a clinician name from masking',()=>{
  const raw={aning:{budget:{planComparison:'请找程合医生咨询疗程费用',costAdvice:'Ask Dr. Ann Lin about the visit.',
    medical:[]},pricing:{assessment:{planning:{role:'conditional-self-pay'}}}}}
  const view=freeView(raw,'zh',['程合','Ann Lin'])
  assert.doesNotMatch(JSON.stringify(view),/程合|Ann Lin/)
  assert.match(JSON.stringify(view),/专科医生/)
})

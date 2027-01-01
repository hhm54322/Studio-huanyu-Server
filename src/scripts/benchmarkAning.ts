// Manual, billable integration test. Synthetic data only. No report text in logs.
import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import { generateReport } from '../report/generator.js'
import { reportSubmissionSchema } from '../validators/reportSubmission.js'
import { retrieve } from '../report/pricing/retrieve.js'
import { sourceIds } from '../report/pricing/catalog.js'
import { total } from '../report/aningBudget.js'
const cases = [
  [
    'nasopharyngeal_cancer',
    '刚确诊鼻咽癌，未提供病理和分期资料，希望了解来华治疗。',
  ],
  ['breast_cancer', '刚确诊乳腺癌，尚未提供病理分型或分期，希望评估来华治疗。'],
  [
    'lung_cancer',
    '自述肺癌，病理类型、分期和基因检测结果尚未提供，希望了解来华评估。',
  ],
]
if (!process.argv.includes('--cold'))
  console.log('warmup', (await retrieve(sourceIds)).status)
for (const [visitPurpose, chiefComplaint] of cases) {
  const input = reportSubmissionSchema.parse({
    locale: 'zh',
    basicInfo: {
      fullName: 'QA',
      gender: 'female',
      email: 'benchmark@example.com',
      visitPurpose,
      chiefComplaint,
    },
    selectedRegions: ['north_america', 'southeast_asia', 'japan_korea'],
  })
  const start = performance.now()
  try {
    const report = await generateReport(
      input,
      'QA-' + visitPurpose + '-' + Date.now(),
    )
    const ms = Math.round(performance.now() - start)
    const a = report.aning
    assert(a, 'template fallback')
    assert.equal(a.world.routes.length, 8)
    assert.equal(a.team.hospitals.length, 3)
    assert.equal(new Set(a.team.hospitals.map((h) => h.name)).size, 3)
    assert.equal(a.team.timeline.length, 4)
    assert.equal(a.team.preparation.length, 5)
    assert.equal(a.team.roles.length, 5)
    assert.equal(a.team.support.length, 0)
    assert.equal(a.budget.living.length, 4)
    assert.ok(a.budget.medical.length >= 5)
    assert.ok(a.budget.reminders.some((x) => x.includes('cancer.gov')))
    assert.deepEqual(total(a.budget.medical), a.world.routes[0].local)
    assert.deepEqual(a.budget.alternativeCny, a.world.routes[1].local)
    assert.ok(a.world.routes.every((r) => r.scores[3] === null))
    console.log({
      visitPurpose,
      ms,
      withinTarget: ms <= 30000,
      priceEvidence: a.pricing?.status,
      unknownTotals: a.world.routes.filter((r) => !r.local).length,
    })
    if (ms > 30000) process.exitCode = 1
  } catch (error) {
    console.error({
      visitPurpose,
      ms: Math.round(performance.now() - start),
      failure: error instanceof Error ? error.name : 'failed',
    })
    process.exitCode = 1
  }
}

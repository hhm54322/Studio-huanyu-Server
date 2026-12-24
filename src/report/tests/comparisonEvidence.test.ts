import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  attachComparisonEvidence, comparisonPromptData, parseComparisonCatalog, readBudgetReference,
  readOptionAssessments, selectComparisonEvidence,
} from '../comparisonEvidence.js'
import { generatedReportSchema } from '../types.js'

const catalogFixture = () => JSON.parse(readFileSync(new URL('./fixtures/comparison-catalog.demo.json', import.meta.url), 'utf8'))

const baseline = generatedReportSchema.parse({
  id: 'synthetic-report', date: '2026年12月', subtitle: '演示',
  disease: '体检演示', treatment: '测试说明', need: '测试', score: 0,
  countries: [{ flag: '', name: '中国（演示）', fee: '', wait: '', tech: '', service: '', visa: '', follow: '' }],
  advantages: [{ label: '说明', value: '演示' }],
  concerns: [{ concern: '问题', solution: '演示' }],
  hospitals: [{ city: '演示城市', name: '演示机构', reason: '演示' }],
  plan: { direction: '演示', duration: '演示', totalCost: '待核实', breakdown: [{ item: '演示', cost: '待核实' }] },
  packages: [{ name: '演示套餐', price: '待核实', icon: 'FileText', highlight: false, features: ['演示'] }],
  highlights: ['演示'], disclaimer: '演示数据', generatedBy: 'llm',
})

test('matches the case and regions and accepts only references supplied to both model calls', () => {
  const catalog = parseComparisonCatalog(catalogFixture())
  const evidence = selectComparisonEvidence('premium_checkup', ['europe'], catalog)
  const options = comparisonPromptData(evidence)
  assert.deepEqual(options?.map(option => [option.optionId, option.quote?.eligibleForBudget]), [
    ['demo-standard', true], ['demo-extended', false],
  ])
  assert.deepEqual(selectComparisonEvidence('lung_cancer', ['other'], catalog).options, [])

  const assessments = readOptionAssessments([
    { optionId: 'demo-other', reason: '不在本次参考范围' },
    { optionId: 'demo-standard', reason: '演示说明', quote: { min: 1 }, clinician: '编造的名字' },
    { optionId: 'demo-standard', reason: '重复条目' },
  ], evidence)
  assert.deepEqual(assessments, [{ optionId: 'demo-standard', reason: '演示说明' }])
  assert.equal(readBudgetReference({ optionId: 'demo-standard', quoteId: 'demo-budget-2' }, evidence), undefined)
  assert.equal(readBudgetReference({ optionId: 'demo-extended', quoteId: 'demo-budget-2' }, evidence), undefined)

  const budgetReference = readBudgetReference({ optionId: 'demo-standard', quoteId: 'demo-budget-1' }, evidence)
  const report = generatedReportSchema.parse(attachComparisonEvidence(baseline, evidence, assessments, budgetReference))
  assert.deepEqual(report.verifiedBudget, { optionId: 'demo-standard', quoteId: 'demo-budget-1' })
  assert.equal(report.plan.totalCost, 'CNY 1,800 - CNY 3,000')
  assert.equal(report.plan.breakdown[0]?.cost, 'CNY 1,200 - CNY 2,000')
  assert.equal(report.plan.costBreakdown, undefined)
  assert.equal(report.treatmentComparisons?.[0]?.quote?.min, 1800)
  assert.equal(report.treatmentComparisons?.[0]?.assessment?.reason, '演示说明')
  assert.deepEqual(report.hospitals.map(hospital => hospital.name), ['演示机构（虚构）'])
  assert.deepEqual(report.careTeams?.[0]?.optionIds, ['demo-standard', 'demo-extended'])
  assert.equal(report.careTeams?.[0]?.acceptanceStatus, 'pending')
  assert.equal(report.careTeams?.[0]?.roles[1]?.clinician, '演示医生（虚构）')
  assert.equal(report.radarComparison?.series[0]?.scores.cost?.value, 10)
  assert.equal(report.radarComparison?.series[1]?.scores.cost?.value, 8.6)
  assert.equal(report.radarComparison?.series[1]?.scores.wait?.value, 5)
  assert.deepEqual(report.radarComparison?.series[0]?.scores.outcome?.sourceIds, ['demo-a', 'demo-b'])
})

test('matches country-level records when the free report form supplies region groups', () => {
  const fixture = catalogFixture()
  for (const regionKey of ['usa', 'japan', 'singapore', 'germany', 'saudi_arabia']) {
    fixture.options.push({
      ...fixture.options[2], id: `demo-${regionKey}`, regionKey,
    })
  }
  const catalog = parseComparisonCatalog(fixture)
  const evidence = selectComparisonEvidence('premium_checkup', [
    'north_america', 'europe', 'southeast_asia', 'japan_korea',
  ], catalog)
  assert.deepEqual(evidence.options.map(option => option.id), [
    'demo-standard', 'demo-extended', 'demo-usa', 'demo-japan', 'demo-singapore', 'demo-germany',
  ])
  assert.deepEqual(selectComparisonEvidence('premium_checkup', ['japan'], catalog).options.map(option => option.id), [
    'demo-standard', 'demo-extended', 'demo-japan',
  ])
})

test('leaves missing or incomparable scores empty and keeps other evidence', () => {
  const fixture = catalogFixture()
  fixture.options[1].quote.currency = 'USD'
  fixture.options[1].wait.unit = 'calendar_days'
  delete fixture.options[1].outcome.reviewedScore
  const evidence = selectComparisonEvidence('premium_checkup', [], parseComparisonCatalog(fixture))
  const report = attachComparisonEvidence(baseline, evidence)
  for (const row of report.radarComparison?.series || []) {
    assert.equal(row.scores.cost?.value, null)
    assert.equal(row.scores.wait?.value, null)
    assert.equal(row.scores.outcome?.value, null)
    assert.equal(row.scores.technology?.value, 10)
  }
  assert.equal(report.treatmentComparisons?.[1]?.outcome?.value, '测试值')
})

test('rejects unknown sources and item totals that disagree with the quote', () => {
  const fixture = catalogFixture()
  fixture.options[0].wait.sourceId = 'unknown'
  assert.throws(() => parseComparisonCatalog(fixture), /unknown source/)
  fixture.options[0].wait.sourceId = 'demo-a'
  fixture.options[0].quote.items[0].min += 1
  assert.throws(() => parseComparisonCatalog(fixture), /sum to both bounds/)
})

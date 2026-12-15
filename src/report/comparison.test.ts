import { test } from 'node:test'
import assert from 'node:assert/strict'
import { normalizeReportCosts } from './generator.js'
import type { GeneratedReport } from './types.js'
import { reportCountrySchema } from './types.js'

const sample = () => ({
  countries: ['中国（推荐）','美国','日本','新加坡'].map((name,i) => ({
    name, fee: ['￥290,880-￥630,000','$80,000 – $180,000','USD 80000-180000','$80,000 - $180,000'][i],
    recommended: i === 1, wait:'需预审确认', tech:'', visa:'', service:'', follow:'', flag:'',
  })),
  plan: { breakdown: [], totalCost:'', costBreakdown: {
    coreMedical:{subtotal:'￥100,000-￥150,000'},
    summary:{chinaTotal:'￥290,880-￥630,000',referenceCountry:'美国',referenceCost:'$80,000 - $180,000'},
  }},
}) as unknown as GeneratedReport

test('China shows medical subtotal while full trip total remains in the plan', () => {
  const report = normalizeReportCosts(sample())
  assert.equal(report.countries[0].fee,'￥100,000-￥150,000')
  assert.equal(report.plan.totalCost,'￥290,880-￥630,000')
})
test('duplicate overseas quotes, including currency and dash variations, are flagged without changing the input', () => {
  const input = sample()
  const report = normalizeReportCosts(input)
  assert.ok(report.countries.slice(1).every(row => row.feeReview && row.fee === '待核实'))
  assert.equal(report.plan.costBreakdown?.summary.referenceCost,'待核实')
  assert.match(input.countries[1].fee,/80,000/)
  assert.deepEqual(normalizeReportCosts(report),report)
})
test('recommended overseas row never inherits China or other countries’ amounts', () => {
  const input = sample()
  input.countries[2].fee = '暂无数据'
  input.countries[3].fee = '$25,000'
  const report = normalizeReportCosts(input)
  assert.equal(report.countries[1].fee,input.countries[1].fee)
  assert.equal(report.countries[2].fee,'暂无数据')
  assert.equal(report.plan.costBreakdown?.summary.referenceCost,'$80,000 - $180,000')
})
test('unmatched reference estimate does not override a missing or conflicting quote', () => {
  const input = sample()
  input.countries[1].fee = '暂无数据'
  assert.equal(normalizeReportCosts(input).plan.costBreakdown?.summary.referenceCost,'待核实')
})
test('prognosis survives validation while old reports still parse', () => {
  const row = sample().countries[0]
  assert.equal(reportCountrySchema.parse(row).prognosis,undefined)
  assert.equal(reportCountrySchema.parse({...row,prognosis:'需结合分期'}).prognosis,'需结合分期')
})

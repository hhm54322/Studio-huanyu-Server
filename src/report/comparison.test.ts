import { test } from 'node:test'
import assert from 'node:assert/strict'
import { reconcile } from './aning.js'
import { convertUsd, reportExchange } from './pricing/exchange.js'
import type { GeneratedReport } from './types.js'
import { reportCountrySchema } from './types.js'

const sample = () => ({
  budget:{
    standard:'Specialist visit',alternative:'Review',alternativeCny:[800,1200],
    medical:[{item:'Visit',cny:[400,600]}], living:[{item:'Hotel',cny:[300,700]}],
    costAdvice:'A visit',reminders:['Travel is separate.'],
  },
  world:{
    interpretation:['Compare the same service.'],
    routes:['China','China','United States','United States','Japan','Japan'].map((country,i)=>({
      country, currency:i<2?'CNY':i<4?'USD':'JPY',
      method:i%2?'Review':'Specialist visit',experience:'Outpatient',tech:'Consultation',
      outcome:'Discuss the next step.',scores:[5,5,5,5,5],days:null,
      local:i<2?[700,1300]:i===2?[150,300]:null,usd:null,
    })),
  },
}) as unknown as GeneratedReport['aning']

test('China shows the checked medical service and excludes travel from both options', () => {
  const report=sample()
  reconcile(report,'en')
  assert.deepEqual(report.world.routes[0].local,[400,600])
  assert.deepEqual(report.world.routes[1].local,[800,1200])
  assert.deepEqual(report.budget.living[0].cny,[300,700])
})
test('a foreign row never borrows the China amount, a neighbour or a missing alternative', () => {
  const report=sample()
  reconcile(report,'en')
  assert.deepEqual(report.world.routes[2].local,[150,300])
  assert.ok(report.world.routes.slice(3).every(r => r.local === null && r.usd === null))
})
test('the comparison uses the selected exchange fixing, including on reopening', () => {
  const report=sample()
  const fixing=reportExchange()
  const custom={...fixing,perEuro:{...fixing.perEuro,USD:1.16}}
  reconcile(report,'en',custom)
  const before=structuredClone(report.world.routes)
  assert.deepEqual(before[0].usd,convertUsd([400,600],'CNY',custom))
  reconcile(report,'en',custom)
  assert.deepEqual(report.world.routes,before)
})
test('the comparison does not treat a missing core charge as a complete estimate', () => {
  const report=sample()
  report.budget.medical.push({item:'Second service',note:'Unpriced',cny:null})
  reconcile(report,'en')
  assert.equal(report.world.routes[0].local,null)
  assert.equal(report.world.routes[0].usd,null)
})
test('prognosis survives validation while old reports still parse', () => {
  const row = {name:'中国',fee:'￥400–600',recommended:true,wait:'按预约',tech:'门诊',visa:'',service:'',follow:'',flag:''}
  assert.equal(reportCountrySchema.parse(row).prognosis,undefined)
  assert.equal(reportCountrySchema.parse({...row,prognosis:'需结合分期'}).prognosis,'需结合分期')
})

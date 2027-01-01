import { test } from 'node:test'
import assert from 'node:assert/strict'
import { declaredPlan, reflectPaymentChoice } from './paymentGuidance.js'
import { freeView } from '../partners/freeView.js'
import type { GeneratedReport } from './types.js'

test('only an explicit insurance declaration changes the self-pay guidance', () => {
  for (const insurance of ['', 'Self-pay', '无保险/自费', 'No insurance', 'unknown'])
    assert.equal(declaredPlan({ insurance }), false)
  for (const insurance of ['AIA (亚太)', 'Aetna (美国)', 'Bupa (英国)', '新加坡MediShield', 'Plan A'])
    assert.equal(declaredPlan({ insurance }), true)
  assert.equal(declaredPlan({ chiefComplaint: '我的保险是AIA，手术要多少费用？' }), true)
  assert.equal(declaredPlan({ chiefComplaint: 'I have no medical insurance. What does IMRT cost?' }), false)
  assert.equal(declaredPlan({ chiefComplaint: 'Do I need to purchase travel insurance?' }), false)
  assert.equal(
    declaredPlan({ chiefComplaint: 'I have health insurance and want a self-pay estimate.' }),
    true,
  )
  assert.equal(declaredPlan({ insurance: '无保险/自费', chiefComplaint: '我的保险以前是AIA' }), false)
})

test('initial and reopened reports keep the same gross amount, no carrier or guessed percentage', () => {
  for (const locale of ['en', 'zh']) {
    const quote = locale === 'zh' ? '含住院，不含复查。' : 'Includes the admission. Follow-up is separate.'
    const b = {
      medical: [{ item: 'Surgery', cny: [12400, 32200] }],
      patientReminders: [quote, 'b', 'c'],
      reminders: [quote, 'b', 'c'],
    }
    const initial = { aning: { budget: b } } as unknown as GeneratedReport
    const saved = structuredClone(initial)
    saved.checkInsurance = true
    const policy = { insurance: 'privatePlan-31 confidential' }
    reflectPaymentChoice(initial, locale, policy)
    reflectPaymentChoice(saved, locale)
    assert.deepEqual(saved, initial)
    reflectPaymentChoice(initial, locale, policy)
    assert.deepEqual(saved, initial)
    assert.equal('checkInsurance' in saved, false)
    assert.ok(b.patientReminders[0].startsWith(quote))
    assert.match(b.patientReminders[0], /事先审批|prior approval/)
    assert.deepEqual(b.medical[0].cny, [12400, 32200])
    assert.doesNotMatch(JSON.stringify(b), /%|privatePlan|confidential/)
    const withoutPlan = {
      aning: { budget: { patientReminders: [quote], reminders: [quote] } },
    } as unknown as GeneratedReport
    reflectPaymentChoice(withoutPlan, locale, { insurance: '无保险/自费' })
    assert.deepEqual(withoutPlan.aning.budget.patientReminders, [quote])
  }
})

test('month-only dates keep their original precision on an English report', () => {
  for (const [date, expected] of [
    ['2026年2月', '2026-02'],
    ['2026年12月1日', '2026-12-01'],
    ['2026-09-30', '2026-09-30'],
  ]) {
    const input = { date, id: 'report', checkInsurance: true }
    const visible = freeView(input, 'en') as { date: string }
    assert.equal(visible.date, expected)
    assert.equal(Object.hasOwn(visible, 'checkInsurance'), false)
    assert.equal(input.date, date)
  }
})

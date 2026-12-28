import { test } from 'node:test'
import assert from 'node:assert/strict'
import { reportSubmissionSchema } from '../validators/reportSubmission.js'
import { diseases } from './knowledgeBase.js'
import { readiness } from './readiness.js'
import { intakeScope, evaluationOnly, scopeConflict } from './comparisonScope.js'
import type { Evidence } from './pricing/catalog.js'
import { departmental } from './pricing/departmentProfiles.js'
import { internationalVisits, visitEvidence } from './pricing/internationalVisits.js'
import { matchesReference, readReference, timeScope } from './pricing/references.js'

const checkedAt = '2026-12-28T06:00:00Z'
const now = Date.parse(checkedAt)
const verified = { checkedAt, digest: 'a'.repeat(64) }
const intake = (visitPurpose: string, chiefComplaint = '') =>
  reportSubmissionSchema.parse({
    basicInfo: {
      fullName: 'QA',
      email: 'qa@example.invalid',
      gender: 'other',
      visitPurpose,
      chiefComplaint,
    },
    selectedRegions: ['north_america'],
  })
const empty: Evidence = { status: 'no_match', records: [], flags: [], missing: [] }
const providers = { ...departmental, ...internationalVisits }
function reference(id: keyof typeof providers) {
  const data = providers[id]
  return {
    ...verified,
    id,
    url: data.url,
    summary: data.zh,
    summaryEn: data.en,
    ...('term' in data ? { visitRates: [] } : {}),
  }
}
const fixtures: Record<string, keyof typeof providers> = {
  breast_cancer: 'pkuMammary',
  lung_cancer: 'pkuPulmonary',
  nasopharyngeal_cancer: 'sysuNpc',
  liver_cancer: 'pkuHepatic',
  cardiovascular_tumor: 'tedaCardiac',
  neurosurgery: 'ttNeuro',
  spine_surgery: 'imsSpine',
  cardiology_cardiothoracic: 'btHeartClinic',
  endocrinology_metabolism: 'btEndo',
  dental: 'imsDental',
  premium_checkup: 'btHealth',
  other: 'btGeneral',
}
test('each form category supports a verified first visit in every site language without defaulting to treatment', () => {
  assert.deepEqual(Object.keys(fixtures).sort(), Object.keys(diseases).sort())
  for (const [specialty, provider] of Object.entries(fixtures)) {
    const input = intake(specialty)
    const disease = diseases[specialty].label
    const scope = intakeScope(disease, input)
    assert.equal(scope?.evaluation, true, disease)
    const e = { ...empty, references: [reference(provider)] }
    let first: number | undefined
    for (const standard of [
      specialty === 'premium_checkup' ? '基础体检' : '国际专科初诊与资料复核',
      'Initial consultation',
      'Konsultasi awal',
      'Penilaian awal',
      'Consulta inicial',
    ]) {
      const ctx = { specialty, disease, standard }
      const b = { standard, alternative: standard, medical: [{ item: standard }] }
      assert.equal(scopeConflict(scope, b), false)
      assert.equal(scopeConflict(scope, { ...b, standard: '调强放疗' }), true)
      const result = readiness(input, e, false, now, ctx)
      assert.ok(result.score !== null, disease)
      first ??= result.score
      assert.equal(result.score, first)
      assert.deepEqual(result.scoreBasis.audit.sourceIds, [provider])
      assert.deepEqual(result.scoreBasis.audit.excluded, ['cost', 'timing'])
      assert.equal(result.scoreBasis.audit.available, 80)
      assert.equal(readiness(input, empty, false, now, ctx).score, null)
      assert.equal(readiness(input, e, false, now + 8 * 86400000, ctx).score, null)
      assert.equal(readiness(input, e, false, now, { ...ctx, urgent: true }).score, null)
      assert.equal(readiness(input, e, false, now, { ...ctx, mismatch: true }).score, null)
      assert.equal(readiness(input, e, false, now, { ...ctx, standard: '肿瘤切除手术' }).score, null)
    }
  }
})
function directory(department = '呼吸内科', clinic = '国际医疗(呼吸内科)', date = '2026.12.30') {
  return (
    '搜索“肺癌” 医生 科室 特长 门诊信息 <tr class="tr2"><td class="td2"><div class="td">' +
    department +
    '</div></td><td class="td2">肺癌</td><td class="tab-box td2"><td class="ith1">' +
    clinic +
    '</td><table class="table2"><th>' +
    date +
    '<br /></th><td>门诊诊查费</td><td></td><td>600</td><td>900</td></table>'
  )
}
test('only same-specialty international fees from the correct table and day count, never as a booking', async () => {
  assert.equal(visitEvidence('imsLung', directory('营养科'), checkedAt), undefined)
  for (const html of [
    directory(undefined, '普通门诊'),
    directory(undefined, '国际医疗(营养科)'),
    directory(undefined, undefined, '2026.12.27'),
    directory(undefined, undefined, '2027.01.06'),
  ]) {
    assert.deepEqual(visitEvidence('imsLung', html, checkedAt), [])
  }
  const ref = await readReference('imsLung', async () => ({ ...verified, doc: directory() }))
  assert.ok(ref)
  assert.deepEqual(ref.visitRates, [
    { date: '2026-12-30', cny: 600 },
    { date: '2026-12-30', cny: 900 },
  ])
  const ctx = { specialty: 'lung_cancer', disease: '肺癌', standard: '初诊' }
  const input = intake('lung_cancer')
  const e = { ...empty, references: [ref] }
  const result = readiness(input, e, false, now, ctx)
  assert.equal(result.factors.cost, 7)
  assert.equal(result.factors.timing, 0)
  assert.deepEqual(timeScope(ref.id, ctx.disease, ctx.standard), [])
  assert.equal(readiness(input, e, false, now + 3 * 86400000, ctx).factors.cost, 0)
  assert.equal(
    readiness(input, { ...e, flags: ['missing_reference:imsLung'] }, false, now, ctx).score,
    null,
  )
  assert.equal(readiness(input, e, false, now, { ...ctx, specialty: 'breast_cancer' }).score, null)
})
test('Other cannot use a general practitioner for a named disease, or treatment evidence from an unrelated service', () => {
  const input = intake('other', '胆囊结石')
  const ctx = { specialty: 'other', disease: '综合医学评估', standard: '初诊' }
  const e = { ...empty, references: [reference('btGeneral'), reference('imsKnee')] }
  assert.equal(readiness(input, e, false, now, ctx).score, null)
  e.references.push(reference('imsGallstones'))
  assert.deepEqual(readiness(input, e, false, now, ctx).scoreBasis.audit.sourceIds, ['imsGallstones'])
  assert.equal(matchesReference('pumchStone', '胆囊结石'), false)
  assert.equal(matchesReference('pkuDay', '肿瘤免疫治疗相关心肌炎'), false)
  for (const standard of [
    '门诊化疗',
    '门诊输注',
    '牙齿美白门诊',
    'Outpatient consultation and infusion',
    '门诊种植牙',
  ])
    assert.equal(evaluationOnly(standard), false)
})

test('a goal specified in Other cannot be scored from general practice alone', () => {
  const input = intake('other')
  input.basicInfo.careNeed = 'other'
  input.basicInfo.careNeedOther = '细胞治疗，衰老干预'
  const ctx = { specialty: 'other', disease: '综合医学评估', standard: '初诊' }
  const result = readiness(input, { ...empty, references: [reference('btGeneral')] }, false, now, ctx)
  assert.equal(result.score, null)
  assert.equal(result.scoreBasis.status, 'insufficient')
  assert.equal(intakeScope(ctx.disease, intake('other', '胆囊结石'))?.evaluation, true)
  assert.equal(intakeScope(ctx.disease, intake('other', '膝骨关节炎'))?.evaluation, true)
  assert.equal(intakeScope(ctx.disease, intake('other', '膝关节置换手术费用')), undefined)
})

test('oncology planning data are distinct from confirmed appointment slots and treatment durations', async () => {
  const publisher =
    'FENGLIN INTERNATIONAL MEDICAL SERVICES Cancer Treatment Wait Times in China. Arrange a video consultation. '
  const doc =
    publisher +
    'Your first in-person consultation happens within 1–3 days of arrival. Additional staging tests are typically completed within 48–72 hours.'
  const arrival = await readReference('oncologyArrival', async () => ({ ...verified, doc }))
  assert.ok(arrival)
  for (const specialty of [
    'lung_cancer',
    'breast_cancer',
    'liver_cancer',
    'nasopharyngeal_cancer',
    'dental',
    'spine_surgery',
    'premium_checkup',
  ]) {
    const ctx = { specialty, disease: diseases[specialty].label, standard: '初诊' }
    const e: Evidence = { ...empty, references: [arrival, reference(fixtures[specialty])] }
    const result = readiness(intake(specialty), e, false, now, ctx)
    assert.equal(result.factors.timing, specialty.endsWith('_cancer') ? 6 : 0)
    assert.equal(matchesReference('consultationStay', ctx.disease), true)
    assert.equal(matchesReference('consultationArrival', ctx.disease), !specialty.endsWith('_cancer'))
    assert.equal(
      readiness(intake(specialty), e, false, now, { ...ctx, standard: '手术' }).factors.timing,
      0,
    )
  }
})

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
  neurosurgery: 'imsNeuro',
  spine_surgery: 'imsSpine',
  cardiology_cardiothoracic: 'imsCardiac',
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
      assert.equal(result.scoreBasis.audit.available,100)
      assert.equal(result.score,result.scoreBasis.audit.earned)
      assert.equal(readiness(input, empty, false, now, ctx).scoreBasis.focus, 'resources')
      assert.equal(readiness(input, e, false, now + 8 * 86400000, ctx).scoreBasis.focus, result.scoreBasis.focus)
      assert.equal(readiness(input, e, false, now, { ...ctx, urgent: true }).score, 0)
      assert.equal(readiness(input, e, false, now, { ...ctx, mismatch: true }).score, 0)
      assert.equal(readiness(input, e, false, now, { ...ctx, standard: '肿瘤切除手术' }).scoreBasis.checks.tariff, false)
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
test('only a system-wide blank date grid can preserve a still-current published fee', async () => {
  const ref = await readReference('imsLung', async () => ({...verified, doc: directory(undefined, undefined, '2026.12.31')}))
  assert(ref?.visitRates?.length)
  const blank = directory(undefined, '', '2026.12.28').replace('<td>600</td><td>900</td>', '<td></td><td></td>')
  const read = (doc: string, previous = ref) =>
    readReference('imsLung', async () => ({ ...verified, doc }), previous)
  await assert.rejects(read(blank), {reason: 'empty_schedule'})
  for (const doc of [
    blank + '暂时停诊', blank + '诊查费调整', blank.replace('12.28','12.31'),
    blank.replace('<td></td>', '<td>500</td>'),
    blank.replace('ith1">','ith1">普通门诊'),
    blank.replace('<td></td>', ''),
  ]) assert.deepEqual((await read(doc))?.visitRates, [])
  for (const old of [
    {...ref, id: 'imsBreast'}, {...ref, url: ref.url + '?other=1'},
    {...ref, visitRates: ref.visitRates.map(r => ({...r, date:'2026-12-27'}))},
  ]) assert.deepEqual((await read(blank,old))?.visitRates, [])
  assert.deepEqual((await read(directory().replace('600','850')))?.visitRates?.map(x=>x.cny), [850,900])
})

test('a blank clinic grid can use a currently linked, same-doctor and same-department international session',async()=>{
  const roster=directory(undefined,'').replace('<div class="td">呼吸内科',
    '<div class="td"><a href="./detail/100.html">甲某</a></div><div class="td">呼吸内科')
    .replace('<td>600</td><td>900</td>','<td></td><td></td>')
  const profile='<div class="dorname"><div class="title1">甲某</div>肺癌</div>'+
    "<script>var _url='/dsearchs/dockerinfo_visit/__zhigonggh__.html';_url=_url.replace('__zhigonggh__','00123')</script>"
  const slot='医生 科室 日期 地点<tr class="tr1"><div class="td">甲某</div><div class="td">国际医疗(呼吸内科)</div>'+
    '<table class="table2"><th>2026-12-31<br>星期四</th><td>门诊诊查费</td><td></td><td>789</td><td></td></table>'+
    '<div class="td">东院</div></tr>'
  const host='https://www.pumch.cn'
  async function read(dir=roster,bio=profile,sheet=slot,at=checkedAt){
    const seen:string[]=[]
    const ref=await readReference('imsLung',async url=>{
      seen.push(url)
      if(url===internationalVisits.imsLung.url)return {...verified,doc:dir}
      if(url===host+'/detail/100.html')return {...verified,doc:bio}
      if(url===host+'/dsearchs/dockerinfo_visit/00123.html')return {...verified,doc:sheet,checkedAt:at}
      throw Error('Unexpected path')
    })
    return {ref,seen}
  }
  const {ref,seen}=await read()
  assert.deepEqual(seen,[internationalVisits.imsLung.url,host+'/detail/100.html',host+'/dsearchs/dockerinfo_visit/00123.html'])
  assert.deepEqual(ref?.visitRates,[{date:'2026-12-31',cny:789,clinic:'国际医疗(呼吸内科)'}])
  assert.equal(ref?.visitSheets?.[0].url,seen[2])
  assert.equal(ref?.visitSheets?.[0].profileDigest,verified.digest)
  for(const [s,t] of [
    ['甲某','乙某'],['呼吸内科','营养科'],['东院','西院'],['国际医疗','普通门诊'],
    ['门诊诊查费','专家会诊费'],['2026-12-31','2026-12-27'],['2026-12-31','2027-01-05'],
    ['789','约789'],['日期','时间']
  ]){
    assert.deepEqual((await read(roster,profile,slot.replace(s,t))).ref?.visitRates,[],s)
  }
  assert.deepEqual((await read(roster,profile,slot,'2026-12-28T05:00:00Z')).ref?.visitRates,[])
  for(const t of ['甲某','肺癌','__zhigonggh__','00123']){
    assert.equal((await read(roster,profile.replace(t,'x/1'))).seen.length,2,t)
  }
  for(const d of [
    roster.replace('./detail/100.html','https://example.org/detail/100.html'),
    roster.replace('./detail/100.html','//example.org/100.html'),
    roster.replace('class="ith1">','class="ith1">普通门诊'),
    roster.replace('<td></td>','<td>600</td>'),
  ])assert.equal((await read(d)).seen.length,1)
})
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
    { date: '2026-12-30', cny: 600, clinic:'国际医疗(呼吸内科)' },
    { date: '2026-12-30', cny: 900, clinic:'国际医疗(呼吸内科)' },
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
    readiness(input, { ...e, flags: ['missing_reference:imsLung'] }, false, now, ctx).scoreBasis.focus,
    'resources',
  )
  assert.equal(readiness(input, e, false, now, { ...ctx, specialty: 'breast_cancer' }).scoreBasis.focus, 'resources')
})
test('Other cannot use a general practitioner for a named disease, or treatment evidence from an unrelated service', () => {
  const input = intake('other', '胆囊结石')
  const ctx = { specialty: 'other', disease: '综合医学评估', standard: '初诊' }
  const e = { ...empty, references: [reference('btGeneral'), reference('imsKnee')] }
  assert.equal(readiness(input, e, false, now, ctx).scoreBasis.focus, 'resources')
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
  assert.equal(result.scoreBasis.focus,'resources')
  assert.equal(result.factors.technology,0)
  assert.equal(result.scoreBasis.status, 'limited')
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
